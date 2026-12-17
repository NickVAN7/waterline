"""Generated request bodies never crash the API (S4-C10, H6): for every route with a JSON body,
found in the API's schema, bodies that fit its schema and bodies that don't, sent by someone
allowed to call it. Any 4xx is an answer; a 5xx is a bug.

Run by `wl backend fuzz`, in `wl check --full` and CI, and left out of every other run."""

import json
import uuid
from collections.abc import AsyncGenerator, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession

from app.enums import ApprovalDecision, ApprovalEntityType, ProjectRole, WorkspaceRole
from app.models.project import Project
from app.models.requirement import Requirement, RequirementRevision
from app.models.user import User
from tests.factories.approval import ApprovalFactory, ApprovalRequestFactory
from tests.factories.org import MembershipFactory, OrganizationFactory
from tests.factories.phase import PhaseFactory
from tests.factories.project import ProjectFactory, ProjectMembershipFactory
from tests.factories.requirement import RequirementFactory, RequirementRevisionFactory
from tests.factories.saved_filter import SavedFilterFactory
from tests.factories.task import SubtaskFactory, TaskFactory
from tests.factories.user import FACTORY_PASSWORD, UserFactory
from tests.factories.workspace import WorkspaceFactory, WorkspaceMembershipFactory
from tests.factories.workstream import WorkstreamFactory
from tests.support.authz import sign_in_as

pytestmark = [pytest.mark.anyio, pytest.mark.fuzz]

API: dict[str, Any] = json.loads((Path(__file__).parents[3] / "openapi.json").read_text())

# Left out: signing in or changing the password ends the test's own session.
SKIPPED = ("/api/auth/",)
# Sent by a workspace owner, the rest by a project admin.
OWNERS = ("/api/workspaces/", "/api/orgs/", "/api/users/")
ROUTES = [
    (method.upper(), path)
    for path, methods in API["paths"].items()
    for method, operation in methods.items()
    if "requestBody" in operation and not path.startswith(SKIPPED)
]


# --- The world the requests are sent to -----------------------------------------------------------


def fixed_id(name: str) -> uuid.UUID:
    """The same ID in every run: the bodies are generated before the world exists."""
    return uuid.uuid5(uuid.NAMESPACE_URL, name)


def ids(*names: str) -> list[str]:
    return [str(fixed_id(name)) for name in names]


PEOPLE = ids("member", "owner", "admin", "colleague", "outsider")
REQUIREMENTS = ids("requirement 7", "requirement 8")
PHASES = ids("phase 1", "phase 2")
WORKSTREAMS = ids("workstream 1", "workstream 2")
SIBLINGS = [
    *REQUIREMENTS,
    *PHASES,
    *WORKSTREAMS,
    *ids("task 7", "task 8", "subtask 1", "subtask 2"),
]
# What a route's path parameters name; a parameter missing here is a `KeyError`: add it.
PATH = {
    "workspace_id": fixed_id("workspace"),
    "org_id": fixed_id("org"),
    "key": "PMT",
    "number": 7,
    "n": 1,
    "user_id": fixed_id("member"),
    "phase_id": fixed_id("phase 1"),
    "workstream_id": fixed_id("workstream 1"),
    "request_id": fixed_id("request"),
    "filter_id": fixed_id("filter"),
}
# Values that exist in the world, or that its checks accept, by field name.
KNOWN: dict[str, list[Any]] = {
    "version": [2, 1],  # task 7's and requirement 7's is 2: `world` changes each once
    "project_id": ids("project"),
    "parent_id": REQUIREMENTS,
    "requirement_id": REQUIREMENTS,
    "phase_id": PHASES,
    "workstream_id": WORKSTREAMS,
    "after_id": SIBLINGS,
    "before_id": SIBLINGS,
    "approver_ids": PEOPLE,
    "confirmed_member_ids": PEOPLE,
    **dict.fromkeys(("assignee_id", "reviewer_id", "reporter_id", "lead_id", "user_id"), PEOPLE),
    **dict.fromkeys(("owner_id", "new_owner_id", "first_admin_id"), PEOPLE),
    "key": ["NEW"],
    "slug": ["new-slug"],
    "email": ["new.person@example.com", "colleague@example.com", "outsider@example.com"],
    "username": ["new-person", "outsider"],
    "password": [FACTORY_PASSWORD],
}

# What a route needs besides its schema's required fields, for a plain body.
NEEDED: dict[tuple[str, str], dict[str, Any]] = {
    ("POST", "/api/workspaces/{workspace_id}/orgs"): {"owner_id": PEOPLE[0]},
    ("POST", "/api/workspaces/{workspace_id}/staff"): {"email": "colleague@example.com"},
    ("POST", "/api/orgs/{org_id}/members"): {"email": "outsider@example.com"},
    ("POST", "/api/projects/{key}/members"): {"email": "colleague@example.com"},
    ("POST", "/api/projects/{key}/requirements/{number}/move"): {"parent_id": None},
}


