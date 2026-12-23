"""The projects API's behavior beyond who may call it (build plan, "The projects API", DL-76):
seeding, the first admin and lead, key rules, updates and their events, archiving, the org's list,
module guidance, and My work. Who gets 2xx/403/404 is in tests/api/authz/test_projects.py (spec
tests)."""

from datetime import UTC, datetime
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import Select, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.authz.scoping import Scope
from app.enums import (
    ActivityAction,
    ActivityEntityType,
    ActivityField,
    AuditAction,
    OrgRole,
    ProjectRole,
    ProjectStatus,
    WorkspaceRole,
)
from app.models.audit_event import AuditEvent
from app.models.project import Project, ProjectMembership
from app.models.user import User
from app.repositories.project import ProjectRepository
from tests.factories.org import MembershipFactory, OrganizationFactory
from tests.factories.project import ProjectFactory, ProjectFavoriteFactory, ProjectMembershipFactory
from tests.factories.user import UserFactory
from tests.factories.workspace import WorkspaceMembershipFactory
from tests.support.activity import activity
from tests.support.authz import Tenancy, sign_in_as, tenancy

pytestmark = [pytest.mark.anyio, pytest.mark.usefixtures("session")]


@pytest.fixture
async def t() -> Tenancy:
    return await tenancy()


async def org_member(t: Tenancy, role: OrgRole = OrgRole.MEMBER, **user: object) -> User:
    person = await UserFactory.create_async(**user)
    await MembershipFactory.create_async(organization=t.org, user=person, role=role)
    return person


async def signed_in(client: AsyncClient, user: User) -> User:
    await sign_in_as(client, user)
    return user


async def stored(session: AsyncSession, key: str) -> Project:
    statement = select(Project).where(Project.key == key).execution_options(populate_existing=True)
    return (await session.execute(statement)).scalar_one()


async def members(session: AsyncSession, project: Project) -> dict[object, ProjectRole]:
    rows = await session.execute(
        select(ProjectMembership.user_id, ProjectMembership.role).where(
            ProjectMembership.project_id == project.id
        )
    )
    return dict(rows.all())


async def events(session: AsyncSession) -> list[tuple[object, ...]]:
    rows = await session.execute(
        select(
            AuditEvent.action,
            AuditEvent.actor_id,
            AuditEvent.organization_id,
            AuditEvent.target_user_id,
            AuditEvent.details,
        ).order_by(AuditEvent.id)
    )
    return [tuple(row) for row in rows]


def fields(body: dict[str, object]) -> list[tuple[list[object], str]]:
    return [(e["loc"], e["type"]) for e in body["details"]["fields"]]  # pyright: ignore[reportIndexIssue, reportUnknownVariableType, reportArgumentType]


async def projects_of(user: User, t: Tenancy, count: int) -> None:
    """`count` projects P00, P01, … in the tenancy's org, each with `user` as a member."""
    for n in range(count):
        project = await ProjectFactory.create_async(
            organization=t.org, key=f"P{n:02d}", name=f"Project {n:02d}"
        )
        await ProjectMembershipFactory.create_async(project=project, user=user)


def new(**values: object) -> dict[str, object]:
    return {"name": "Invoicing", "key": "INV", "type": "software", **values}


# --- Create ---------------------------------------------------------------------------------------


def org_projects(work: dict[str, Any]) -> list[dict[str, Any]]:
    """Every open project on My work, across its organization sections (DL-359)."""
    return [p for org in work["sections"]["organizations"]["items"] for p in org["projects"]]


