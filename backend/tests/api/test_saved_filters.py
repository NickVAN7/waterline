"""Saved filters: the caller's own only, per list per project, a name unique on its list, the
query kept as sent (checked when applied, not saved), and a filter of a project the user can no
longer see left out (design-doc §11, "Lists"; schema-doc `saved_filter`; build plan S3-C32)."""

import uuid
from collections.abc import Awaitable, Callable
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import ProjectRole, SavedFilterList
from app.models.project import Project
from app.models.saved_filter import SavedFilter
from app.models.user import User
from tests.factories.project import ProjectFactory, ProjectMembershipFactory
from tests.factories.saved_filter import SavedFilterFactory
from tests.factories.user import UserFactory
from tests.support.authz import Tenancy, sign_in_as, tenancy

pytestmark = [pytest.mark.anyio, pytest.mark.usefixtures("session")]

SAVED = "/api/me/saved-filters"


@pytest.fixture
async def t() -> Tenancy:
    return await tenancy()


@pytest.fixture
async def me(client: AsyncClient, t: Tenancy) -> User:
    user = await UserFactory.create_async()
    await ProjectMembershipFactory.create_async(
        project=t.project, user=user, role=ProjectRole.VIEWER
    )
    await sign_in_as(client, user)
    return user


async def other_project(key: str, *, member: User | None = None) -> Project:
    """A project in another org; `member` a viewer of it."""
    project = await ProjectFactory.create_async(key=key, name=f"Project {key}")
    if member is not None:
        await ProjectMembershipFactory.create_async(
            project=project, user=member, role=ProjectRole.VIEWER
        )
    return project


def body(t: Tenancy, **values: object) -> dict[str, Any]:
    return {
        "project_id": str(t.project.id),
        "list": "tasks",
        "name": "My open bugs",
        "query": "type=bug&assignee_id=me",
        **values,
    }


def fields(response_body: dict[str, Any]) -> list[tuple[list[object], str]]:
    return [(e["loc"], e["type"]) for e in response_body["details"]["fields"]]


async def stored(session: AsyncSession, filter_id: uuid.UUID | str) -> SavedFilter | None:
    statement = (
        select(SavedFilter)
        .where(SavedFilter.id == uuid.UUID(str(filter_id)))
        .execution_options(populate_existing=True)
    )
    return (await session.execute(statement)).scalar_one_or_none()


# --- Save -----------------------------------------------------------------------------------------


async def test_saving_stores_the_setup_as_the_callers_own(
    client: AsyncClient, session: AsyncSession, t: Tenancy, me: User
) -> None:
    response = await client.post(SAVED, json=body(t, name="  My open bugs  "))

    assert response.status_code == 201
    saved = response.json()
    assert {k: saved[k] for k in ("project_key", "project_name", "list", "name", "query")} == {
        "project_key": "PMT",
        "project_name": "Payments",
        "list": "tasks",
        "name": "My open bugs",
        "query": "type=bug&assignee_id=me",
    }
    row = await stored(session, saved["id"])
    assert row is not None
    assert (row.user_id, row.project_id, row.list) == (me.id, t.project.id, SavedFilterList.TASKS)


async def test_a_query_is_kept_as_sent_unchecked_until_applied(
    client: AsyncClient, t: Tenancy, me: User
) -> None:
    response = await client.post(SAVED, json=body(t, query="no_such_filter=1&status=nonsense"))

    assert response.status_code == 201
    assert response.json()["query"] == "no_such_filter=1&status=nonsense"


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        ({"name": "   "}, [(["body", "name"], "missing")]),
        ({"name": "n" * 101}, [(["body", "name"], "string_too_long")]),
        ({"query": "q" * 2001}, [(["body", "query"], "string_too_long")]),
        ({"list": "board"}, [(["body", "list"], "enum")]),
    ],
)
async def test_saving_refuses_a_bad_field(
    client: AsyncClient,
    t: Tenancy,
    me: User,
    values: dict[str, object],
    expected: list[tuple[list[object], str]],
) -> None:
    response = await client.post(SAVED, json=body(t, **values))

    assert response.status_code == 422
    assert fields(response.json()) == expected


