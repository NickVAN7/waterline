"""A list endpoint runs as many queries for 20 rows as for 2 (S4-C10, H6): one query per row
makes a list slow only once it has grown. Every list route in the API's schema has a case here.

Each row gets its own people, projects, and linked items: rows that shared one would hide a query
per row, since the session loads each row of a table once."""

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine

from app.enums import (
    ActivityAction,
    ActivityEntityType,
    ActivityField,
    ApprovalEntityType,
    ApprovalRequestStatus,
    OrgRole,
    ProjectRole,
    TaskStatus,
    WorkspaceRole,
)
from app.models.org import Organization
from app.models.project import Project
from app.models.requirement import Requirement, RequirementRevision
from app.models.task import Task
from app.models.user import User
from tests.factories.approval import ApprovalFactory, ApprovalRequestFactory
from tests.factories.audit import ActivityLogFactory
from tests.factories.auth import UserSessionFactory
from tests.factories.org import MembershipFactory, OrganizationFactory
from tests.factories.phase import PhaseFactory
from tests.factories.project import (
    ProjectFactory,
    ProjectFavoriteFactory,
    ProjectMembershipFactory,
)
from tests.factories.requirement import RequirementFactory, RequirementRevisionFactory
from tests.factories.saved_filter import SavedFilterFactory
from tests.factories.task import SubtaskFactory, TaskFactory
from tests.factories.user import UserFactory
from tests.factories.workspace import WorkspaceMembershipFactory
from tests.factories.workstream import WorkstreamFactory
from tests.support.authz import Tenancy, sign_in_as, tenancy
from tests.support.queries import count_queries

pytestmark = [pytest.mark.anyio, pytest.mark.usefixtures("session")]

OPENAPI = Path(__file__).parents[2] / "openapi.json"
DELETED_AT = datetime(2026, 11, 1, tzinfo=UTC)


@dataclass
class World:
    """PMT with requirement 7 and task 7, and the caller: a workspace owner and an explicit
    admin of PMT, by role rather than as a system admin, who could skip a per-row access query."""

    t: Tenancy
    me: User
    requirement: Requirement
    task: Task


@pytest.fixture
async def world(client: AsyncClient) -> World:
    t = await tenancy()
    me = await UserFactory.create_async()
    await WorkspaceMembershipFactory.create_async(
        workspace=t.workspace, user=me, role=WorkspaceRole.OWNER
    )
    await ProjectMembershipFactory.create_async(project=t.project, user=me, role=ProjectRole.ADMIN)
    await sign_in_as(client, me)
    requirement = await RequirementFactory.create_async(project=t.project, number=7)
    task = await TaskFactory.create_async(project=t.project, number=7)
    return World(t, me, requirement, task)


# --- One more row, the `n`th, for a list ----------------------------------------------------------


async def member(project: Project) -> User:
    user = await UserFactory.create_async()
    await ProjectMembershipFactory.create_async(project=project, user=user, role=ProjectRole.MEMBER)
    return user


async def new_project(w: World, n: int, org: Organization | None = None) -> Project:
    """In its own new org unless given one, with its own lead."""
    org = org or await OrganizationFactory.create_async(workspace=w.t.workspace, slug=f"org-{n}")
    project = await ProjectFactory.create_async(organization=org, key=f"QX{n:03}")
    project.lead = await member(project)
    return project


async def new_task(project: Project, n: int, **values: Any) -> Task:
    """With its own people, requirement, phase, workstream, and subtask."""
    links = {
        "requirement_id": (await new_requirement(project, 1000 + n)).id,
        "phase_id": (await PhaseFactory.create_async(project=project)).id,
        "workstream_id": (await WorkstreamFactory.create_async(project=project)).id,
        "assignee_id": (await member(project)).id,
        "reviewer_id": (await member(project)).id,
    }
    task = await TaskFactory.create_async(
        project=project, number=100 + n, rank=f"a{n:03}", **(links | values)
    )
    await SubtaskFactory.create_async(task=task)
    return task


async def new_requirement(project: Project, n: int, **values: Any) -> Requirement:
    """With its own reporter (the factory's), workstream, and revision."""
    workstream = await WorkstreamFactory.create_async(project=project)
    requirement = await RequirementFactory.create_async(
        project=project, number=100 + n, rank=f"a{n:03}", workstream_id=workstream.id, **values
    )
    await RequirementRevisionFactory.create_async(requirement=requirement)
    return requirement


