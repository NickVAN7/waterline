from datetime import UTC, datetime, timedelta
from typing import ClassVar

from polyfactory import Use

from app.core.security import generate_api_token, generate_token, hash_token
from app.models.auth import ApiToken, UserSession
from tests.factories import BaseFactory


class UserSessionFactory(BaseFactory[UserSession]):
    __model__ = UserSession
    __set_as_default_factory_for_type__: ClassVar[bool] = True

    token_hash = Use(lambda: hash_token(generate_token()))
    last_seen_at = Use(lambda: datetime.now(UTC))
    expires_at = Use(lambda: datetime.now(UTC) + timedelta(days=7))


class ApiTokenFactory(BaseFactory[ApiToken]):
    __model__ = ApiToken
    __set_as_default_factory_for_type__: ClassVar[bool] = True

    name = "deploy script"
    prefix = Use(lambda: generate_api_token()[1])
    token_hash = Use(lambda: hash_token(generate_api_token()[0]))
    expires_at = Use(lambda: datetime.now(UTC) + timedelta(days=30))
    revoked_at = None
    last_used_at = None
