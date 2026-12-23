from collections.abc import AsyncIterator

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.db import SessionMaker
from app.core.settings import Settings
from app.main import create_app
from app.services import roster
from app.services.roster import MemberRemoval
from tests.support.api import api_client


@pytest.fixture(scope="session")
def shared_app(settings: Settings) -> FastAPI:
    """The real app, made once per test process: FastAPI prepares every route at an app's first
    request, which took most of each test's time. Its sessions have no database (without a
    `sessionmaker` it would be the developer's own) until `client` gives it the test's. A test that
    changes the app itself makes its own with `create_app`."""
    return create_app(settings, sessionmaker=async_sessionmaker())


@pytest.fixture
async def client(
    shared_app: FastAPI, sessionmaker: SessionMaker, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[AsyncClient]:
    """The real app, with its per-request sessions joined to the test's transaction."""
    monkeypatch.setattr(shared_app.state, "sessionmaker", sessionmaker)
    async with api_client(shared_app) as c:
        yield c


@pytest.fixture
def removals(monkeypatch: pytest.MonkeyPatch) -> list[MemberRemoval]:
    """What the `on_member_removed` handler receives, in place of the project area's real one
    (whose effects `tests/api/test_project_members.py` covers)."""
    calls: list[MemberRemoval] = []

    async def handler(_session: AsyncSession, removal: MemberRemoval) -> None:
        calls.append(removal)

    monkeypatch.setattr(roster, "_ON_MEMBER_REMOVED", [handler])
    return calls
