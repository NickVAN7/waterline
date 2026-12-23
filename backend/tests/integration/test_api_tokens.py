"""API tokens (DL-460, S4-C4; schema-doc `api_token`): which tokens are live, `last_used_at`'s
throttle, the lifetime CHECK, and the audit events of creating and revoking one."""

import re
from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.core.security import generate_api_token, hash_token
from app.core.settings import Settings
from app.enums import AuditAction
from app.models.audit_event import AuditEvent
from app.models.auth import ApiToken
from app.models.user import User
from app.repositories.auth import AuthRepository
from app.services.auth import API_TOKEN_TOUCH_INTERVAL, AuthService
from tests.factories.auth import ApiTokenFactory
from tests.factories.user import UserFactory
from tests.factories.workspace import WorkspaceFactory

pytestmark = [pytest.mark.anyio, pytest.mark.security]


async def now(session: AsyncSession) -> datetime:
    return (await session.execute(select(func.now()))).scalar_one()


async def live_token(**values: object) -> tuple[str, ApiToken]:
    token, prefix = generate_api_token()
    row = await ApiTokenFactory.create_async(prefix=prefix, token_hash=hash_token(token), **values)
    return token, row


# --- find_live_api_token ----------------------------------------------------------------------


async def test_a_live_token_is_found_with_its_user(session: AsyncSession) -> None:
    user = await UserFactory.create_async()
    token, row = await live_token(user=user)

    found = await AuthRepository(session).find_live_api_token(hash_token(token))

    assert found is not None
    assert (found.id, found.user.id) == (row.id, user.id)


@pytest.mark.parametrize(
    "dead",
    [{"revoked_at": func.now()}, {"expires_at": func.now() - timedelta(seconds=1)}],
    ids=["revoked", "expired"],
)
async def test_a_revoked_or_expired_token_is_not_found(
    session: AsyncSession, dead: dict[str, object]
) -> None:
    token, row = await live_token()
    await session.execute(update(ApiToken).where(ApiToken.id == row.id).values(**dead))

    assert await AuthRepository(session).find_live_api_token(hash_token(token)) is None


async def test_a_deactivated_users_token_is_not_found(session: AsyncSession) -> None:
    token, _ = await live_token(user=await UserFactory.create_async(is_active=False))

    assert await AuthRepository(session).find_live_api_token(hash_token(token)) is None


async def test_a_token_expiring_now_is_already_dead(session: AsyncSession) -> None:
    token, row = await live_token()
    await session.execute(
        update(ApiToken).where(ApiToken.id == row.id).values(expires_at=func.now())
    )

    assert await AuthRepository(session).find_live_api_token(hash_token(token)) is None


# --- last_used_at -------------------------------------------------------------------------------


async def last_used(session: AsyncSession, row: ApiToken) -> object:
    return await session.scalar(select(ApiToken.last_used_at).where(ApiToken.id == row.id))


async def test_first_use_sets_last_used_at(session: AsyncSession, settings: Settings) -> None:
    token, row = await live_token()

    await AuthService(session, settings).authenticate(None, bearer=token)

    assert await last_used(session, row) == await now(session)


async def test_last_used_at_is_written_at_most_once_a_minute(
    session: AsyncSession, settings: Settings
) -> None:
    assert timedelta(seconds=60) == API_TOKEN_TOUCH_INTERVAL
    token, recent = await live_token()
    other, stale = await live_token()
    await session.execute(
        update(ApiToken)
        .where(ApiToken.id == recent.id)
        .values(last_used_at=func.now() - timedelta(seconds=59))
    )
    await session.execute(
        update(ApiToken)
        .where(ApiToken.id == stale.id)
        .values(last_used_at=func.now() - timedelta(seconds=61))
    )
    auth = AuthService(session, settings)

    await auth.authenticate(None, bearer=token)
    await auth.authenticate(None, bearer=other)

    current = await now(session)
    assert await last_used(session, recent) == current - timedelta(seconds=59)
    assert await last_used(session, stale) == current


# --- the lifetime CHECK ---------------------------------------------------------------------------


async def test_ninety_days_meets_the_lifetime_check(
    session: AsyncSession, settings: Settings
) -> None:
    await UserFactory.create_async(email="ann@acme.example")

    _, row = await AuthService(session, settings).create_api_token("ann@acme.example", "ci", 90)

    assert row.expires_at == await now(session) + timedelta(days=90)


async def test_a_row_of_ninety_one_days_violates_the_lifetime_check(session: AsyncSession) -> None:
    user = await UserFactory.create_async()

    with pytest.raises(IntegrityError, match="ck_api_token_lifetime"):
        await session.execute(
            insert(ApiToken).values(
                user_id=user.id,
                name="too long",
                prefix="wlt_abcdef",
                token_hash="0" * 64,
                expires_at=func.now() + timedelta(days=91),
            )
        )


# --- create and revoke --------------------------------------------------------------------------


async def events(session: AsyncSession) -> list[tuple[object, ...]]:
    rows = await session.execute(
        select(
            AuditEvent.action,
            AuditEvent.actor_id,
            AuditEvent.workspace_id,
            AuditEvent.target_user_id,
            AuditEvent.details,
        ).order_by(AuditEvent.id)
    )
    return [tuple(row) for row in rows]