async def new_request(
    project: Project,
    requirement: Requirement,
    revision: RequirementRevision,
    approver: User,
    **values: Any,
) -> None:
    request = await ApprovalRequestFactory.create_async(
        project=project,
        entity_type=ApprovalEntityType.REQUIREMENT,
        entity_id=requirement.id,
        requirement_revision_id=revision.id,
        requester=await member(project),
        **values,
    )
    await ApprovalFactory.create_async(approval_request=request, approver=approver)


async def new_entries(entity_type: ActivityEntityType, entity_id: Any, project: Project) -> None:
    """An entry per kind of name a feed resolves, each naming its own two items."""
    for field, model in (
        (ActivityField.REPORTER_ID, UserFactory),
        (ActivityField.PARENT_REQUIREMENT_ID, RequirementFactory),
        (ActivityField.PHASE_ID, PhaseFactory),
        (ActivityField.WORKSTREAM_ID, WorkstreamFactory),
    ):
        given = {} if model is UserFactory else {"project": project}
        old, new = [await model.create_async(**given) for _ in range(2)]
        await ActivityLogFactory.create_async(
            project=project,
            entity_type=entity_type,
            entity_id=entity_id,
            action=ActivityAction.UPDATED,
            field_changed=field,
            old_value=str(old.id),
            new_value=str(new.id),
            changed_by=(await UserFactory.create_async()).id,
        )


async def add_session(w: World, n: int) -> None:
    await UserSessionFactory.create_async(user=w.me)


async def add_staff(w: World, n: int) -> None:
    await WorkspaceMembershipFactory.create_async(workspace=w.t.workspace)


async def add_org(w: World, n: int) -> None:
    await new_project(w, n)


async def add_org_member(w: World, n: int) -> None:
    await MembershipFactory.create_async(organization=w.t.org, role=OrgRole.MEMBER)


async def add_org_project(w: World, n: int) -> None:
    await new_project(w, n, w.t.org)


async def add_project_member(w: World, n: int) -> None:
    await member(w.t.project)


async def add_approval(w: World, n: int) -> None:
    project = await new_project(w, n)
    requirement = await new_requirement(project, n)
    revision = await RequirementRevisionFactory.create_async(
        requirement=requirement, revision_number=2
    )
    await new_request(project, requirement, revision, w.me)


async def add_assigned_task(w: World, n: int) -> None:
    await new_task(await new_project(w, n), n, assignee_id=w.me.id)


async def add_review(w: World, n: int) -> None:
    project = await new_project(w, n)
    await new_task(project, n, reviewer_id=w.me.id, status=TaskStatus.IN_REVIEW)


async def add_my_work(w: World, n: int) -> None:
    """A row in every section."""
    await add_approval(w, 3 * n)
    await add_assigned_task(w, 3 * n + 1)
    await add_review(w, 3 * n + 2)
    starred = await new_project(w, 900 + n)
    await ProjectFavoriteFactory.create_async(user_id=w.me.id, project_id=starred.id)


async def add_requirement_entries(w: World, n: int) -> None:
    await new_entries(ActivityEntityType.REQUIREMENT, w.requirement.id, w.t.project)


async def add_task_entries(w: World, n: int) -> None:
    await new_entries(ActivityEntityType.TASK, w.task.id, w.t.project)


async def add_project_entries(w: World, n: int) -> None:
    requirement = await new_requirement(w.t.project, n)
    await new_entries(ActivityEntityType.REQUIREMENT, requirement.id, w.t.project)


async def add_requirement(w: World, n: int) -> None:
    """With a child, an open task, and a pending approval request."""
    requirement = await new_requirement(w.t.project, n)
    await new_requirement(w.t.project, 500 + n, parent_requirement_id=requirement.id)
    await new_task(w.t.project, n, requirement_id=requirement.id)
    revision = await RequirementRevisionFactory.create_async(
        requirement=requirement, revision_number=2
    )
    await new_request(w.t.project, requirement, revision, await member(w.t.project))


async def add_deleted_items(w: World, n: int) -> None:
    await new_requirement(w.t.project, n, deleted_at=DELETED_AT)
    await new_task(w.t.project, n, deleted_at=DELETED_AT)


async def add_revision(w: World, n: int) -> None:
    await RequirementRevisionFactory.create_async(
        requirement=w.requirement, revision_number=100 + n
    )


async def add_closed_request(w: World, n: int) -> None:
    revision = await RequirementRevisionFactory.create_async(
        requirement=w.requirement, revision_number=100 + n
    )
    approver = await member(w.t.project)
    # Only one request may be pending per requirement.
    cancelled = ApprovalRequestStatus.CANCELLED
    await new_request(w.t.project, w.requirement, revision, approver, status=cancelled)


