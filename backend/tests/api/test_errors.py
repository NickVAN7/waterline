"""Every error response has the standard `{code, message, details, request_id}` body (build-plan,
"API foundations"): app errors, request validation, Starlette's own errors, and stale rows (409 for
a version conflict, 404 for a non-versioned row that's gone)."""

import logging
import uuid
from collections.abc import AsyncIterator
from typing import Annotated

import pytest
from fastapi import Body, FastAPI
from fastapi.responses import StreamingResponse
from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.base_model import check_version
from app.core.db import SessionDep, SessionMaker
from app.core.errors import ForbiddenError, NotFoundError, register_error_handlers
from app.models.requirement import Requirement
from tests.factories.requirement import RequirementFactory
from tests.support.api import api_client, body_without_request_id
from tests.support.models import Document, Widget

pytestmark = [pytest.mark.anyio, pytest.mark.usefixtures("support_tables")]

STALE: dict[str, object] = {
    "code": "stale_version",
    "message": "This item was changed by someone else after you loaded it. "
    "Reload it and try again.",
    "details": {},
    "request_id": "-",
}


def build_app(sessionmaker: SessionMaker) -> FastAPI:
    app = FastAPI()
    app.state.sessionmaker = sessionmaker
    register_error_handlers(app)

    @app.put("/documents/{document_id}")
    async def rename(
        document_id: uuid.UUID, title: str, version: int, session: SessionDep
    ) -> dict[str, int]:
        document = await session.get_one(Document, document_id)
        check_version(document, version)
        document.title = title
        await session.flush()
        return {"version": document.version}

    @app.put("/documents/{document_id}/racing")
    async def rename_while_someone_else_saves(document_id: uuid.UUID, session: SessionDep) -> None:
        document = await session.get_one(Document, document_id)
        # Another writer bumps the version between this request's load and its commit.
        await session.execute(
            text("UPDATE support_document SET version = version + 1 WHERE id = :id"),
            {"id": document_id},
        )
        document.title = "lost update"

    @app.put("/widgets/{widget_id}/racing-delete")
    async def rename_while_someone_else_deletes(widget_id: uuid.UUID, session: SessionDep) -> None:
        widget = await session.get_one(Widget, widget_id)
        # Another request hard-deletes the (non-versioned) row between load and flush.
        await session.execute(text("DELETE FROM support_widget WHERE id = :id"), {"id": widget_id})
        widget.name = "renamed"
        await session.flush()

    @app.get("/missing")
    async def missing() -> None:
        raise NotFoundError

    @app.get("/locked")
    async def locked() -> None:
        raise ForbiddenError(
            "Change your password first.",
            code="password_change_required",
            details={"next": "change-password"},
        )

    @app.get("/teapot")
    async def teapot() -> None:
        raise StarletteHTTPException(status_code=418, detail="I'm a teapot.")

    @app.get("/boom")
    async def boom() -> None:
        raise RuntimeError("database password is hunter2")

    @app.get("/boom-mid-stream")
    async def boom_mid_stream() -> StreamingResponse:
        async def chunks() -> AsyncIterator[bytes]:
            yield b"first chunk"
            raise RuntimeError("failed after the response started")

        return StreamingResponse(chunks())

    @app.post("/widgets/{name}/then-deadlock")
    async def create_then_deadlock(name: str, session: SessionDep) -> None:
        session.add(Widget(name=name))
        await session.flush()
        # A real Postgres error with the deadlock's SQLSTATE, through the driver.
        await session.execute(text("DO $$ BEGIN RAISE EXCEPTION USING ERRCODE = '40P01'; END $$"))

    @app.get("/lock-timeout")
    async def lock_timeout(session: SessionDep) -> None:
        await session.execute(text("DO $$ BEGIN RAISE EXCEPTION USING ERRCODE = '55P03'; END $$"))

    @app.get("/out-of-range")
    async def out_of_range(session: SessionDep) -> None:
        await session.execute(text("SELECT 99999999999::integer"))

    @app.post("/widgets/named")
    async def create_named(name: Annotated[str, Body(embed=True)], session: SessionDep) -> None:
        session.add(Widget(name=name))

    @app.post("/widgets")
    async def create_widget(name: str, quantity: int) -> dict[str, str]:
        return {"name": name, "quantity": str(quantity)}

    return app


@pytest.fixture
async def client(sessionmaker: SessionMaker) -> AsyncIterator[AsyncClient]:
    async with api_client(build_app(sessionmaker)) as client:
        yield client


@pytest.fixture
async def document_id(sessionmaker: SessionMaker) -> uuid.UUID:
    async with sessionmaker() as session:
        document = Document(title="original")
        session.add(document)
        await session.commit()
    return document.id