async def test_creating_a_token_stores_only_its_hash_and_records_the_event(
    session: AsyncSession, settings: Settings
) -> None:
    workspace = await WorkspaceFactory.create_async()
    user = await UserFactory.create_async(email="ann@acme.example")

    token, row = await AuthService(session, settings).create_api_token(
        "Ann@Acme.example", "deploy script", 30
    )

    stored = (await session.execute(select(ApiToken))).scalar_one()
    expires = await now(session) + timedelta(days=30)
    assert (stored.user_id, stored.name, stored.prefix, stored.token_hash) == (
        user.id,
        "deploy script",
        token[:10],
        hash_token(token),
    )
    assert (stored.expires_at, stored.revoked_at, stored.last_used_at) == (expires, None, None)
    assert row.id == stored.id
    assert await events(session) == [
        (
            AuditAction.API_TOKEN_CREATED,
            None,
            workspace.id,
            user.id,
            {"name": "deploy script", "prefix": token[:10], "expires_at": expires.isoformat()},
        )
    ]
    assert token[11:] not in str(await events(session))


async def test_revoking_a_token_sets_revoked_at_and_records_the_event_once(
    session: AsyncSession, settings: Settings
) -> None:
    workspace = await WorkspaceFactory.create_async()
    user = await UserFactory.create_async()
    token, row = await live_token(user=user, name="ci")
    auth = AuthService(session, settings)

    first = await auth.revoke_api_token(row.prefix)
    second = await auth.revoke_api_token(row.prefix)

    assert (first, second) == (True, False)
    stored = await session.scalar(select(ApiToken.revoked_at).where(ApiToken.id == row.id))
    assert stored == await now(session)
    assert await events(session) == [
        (
            AuditAction.API_TOKEN_REVOKED,
            None,
            workspace.id,
            user.id,
            {"name": "ci", "prefix": row.prefix, "expires_at": row.expires_at.isoformat()},
        )
    ]
    assert await AuthRepository(session).find_live_api_token(hash_token(token)) is None


async def test_revoking_an_unknown_prefix_is_not_found(
    session: AsyncSession, settings: Settings
) -> None:
    with pytest.raises(NotFoundError, match=re.escape("No token wlt_000000.")):
        await AuthService(session, settings).revoke_api_token("wlt_000000")


@pytest.mark.parametrize("days", [0, 91, -1])
async def test_days_outside_one_to_ninety_are_refused(
    session: AsyncSession, settings: Settings, days: int
) -> None:
    await UserFactory.create_async(email="ann@acme.example")

    with pytest.raises(ValidationFailedError, match=re.escape("--days must be 1 to 90.")):
        await AuthService(session, settings).create_api_token("ann@acme.example", "ci", days)

    assert await session.scalar(select(func.count()).select_from(ApiToken)) == 0


async def test_a_name_of_a_hundred_characters_is_accepted(
    session: AsyncSession, settings: Settings
) -> None:
    await UserFactory.create_async(email="ann@acme.example")

    _, row = await AuthService(session, settings).create_api_token("ann@acme.example", "n" * 100, 1)

    assert await session.scalar(select(ApiToken.name).where(ApiToken.id == row.id)) == "n" * 100


@pytest.mark.parametrize("name", ["", "n" * 101])
async def test_a_name_outside_one_to_a_hundred_characters_is_refused(
    session: AsyncSession, settings: Settings, name: str
) -> None:
    await UserFactory.create_async(email="ann@acme.example")

    with pytest.raises(
        ValidationFailedError, match=re.escape("--name must be 1 to 100 characters.")
    ):
        await AuthService(session, settings).create_api_token("ann@acme.example", name, 1)

    assert await session.scalar(select(func.count()).select_from(ApiToken)) == 0


async def test_an_unknown_email_is_not_found(session: AsyncSession, settings: Settings) -> None:
    with pytest.raises(NotFoundError, match=re.escape("No user nobody@acme.example.")):
        await AuthService(session, settings).create_api_token("nobody@acme.example", "ci", 1)


async def test_a_prefix_clash_draws_a_new_token(
    session: AsyncSession, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await UserFactory.create_async(email="ann@acme.example")
    await ApiTokenFactory.create_async(prefix="wlt_aaaaaa")
    draws = iter([f"wlt_aaaaaa_{'a' * 43}", f"wlt_aaaaaa_{'b' * 43}", f"wlt_bbbbbb_{'c' * 43}"])
    monkeypatch.setattr(
        "app.services.auth.generate_api_token", lambda: (token := next(draws), token[:10])
    )

    token, row = await AuthService(session, settings).create_api_token("ann@acme.example", "ci", 1)

    assert (token, row.prefix) == (f"wlt_bbbbbb_{'c' * 43}", "wlt_bbbbbb")


async def test_three_prefix_clashes_give_up(
    session: AsyncSession, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await UserFactory.create_async(email="ann@acme.example")
    await ApiTokenFactory.create_async(prefix="wlt_aaaaaa")
    drawn: list[str] = []

    def clash() -> tuple[str, str]:
        drawn.append("wlt_aaaaaa")
        return f"wlt_aaaaaa_{'a' * 43}", "wlt_aaaaaa"

    monkeypatch.setattr("app.services.auth.generate_api_token", clash)

    with pytest.raises(AppError, match=re.escape("Couldn't make a unique token; try again.")):
        await AuthService(session, settings).create_api_token("ann@acme.example", "ci", 1)

    assert len(drawn) == 3
    assert await session.scalar(select(func.count()).select_from(ApiToken)) == 1


async def test_a_users_tokens_go_with_the_user(session: AsyncSession) -> None:
    """`ON DELETE CASCADE`: no app path deletes a user, but a token never outlives one."""
    user = await UserFactory.create_async()
    await live_token(user=user)

    await session.delete(await session.get(User, user.id))
    await session.flush()

    assert await session.scalar(select(func.count()).select_from(ApiToken)) == 0
