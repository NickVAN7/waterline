import pytest
from httpx import AsyncClient
from sqlalchemy import URL, text
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from app.core.db import SessionMaker, create_engine, create_sessionmaker
from app.core.settings import Settings
from app.main import create_app
from tests.support.api import api_client, body_without_request_id

pytestmark = pytest.mark.anyio


async def test_health_reports_database_ok(client: AsyncClient) -> None:
    response = await client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


async def test_health_is_503_when_the_database_is_unreachable(settings: Settings) -> None:
    # Port 1 on localhost: nothing listens there, so the connection is refused at once.
    unreachable = URL.create("postgresql+psycopg", host="127.0.0.1", port=1, database="none")
    engine = create_engine(unreachable)
    app = create_app(settings, sessionmaker=create_sessionmaker(engine))
    try:
        async with api_client(app) as client:
            response = await client.get("/api/health")
    finally:
        await engine.dispose()

    assert response.status_code == 503
    assert body_without_request_id(response) == {
        "code": "service_unavailable",
        "message": "The database is unavailable.",
        "details": {"database": "unavailable"},
    }


async def test_health_is_503_not_500_when_a_pooled_connection_has_died(
    settings: Settings, connection: AsyncConnection
) -> None:
    """The ping fails mid-request on a dead connection. Pinging on the request's own session
    would leave that transaction invalid, and the request's commit would turn this into a 500."""
    # No pre-ping, so the next request gets the dead pooled connection and fails mid-request.
    engine = create_async_engine(
        settings.test_database_url(), connect_args={"application_name": "health-drop-test"}
    )
    app = create_app(settings, sessionmaker=create_sessionmaker(engine))
    try:
        async with api_client(app) as client:
            before = await client.get("/api/health")
            await connection.execute(
                text(
                    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity"
                    " WHERE application_name = 'health-drop-test' AND datname = :database"
                ),
                # Only this run's: another review copy's runs the same test at once (DL-392).
                {"database": settings.test_database_url().database},
            )
            after = await client.get("/api/health")
    finally:
        await engine.dispose()

    assert before.status_code == 200
    assert after.status_code == 503
    assert body_without_request_id(after) == {
        "code": "service_unavailable",
        "message": "The database is unavailable.",
        "details": {"database": "unavailable"},
    }


async def test_health_is_only_served_under_api_prefix(client: AsyncClient) -> None:
    response = await client.get("/health")

    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


async def test_api_docs_are_served_when_enabled(client: AsyncClient) -> None:
    schema = await client.get("/api/openapi.json")
    docs = await client.get("/api/docs")

    assert schema.status_code == docs.status_code == 200
    assert "/api/health" in schema.json()["paths"]
    documented_503 = schema.json()["paths"]["/api/health"]["get"]["responses"]["503"]
    assert documented_503["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/ErrorBody"
    }


async def test_api_docs_are_not_served_when_disabled(
    settings: Settings, sessionmaker: SessionMaker
) -> None:
    app = create_app(
        settings.model_copy(update={"api_docs_enabled": False}), sessionmaker=sessionmaker
    )
    async with api_client(app) as c:
        schema = await c.get("/api/openapi.json")
        docs = await c.get("/api/docs")

    assert schema.status_code == docs.status_code == 404
