"""The app the API tests share (`shared_app`, tests/api/conftest.py; S4-C9)."""

import pytest
from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.exc import UnboundExecutionError

pytestmark = pytest.mark.anyio


async def test_between_tests_the_shared_app_has_no_database(shared_app: FastAPI) -> None:
    """Without a test's `client`, nothing may reach a database, the developer's own above all."""
    async with shared_app.state.sessionmaker() as session:
        with pytest.raises(UnboundExecutionError):
            await session.execute(text("SELECT 1"))