async def stored_title(sessionmaker: SessionMaker) -> str | None:
    async with sessionmaker() as session:
        return await session.scalar(select(Document.title))


async def test_update_with_the_current_version_succeeds(
    client: AsyncClient, document_id: uuid.UUID, sessionmaker: SessionMaker
) -> None:
    response = await client.put(f"/documents/{document_id}", params={"title": "new", "version": 1})

    assert response.status_code == 200
    assert response.json() == {"version": 2}
    assert await stored_title(sessionmaker) == "new"


async def test_update_with_an_older_version_is_409_and_changes_nothing(
    client: AsyncClient, document_id: uuid.UUID, sessionmaker: SessionMaker
) -> None:
    await client.put(f"/documents/{document_id}", params={"title": "first", "version": 1})

    response = await client.put(
        f"/documents/{document_id}", params={"title": "second", "version": 1}
    )

    assert response.status_code == 409
    assert response.json() == STALE
    assert await stored_title(sessionmaker) == "first"


async def test_a_write_between_load_and_commit_is_409_and_changes_nothing(
    client: AsyncClient, document_id: uuid.UUID, sessionmaker: SessionMaker
) -> None:
    response = await client.put(f"/documents/{document_id}/racing")

    assert response.status_code == 409
    assert response.json() == STALE
    assert await stored_title(sessionmaker) == "original"


async def test_not_found_error_is_404_in_the_standard_format(client: AsyncClient) -> None:
    response = await client.get("/missing")

    assert response.status_code == 404
    assert response.json() == {
        "code": "not_found",
        "message": "Not found.",
        "details": {},
        "request_id": "-",
    }


async def test_forbidden_error_keeps_its_specific_code_message_and_details(
    client: AsyncClient,
) -> None:
    response = await client.get("/locked")

    assert response.status_code == 403
    assert response.json() == {
        "code": "password_change_required",
        "message": "Change your password first.",
        "details": {"next": "change-password"},
        "request_id": "-",
    }


async def test_invalid_request_is_422_with_one_entry_per_field(client: AsyncClient) -> None:
    response = await client.post("/widgets", params={"quantity": "many"})

    assert response.status_code == 422
    body = response.json()
    assert (body["code"], body["message"]) == ("validation_error", "The request is invalid.")
    assert body["details"]["fields"] == [
        {"loc": ["query", "name"], "message": "Field required", "type": "missing"},
        {
            "loc": ["query", "quantity"],
            "message": "Input should be a valid integer, unable to parse string as an integer",
            "type": "int_parsing",
        },
    ]


async def test_unknown_route_is_404_in_the_standard_format(client: AsyncClient) -> None:
    response = await client.get("/no-such-route")

    assert response.status_code == 404
    assert response.json() == {
        "code": "not_found",
        "message": "Not found.",
        "details": {},
        "request_id": "-",
    }


async def test_wrong_method_is_405_and_keeps_the_allow_header(client: AsyncClient) -> None:
    response = await client.delete("/missing")

    assert response.status_code == 405
    assert response.json() == {
        "code": "method_not_allowed",
        "message": "Method not allowed.",
        "details": {},
        "request_id": "-",
    }
    assert response.headers["allow"] == "GET"


@pytest.fixture
async def widget_id(sessionmaker: SessionMaker) -> uuid.UUID:
    async with sessionmaker() as session:
        widget = Widget(name="original")
        session.add(widget)
        await session.commit()
    return widget.id


async def test_update_of_a_non_versioned_row_deleted_meanwhile_is_404_not_409(
    client: AsyncClient, widget_id: uuid.UUID, sessionmaker: SessionMaker
) -> None:
    response = await client.put(f"/widgets/{widget_id}/racing-delete")

    assert response.status_code == 404
    assert response.json() == {
        "code": "not_found",
        "message": "Not found.",
        "details": {},
        "request_id": "-",
    }
    async with sessionmaker() as session:
        # The request rolled back as a whole: the rename was never applied.
        assert await session.scalar(select(Widget.name)) == "original"


async def test_other_http_errors_keep_their_status_and_detail(client: AsyncClient) -> None:
    """Any other Starlette/FastAPI HTTP error (e.g. a security dependency's 401 from Slice 1)
    keeps its status, with `http_error` and its detail as the message."""
    response = await client.get("/teapot")

    assert response.status_code == 418
    assert response.json() == {
        "code": "http_error",
        "message": "I'm a teapot.",
        "details": {},
        "request_id": "-",
    }