async def add_task(w: World, n: int) -> None:
    await new_task(w.t.project, n)


async def add_linked_task(w: World, n: int) -> None:
    await new_task(w.t.project, n, requirement_id=w.requirement.id)


async def add_workstream(w: World, n: int) -> None:
    lead = await member(w.t.project)
    stream = await WorkstreamFactory.create_async(
        project=w.t.project, rank=f"b{n:03}", lead_id=lead.id
    )
    await new_task(w.t.project, n, workstream_id=stream.id)


async def add_subtask(w: World, n: int) -> None:
    await SubtaskFactory.create_async(task=w.task, number=n + 1, rank=f"a{n:03}")


async def add_saved_filter(w: World, n: int) -> None:
    await SavedFilterFactory.create_async(user=w.me, project=await new_project(w, n))


LISTS: dict[str, Callable[[World, int], Awaitable[None]]] = {
    "/api/me/saved-filters": add_saved_filter,
    "/api/me/sessions": add_session,
    "/api/me/work": add_my_work,
    "/api/me/work/approvals": add_approval,
    "/api/me/work/reviews": add_review,
    "/api/me/work/tasks": add_assigned_task,
    "/api/orgs/{org_id}/first-admin-candidates": add_org_member,
    "/api/orgs/{org_id}/member-projects": add_org_project,
    "/api/orgs/{org_id}/members": add_org_member,
    "/api/orgs/{org_id}/projects": add_org_project,
    "/api/projects/{key}/activity": add_project_entries,
    "/api/projects/{key}/approver-candidates": add_project_member,
    "/api/projects/{key}/member-candidates": add_org_member,
    "/api/projects/{key}/members": add_project_member,
    "/api/projects/{key}/phases": add_task,  # each in its own phase
    "/api/projects/{key}/requirements": add_requirement,
    "/api/projects/{key}/requirements/{number}/activity": add_requirement_entries,
    "/api/projects/{key}/requirements/{number}/approval-requests": add_closed_request,
    "/api/projects/{key}/requirements/{number}/revisions": add_revision,
    "/api/projects/{key}/requirements/{number}/tasks": add_linked_task,
    "/api/projects/{key}/task-person-candidates": add_project_member,
    "/api/projects/{key}/tasks": add_task,
    "/api/projects/{key}/tasks/{number}/activity": add_task_entries,
    "/api/projects/{key}/tasks/{number}/subtasks": add_subtask,
    "/api/projects/{key}/trash": add_deleted_items,
    "/api/projects/{key}/workstreams": add_workstream,
    "/api/workspaces/{workspace_id}/orgs": add_org,
    "/api/workspaces/{workspace_id}/staff": add_staff,
    "/api/workspaces/{workspace_id}/users": add_org_member,
}


def rows(body: dict[str, Any]) -> int:
    """The response's rows: a list's `items`, or My work's across its sections."""
    return len(body["items"]) if "items" in body else sum(map(rows, body["sections"].values()))


@pytest.mark.parametrize("route", LISTS)
async def test_a_list_runs_the_same_queries_for_2_rows_and_for_20(
    client: AsyncClient, engine: AsyncEngine, world: World, route: str
) -> None:
    """Bug: a query per row (a lazy load, or a lookup inside the loop that builds the items)."""
    url = route.format(
        key="PMT", number=7, org_id=world.t.org.id, workspace_id=world.t.workspace.id
    )
    add = LISTS[route]

    async def listed() -> tuple[int, list[str]]:
        with count_queries(engine) as queries:
            response = await client.get(url)
        assert response.status_code == 200
        return rows(response.json()), queries

    for n in range(2):
        await add(world, n)
    few, before = await listed()
    for n in range(2, 20):
        await add(world, n)
    many, after = await listed()

    assert many > few >= 2
    assert len(after) == len(before), "\n\n".join(after)


async def test_every_list_endpoint_has_a_case() -> None:
    """Found in the API's schema by its response. Bug: a new list added without a case here."""
    api: dict[str, Any] = json.loads(OPENAPI.read_text())
    listed = {
        path
        for path, methods in api["paths"].items()
        for content in [methods.get("get", {"responses": {}})["responses"].get("200", {})]
        for ref in [content.get("content", {}).get("application/json", {}).get("schema", {})]
        if "$ref" in ref
        and {"items", "sections"}
        & api["components"]["schemas"][ref["$ref"].rpartition("/")[2]]["properties"].keys()
    }

    assert listed == set(LISTS)
