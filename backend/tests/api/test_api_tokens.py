"""API tokens over HTTP (DL-460, DL-471; S4-C4): a bearer authenticates as its user wherever a
session does, a dead one is 401, both credentials at once are refused, the session routes take
no token, and a bearer request with no cookie needs no matching `Origin`."""

from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import generate_api_token, hash_token
from app.enums import ProjectRole
from app.models.auth import ApiToken
from app.models.task import Task
from app.models.user import User
from tests.factories.auth import ApiTokenFactory
from tests.factories.project import ProjectMembershipFactory
from tests.factories.task import TaskFactory
from tests.factories.user import FACTORY_PASSWORD, UserFactory
from tests.support.api import body_without_request_id
from tests.support.authz import Tenancy, sign_in_as, tenancy

pytestmark = [pytest.mark.anyio, pytest.mark.security, pytest.mark.usefixtures("session")]

TASKS = "/api/projects/PMT/tasks"
LONG_AGO = datetime(2026, 1, 1, tzinfo=UTC)


@pytest.fixture
async def t() -> Tenancy:
    return await tenancy()


async def member_of(t: Tenancy, **values: object) -> User:
    user = await UserFactory.create_async(**values)
    await ProjectMembershipFactory.create_async(
        project=t.project, user=user, role=ProjectRole.MEMBER
    )
    return user


async def token_for(user: User, **values: object) -> str:
    token, prefix = generate_api_token()
    await ApiTokenFactory.create_async(
        user=user, prefix=prefix, token_hash=hash_token(token), **values
    )
    return token


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def a_task(t: Tenancy, reporter: User) -> Task:
    return await TaskFactory.create_async(
        project=t.project,
        number=1,
        rank="i0",
        reporter=reporter,
        title="Sign-in throttling",
        updated_at=LONG_AGO,
    )


# --- Authenticating -------------------------------------------------------------------------------


async def test_a_members_token_sees_what_their_session_sees(
    client: AsyncClient, t: Tenancy
) -> None:
    user = await member_of(t)
    await a_task(t, user)
    token = await token_for(user)

    by_token = await client.get(TASKS, headers=bearer(token))
    await sign_in_as(client, user)
    by_session = await client.get(TASKS)

    assert by_token.status_code == 200
    assert [i["title"] for i in by_token.json()["items"]] == ["Sign-in throttling"]
    assert by_token.json() == by_session.json()


async def test_a_non_members_token_gets_the_sessions_404(client: AsyncClient, t: Tenancy) -> None:
    await a_task(t, await member_of(t))
    outsider = await UserFactory.create_async()

    r = await client.get(TASKS, headers=bearer(await token_for(outsider)))

    assert r.status_code == 404
    assert r.json()["code"] == "not_found"


@pytest.mark.parametrize("scheme", ["Bearer", "bearer", "BEARER"])
async def test_me_takes_a_token_in_any_case_of_the_scheme(
    client: AsyncClient, t: Tenancy, scheme: str
) -> None:
    user = await member_of(t, email="ann@acme.example")
    token = await token_for(user)

    r = await client.get("/api/auth/me", headers={"Authorization": f"{scheme} {token}"})

    assert r.status_code == 200
    assert r.json()["user"]["email"] == "ann@acme.example"


