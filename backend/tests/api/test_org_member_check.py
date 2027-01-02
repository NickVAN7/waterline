"""The member check (`GET /api/orgs/{id}/member-check?email=`, R0h.1): whether the account with an
email is already one of the org's members, and whether it's deactivated, asked on the add's first
step; and who may ask (R0h.7)."""

import pytest
from httpx import AsyncClient

from app.enums import OrgRole, ProjectRole
from app.models.org import Organization
from tests.factories.org import MembershipFactory, OrganizationFactory
from tests.factories.project import ProjectFactory, ProjectMembershipFactory
from tests.factories.user import UserFactory
from tests.support.authz import sign_in_as

pytestmark = [pytest.mark.anyio, pytest.mark.security, pytest.mark.usefixtures("session")]

EMAIL = "ann@bolt.example"


@pytest.fixture
async def org() -> Organization:
    return await OrganizationFactory.create_async(name="Bolt Foods", slug="bolt")


async def signed_in(client: AsyncClient, org: Organization, role: OrgRole) -> None:
    person = await UserFactory.create_async()
    await MembershipFactory.create_async(organization=org, user=person, role=role)
    await sign_in_as(client, person)


async def check(client: AsyncClient, org: Organization, email: str) -> tuple[int, object]:
    response = await client.get(f"/api/orgs/{org.id}/member-check", params={"email": email})
    return response.status_code, response.json()


async def test_a_member(client: AsyncClient, org: Organization) -> None:
    """The whole answer: nothing else about them, such as their role or name."""
    await signed_in(client, org, OrgRole.ADMIN)
    ann = await UserFactory.create_async(email=EMAIL)
    await MembershipFactory.create_async(organization=org, user=ann, role=OrgRole.MEMBER)

    assert await check(client, org, EMAIL) == (200, {"already_member": True, "inactive": False})


async def test_not_a_member(client: AsyncClient, org: Organization) -> None:
    """Bug: a membership of another org, or of one of this org's projects, taken for one of the
    org's (someone removed from the org may keep their projects)."""
    await signed_in(client, org, OrgRole.ADMIN)
    ann = await UserFactory.create_async(email=EMAIL)
    other = await OrganizationFactory.create_async(workspace_id=org.workspace_id)
    await MembershipFactory.create_async(organization=other, user=ann, role=OrgRole.MEMBER)
    project = await ProjectFactory.create_async(organization=org)
    await ProjectMembershipFactory.create_async(project=project, user=ann, role=ProjectRole.MEMBER)

    assert await check(client, org, EMAIL) == (200, {"already_member": False, "inactive": False})


@pytest.mark.parametrize("member", [False, True])
async def test_a_deactivated_account(client: AsyncClient, org: Organization, member: bool) -> None:
    """Each answer on its own: a deactivated member is both."""
    await signed_in(client, org, OrgRole.ADMIN)
    ann = await UserFactory.create_async(email=EMAIL, is_active=False)
    await MembershipFactory.create_async(
        organization=org if member else await OrganizationFactory.create_async(),
        user=ann,
        role=OrgRole.MEMBER,
    )

    assert await check(client, org, EMAIL) == (200, {"already_member": member, "inactive": True})


async def test_an_unknown_email_is_neither(client: AsyncClient, org: Organization) -> None:
    await signed_in(client, org, OrgRole.ADMIN)

    assert await check(client, org, "nobody@bolt.example") == (
        200,
        {"already_member": False, "inactive": False},
    )


async def test_an_email_in_capitals(client: AsyncClient, org: Organization) -> None:
    """Lowercased and trimmed, as the user check does."""
    await signed_in(client, org, OrgRole.ADMIN)
    ann = await UserFactory.create_async(email=EMAIL)
    await MembershipFactory.create_async(organization=org, user=ann, role=OrgRole.MEMBER)

    assert await check(client, org, " Ann@BOLT.example ") == (
        200,
        {"already_member": True, "inactive": False},
    )


async def test_a_missing_email_is_a_422(client: AsyncClient, org: Organization) -> None:
    await signed_in(client, org, OrgRole.ADMIN)

    response = await client.get(f"/api/orgs/{org.id}/member-check")

    assert response.status_code == 422
    assert [(f["loc"], f["type"]) for f in response.json()["details"]["fields"]] == [
        (["query", "email"], "missing")
    ]


async def test_a_member_without_the_right_gets_a_403(
    client: AsyncClient, org: Organization
) -> None:
    """Bug: any of the org's members could ask who else is in it, or whose account is
    deactivated."""
    ann = await UserFactory.create_async(email=EMAIL, is_active=False)
    await MembershipFactory.create_async(organization=org, user=ann, role=OrgRole.MEMBER)
    await signed_in(client, org, OrgRole.MEMBER)

    status, body = await check(client, org, EMAIL)

    assert isinstance(body, dict)
    assert (status, body["code"]) == (403, "forbidden")
    assert "already_member" not in body


async def assert_hidden(client: AsyncClient, org: Organization) -> None:
    """The one signed in gets a 404, for a member's email too; the org's own admin gets the
    answer, so it's not the route that is missing."""
    ann = await UserFactory.create_async(email=EMAIL)
    await MembershipFactory.create_async(organization=org, user=ann, role=OrgRole.MEMBER)

    status, body = await check(client, org, EMAIL)

    assert isinstance(body, dict)
    assert (status, body["code"]) == (404, "not_found")
    assert "already_member" not in body
    await signed_in(client, org, OrgRole.ADMIN)
    assert await check(client, org, EMAIL) == (200, {"already_member": True, "inactive": False})


async def test_someone_outside_the_organization_gets_a_404(
    client: AsyncClient, org: Organization
) -> None:
    await sign_in_as(client, await UserFactory.create_async())

    await assert_hidden(client, org)


async def test_another_organizations_admin_gets_a_404(
    client: AsyncClient, org: Organization
) -> None:
    """Bug: `org_member.manage` held anywhere is enough to ask about any org."""
    other = await OrganizationFactory.create_async(workspace_id=org.workspace_id)
    await signed_in(client, other, OrgRole.ADMIN)

    await assert_hidden(client, org)