@pytest.mark.security
async def test_unhandled_exception_is_500_in_the_standard_format_without_its_details(
    client: AsyncClient,
) -> None:
    response = await client.get("/boom")

    assert response.status_code == 500
    assert response.json() == {
        "code": "internal_error",
        "message": "Something went wrong.",
        "details": {},
        "request_id": "-",
    }
    assert "hunter2" not in response.text


async def test_a_deadlock_is_a_503_to_retry_and_keeps_nothing(
    client: AsyncClient, sessionmaker: SessionMaker, caplog: pytest.LogCaptureFixture
) -> None:
    """The handoff's Package 4 item 4 (interim for TD-83): Postgres broke a deadlock, so the
    request's transaction was rolled back and a retry is safe. Bug: a 500, no `Retry-After`, or
    the request's write kept, or the raw path logged."""
    response = await client.post("/widgets/SECRET/then-deadlock")

    assert response.status_code == 503
    assert response.headers["retry-after"] == "1"
    assert response.json() == {
        "code": "service_unavailable",
        "message": "The service is temporarily unavailable.",
        "details": {},
        "request_id": "-",
    }
    async with sessionmaker() as session:
        assert await session.scalar(select(Widget.name)) is None
    [record] = [r for r in caplog.records if r.name == "app.core.errors"]
    assert record.getMessage() == "db.deadlock"
    assert (vars(record)["method"], vars(record)["route"]) == (
        "POST",
        "/widgets/{name}/then-deadlock",
    )


async def test_another_database_error_is_still_a_500(client: AsyncClient) -> None:
    """Bug: every operational error read as a deadlock, and retried when it isn't safe to."""
    response = await client.get("/lock-timeout")

    assert response.status_code == 500
    assert response.json()["code"] == "internal_error"
    assert "retry-after" not in response.headers


@pytest.mark.parametrize("escaped", [r"\u0000", r"\ud800"])
async def test_text_the_database_cant_store_is_a_422(
    client: AsyncClient, sessionmaker: SessionMaker, escaped: str
) -> None:
    """A NUL, or half a surrogate pair: valid in JSON (S4-C10's fuzzing). Bug: a 500."""
    response = await client.post(
        "/widgets/named",
        content=f'{{"name": "Widget {escaped}"}}',
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422
    assert body_without_request_id(response) == {
        "code": "validation_error",
        "message": "The request is invalid.",
        "details": {
            "fields": [
                {
                    "loc": [],
                    "message": "The text has a character that can't be saved. "
                    "Remove it and try again.",
                    "type": "unsupported_character",
                }
            ]
        },
    }
    async with sessionmaker() as session:
        assert await session.scalar(select(Widget.name)) is None


async def test_another_data_error_is_still_a_500(client: AsyncClient) -> None:
    """Bug: every data error blamed on the caller's text, hiding a missing check."""
    response = await client.get("/out-of-range")

    assert response.status_code == 500
    assert response.json()["code"] == "internal_error"


async def test_unhandled_exception_is_logged_with_its_traceback(
    client: AsyncClient, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.ERROR, logger="app.core.errors"):
        await client.get("/boom")

    [record] = caplog.records
    assert record.getMessage() == "error.unhandled"
    assert (vars(record)["method"], vars(record)["route"]) == ("GET", "/boom")
    assert record.exc_info is not None
    assert str(record.exc_info[1]) == "database password is hunter2"


async def test_exception_after_the_response_started_is_reraised_not_replaced(
    client: AsyncClient,
) -> None:
    # The 200 and first chunk are already sent; a 500 body can't follow them.
    with pytest.raises(RuntimeError, match="failed after the response started"):
        await client.get("/boom-mid-stream")


async def test_stale_requirement_save_is_409_and_changes_nothing(
    sessionmaker: SessionMaker, session: AsyncSession
) -> None:
    """The first real versioned table (S2-C0a finding 7, DL-170): `get_session` decides the 409."""
    requirement = await RequirementFactory.create_async(title="original")
    app = FastAPI()
    app.state.sessionmaker = sessionmaker
    register_error_handlers(app)

    @app.put("/requirements/{requirement_id}")
    async def retitle_while_someone_else_saves(
        requirement_id: uuid.UUID, request_session: SessionDep
    ) -> None:
        loaded = await request_session.get_one(Requirement, requirement_id)
        await request_session.execute(
            text("UPDATE requirement SET version = version + 1 WHERE id = :id"),
            {"id": requirement_id},
        )
        loaded.title = "lost update"
        await request_session.flush()

    async with api_client(app) as c:
        response = await c.put(f"/requirements/{requirement.id}")

    assert (response.status_code, response.json()) == (409, STALE)
    stored = await session.scalar(select(Requirement.title).where(Requirement.id == requirement.id))
    assert stored == "original"