@pytest.fixture
async def world(session: AsyncSession) -> dict[str, User]:
    """Project PMT with two of each item; returns who sends the requests, by role."""
    workspace = await WorkspaceFactory.create_async(id=fixed_id("workspace"))
    org = await OrganizationFactory.create_async(id=fixed_id("org"), workspace=workspace)
    project = await ProjectFactory.create_async(id=fixed_id("project"), key="PMT", organization=org)
    owner = await UserFactory.create_async(id=fixed_id("owner"))
    await WorkspaceMembershipFactory.create_async(
        workspace=workspace, user=owner, role=WorkspaceRole.OWNER
    )
    admin = await UserFactory.create_async(id=fixed_id("admin"))
    member = await UserFactory.create_async(id=fixed_id("member"))
    await UserFactory.create_async(
        id=fixed_id("outsider"), email="outsider@example.com", username="outsider"
    )
    await ProjectMembershipFactory.create_async(project=project, user=admin, role=ProjectRole.ADMIN)
    await ProjectMembershipFactory.create_async(
        project=project, user=member, role=ProjectRole.MEMBER
    )
    await WorkspaceMembershipFactory.create_async(workspace=workspace, user=member)
    await MembershipFactory.create_async(organization=org, user=member)
    # In the org but not the project or the staff, so still to be added to either.
    colleague = await UserFactory.create_async(
        id=fixed_id("colleague"), email="colleague@example.com", username="colleague"
    )
    await MembershipFactory.create_async(organization=org, user=colleague)
    for n in (1, 2):
        await PhaseFactory.create_async(id=fixed_id(f"phase {n}"), project=project, rank=f"a{n}")
        await WorkstreamFactory.create_async(
            id=fixed_id(f"workstream {n}"), project=project, rank=f"a{n}"
        )
    task, _ = [
        await TaskFactory.create_async(
            id=fixed_id(f"task {n}"), project=project, number=n, rank=f"a{n}"
        )
        for n in (7, 8)
    ]
    task.next_subtask_number = 3
    for n in (1, 2):
        await SubtaskFactory.create_async(
            id=fixed_id(f"subtask {n}"), task=task, number=n, rank=f"a{n}"
        )
    _, (requirement, revision) = [await requirement_at_revision_1(project, n) for n in (7, 8)]
    await session.flush()
    # On requirement 8, so requesting an approval on 7 isn't refused for a pending one.
    request = await ApprovalRequestFactory.create_async(
        id=fixed_id("request"),
        project=project,
        entity_type=ApprovalEntityType.REQUIREMENT,
        entity_id=requirement.id,
        requirement_revision_id=revision.id,
        requester=member,
    )
    await ApprovalFactory.create_async(
        approval_request=request, approver=admin, decision=ApprovalDecision.PENDING
    )
    await SavedFilterFactory.create_async(id=fixed_id("filter"), user=admin, project=project)
    return {"owner": owner, "admin": admin}


async def requirement_at_revision_1(
    project: Project, number: int
) -> tuple[Requirement, RequirementRevision]:
    requirement = await RequirementFactory.create_async(
        id=fixed_id(f"requirement {number}"), project=project, number=number, rank=f"a{number}"
    )
    revision = await RequirementRevisionFactory.create_async(requirement=requirement)
    requirement.current_revision_id = revision.id
    return requirement, revision


# --- Bodies from a route's schema -----------------------------------------------------------------

# Every character, lone surrogates and NUL included: both are valid in JSON, not in the database.
# Named too: few of the random texts hold either.
TEXT = st.sampled_from(["\x00", "\ud800"]) | st.text(st.characters())
JUNK = st.none() | st.integers() | st.floats() | TEXT | st.lists(st.integers(), max_size=2)


def resolved(schema: dict[str, Any]) -> dict[str, Any]:
    if "$ref" in schema:
        return API["components"]["schemas"][schema["$ref"].rpartition("/")[2]]
    return schema