async def test_the_longest_name_and_query_are_saved(
    client: AsyncClient, t: Tenancy, me: User
) -> None:
    response = await client.post(SAVED, json=body(t, name="n" * 100, query="q" * 2000))

    assert response.status_code == 201


async def test_a_name_taken_on_the_same_list_is_refused(
    client: AsyncClient, session: AsyncSession, t: Tenancy, me: User
) -> None:
    await SavedFilterFactory.create_async(user=me, project=t.project, name="My open bugs")

    response = await client.post(SAVED, json=body(t))

    assert response.status_code == 422
    assert fields(response.json()) == [(["body", "name"], "taken")]


async def test_the_same_name_is_fine_on_another_list_or_for_another_user(
    client: AsyncClient, t: Tenancy, me: User
) -> None:
    await SavedFilterFactory.create_async(user=me, project=t.project, name="My open bugs")
    await SavedFilterFactory.create_async(
        project=t.project, name="My open bugs", list=SavedFilterList.REQUIREMENTS
    )

    response = await client.post(SAVED, json=body(t, list="requirements"))

    assert response.status_code == 201


async def _hidden_project() -> uuid.UUID:
    return (await other_project("HID")).id


async def _missing_project() -> uuid.UUID:
    return uuid.uuid4()


@pytest.mark.security
@pytest.mark.parametrize(
    "project_of", [_hidden_project, _missing_project], ids=["in another org", "missing"]
)
async def test_saving_on_a_project_the_caller_cant_see_is_refused_as_not_found(
    client: AsyncClient,
    session: AsyncSession,
    t: Tenancy,
    me: User,
    project_of: Callable[[], Awaitable[uuid.UUID]],
) -> None:
    project_id = await project_of()

    response = await client.post(SAVED, json=body(t, project_id=str(project_id)))

    assert response.status_code == 422
    assert fields(response.json()) == [(["body", "project_id"], "not_found")]
    stored = await session.scalar(
        select(SavedFilter.id).where(SavedFilter.project_id == project_id)
    )
    assert stored is None


@pytest.mark.security
@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", SAVED),
        ("POST", SAVED),
        ("PATCH", f"{SAVED}/{uuid.UUID(int=1)}"),
        ("DELETE", f"{SAVED}/{uuid.UUID(int=1)}"),
    ],
)
async def test_every_route_needs_a_signed_in_user(
    client: AsyncClient, t: Tenancy, method: str, path: str
) -> None:
    response = await client.request(method, path, json=body(t))

    assert response.status_code == 401


# --- List -----------------------------------------------------------------------------------------


async def test_the_list_has_only_the_callers_own_by_project_list_and_name(
    client: AsyncClient, t: Tenancy, me: User
) -> None:
    alpha = await other_project("ALP", member=me)
    await SavedFilterFactory.create_async(user=me, project=t.project, name="Zed")
    await SavedFilterFactory.create_async(user=me, project=t.project, name="Ann")
    await SavedFilterFactory.create_async(
        user=me, project=t.project, name="Req", list=SavedFilterList.REQUIREMENTS
    )
    await SavedFilterFactory.create_async(user=me, project=alpha, name="Other project")
    await SavedFilterFactory.create_async(project=t.project, name="Someone else's")

    response = await client.get(SAVED)

    assert response.status_code == 200
    assert [(f["project_key"], f["list"], f["name"]) for f in response.json()["items"]] == [
        ("ALP", "tasks", "Other project"),
        ("PMT", "requirements", "Req"),
        ("PMT", "tasks", "Ann"),
        ("PMT", "tasks", "Zed"),
    ]
    assert response.json()["total"] == 4


