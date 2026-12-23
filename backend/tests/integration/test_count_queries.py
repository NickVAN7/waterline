"""`count_queries` (tests/support/queries.py), which the list endpoints' query counts rest on."""

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from tests.support.queries import count_queries

pytestmark = pytest.mark.anyio


async def test_only_the_queries_inside_the_block_are_counted(
    engine: AsyncEngine, connection: AsyncConnection
) -> None:
    """On a connection opened before the block, as the API tests' is. Bug: a listener that only
    reaches new connections (every count 0, so every comparison equal), or one never removed."""
    await connection.execute(text("SELECT 1"))

    with count_queries(engine) as queries:
        await connection.execute(text("SELECT 2"))
    await connection.execute(text("SELECT 3"))

    assert len(queries) == 1