def values(
    schema: dict[str, Any], name: str = "", *, plain: bool = False
) -> st.SearchStrategy[Any]:
    """Values that fit a JSON schema; for a field named in `KNOWN`, often one of those. `plain`:
    only those, and ordinary text, so that bodies are also accepted and saved."""
    schema = resolved(schema)
    if plain and name in KNOWN and schema.get("type") != "array" and "anyOf" not in schema:
        return st.none() if schema.get("type") == "null" else st.sampled_from(KNOWN[name])
    if "anyOf" in schema:
        return st.one_of([values(option, name, plain=plain) for option in schema["anyOf"]])
    if "enum" in schema:
        return st.sampled_from(schema["enum"])
    match schema["type"], schema.get("format"):
        case "object", _:
            fields = {n: values(s, n, plain=plain) for n, s in schema["properties"].items()}
            required = {n: fields.pop(n) for n in schema.get("required", [])}
            return st.fixed_dictionaries(required, optional=fields)
        case "array", _:
            return st.lists(values(schema["items"], name, plain=plain), max_size=3)
        case "null", _:
            return st.none()
        case "boolean", _:
            return st.booleans()
        case "string", "uuid":
            found = st.uuids().map(str)
        case "string", "date":
            found = st.dates().map(str)
        case "string", _:
            found = st.just("Plain text") if plain else TEXT
        case "integer", _:
            found = st.integers()
        case "number", _:
            found = st.integers() | st.floats()
        case other:
            raise NotImplementedError(f"no strategy for the JSON schema type {other}")
    return st.sampled_from(KNOWN[name]) | found if name in KNOWN else found


def request_schema(method: str, path: str) -> dict[str, Any]:
    body = API["paths"][path][method.lower()]["requestBody"]["content"]["application/json"]
    return resolved(body["schema"])


def bodies(method: str, path: str) -> st.SearchStrategy[Any]:
    """Plain bodies, fitting ones, the route's own fields with any value, and unknown fields."""
    schema = request_schema(method, path)
    return (
        values(schema, plain=True)
        | values(schema)
        | st.fixed_dictionaries({}, optional=dict.fromkeys(schema["properties"], JUNK))
        | st.dictionaries(TEXT, st.none() | st.integers() | TEXT)
    )


# --- The tests ------------------------------------------------------------------------------------


@asynccontextmanager
async def rolled_back(connection: AsyncConnection) -> AsyncGenerator[None]:
    """A savepoint around one example, so each one meets the same world (its `version`s stay
    current) and a failure shrinks and repeats."""
    savepoint = await connection.begin_nested()
    try:
        yield
    finally:
        await savepoint.rollback()


async def send(
    client: AsyncClient, world: dict[str, User], method: str, path: str, body: Any
) -> int:
    await sign_in_as(client, world["owner" if path.startswith(OWNERS) else "admin"])
    # Escaped by `json.dumps`, so a lone surrogate reaches the app (httpx's own `json=` can't send
    # one), and NaN and Infinity go as Python writes them.
    response = await client.request(
        method,
        path.format(**PATH),
        content=json.dumps(body),
        headers={"Content-Type": "application/json"},
    )
    return response.status_code


def plain_value(schema: dict[str, Any], name: str) -> Any:
    """One fixed value: a list of one or none, the first known or allowed value, null, or text."""
    schema = resolved(schema)
    if schema.get("type") == "array":
        return KNOWN.get(name, [])[:1]
    if name in KNOWN:
        return KNOWN[name][0]
    return None if "anyOf" in schema else schema.get("enum", ["Plain text"])[0]


def plain_body(method: str, path: str) -> dict[str, Any]:
    """The route's required fields, and what it needs besides (`NEEDED`)."""
    schema = request_schema(method, path)
    fields = {n: plain_value(schema["properties"][n], n) for n in schema.get("required", [])}
    return fields | NEEDED.get((method, path), {})


@pytest.mark.parametrize(("method", "path"), ROUTES)
async def test_the_route_accepts_a_plain_body(
    client: AsyncClient, world: dict[str, User], method: str, path: str
) -> None:
    """Bug: the world, the sender or `KNOWN` out of step with a route, so every generated body is
    refused and a crash after the route's checks goes unseen."""
    status = await send(client, world, method, path, plain_body(method, path))

    assert status in {200, 201, 204}


def crash_test(method: str, path: str) -> Callable[..., Any]:
    """One route's test: `@given` needs the route's own bodies, which `parametrize` can't pass it
    (and drawing them inside an async test stops anyio's runner)."""

    @settings(
        max_examples=50, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture]
    )
    @given(body=bodies(method, path))
    async def test(
        client: AsyncClient, connection: AsyncConnection, world: dict[str, User], body: Any
    ) -> None:
        """Bug: a value the schema allows and the code or the database can't take (a NUL
        character, an integer past the column's range), answered with a 500 and not a 422."""
        async with rolled_back(connection):
            status = await send(client, world, method, path, body)

        assert status < 500, f"{method} {path} answered {status} to {json.dumps(body)}"

    return test


for _method, _path in ROUTES:
    globals()[f"test_no_body_crashes_the_route[{_method} {_path}]"] = crash_test(_method, _path)