async def test_a_request_with_a_token_records_its_use(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    token = await token_for(await member_of(t))

    await client.get("/api/auth/me", headers=bearer(token))

    used = await session.scalar(
        select(ApiToken.last_used_at).where(ApiToken.token_hash == hash_token(token))
    )
    assert used == await session.scalar(select(func.now()))


def assert_401(r: Response) -> None:
    assert r.status_code == 401
    assert r.json()["code"] == "not_authenticated"


@pytest.mark.parametrize(
    "header",
    [
        f"Bearer {generate_api_token()[0]}x",
        f"Bearer {generate_api_token()[0]}",
        "Bearer ",
        "Bearer not-a-token",
    ],
    ids=["malformed", "unknown", "empty", "garbage"],
)
async def test_a_malformed_or_unknown_token_is_401(
    client: AsyncClient, t: Tenancy, header: str
) -> None:
    await token_for(await member_of(t))

    assert_401(await client.get("/api/auth/me", headers={"Authorization": header}))


async def test_a_token_after_two_spaces_is_malformed(client: AsyncClient, t: Tenancy) -> None:
    token = await token_for(await member_of(t))

    assert_401(await client.get("/api/auth/me", headers={"Authorization": f"Bearer  {token}"}))


@pytest.mark.parametrize(
    "dead",
    [{"revoked_at": func.now()}, {"expires_at": func.now() - timedelta(seconds=1)}],
    ids=["revoked", "expired"],
)
async def test_a_revoked_or_expired_token_is_401(
    client: AsyncClient, session: AsyncSession, t: Tenancy, dead: dict[str, object]
) -> None:
    token = await token_for(await member_of(t))
    await session.execute(update(ApiToken).values(**dead))

    assert_401(await client.get("/api/auth/me", headers=bearer(token)))


async def test_a_deactivated_users_token_is_401(client: AsyncClient, t: Tenancy) -> None:
    token = await token_for(await member_of(t, is_active=False))

    assert_401(await client.get("/api/auth/me", headers=bearer(token)))


async def test_a_token_and_a_session_at_once_are_refused(client: AsyncClient, t: Tenancy) -> None:
    user = await member_of(t)
    await sign_in_as(client, user)

    r = await client.get("/api/auth/me", headers=bearer(await token_for(user)))

    assert r.status_code == 401
    assert body_without_request_id(r) == {
        "code": "ambiguous_credentials",
        "message": "Send a session cookie or a bearer token, not both.",
        "details": {},
    }


async def test_another_authorization_scheme_leaves_the_session_to_decide(
    client: AsyncClient, t: Tenancy
) -> None:
    await sign_in_as(client, await member_of(t, email="ann@acme.example"))

    r = await client.get("/api/auth/me", headers={"Authorization": "Basic dTpw"})

    assert r.status_code == 200
    assert r.json()["user"]["email"] == "ann@acme.example"


async def test_a_token_whose_user_must_change_their_password_gets_403_but_me(
    client: AsyncClient, t: Tenancy
) -> None:
    token = await token_for(await member_of(t, must_change_password=True))

    tasks = await client.get(TASKS, headers=bearer(token))
    me = await client.get("/api/auth/me", headers=bearer(token))

    assert tasks.status_code == 403
    assert tasks.json()["code"] == "password_change_required"
    assert (me.status_code, me.json()["must_change_password"]) == (200, True)


# --- What a token can't reach (R4.6) -------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("POST", "/api/auth/change-password", {"current_password": "x", "new_password": "y"}),
        ("GET", "/api/me/sessions", None),
        ("POST", "/api/me/sessions/sign-out-others", None),
    ],
    ids=["change-password", "list-sessions", "sign-out-others"],
)
async def test_the_session_routes_take_no_token(
    client: AsyncClient, t: Tenancy, method: str, path: str, body: object
) -> None:
    token = await token_for(await member_of(t, must_change_password=True))

    r = await client.request(method, path, json=body, headers=bearer(token))

    assert r.status_code == 401
    assert r.json()["code"] == "not_authenticated"


# --- No CSRF check for a bearer request with no cookie (DL-471) ---------------------------------


async def test_a_token_edits_a_task_from_another_origin(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    user = await member_of(t)
    await a_task(t, user)
    headers = {**bearer(await token_for(user)), "Origin": "https://evil.example"}

    r = await client.patch(f"{TASKS}/1", json={"version": 1, "title": "Renamed"}, headers=headers)

    assert r.status_code == 200
    stored = await session.scalar(
        select(Task.title).where(Task.number == 1).execution_options(populate_existing=True)
    )
    assert stored == "Renamed"


async def test_a_token_with_a_session_cookie_from_another_origin_is_403(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    user = await member_of(t)
    await a_task(t, user)
    await sign_in_as(client, user)
    headers = {**bearer(await token_for(user)), "Origin": "https://evil.example"}

    r = await client.patch(f"{TASKS}/1", json={"version": 1, "title": "Renamed"}, headers=headers)

    assert r.status_code == 403
    assert r.json()["code"] == "origin_rejected"
    assert await session.scalar(select(Task.title).where(Task.number == 1)) == "Sign-in throttling"


@pytest.mark.parametrize(
    "header",
    [f"Bearer {generate_api_token()[0]}", "Bearer not-a-token", "Bearer "],
    ids=["unknown", "malformed", "empty"],
)
async def test_a_dead_token_from_another_origin_changes_nothing(
    client: AsyncClient, session: AsyncSession, t: Tenancy, header: str
) -> None:
    """The guard lets a bearer request through unchecked (DL-471), so authentication is all that
    stands between it and the change (design-doc §4's exemption rule)."""
    await a_task(t, await member_of(t))
    headers = {"Authorization": header, "Origin": "https://evil.example"}

    r = await client.patch(f"{TASKS}/1", json={"version": 1, "title": "Renamed"}, headers=headers)

    assert_401(r)
    assert await session.scalar(select(Task.title).where(Task.number == 1)) == "Sign-in throttling"


async def test_changing_your_own_password_keeps_your_tokens(
    client: AsyncClient, session: AsyncSession, t: Tenancy
) -> None:
    """Only the actions that end every session revoke tokens; your own change keeps this one
    (owner, S4-C4's review)."""
    user = await member_of(t)
    token = await token_for(user)
    await sign_in_as(client, user)

    changed = await client.post(
        "/api/auth/change-password",
        json={"current_password": FACTORY_PASSWORD, "new_password": "a brand new passphrase"},
    )
    client.cookies.clear()
    me = await client.get("/api/auth/me", headers=bearer(token))

    assert changed.status_code == 204
    assert me.status_code == 200
    assert await session.scalar(select(ApiToken.revoked_at)) is None
