"""`session` and `api_token` (schema-doc; design-doc §4, "Sessions" and "API tokens"), owned by
the `auth` area."""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base_model import BaseModel
from app.core.constraint_errors import internal_only
from app.models.user import User

# A `User-Agent` longer than this is cut, not refused (schema-doc `session`).
USER_AGENT_MAX_LENGTH = 512
# The longest an API token may live (DL-460); the table's CHECK holds it.
API_TOKEN_MAX_DAYS = 90


class UserSession(BaseModel):
    """A signed-in browser session. Named `UserSession` so it never shadows SQLAlchemy's
    `Session`; the table is `session`."""

    __tablename__ = "session"
    # A hash of 32 random bytes: a clash would be a bug, never a user's doing.
    __table_args__ = (
        UniqueConstraint("token_hash", info=internal_only()),
        # Account actions delete all of a user's sessions (DL-34).
        Index(None, "user_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey(User.id))
    token_hash: Mapped[str]
    last_seen_at: Mapped[datetime]
    # The sign-in request's `User-Agent`, for the session list (DL-242, DL-299).
    user_agent: Mapped[str | None] = mapped_column(String(USER_AGENT_MAX_LENGTH))
    expires_at: Mapped[datetime]

    user: Mapped[User] = relationship(lazy="raise")


class ApiToken(BaseModel):
    """A bearer token for scripts and agents, acting as its user (DL-460, S4-C4). Only the
    token's hash is stored; `prefix` (its first 10 characters) names it in lists and `revoke`."""

    __tablename__ = "api_token"
    __table_args__ = (
        # A hash of 32 random bytes, and a prefix redrawn on a clash: never a user's doing.
        UniqueConstraint("token_hash", info=internal_only()),
        UniqueConstraint("prefix", info=internal_only()),
        Index(None, "user_id"),
        CheckConstraint(
            f"expires_at <= created_at + interval '{API_TOKEN_MAX_DAYS} days'",
            name="lifetime",
            info=internal_only(),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey(User.id, ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(100))
    prefix: Mapped[str] = mapped_column(String(10))
    token_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    last_used_at: Mapped[datetime | None]

    user: Mapped[User] = relationship(lazy="raise")
