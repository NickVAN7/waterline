"""`?q=` on the lists the pickers load (build plan, S3-C13; TD-41, TD-38): an org's members, the
workspace's staff and users, and a project's members (S3-C16, DL-419) by name, email, or username;
an org's projects by name or key; a project's tasks, and their export, by title (DL-425). And a
project's members by `user_id`, the backlog's person filter chips (DL-428)."""

import pytest
from httpx import AsyncClient

from app.enums import OrgRole, ProjectRole, WorkspaceRole
from tests.factories.org import MembershipFactory
from tests.factories.project import ProjectFactory, ProjectMembershipFactory
from tests.factories.task import TaskFactory
from tests.factories.user import UserFactory
from tests.factories.workspace import WorkspaceMembershipFactory
from tests.support.authz import Tenancy, persona_user, sign_in_as, tenancy

pytestmark = [pytest.mark.anyio, pytest.mark.usefixtures("session")]


@pytest.fixture
async def t(client: AsyncClient) -> Tenancy:
    t = await tenancy()
    await sign_in_as(client, await persona_user(t, "workspace_owner"))
    return t


async def people(t: Tenancy) -> None:
    """Bob by name, Cy by email, Di by username; each in the org, on the staff, and on PMT."""
    for name, email, username in [
        ("Bob Baker", "bob@acme.example", "bob"),
        ("Cy Cole", "cy@finance.example", "cy"),
        ("Di Diaz", "di@acme.example", "ledger-di"),
    ]:
        user = await UserFactory.create_async(name=name, email=email, username=username)
        await MembershipFactory.create_async(organization=t.org, user=user, role=OrgRole.MEMBER)
        await WorkspaceMembershipFactory.create_async(
            workspace=t.workspace, user=user, role=WorkspaceRole.MEMBER
        )
        await ProjectMembershipFactory.create_async(
            project=t.project, user=user, role=ProjectRole.MEMBER
        )


@pytest.mark.parametrize("list_", ["org_members", "staff", "users", "project_members"])
@pytest.mark.parametrize(
    ("q", "found"), [("BAKER", ["Bob Baker"]), ("finance", ["Cy Cole"]), ("ledger", ["Di Diaz"])]
)
async def test_the_people_lists_search_name_email_and_username(
    client: AsyncClient, t: Tenancy, list_: str, q: str, found: list[str]
) -> None:
    """Bug: the list ignores `?q=` (422 before S3-C13; project members before S3-C16), or
    searches one column only."""
    await people(t)
    url = {
        "org_members": f"/api/orgs/{t.org.id}/members",
        "staff": f"/api/workspaces/{t.workspace.id}/staff",
        "users": f"/api/workspaces/{t.workspace.id}/users",
        "project_members": "/api/projects/PMT/members",
    }[list_]

    response = await client.get(url, params={"q": q})

    assert response.status_code == 200, response.text
    assert [row["name"] for row in response.json()["items"]] == found
    assert response.json()["total"] == 1


@pytest.mark.parametrize(("q", "found"), [("ledg", ["Ledger"]), ("ops", ["Back office"])])
async def test_an_orgs_projects_search_name_and_key(
    client: AsyncClient, t: Tenancy, q: str, found: list[str]
) -> None:
    """TD-38: the project selector's search. Bug: only the name searched, so a key finds none."""
    await ProjectFactory.create_async(organization=t.org, key="LDG", name="Ledger")
    await ProjectFactory.create_async(organization=t.org, key="OPS", name="Back office")

    response = await client.get(f"/api/orgs/{t.org.id}/projects", params={"q": q})

    assert response.status_code == 200, response.text
    assert [p["name"] for p in response.json()["items"]] == found


@pytest.mark.parametrize(("q", "found"), [("LEDGER", ["Ledger import"]), ("run", ["Invoice run"])])
async def test_a_projects_tasks_search_the_title(
    client: AsyncClient, t: Tenancy, q: str, found: list[str]
) -> None:
    """DL-425: the backlog's search. Bug: the task list ignores `?q=` (a 422 before S3-C20), or
    matches case-sensitively."""
    await TaskFactory.create_async(project=t.project, number=1, rank="a1", title="Invoice run")
    await TaskFactory.create_async(project=t.project, number=2, rank="a2", title="Ledger import")

    response = await client.get("/api/projects/PMT/tasks", params={"q": q})

    assert response.status_code == 200, response.text
    assert [row["title"] for row in response.json()["items"]] == found


async def test_the_task_export_searches_as_its_list_does(client: AsyncClient, t: Tenancy) -> None:
    """DL-425: the export holds what the searched list shows. Bug: the export ignoring `?q=`."""
    await TaskFactory.create_async(project=t.project, number=1, rank="a1", title="Invoice run")
    await TaskFactory.create_async(project=t.project, number=2, rank="a2", title="Ledger import")

    response = await client.get(
        "/api/projects/PMT/tasks/export.csv", params={"q": "ledger", "columns": "title"}
    )

    assert response.status_code == 200, response.text
    assert response.text.removeprefix("\ufeff").splitlines() == ["Title", "Ledger import"]


async def test_the_project_members_filter_by_user_id(client: AsyncClient, t: Tenancy) -> None:
    """DL-428: a filter chip names the people in its URL. Bug: the filter ignored (everyone
    listed), or someone who isn't a member let through."""
    await people(t)
    outsider = await UserFactory.create_async(name="Olive Out")
    everyone = (await client.get("/api/projects/PMT/members")).json()["items"]
    bob = next(row["user_id"] for row in everyone if row["name"] == "Bob Baker")

    response = await client.get(
        "/api/projects/PMT/members", params={"user_id": [bob, str(outsider.id)]}
    )

    assert response.status_code == 200, response.text
    assert [row["name"] for row in response.json()["items"]] == ["Bob Baker"]
    assert response.json()["total"] == 1
