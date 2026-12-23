"""Log lines (design-doc §3, "Logging"): both formats, redaction, and `configure_logging`."""

import json
import logging
import re
import sys
from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from starlette.types import Message, Scope

from app.core.logging import JsonFormatter, RedactionFilter, TextFormatter, configure_logging
from app.core.request_context import RequestContextMiddleware, request_id
from app.core.settings import Settings

TIMESTAMP = r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z"


@pytest.fixture(autouse=True)
def _restore_root_logger() -> Iterator[None]:
    root = logging.getLogger()
    handlers, level = root.handlers[:], root.level
    yield
    root.handlers[:] = handlers
    root.setLevel(level)


def record(event: str = "thing.happened", **extra: object) -> logging.LogRecord:
    return logging.getLogger("app.things").makeRecord(
        "app.things", logging.INFO, "things.py", 1, event, (), None, extra=extra
    )


def test_a_json_line_has_the_standard_keys_then_the_extras() -> None:
    with request_id.set("abcdefgh-1234"):
        line = json.loads(JsonFormatter().format(record(count=3, project=None)))

    assert re.fullmatch(TIMESTAMP, line.pop("ts"))
    assert line == {
        "level": "INFO",
        "logger": "app.things",
        "event": "thing.happened",
        "request_id": "abcdefgh-1234",
        "count": 3,
        "project": None,
    }


def test_a_text_line_quotes_only_the_values_that_need_it() -> None:
    line = TextFormatter().format(record(route="/api/{key}", note='two "words"', empty=""))

    assert re.fullmatch(
        TIMESTAMP + r" INFO thing\.happened request_id=- route=/api/\{key\} "
        r'note="two \\"words\\"" empty=""',
        line,
    )


def test_a_line_break_in_a_value_cannot_start_a_new_line() -> None:
    assert "\n" not in TextFormatter().format(record(note="one\ntwo"))


def failed_record() -> logging.LogRecord:
    try:
        raise ValueError("the cause")
    except ValueError:
        return logging.getLogger("app").makeRecord(
            "app", logging.ERROR, "x.py", 1, "error.unhandled", (), sys.exc_info()
        )


def test_an_exception_keeps_its_traceback() -> None:
    failed = failed_record()

    in_json = json.loads(JsonFormatter().format(failed))["exc"]
    first, *rest = TextFormatter().format(failed).splitlines()

    assert in_json.startswith("Traceback")
    assert in_json.endswith("ValueError: the cause")
    assert first.endswith("error.unhandled request_id=-")
    assert rest == in_json.splitlines()


@pytest.mark.parametrize(
    "name",
    ["password", "Authorization", "token_hash", "refresh_token", "cookie", "client_secret", "hash"],
)
@pytest.mark.security
def test_a_field_named_like_a_secret_is_redacted(name: str) -> None:
    original = record(**{name: "hunter2"}, user="ella")

    written = RedactionFilter().filter(original)

    assert vars(written)[name] == "[redacted]"
    assert vars(written)["user"] == "ella"
    assert vars(original)[name] == "hunter2"  # another handler's record is left alone


def log_to_stdout(settings: Settings, capsys: pytest.CaptureFixture[str]) -> list[str]:
    configure_logging(settings)
    logger = logging.getLogger("app.things")
    logger.info("info.event", extra={"password": "hunter2"})
    logger.warning("warning.event")
    return capsys.readouterr().out.splitlines()


def test_json_lines_go_to_stdout_redacted(
    settings: Settings, capsys: pytest.CaptureFixture[str]
) -> None:
    lines = log_to_stdout(settings.model_copy(update={"log_format": "json"}), capsys)

    assert [json.loads(line)["event"] for line in lines] == ["info.event", "warning.event"]
    assert json.loads(lines[0])["password"] == "[redacted]"


def test_the_level_and_the_text_format_are_settings(
    settings: Settings, capsys: pytest.CaptureFixture[str]
) -> None:
    update = {"log_level": "WARNING", "log_format": "text"}

    [line] = log_to_stdout(settings.model_copy(update=update), capsys)

    assert line.endswith("WARNING warning.event request_id=-")


def test_a_second_call_replaces_only_its_own_handler(settings: Settings) -> None:
    other = logging.NullHandler()
    logging.getLogger().addHandler(other)
    configure_logging(settings)
    before = logging.getLogger().handlers[:]

    configure_logging(settings)

    after = logging.getLogger().handlers
    assert len(after) == len(before)
    assert other in after


def test_a_line_that_cannot_be_written_does_not_raise(
    settings: Settings, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    configure_logging(settings)
    monkeypatch.setattr(sys, "stdout", None)

    logging.getLogger("app.things").warning("lost.event")

    assert "Logging error" in capsys.readouterr().err


def app_with_one_route() -> FastAPI:
    app = FastAPI()
    app.add_middleware(RequestContextMiddleware)

    @app.get("/api/projects/{key}")
    async def read(key: str) -> str:
        return key

    return app


@pytest.mark.anyio
async def test_the_access_line_has_the_routes_template_not_the_path(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO, logger="app.access")
    transport = ASGITransport(app=app_with_one_route())
    async with AsyncClient(transport=transport, base_url="https://testserver") as client:
        await client.get("/api/projects/SECRET")

    [line] = [found for found in caplog.records if found.name == "app.access"]
    assert vars(line)["route"] == "/api/projects/{key}"
    assert "SECRET" not in TextFormatter().format(line)


@pytest.mark.anyio
async def test_only_an_http_request_gets_an_access_line(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO, logger="app.access")
    reached: list[str] = []

    async def inner(scope: Scope, receive: object, send: object) -> None:
        reached.append(scope["type"])

    async def receive() -> Message:
        raise AssertionError("not read")

    async def send(message: Message) -> None:
        raise AssertionError("not sent")

    await RequestContextMiddleware(inner)({"type": "lifespan"}, receive, send)

    assert reached == ["lifespan"]
    assert not [found for found in caplog.records if found.name == "app.access"]