async def test_a_new_project_makes_its_creator_first_admin_and_lead_and_records_both(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    olga = await signed_in(client, await org_member(t, name="Olga Owens"))

    response = await client.post(
        f"/api/orgs/{t.org.id}/projects", json=new(key=" inv ", name=" Invoicing ")
    )

    body = response.json()
    assert response.status_code == 201
    assert (body["key"], body["name"], body["status"], body["lead_id"], body["lead_name"]) == (
        "INV",
        "Invoicing",
        "planning",
        str(olga.id),
        "Olga Owens",  # the lead's name in the response, from the new lead (DL-111)
    )
    # The creator's new membership counts in the response's actions.
    assert "project.update" in body["allowed_actions"]
    project = await stored(session, "INV")
    assert await members(session, project) == {olga.id: ProjectRole.ADMIN}
    assert await events(session) == [
        (
            AuditAction.PROJECT_CREATED,
            olga.id,
            t.org.id,
            None,
            {"restriction_level": None, "restriction_categories": []},
        ),
        (AuditAction.PROJECT_MEMBER_ADDED, olga.id, t.org.id, olga.id, {"role": "admin"}),
    ]


@pytest.mark.parametrize("project_type", ["software", "erp", "general"])
async def test_a_new_project_is_seeded_with_no_unshipped_module(
    client: AsyncClient, session: AsyncSession, t: Tenancy, project_type: str
) -> None:
    """Seeding skips a module that hasn't shipped, `sprints` and `github` included (DL-136)."""
    await signed_in(client, await org_member(t))

    response = await client.post(f"/api/orgs/{t.org.id}/projects", json=new(type=project_type))

    assert response.json()["enabled_modules"] == []
    assert (await stored(session, "INV")).enabled_modules == []


@pytest.mark.parametrize("modules", [["sprints"], ["github", "github"]])
async def test_an_unshipped_module_chosen_at_creation_is_refused(
    client: AsyncClient, session: AsyncSession, t: Tenancy, modules: list[str]
) -> None:
    await signed_in(client, await org_member(t))

    response = await client.post(
        f"/api/orgs/{t.org.id}/projects", json=new(enabled_modules=modules)
    )

    assert (response.status_code, fields(response.json())) == (
        422,
        [(["body", "enabled_modules"], "module_unavailable")],
    )
    assert await session.scalar(select(Project.id).where(Project.key == "INV")) is None


async def test_a_module_that_isnt_allowed_yet_is_refused(client: AsyncClient, t: Tenancy) -> None:
    await signed_in(client, await org_member(t))

    response = await client.post(
        f"/api/orgs/{t.org.id}/projects", json=new(type="erp", enabled_modules=["raid"])
    )

    assert (response.status_code, fields(response.json())) == (
        422,
        [(["body", "enabled_modules", 0], "enum")],
    )


async def test_a_named_first_admin_gets_the_membership_and_the_lead(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    await signed_in(client, await org_member(t, OrgRole.ADMIN))
    pia = await org_member(t)

    response = await client.post(
        f"/api/orgs/{t.org.id}/projects", json=new(first_admin_id=str(pia.id))
    )

    assert response.json()["lead_id"] == str(pia.id)
    assert await members(session, await stored(session, "INV")) == {pia.id: ProjectRole.ADMIN}


async def test_a_deactivated_first_admin_is_refused(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    await signed_in(client, await org_member(t, OrgRole.ADMIN))
    gone = await org_member(t, is_active=False)

    response = await client.post(
        f"/api/orgs/{t.org.id}/projects", json=new(first_admin_id=str(gone.id))
    )

    assert (response.status_code, fields(response.json())) == (
        422,
        [(["body", "first_admin_id"], "account_inactive")],
    )
    assert await events(session) == []


@pytest.mark.parametrize(
    ("key", "problem", "message"),
    [
        ("IN", "too_short", "Use at least 3 characters."),
        ("INVOICE", "too_long", "Use at most 6 characters."),
        ("1NV", "must_start_with_letter", "Start with a letter."),
        ("IN-V", "invalid_characters", "Use only letters and digits."),
    ],
)
async def test_a_bad_key_says_what_a_key_may_be(
    client: AsyncClient, t: Tenancy, key: str, problem: str, message: str
) -> None:
    """Bug: a key's 422 in the slug's words ("at least 2", "lowercase letters, digits, and
    hyphens"), TD-105."""
    await signed_in(client, await org_member(t))

    response = await client.post(f"/api/orgs/{t.org.id}/projects", json=new(key=key))

    assert [(e["type"], e["message"]) for e in response.json()["details"]["fields"]] == [
        (problem, message)
    ]


@pytest.mark.parametrize(
    ("key", "problem"),
    [
        ("IN", "too_short"),
        ("INVOICE", "too_long"),
        ("1NV", "must_start_with_letter"),
        ("PMT", "taken"),
    ],
)
async def test_a_bad_or_taken_key_is_refused(
    client: AsyncClient, session: AsyncSession, t: Tenancy, key: str, problem: str
) -> None:
    """PMT is taken by the tenancy's project; keys are unique in the workspace."""
    await signed_in(client, await org_member(t))

    response = await client.post(f"/api/orgs/{t.org.id}/projects", json=new(key=key))

    assert (response.status_code, fields(response.json())) == (422, [(["body", "key"], problem)])
    assert await events(session) == []


async def test_a_key_is_taken_across_the_workspaces_orgs(client: AsyncClient, t: Tenancy) -> None:
    other = await OrganizationFactory.create_async(workspace=t.workspace)
    await ProjectFactory.create_async(organization=other, key="LDG")
    await signed_in(client, await org_member(t))

    response = await client.post(f"/api/orgs/{t.org.id}/projects", json=new(key="ldg"))

    assert fields(response.json()) == [(["body", "key"], "taken")]


@pytest.mark.parametrize(
    ("key", "expected"),
    [
        ("inv", {"available": True, "problem": None}),
        ("pmt", {"available": False, "problem": "taken"}),
        ("in", {"available": False, "problem": "too_short"}),
    ],
)
async def test_key_availability_uppercases_the_key_as_create_does(
    client: AsyncClient, t: Tenancy, key: str, expected: dict[str, object]
) -> None:
    await signed_in(client, await org_member(t))

    response = await client.get(
        f"/api/orgs/{t.org.id}/project-key-availability", params={"key": key}
    )

    assert response.json() == expected


# --- Update ---------------------------------------------------------------------------------------


async def admin_of_pmt(client: AsyncClient, t: Tenancy) -> User:
    return await signed_in(client, await org_member(t, OrgRole.ADMIN))


async def test_an_update_changes_and_records_the_fields_sent(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    admin = await admin_of_pmt(client, t)

    response = await client.patch(
        "/api/projects/pmt",
        json={"name": "Payments 2", "status": "active", "type": "erp"},
    )

    assert response.status_code == 200
    project = await stored(session, "PMT")
    assert (project.name, project.status, project.type) == ("Payments 2", "active", "erp")
    [(action, actor, org_id, _, details)] = await events(session)
    assert (action, actor, org_id) == (AuditAction.PROJECT_UPDATED, admin.id, t.org.id)
    assert details == {
        "old": {
            "name": "Payments",
            "status": "planning",
            "type": "software",
        },
        "new": {"name": "Payments 2", "status": "active", "type": "erp"},
    }
    # Only status and lead go to the activity feed (design-doc §10); name and type don't.
    assert await activity(session) == [
        (
            ActivityEntityType.PROJECT,
            t.project.id,
            ActivityAction.UPDATED,
            ActivityField.STATUS,
            "planning",
            "active",
            admin.id,
        )
    ]


async def test_an_update_enabling_an_unshipped_module_is_refused(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    await admin_of_pmt(client, t)

    response = await client.patch(
        "/api/projects/pmt", json={"name": "Payments 2", "enabled_modules": ["sprints"]}
    )

    assert (response.status_code, fields(response.json())) == (
        422,
        [(["body", "enabled_modules"], "module_unavailable")],
    )
    project = await stored(session, "PMT")
    assert (project.name, project.enabled_modules) == ("Payments", [])
    assert await events(session) == []


async def test_an_update_that_changes_nothing_records_nothing(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    await admin_of_pmt(client, t)

    response = await client.patch(
        "/api/projects/PMT", json={"name": "Payments", "status": "planning", "key": "NEW"}
    )

    assert (response.status_code, response.json()["key"]) == (200, "PMT")
    assert await events(session) == []
    assert await activity(session) == []


async def test_the_project_read_names_its_lead_and_none_without_one(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    await admin_of_pmt(client, t)
    lena = await UserFactory.create_async(name="Lena Lead")
    led = await ProjectFactory.create_async(organization=t.org, key="LED", lead=lena)
    await ProjectMembershipFactory.create_async(project=led, user=lena)

    with_lead = await client.get("/api/projects/LED")
    without = await client.get("/api/projects/PMT")

    assert (
        with_lead.json()["lead_id"],
        with_lead.json()["lead_name"],
        with_lead.json()["lead_is_active"],
    ) == (str(lena.id), "Lena Lead", True)
    assert (
        without.json()["lead_id"],
        without.json()["lead_name"],
        without.json()["lead_is_active"],
    ) == (None, None, None)


async def test_a_deactivated_lead_stays_the_lead_marked_inactive(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    """Design-doc §1.1: a deactivated lead stays the lead, shown as deactivated (DL-113)."""
    await admin_of_pmt(client, t)
    gail = await UserFactory.create_async(name="Gail Gone", is_active=False)
    led = await ProjectFactory.create_async(organization=t.org, key="LED", lead=gail)
    await ProjectMembershipFactory.create_async(project=led, user=gail)

    body = (await client.get("/api/projects/LED")).json()

    assert (body["lead_id"], body["lead_name"], body["lead_is_active"]) == (
        str(gail.id),
        "Gail Gone",
        False,
    )


async def test_the_lead_must_be_a_project_member(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    await admin_of_pmt(client, t)
    outsider = await org_member(t)

    response = await client.patch("/api/projects/PMT", json={"lead_id": str(outsider.id)})

    assert (response.status_code, fields(response.json())) == (
        422,
        [(["body", "lead_id"], "not_member")],
    )


async def test_a_member_becomes_lead_and_null_clears_the_lead(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    admin = await admin_of_pmt(client, t)
    pia = await UserFactory.create_async(name="Pia Park")
    await ProjectMembershipFactory.create_async(project=t.project, user=pia)

    named = await client.patch("/api/projects/PMT", json={"lead_id": str(pia.id)})
    cleared = await client.patch("/api/projects/PMT", json={"lead_id": None})

    assert (named.json()["lead_id"], cleared.json()["lead_id"]) == (str(pia.id), None)
    # The new lead's name, not the one before the change (DL-111).
    assert (named.json()["lead_name"], cleared.json()["lead_name"]) == ("Pia Park", None)
    assert (await stored(session, "PMT")).lead_id is None
    assert [details for *_, details in await events(session)] == [
        {"old": {"lead_id": None}, "new": {"lead_id": str(pia.id)}},
        {"old": {"lead_id": str(pia.id)}, "new": {"lead_id": None}},
    ]
    lead = (ActivityEntityType.PROJECT, t.project.id, ActivityAction.UPDATED, ActivityField.LEAD_ID)
    assert await activity(session) == [
        (*lead, None, str(pia.id), admin.id),
        (*lead, str(pia.id), None, admin.id),
    ]


async def test_a_deactivated_member_cant_be_named_lead_but_an_existing_one_stays(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    await admin_of_pmt(client, t)
    gone = await UserFactory.create_async(is_active=False)
    await ProjectMembershipFactory.create_async(project=t.project, user=gone)
    stays = await UserFactory.create_async(is_active=False)
    await ProjectMembershipFactory.create_async(project=t.project, user=stays)
    project = await stored(session, "PMT")
    project.lead_id = stays.id
    await session.flush()

    naming = await client.patch("/api/projects/PMT", json={"lead_id": str(gone.id)})
    resaving = await client.patch(
        "/api/projects/PMT", json={"lead_id": str(stays.id), "name": "Payments 2"}
    )

    assert fields(naming.json()) == [(["body", "lead_id"], "account_inactive")]
    assert (resaving.status_code, resaving.json()["lead_id"]) == (200, str(stays.id))


async def test_a_blank_name_is_refused(client: AsyncClient, t: Tenancy) -> None:
    await admin_of_pmt(client, t)

    response = await client.patch("/api/projects/PMT", json={"name": " "})

    assert fields(response.json()) == [(["body", "name"], "missing")]


# --- Archive --------------------------------------------------------------------------------------


async def test_archiving_and_unarchiving_record_each_and_a_second_unarchive_nothing(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    admin = await admin_of_pmt(client, t)

    archived = await client.post("/api/projects/PMT/archive")
    after_archive = (await stored(session, "PMT")).archived_at
    unarchived = await client.post("/api/projects/PMT/unarchive")
    again = await client.post("/api/projects/PMT/unarchive")

    assert (archived.status_code, unarchived.status_code, again.status_code) == (204, 204, 204)
    assert after_archive is not None
    assert (await stored(session, "PMT")).archived_at is None
    assert [(a, actor) for a, actor, *_ in await events(session)] == [
        (AuditAction.PROJECT_ARCHIVED, admin.id),
        (AuditAction.PROJECT_UNARCHIVED, admin.id),
    ]


# --- The org's list -------------------------------------------------------------------------------


async def test_the_org_list_hides_archived_projects_unless_asked(
    client: AsyncClient, t: Tenancy
) -> None:
    await admin_of_pmt(client, t)
    await ProjectFactory.create_async(
        organization=t.org, key="ARC", name="Archive", archived_at=datetime.now(UTC)
    )

    live = await client.get(f"/api/orgs/{t.org.id}/projects")
    every = await client.get(
        f"/api/orgs/{t.org.id}/projects", params={"include_archived": "true", "sort": "key"}
    )

    assert [p["key"] for p in live.json()["items"]] == ["PMT"]
    assert [p["key"] for p in every.json()["items"]] == ["ARC", "PMT"]
    assert [p["archived"] for p in every.json()["items"]] == [True, False]
    assert every.json()["items"][1]["organization_slug"] == "bolt-foods"


async def test_the_org_list_is_by_status_then_name_unless_sorted(
    client: AsyncClient, t: Tenancy
) -> None:
    """S4-C14 (Q26). Bug: the statuses in alphabetical order, or names unordered within one."""
    await admin_of_pmt(client, t)
    for status in ("cancelled", "completed", "on_hold", "planning", "active"):
        for name in ("Zinc", "Amber"):
            await ProjectFactory.create_async(
                organization=t.org,
                key=f"{status[:2]}{name[0]}".upper(),
                name=f"{name} {status}",
                status=ProjectStatus(status),
            )

    path = f"/api/orgs/{t.org.id}/projects"
    default = (await client.get(path)).json()["items"]
    by_name = (await client.get(path, params={"sort": "name"})).json()["items"]

    # PMT, "Payments", is Planning.
    assert [p["key"] for p in default] == [
        *("ACA", "ACZ", "PLA", "PMT", "PLZ", "ONA", "ONZ"),
        *("COA", "COZ", "CAA", "CAZ"),
    ]
    assert [p["name"] for p in by_name] == sorted(p["name"] for p in by_name)


async def test_archived_only_lists_the_orgs_archived_projects_alone(
    client: AsyncClient, t: Tenancy
) -> None:
    """DL-181: the org overview's "Archived" section."""
    await admin_of_pmt(client, t)
    await ProjectFactory.create_async(
        organization=t.org, key="ARC", name="Archive", archived_at=datetime.now(UTC)
    )

    response = await client.get(f"/api/orgs/{t.org.id}/projects", params={"archived_only": "true"})

    assert [p["key"] for p in response.json()["items"]] == ["ARC"]


async def test_the_org_list_refuses_archived_only_with_include_archived(
    client: AsyncClient, t: Tenancy
) -> None:
    """DL-182, through the real endpoint."""
    await admin_of_pmt(client, t)

    response = await client.get(
        f"/api/orgs/{t.org.id}/projects",
        params={"archived_only": "true", "include_archived": "true"},
    )

    assert response.status_code == 422
    (field,) = response.json()["details"]["fields"]
    assert (field["loc"], field["type"]) == (["query", "archived_only"], "conflict")


async def test_each_listed_project_names_its_org_and_the_users_access(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    """DL-153: the explicit role where the user has one, else `inherited_admin`, on the org's
    list and My work's (one item model)."""
    admin = await admin_of_pmt(client, t)
    viewed = await ProjectFactory.create_async(organization=t.org, key="VWR", name="Viewed")
    await ProjectMembershipFactory.create_async(project=viewed, user=admin, role=ProjectRole.VIEWER)
    await session.flush()

    org_list = await client.get(f"/api/orgs/{t.org.id}/projects", params={"sort": "key"})
    my_work = await client.get("/api/me/work")

    expected = [("PMT", "Bolt Foods", "inherited_admin"), ("VWR", "Bolt Foods", "viewer")]
    fields = ("key", "organization_name", "my_access")
    assert [tuple(p[f] for f in fields) for p in org_list.json()["items"]] == expected
    assert sorted(tuple(p[f] for f in fields) for p in org_projects(my_work.json())) == expected


async def test_each_listed_project_names_its_lead_or_none(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    """DL-153: the org's list, and My work's (one item model), carry the lead's name."""
    admin = await admin_of_pmt(client, t)
    lena = await UserFactory.create_async(name="Lena Lead")
    await ProjectMembershipFactory.create_async(project=t.project, user=lena)
    t.project.lead_id = lena.id
    unled = await ProjectFactory.create_async(organization=t.org, key="NOL", name="No lead")
    await ProjectMembershipFactory.create_async(project=unled, user=admin, role=ProjectRole.ADMIN)
    await session.flush()

    org_list = await client.get(f"/api/orgs/{t.org.id}/projects", params={"sort": "key"})
    my_work = await client.get("/api/me/work")

    expected = [("NOL", None), ("PMT", "Lena Lead")]
    assert [(p["key"], p["lead_name"]) for p in org_list.json()["items"]] == expected
    assert sorted((p["key"], p["lead_name"]) for p in org_projects(my_work.json())) == expected


async def test_the_org_list_holds_only_that_orgs_projects(client: AsyncClient, t: Tenancy) -> None:
    """A workspace admin sees every org's projects, but each org's list only its own."""
    admin = await UserFactory.create_async()
    await WorkspaceMembershipFactory.create_async(
        workspace=t.workspace, user=admin, role=WorkspaceRole.ADMIN
    )
    await signed_in(client, admin)
    other = await OrganizationFactory.create_async(workspace=t.workspace)
    await ProjectFactory.create_async(organization=other, key="LDG")

    response = await client.get(f"/api/orgs/{t.org.id}/projects")

    assert [p["key"] for p in response.json()["items"]] == ["PMT"]


async def test_the_org_list_filters_by_status(client: AsyncClient, t: Tenancy) -> None:
    await admin_of_pmt(client, t)
    await ProjectFactory.create_async(organization=t.org, key="ACT", status="active")

    response = await client.get(f"/api/orgs/{t.org.id}/projects", params={"status": "active"})

    assert [p["key"] for p in response.json()["items"]] == ["ACT"]


@pytest.mark.security
async def test_the_org_list_is_a_404_for_an_org_the_user_cant_see(
    client: AsyncClient, t: Tenancy
) -> None:
    await signed_in(client, await UserFactory.create_async())

    response = await client.get(f"/api/orgs/{t.org.id}/projects")

    assert (response.status_code, response.json()["code"]) == (404, "not_found")
    assert "Payments" not in response.text


# --- Module guidance ------------------------------------------------------------------------------


async def test_module_guidance_lists_every_module_and_each_types_recommendations(
    client: AsyncClient, t: Tenancy
) -> None:
    await signed_in(client, await org_member(t))

    body = (await client.get("/api/module-guidance")).json()

    assert [(m["module"], m["available"], bool(m["note"])) for m in body["modules"]] == [
        (m, False, True)
        for m in [
            "sprints",
            "github",
            "raid",
            "status_reports",
            "budget",
            "data_migration",
            "cutover",
        ]
    ]
    assert {r["type"]: r["recommended"] for r in body["types"]} == {
        "software": ["sprints", "github"],
        "erp": ["raid", "status_reports", "budget", "data_migration", "cutover"],
        "general": [],
    }


@pytest.mark.security
@pytest.mark.parametrize(
    "path",
    [
        "/api/module-guidance",
        "/api/me/work",
        "/api/me/work/approvals",
    ],
)
async def test_signed_in_endpoints_need_a_session(client: AsyncClient, path: str) -> None:
    response = await client.get(path)

    assert (response.status_code, response.json()["code"]) == (401, "not_authenticated")


# --- My work --------------------------------------------------------------------------------------


async def test_my_work_shows_each_orgs_first_five_projects_and_the_total(
    client: AsyncClient, t: Tenancy
) -> None:
    """DL-368: 5 per organization, the total counting all of them. Bug: the cap left at 10, or
    shared with approvals'."""
    pia = await signed_in(client, await UserFactory.create_async())
    await projects_of(pia, t, 11)
    archived = await ProjectFactory.create_async(
        organization=t.org, key="ARC", archived_at=datetime.now(UTC)
    )
    await ProjectMembershipFactory.create_async(project=archived, user=pia)

    response = await client.get("/api/me/work")

    (org,) = response.json()["sections"]["organizations"]["items"]
    assert (org["slug"], org["total"], org["listed_total"]) == ("bolt-foods", 11, 11)
    assert [p["key"] for p in org["projects"]] == ["P00", "P01", "P02", "P03", "P04"]


async def test_my_work_counts_open_projects_apart_from_the_completed_and_archived(
    client: AsyncClient, t: Tenancy
) -> None:
    """S4-C14 (Q24): only open projects are sent. Bug: the total counting the completed one, or
    an org with nothing open losing its section, and with it the link to its list."""
    pia = await signed_in(client, await UserFactory.create_async())
    shut = await OrganizationFactory.create_async(workspace=t.workspace, name="Aster", slug="aster")
    for org, key, status, archived in (
        (t.org, "ACT", ProjectStatus.ACTIVE, False),
        (t.org, "COM", ProjectStatus.COMPLETED, False),
        (t.org, "ARC", ProjectStatus.ACTIVE, True),
        (shut, "CAN", ProjectStatus.CANCELLED, False),
    ):
        project = await ProjectFactory.create_async(
            organization=org,
            key=key,
            status=status,
            archived_at=datetime.now(UTC) if archived else None,
        )
        await ProjectMembershipFactory.create_async(project=project, user=pia)

    orgs = (await client.get("/api/me/work")).json()["sections"]["organizations"]["items"]

    assert [
        (o["slug"], [p["key"] for p in o["projects"]], o["total"], o["listed_total"]) for o in orgs
    ] == [("aster", [], 0, 1), ("bolt-foods", ["ACT"], 1, 2)]


async def test_a_section_whose_query_fails_is_unavailable(
    client: AsyncClient, t: Tenancy, monkeypatch: pytest.MonkeyPatch
) -> None:
    await signed_in(client, await UserFactory.create_async())

    real = ProjectRepository.visible

    def failing(self: ProjectRepository, scope: Scope, **options: bool) -> Select[Project]:
        # A query Postgres rejects (no such column), so the savepoint really rolls back.
        return real(self, scope, **options).where(text("no_such_column = 1"))

    monkeypatch.setattr(ProjectRepository, "visible", failing)

    response = await client.get("/api/me/work")

    assert (response.status_code, response.json()["sections"]) == (
        200,
        {
            # Both read the visible projects (DL-302, DL-359).
            "favorites": {"available": False, "items": [], "total": 0},
            "organizations": {"available": False, "items": [], "total": 0},
            # TD-40: the other sections still show.
            "approvals": {"available": True, "items": [], "total": 0},
            "tasks": {"available": True, "items": [], "total": 0},
            "reviews": {"available": True, "items": [], "total": 0},
        },
    )


# --- The first-admin picker (DL-152) -------------------------------------------------------------


async def test_first_admin_candidates_are_the_orgs_active_members_and_the_staff(
    client: AsyncClient, t: Tenancy
) -> None:
    await signed_in(client, await org_member(t, OrgRole.ADMIN, name="Ada Admin"))
    await org_member(t, name="Bob Baker")
    await org_member(t, name="Eve Gone", is_active=False)
    dan = await UserFactory.create_async(name="Dan Diaz")
    await WorkspaceMembershipFactory.create_async(
        workspace=t.workspace, user=dan, role=WorkspaceRole.MEMBER
    )
    elsewhere = await OrganizationFactory.create_async(workspace=t.workspace)
    olly = await UserFactory.create_async(name="Olly Other")
    await MembershipFactory.create_async(organization=elsewhere, user=olly, role=OrgRole.MEMBER)

    response = await client.get(f"/api/orgs/{t.org.id}/first-admin-candidates")

    assert response.status_code == 200
    assert [c["name"] for c in response.json()["items"]] == ["Ada Admin", "Bob Baker", "Dan Diaz"]
    assert response.json()["total"] == 3


async def test_first_admin_candidates_search_names(client: AsyncClient, t: Tenancy) -> None:
    await signed_in(client, await org_member(t, OrgRole.ADMIN, name="Ada Admin"))
    await org_member(t, name="Bob Baker")

    response = await client.get(f"/api/orgs/{t.org.id}/first-admin-candidates?q=bob")

    assert [c["name"] for c in response.json()["items"]] == ["Bob Baker"]


@pytest.mark.security
async def test_an_org_member_cant_list_first_admin_candidates(
    client: AsyncClient, t: Tenancy
) -> None:
    """Naming a first admin is for org owners and admins (DL-77): a member sees the org, so 403."""
    await signed_in(client, await org_member(t, OrgRole.MEMBER))

    response = await client.get(f"/api/orgs/{t.org.id}/first-admin-candidates")

    assert (response.status_code, response.json()["code"]) == (403, "forbidden")


@pytest.mark.security
async def test_first_admin_candidates_are_404_outside_the_org(
    client: AsyncClient, t: Tenancy
) -> None:
    elsewhere = await OrganizationFactory.create_async(workspace=t.workspace)
    outsider = await UserFactory.create_async()
    await MembershipFactory.create_async(organization=elsewhere, user=outsider, role=OrgRole.ADMIN)
    await signed_in(client, outsider)

    response = await client.get(f"/api/orgs/{t.org.id}/first-admin-candidates")

    assert (response.status_code, response.json()["code"]) == (404, "not_found")
    assert "Bolt Foods" not in response.text


# --- Favorite projects on My work (DL-302, DL-306) ----------------------------------------------


async def star(user: User, project: Project) -> None:
    await ProjectFavoriteFactory.create_async(user_id=user.id, project_id=project.id)


async def test_favorites_are_the_users_starred_projects_they_can_open_by_name(
    client: AsyncClient, t: Tenancy
) -> None:
    """DL-302: starred, still visible, and not archived; another user's stars and a project the
    user can no longer open are left out."""
    pia = await signed_in(client, await UserFactory.create_async())
    zed = await ProjectFactory.create_async(organization=t.org, key="ZED", name="Zed")
    abe = await ProjectFactory.create_async(organization=t.org, key="ABE", name="Abe")
    plain = await ProjectFactory.create_async(organization=t.org, key="PLN", name="Plain")
    archived = await ProjectFactory.create_async(
        organization=t.org, key="ARC", name="Archived", archived_at=datetime.now(UTC)
    )
    gone = await ProjectFactory.create_async(organization=t.org, key="GNE", name="Gone")
    for project in (zed, abe, plain, archived):
        await ProjectMembershipFactory.create_async(project=project, user=pia)
    for project in (zed, abe, archived, gone):
        await star(pia, project)
    await star(await UserFactory.create_async(), plain)

    work = (await client.get("/api/me/work")).json()["sections"]

    favorites = work["favorites"]
    assert (favorites["available"], favorites["total"]) == (True, 2)
    assert [p["key"] for p in favorites["items"]] == ["ABE", "ZED"]


async def test_my_work_shows_every_favorite_with_no_cap(client: AsyncClient, t: Tenancy) -> None:
    """DL-369: favorites aren't cut at 10 as approvals are. Bug: the section still limited."""
    pia = await signed_in(client, await UserFactory.create_async())
    for n in range(12):
        project = await ProjectFactory.create_async(
            organization=t.org, key=f"P{n:02d}", name=f"Project {n:02d}"
        )
        await ProjectMembershipFactory.create_async(project=project, user=pia)
        await star(pia, project)

    favorites = (await client.get("/api/me/work")).json()["sections"]["favorites"]

    assert favorites["total"] == 12
    assert [p["key"] for p in favorites["items"]] == [f"P{n:02d}" for n in range(12)]


async def test_the_org_list_with_favorite_holds_only_the_callers_favorites(
    client: AsyncClient, t: Tenancy
) -> None:
    """S4-C13 (R13.2): the project selector's Favorites. Another user's star, an archived
    favorite, another org's, and one the user can no longer open are left out."""
    pia = await signed_in(client, await UserFactory.create_async())
    other = await OrganizationFactory.create_async(workspace=t.workspace)
    starred = await ProjectFactory.create_async(organization=t.org, key="STR")
    theirs = await ProjectFactory.create_async(organization=t.org, key="THR")
    archived = await ProjectFactory.create_async(
        organization=t.org, key="ARC", archived_at=datetime.now(UTC)
    )
    elsewhere = await ProjectFactory.create_async(organization=other, key="ELS")
    gone = await ProjectFactory.create_async(organization=t.org, key="GNE")
    for project in (starred, theirs, archived, elsewhere):
        await ProjectMembershipFactory.create_async(project=project, user=pia)
    for project in (starred, archived, elsewhere, gone):
        await star(pia, project)
    await star(await UserFactory.create_async(), theirs)

    favorites = await client.get(f"/api/orgs/{t.org.id}/projects", params={"favorite": "true"})
    every = await client.get(
        f"/api/orgs/{t.org.id}/projects", params={"favorite": "false", "sort": "key"}
    )

    assert ([p["key"] for p in favorites.json()["items"]], favorites.json()["total"]) == (
        ["STR"],
        1,
    )
    assert [p["key"] for p in every.json()["items"]] == ["STR", "THR"]


async def test_the_org_list_says_which_projects_the_caller_starred_and_may_star(
    client: AsyncClient, t: Tenancy
) -> None:
    """S4-C15 (TD-154): each row's `is_favorite` is the caller's own star, a completed project's
    too, and `allowed_actions` carries `project.favorite` where the star may change, never on an
    archived one."""
    pia = await signed_in(client, await UserFactory.create_async())
    done = await ProjectFactory.create_async(
        organization=t.org, key="DON", status=ProjectStatus.COMPLETED
    )
    plain = await ProjectFactory.create_async(organization=t.org, key="PLN")
    archived = await ProjectFactory.create_async(
        organization=t.org, key="ARC", archived_at=datetime.now(UTC)
    )
    for project in (done, plain, archived):
        await ProjectMembershipFactory.create_async(project=project, user=pia)
    await star(pia, done)
    await star(await UserFactory.create_async(), plain)

    response = await client.get(
        f"/api/orgs/{t.org.id}/projects", params={"sort": "key", "include_archived": "true"}
    )

    rows = {p["key"]: p for p in response.json()["items"]}
    assert {key: p["is_favorite"] for key, p in rows.items()} == {
        "ARC": False,
        "DON": True,
        "PLN": False,
    }
    # An archived project's star is denied (a management action), so it isn't offered.
    assert "project.favorite" not in rows["ARC"]["allowed_actions"]
    assert "project.favorite" in rows["DON"]["allowed_actions"]
    assert "project.favorite" in rows["PLN"]["allowed_actions"]


async def test_the_org_lists_favorites_can_be_searched(client: AsyncClient, t: Tenancy) -> None:
    pia = await signed_in(client, await UserFactory.create_async())
    for key, name in (("INV", "Invoicing"), ("INP", "Intake"), ("PAY", "Invoice payments")):
        project = await ProjectFactory.create_async(organization=t.org, key=key, name=name)
        await ProjectMembershipFactory.create_async(project=project, user=pia)
        if key != "PAY":
            await star(pia, project)

    response = await client.get(
        f"/api/orgs/{t.org.id}/projects", params={"favorite": "true", "q": "invoic"}
    )

    assert [p["key"] for p in response.json()["items"]] == ["INV"]


async def test_the_favorites_endpoint_is_gone(client: AsyncClient) -> None:
    """DL-371: favorites are shown in full, so their paging endpoint was removed."""
    await signed_in(client, await UserFactory.create_async())

    response = await client.get("/api/me/work/favorites")

    assert (response.status_code, response.json()["code"]) == (404, "not_found")


async def test_my_work_rows_say_whether_each_is_a_favorite_and_carry_their_actions(
    client: AsyncClient, t: Tenancy
) -> None:
    """DL-302, DL-306: `is_favorite` from the user's own stars; `allowed_actions` as the
    project's read would have them, `project.favorite` included for a viewer."""
    pia = await signed_in(client, await UserFactory.create_async())
    starred = await ProjectFactory.create_async(organization=t.org, key="STR", name="Starred")
    other = await ProjectFactory.create_async(organization=t.org, key="OTH", name="Other")
    for project in (starred, other):
        await ProjectMembershipFactory.create_async(
            project=project, user=pia, role=ProjectRole.VIEWER
        )
    await star(pia, starred)
    # Someone else's star is theirs: `is_favorite` is the caller's own (DL-304).
    await star(await UserFactory.create_async(), other)

    items = sorted(org_projects((await client.get("/api/me/work")).json()), key=lambda p: p["key"])
    read = (await client.get("/api/projects/OTH")).json()

    assert [(p["key"], p["is_favorite"]) for p in items] == [("OTH", False), ("STR", True)]
    assert "project.favorite" in items[0]["allowed_actions"]
    assert items[0]["allowed_actions"] == read["allowed_actions"]