async def test_the_list_filters_by_project_and_list(
    client: AsyncClient, t: Tenancy, me: User
) -> None:
    alpha = await other_project("ALP", member=me)
    await SavedFilterFactory.create_async(user=me, project=t.project, name="Tasks here")
    await SavedFilterFactory.create_async(
        user=me, project=t.project, name="Reqs here", list=SavedFilterList.REQUIREMENTS
    )
    await SavedFilterFactory.create_async(user=me, project=alpha, name="Tasks there")

    response = await client.get(SAVED, params={"project_id": str(t.project.id), "list": "tasks"})

    assert [f["name"] for f in response.json()["items"]] == ["Tasks here"]


@pytest.mark.security
async def test_a_filter_of_a_project_the_caller_left_stays_but_is_left_out(
    client: AsyncClient, session: AsyncSession, t: Tenancy, me: User
) -> None:
    gone = await other_project("GON")
    kept = await SavedFilterFactory.create_async(user=me, project=gone, name="Left behind")

    listed = await client.get(SAVED)
    renamed = await client.patch(f"{SAVED}/{kept.id}", json={"name": "New"})
    deleted = await client.delete(f"{SAVED}/{kept.id}")

    assert listed.json()["items"] == []
    assert (renamed.status_code, deleted.status_code) == (404, 404)
    row = await stored(session, kept.id)
    assert row is not None
    assert row.name == "Left behind"


async def test_the_list_refuses_an_unknown_parameter(
    client: AsyncClient, t: Tenancy, me: User
) -> None:
    response = await client.get(SAVED, params={"user_id": str(me.id)})

    assert response.status_code == 422


# --- Rename and delete ----------------------------------------------------------------------------


async def test_renaming_ones_own_changes_its_name(
    client: AsyncClient, session: AsyncSession, t: Tenancy, me: User
) -> None:
    mine = await SavedFilterFactory.create_async(user=me, project=t.project, name="Old")

    response = await client.patch(f"{SAVED}/{mine.id}", json={"name": " New "})

    assert response.status_code == 200
    assert response.json()["name"] == "New"
    row = await stored(session, mine.id)
    assert row is not None
    assert (row.name, row.query) == ("New", "status=todo")


@pytest.mark.parametrize(("name", "expected"), [("  ", "missing"), ("Taken", "taken")])
async def test_renaming_refuses_a_blank_or_taken_name(
    client: AsyncClient, session: AsyncSession, t: Tenancy, me: User, name: str, expected: str
) -> None:
    mine = await SavedFilterFactory.create_async(user=me, project=t.project, name="Old")
    await SavedFilterFactory.create_async(user=me, project=t.project, name="Taken")

    response = await client.patch(f"{SAVED}/{mine.id}", json={"name": name})

    assert response.status_code == 422
    assert fields(response.json()) == [(["body", "name"], expected)]


@pytest.mark.security
async def test_another_users_filter_is_not_found_to_rename_or_delete(
    client: AsyncClient, session: AsyncSession, t: Tenancy, me: User
) -> None:
    theirs = await SavedFilterFactory.create_async(project=t.project, name="Theirs")

    renamed = await client.patch(f"{SAVED}/{theirs.id}", json={"name": "Mine now"})
    deleted = await client.delete(f"{SAVED}/{theirs.id}")

    assert (renamed.status_code, deleted.status_code) == (404, 404)
    assert renamed.json()["code"] == "not_found"
    row = await stored(session, theirs.id)
    assert row is not None
    assert row.name == "Theirs"


async def test_deleting_ones_own_removes_it(
    client: AsyncClient, session: AsyncSession, t: Tenancy, me: User
) -> None:
    mine = await SavedFilterFactory.create_async(user=me, project=t.project)

    response = await client.delete(f"{SAVED}/{mine.id}")

    assert response.status_code == 204
    assert await stored(session, mine.id) is None
