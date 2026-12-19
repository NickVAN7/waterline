"""`session` and `api_token` (design-doc §4, "Sessions" and "API tokens"). Only the auth
service calls this."""

import uuid
from datetime import timedelta

from sqlalchemy import Select, delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import contains_eager
from sqlalchemy.orm.attributes import set_committed_value

from app.models.auth import ApiToken, UserSession
from app.models.user import User


class AuthRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add_session(
        self,
        user_id: uuid.UUID,
        token_hash: str,
        lifetime: timedelta,
        user_agent: str | None = None,
    ) -> UserSession:
        """A new session row, timed by the database clock: seen now, ending `lifetime` from
        now at the latest."""
        row = UserSession(
            user_id=user_id,
            token_hash=token_hash,
            user_agent=user_agent,
            last_seen_at=func.now(),
            expires_at=func.now() + lifetime,
        )
        self.session.add(row)
        await self.session.flush()
        # Attributes set to SQL expressions are expired by the flush; load them now, since a
        # lazy load later would fail.
        await self.session.refresh(row, ["last_seen_at", "expires_at"])
        return row

    def live_of(self, user_id: uuid.UUID, idle_timeout: timedelta) -> Select[UserSession]:
        """The user's sessions within their lifetime and idle timeout (for a `ListSpec`)."""
        return select(UserSession).where(
            UserSession.user_id == user_id,
            UserSession.expires_at > func.now(),
            UserSession.last_seen_at > func.now() - idle_timeout,
        )

    async def find_live(self, token_hash: str, idle_timeout: timedelta) -> UserSession | None:
        """The session with this token hash, with its user loaded, if it's within its lifetime,
        was seen within `idle_timeout`, and its user is active; otherwise None."""
        return await self.session.scalar(
            select(UserSession)
            .join(UserSession.user)
            .options(contains_eager(UserSession.user))
            .where(
                UserSession.token_hash == token_hash,
                UserSession.expires_at > func.now(),
                UserSession.last_seen_at > func.now() - idle_timeout,
                User.is_active,
            )
        )

    async def touch(self, row: UserSession, interval: timedelta) -> None:
        """Set `last_seen_at` to now if it's older than `interval` (so it's written at most
        that often), keeping the loaded row in step."""
        result = await self.session.execute(
            update(UserSession)
            .where(UserSession.id == row.id, UserSession.last_seen_at < func.now() - interval)
            .values(last_seen_at=func.now())
            .returning(UserSession.last_seen_at, UserSession.updated_at)
            .execution_options(synchronize_session=False)
        )
        written = result.one_or_none()
        if written is not None:
            set_committed_value(row, "last_seen_at", written.last_seen_at)
            set_committed_value(row, "updated_at", written.updated_at)

    async def get_by_token_hash(self, token_hash: str) -> UserSession | None:
        return await self.session.scalar(
            select(UserSession).where(UserSession.token_hash == token_hash)
        )

    async def replace_token(self, row: UserSession, token_hash: str) -> None:
        """Give the session a new token (its times stay as they are)."""
        row.token_hash = token_hash
        await self.session.flush()

    async def delete_by_token_hash(self, token_hash: str) -> None:
        await self.session.execute(delete(UserSession).where(UserSession.token_hash == token_hash))

    async def delete_others(self, user_id: uuid.UUID, keep_id: uuid.UUID) -> int:
        """Delete every session of the user except `keep_id`; how many were deleted."""
        deleted = await self.session.scalars(
            delete(UserSession)
            .where(UserSession.user_id == user_id, UserSession.id != keep_id)
            .returning(UserSession.id)
        )
        return len(deleted.all())

    async def end_access(self, user_id: uuid.UUID) -> None:
        """Delete every session of the user and revoke their API tokens not yet revoked, so no
        later reactivation brings a token back (DL-460, owner at S4-C4's review). The caller has
        updated or locked the user's row first (backend/CLAUDE.md, "Ending a user's
        sessions")."""
        await self.session.execute(delete(UserSession).where(UserSession.user_id == user_id))
        await self.session.execute(
            update(ApiToken)
            .where(ApiToken.user_id == user_id, ApiToken.revoked_at.is_(None))
            .values(revoked_at=func.now())
            .execution_options(synchronize_session=False)
        )

    # --- API tokens (DL-460) ---------------------------------------------------------------

    async def add_api_token(
        self, user_id: uuid.UUID, name: str, prefix: str, token_hash: str, days: int
    ) -> ApiToken:
        """A new token, timed by the database clock: `expires_at` is `days` after the
        transaction's `now()`, the same instant as `created_at`."""
        row = ApiToken(
            user_id=user_id,
            name=name,
            prefix=prefix,
            token_hash=token_hash,
            expires_at=func.now() + timedelta(days=days),
        )
        self.session.add(row)
        await self.session.flush()
        await self.session.refresh(row, ["expires_at"])
        return row

    async def api_token_prefix_taken(self, prefix: str) -> bool:
        found = await self.session.scalar(select(ApiToken.id).where(ApiToken.prefix == prefix))
        return found is not None

    async def find_live_api_token(self, token_hash: str) -> ApiToken | None:
        """The token with this hash, with its user loaded, if it's not revoked, not expired,
        and its user is active; otherwise None."""
        return await self.session.scalar(
            select(ApiToken)
            .join(ApiToken.user)
            .options(contains_eager(ApiToken.user))
            .where(
                ApiToken.token_hash == token_hash,
                ApiToken.revoked_at.is_(None),
                ApiToken.expires_at > func.now(),
                User.is_active,
            )
        )

    async def touch_api_token(self, row: ApiToken, interval: timedelta) -> None:
        """Set `last_used_at` to now if it's unset or older than `interval` (so it's written at
        most that often), keeping the loaded row in step."""
        result = await self.session.execute(
            update(ApiToken)
            .where(
                ApiToken.id == row.id,
                ApiToken.last_used_at.is_(None) | (ApiToken.last_used_at < func.now() - interval),
            )
            .values(last_used_at=func.now())
            .returning(ApiToken.last_used_at, ApiToken.updated_at)
            .execution_options(synchronize_session=False)
        )
        written = result.one_or_none()
        if written is not None:
            set_committed_value(row, "last_used_at", written.last_used_at)
            set_committed_value(row, "updated_at", written.updated_at)

    async def list_api_tokens(self, user_id: uuid.UUID | None) -> list[ApiToken]:
        """Every token (of one user, when given), revoked and expired ones included, with its
        user loaded; oldest first."""
        query = select(ApiToken).join(ApiToken.user).options(contains_eager(ApiToken.user))
        if user_id is not None:
            query = query.where(ApiToken.user_id == user_id)
        return list(await self.session.scalars(query.order_by(ApiToken.id)))

    async def lock_api_token(self, prefix: str) -> ApiToken | None:
        """The token with this prefix, locked until commit, or None."""
        return await self.session.scalar(
            select(ApiToken).where(ApiToken.prefix == prefix).with_for_update()
        )

    async def revoke_api_token(self, row: ApiToken) -> None:
        row.revoked_at = func.now()
        await self.session.flush()
        await self.session.refresh(row, ["revoked_at"])
