"""Each request's ID and its access line (design-doc §3, "Logging").

`RequestContextMiddleware` is the outermost middleware, so every response has the ID: the request
guard's 403 and the standard 500 included.
"""

import logging
import re
import time
import uuid
from contextvars import ContextVar

from fastapi import status
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger("app.access")

# `-` outside a request. A job sets it to the ID of the request that enqueued it.
request_id: ContextVar[str] = ContextVar("request_id", default="-")

_HEADER = b"x-request-id"
_INBOUND_ID = re.compile(rb"[A-Za-z0-9-]{8,64}")


def route_template(scope: Scope) -> str:
    """The matched route's template (`/projects/{key}`), never the raw path, which holds keys
    and IDs; `unmatched` when no route was reached."""
    return getattr(scope.get("route"), "path", "unmatched")


def _id_for(scope: Scope) -> str:
    """The inbound ID when it's well-formed and sent once, else a new one."""
    sent = [value for key, value in scope["headers"] if key == _HEADER]
    if len(sent) == 1 and _INBOUND_ID.fullmatch(sent[0]):
        return sent[0].decode("ascii")
    return str(uuid.uuid7())


class RequestContextMiddleware:
    """Sets `request_id` for the request, returns it as `X-Request-ID`, and logs one
    `http.request` line once the response is sent (or the app raised, or the client left).

    The inbound pattern defends against a header that forges log lines or fills the log; a caller
    reusing another request's ID is out of scope: nothing is looked up by it."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        current = _id_for(scope)
        started = time.perf_counter()
        status_code = status.HTTP_500_INTERNAL_SERVER_ERROR  # if it raises before responding
        ended: float | None = None

        async def send_with_id(message: Message) -> None:
            nonlocal status_code, ended
            if message["type"] == "http.response.start":
                status_code = message["status"]
                headers = [*message.get("headers", []), (_HEADER, current.encode("ascii"))]
                message = {**message, "headers": headers}
            await send(message)
            if message["type"] == "http.response.body" and not message.get("more_body", False):
                ended = time.perf_counter()

        with request_id.set(current):
            try:
                await self.app(scope, receive, send_with_id)
            finally:
                logger.log(
                    logging.WARNING if status_code >= 500 else logging.INFO,
                    "http.request",
                    extra={
                        "method": scope["method"],
                        "route": route_template(scope),
                        "status": status_code,
                        "duration_ms": int(((ended or time.perf_counter()) - started) * 1000),
                    },
                )
