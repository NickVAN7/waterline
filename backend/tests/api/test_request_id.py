"""Every response carries its request's ID, and one access line is logged per request
(design-doc §3, "Logging"; DL-473)."""

import logging
import uuid
from collections.abc import AsyncIterator

import pytest
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from httpx import ASGITransport, AsyncClient

from app.core.db import SessionMaker
from app.core.settings import Settings
from app.main import create_app
from tests.support.api import BASE_URL

pytestmark = pytest.mark.anyio


@pytest.fixture
def app(settings: Settings, sessionmaker: SessionMaker) -> FastAPI:
    app = create_app(settings, sessionmaker=sessionmaker)

    @app.get("/api/boom/{name}")
    async def boom(name: str) -> None:
        raise RuntimeError(name)

    @app.get("/api/boom-mid-stream")
    async def boom_mid_stream() -> StreamingResponse:
        async def chunks() -> AsyncIterator[bytes]:
            yield b"first chunk"
            raise RuntimeError("failed after the response started")

        return StreamingResponse(chunks())

    return app


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(
        transport=transport, base_url=BASE_URL, headers={"Origin": BASE_URL}
    ) as client:
        yield client


def access_lines(caplog: pytest.LogCaptureFixture) -> list[logging.LogRecord]:
    return [record for record in caplog.records if record.name == "app.access"]


async def test_a_success_has_a_new_id(client: AsyncClient) -> None:
    first = await client.get("/api/health")
    second = await client.get("/api/health")

    assert first.status_code == 200
    ids = [uuid.UUID(response.headers["x-request-id"]) for response in (first, second)]
    assert ids[0] != ids[1]


@pytest.mark.parametrize(
    ("method", "path", "origin", "status"),
    [
        ("GET", "/api/nowhere", BASE_URL, 404),
        ("GET", "/api/boom/x", BASE_URL, 500),
        ("POST", "/api/auth/sign-in", "https://evil.example", 403),  # the request guard's
    ],
)
async def test_an_errors_body_names_the_headers_id(
    client: AsyncClient, method: str, path: str, origin: str, status: int
) -> None:
    response = await client.request(method, path, headers={"Origin": origin})

    assert response.status_code == status
    assert uuid.UUID(response.headers["x-request-id"])
    assert response.json()["request_id"] == response.headers["x-request-id"]


async def test_a_well_formed_inbound_id_is_kept(client: AsyncClient) -> None:
    response = await client.get("/api/nowhere", headers={"X-Request-ID": "abcdefgh-1234"})

    assert response.headers.get_list("x-request-id") == ["abcdefgh-1234"]
    assert response.json()["request_id"] == "abcdefgh-1234"


@pytest.mark.parametrize(
    "sent",
    [["bad id!"], ["a" * 7], ["a" * 65], ["abcdefgh-1234", "abcdefgh-5678"]],
    ids=["characters", "short", "long", "twice"],
)
@pytest.mark.security
async def test_any_other_inbound_id_is_replaced(client: AsyncClient, sent: list[str]) -> None:
    response = await client.get("/api/health", headers=[("X-Request-ID", value) for value in sent])

    assert uuid.UUID(response.headers["x-request-id"])


async def test_a_request_logs_one_line_with_the_routes_template(
    client: AsyncClient, caplog: pytest.LogCaptureFixture
) -> None:
    """Bug: the raw path logged, with the project's key in it. An included router's template
    has no `/api`: FastAPI keeps the prefix out of the route's `path`."""
    response = await client.get("/api/projects/SECRET")

    [line] = access_lines(caplog)
    assert response.status_code == 401
    assert line.getMessage() == "http.request"
    assert line.levelno == logging.INFO
    fields = vars(line)
    assert (fields["method"], fields["route"], fields["status"]) == (
        "GET",
        "/projects/{key}",
        401,
    )
    assert isinstance(fields["duration_ms"], int)


async def test_an_unknown_path_is_logged_as_unmatched(
    client: AsyncClient, caplog: pytest.LogCaptureFixture
) -> None:
    await client.get("/api/nowhere/SECRET")

    [line] = access_lines(caplog)
    assert vars(line)["route"] == "unmatched"


async def test_a_server_error_is_logged_as_a_warning(
    client: AsyncClient, caplog: pytest.LogCaptureFixture
) -> None:
    await client.get("/api/boom/SECRET")

    [line] = access_lines(caplog)
    assert (line.levelno, vars(line)["status"]) == (logging.WARNING, 500)
    [error] = [record for record in caplog.records if record.name == "app.core.errors"]
    assert vars(error)["route"] == "/api/boom/{name}"


async def test_a_failure_after_the_response_started_is_logged_with_the_status_sent(
    app: FastAPI, caplog: pytest.LogCaptureFixture
) -> None:
    async with AsyncClient(transport=ASGITransport(app=app), base_url=BASE_URL) as client:
        with pytest.raises(RuntimeError, match="failed after the response started"):
            await client.get("/api/boom-mid-stream")

    [line] = access_lines(caplog)
    assert vars(line)["status"] == 200
