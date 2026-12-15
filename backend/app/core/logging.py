"""Log output for the API and the worker (design-doc §3, "Logging"): one line per record on
stdout, an event name with fields, each with the request's ID."""

import copy
import json
import logging
import re
import sys
from datetime import UTC, datetime
from typing import Any, override

from app.core.request_context import request_id
from app.core.settings import Settings

_SECRET_NAME = re.compile("password|token|authorization|cookie|secret|hash", re.IGNORECASE)
_NEEDS_QUOTES = re.compile(r'[\s"=]|^$')

# What every record has, so anything else on one was passed in `extra`.
_STANDARD = frozenset(vars(logging.makeLogRecord({}))) | {"message", "asctime"}


def _extras(record: logging.LogRecord) -> dict[str, Any]:
    return {name: value for name, value in vars(record).items() if name not in _STANDARD}


def _timestamp(record: logging.LogRecord) -> str:
    created = datetime.fromtimestamp(record.created, UTC)
    return created.isoformat(timespec="milliseconds").replace("+00:00", "Z")


class RedactionFilter(logging.Filter):
    """Writes `[redacted]` for an extra field named like a secret. Defends against a secret logged
    as a field by mistake; one inside another field's value, the event, or a traceback is out of
    scope."""

    @override
    def filter(self, record: logging.LogRecord) -> logging.LogRecord:
        secrets = [name for name in _extras(record) if _SECRET_NAME.search(name)]
        if not secrets:
            return record
        record = copy.copy(record)  # other handlers share the original
        vars(record).update(dict.fromkeys(secrets, "[redacted]"))
        return record


class JsonFormatter(logging.Formatter):
    @override
    def format(self, record: logging.LogRecord) -> str:
        line: dict[str, Any] = {
            "ts": _timestamp(record),
            "level": record.levelname,
            "logger": record.name,
            "event": record.getMessage(),
            "request_id": request_id.get(),
            **_extras(record),
        }
        if record.exc_info:
            line["exc"] = self.formatException(record.exc_info)
        return json.dumps(line, default=str)


class TextFormatter(logging.Formatter):
    @override
    def format(self, record: logging.LogRecord) -> str:
        fields = {"request_id": request_id.get(), **_extras(record)}
        words = [_timestamp(record), record.levelname, record.getMessage()]
        words += [f"{name}={self._value(value)}" for name, value in fields.items()]
        line = " ".join(words)
        if record.exc_info:
            line += "\n" + self.formatException(record.exc_info)
        return line

    @staticmethod
    def _value(value: object) -> str:
        text = str(value)
        return json.dumps(text) if _NEEDS_QUOTES.search(text) else text


class _StdoutHandler(logging.Handler):
    """The one handler `configure_logging` owns. It looks `sys.stdout` up for each line, where a
    `StreamHandler` would keep the one it was made with."""

    @override
    def emit(self, record: logging.LogRecord) -> None:
        try:
            sys.stdout.write(self.format(record) + "\n")
            sys.stdout.flush()
        except Exception:
            self.handleError(record)


def configure_logging(settings: Settings) -> None:
    """Send the root logger's records to stdout in the configured format and level. A second call
    replaces the first's handler, and never touches another's (pytest's `caplog`)."""
    handler = _StdoutHandler()
    handler.addFilter(RedactionFilter())
    handler.setFormatter(JsonFormatter() if settings.log_format == "json" else TextFormatter())
    root = logging.getLogger()
    for existing in [h for h in root.handlers if isinstance(h, _StdoutHandler)]:
        root.removeHandler(existing)
    root.addHandler(handler)
    root.setLevel(settings.log_level)
