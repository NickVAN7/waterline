"""Counting the SQL a test runs (testing-strategy.md, "Specialized tests": query counts)."""

from collections.abc import Generator
from contextlib import contextmanager
from typing import Any

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine


@contextmanager
def count_queries(engine: AsyncEngine) -> Generator[list[str]]:
    """The SQL sent to the database through `engine` inside the block, in order: its `len` is
    the count, and comparing two lists shows which query repeats. A request's `SAVEPOINT`s are
    in it too."""
    statements: list[str] = []

    def record(_connection: Any, _cursor: Any, statement: str, *_rest: Any) -> None:
        statements.append(statement)

    event.listen(engine.sync_engine, "before_cursor_execute", record)
    try:
        yield statements
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", record)
