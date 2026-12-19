"""The S4-C15 migration's data (TD-149, S4 plan Q17): a saved filter on the dropped `trash` list is
deleted, the others kept. Drift and the round trip are in test_migrations.py; the CHECK itself in
models/test_saved_filter.py."""

import uuid

import pytest
from sqlalchemy import URL, text

from app.core.db import create_engine
from tests.integration.test_migrations import migrate
from tests.integration.test_restriction_migration import rows

pytestmark = pytest.mark.anyio

BEFORE, THIS = "9daa6602b39b", "7caa4c15dbf5"
IDS = {"ws": uuid.uuid4(), "org": uuid.uuid4(), "project": uuid.uuid4(), "user": uuid.uuid4()}
SEED = [
    "INSERT INTO workspace (id, name, slug) VALUES (:ws, 'W', 'w')",
    "INSERT INTO organization (id, workspace_id, name, slug) VALUES (:org, :ws, 'O', 'o')",
    "INSERT INTO project (id, workspace_id, organization_id, key, name, type, enabled_modules)"
    " VALUES (:project, :ws, :org, 'PRJ', 'P', 'software', '{}')",
    'INSERT INTO "user" (id, email, username, name, hashed_password)'
    " VALUES (:user, 'u@example.com', 'u', 'U', 'x')",
    "INSERT INTO saved_filter (id, user_id, project_id, list, name, query) VALUES"
    " (gen_random_uuid(), :user, :project, 'trash', 'Old', ''),"
    " (gen_random_uuid(), :user, :project, 'tasks', 'Mine', 'q=a')",
]


async def test_the_upgrade_deletes_the_trash_list_saved_filters_only(scratch_database: URL) -> None:
    await migrate(scratch_database, BEFORE)
    engine = create_engine(scratch_database)
    try:
        async with engine.begin() as connection:
            for statement in SEED:
                await connection.execute(text(statement), IDS)
    finally:
        await engine.dispose()

    await migrate(scratch_database, THIS)

    assert await rows(scratch_database, "SELECT list, name FROM saved_filter") == [
        ("tasks", "Mine")
    ]
