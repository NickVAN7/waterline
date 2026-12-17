"""HTTP error responses in the standard `{code, message, details, request_id}` shape (build-plan,
"API foundations").

Services and repositories raise an `AppError` subclass; the handlers registered here turn it,
FastAPI's request validation errors, and Starlette's own HTTP errors (unknown route, wrong
method) into that shape; anything else becomes a 500 in the same shape.
Clients branch on `code`, never on `message`.
"""

import logging
from dataclasses import dataclass
from typing import Any, ClassVar, Self, cast

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.exc import DataError, IntegrityError, OperationalError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.request_context import request_id, route_template

logger = logging.getLogger(__name__)


class ErrorBody(BaseModel):
    """The body of every error response. `details` depends on `code` (e.g. `fields` for
    `validation_error`). `request_id` is the response's `X-Request-ID`."""

    code: str
    message: str
    details: dict[str, Any]
    request_id: str


def error_body(
    code: str, message: str, details: dict[str, object] | None = None
) -> dict[str, object]:
    return {
        "code": code,
        "message": message,
        "details": details or {},
        "request_id": request_id.get(),
    }


def error_response(
    status_code: int, code: str, message: str, details: dict[str, object] | None = None
) -> JSONResponse:
    return JSONResponse(status_code=status_code, content=error_body(code, message, details))


# --- Errors the app raises --------------------------------------------------------------------


@dataclass(frozen=True)
class FieldError:
    """One invalid field: where it is (`("query", "sort")`, `("body", "email")`), what's wrong in
    words, and a machine-readable type (`taken`, `invalid_sort`, ...)."""

    loc: tuple[str | int, ...]
    message: str
    type: str


class AppError(Exception):
    """Base for errors that map to an HTTP response. Subclasses set the status, code, and
    default message; a raise site may pass a more specific message, code, or details."""

    status_code: ClassVar[int] = status.HTTP_500_INTERNAL_SERVER_ERROR
    code: ClassVar[str] = "internal_error"
    message: ClassVar[str] = "Something went wrong."

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        details: dict[str, object] | None = None,
    ) -> None:
        self.error_message = message or self.message
        self.error_code = code or self.code
        self.details = details or {}
        super().__init__(self.error_message)


class UnauthorizedError(AppError):
    """No valid session (none sent, unknown, expired, or its user deactivated), or a failed
    sign-in (`invalid_credentials`)."""

    status_code = status.HTTP_401_UNAUTHORIZED
    code = "not_authenticated"
    message = "Sign in to continue."


class NotFoundError(AppError):
    """The entity doesn't exist, or the caller may not see it (404, not 403, so existence
    isn't leaked; design-doc §5)."""

    status_code = status.HTTP_404_NOT_FOUND
    code = "not_found"
    message = "Not found."


class ForbiddenError(AppError):
    """The caller can see the entity but may not do this to it. A specific code (e.g.
    `password_change_required`) tells the client what to do next."""

    status_code = status.HTTP_403_FORBIDDEN
    code = "forbidden"
    message = "You don't have permission to do this."


class ValidationFailedError(AppError):
    """422 `validation_error` raised by the app (a query value the endpoint can't use, a
    constraint violation), in the same shape as FastAPI's request validation: one
    `{loc, message, type}` entry per field in `details.fields`, so the frontend has one parser."""

    status_code = status.HTTP_422_UNPROCESSABLE_CONTENT
    code = "validation_error"
    message = "The request is invalid."

    def __init__(self, fields: list[FieldError], message: str | None = None) -> None:
        super().__init__(
            message,
            details={
                "fields": [
                    {"loc": list(field.loc), "message": field.message, "type": field.type}
                    for field in fields
                ]
            },
        )

    @classmethod
    def on(cls, loc: tuple[str | int, ...], message: str, type_: str) -> Self:
        """The error for one invalid field."""
        return cls([FieldError(loc, message, type_)])


class ServiceUnavailableError(AppError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    code = "service_unavailable"
    message = "The service is temporarily unavailable."


# --- Stale rows: 409 for a version conflict, 404 for a row that's gone (decided in get_session) --


class StaleRowError(AppError):
    """Someone else saved the item after this client loaded it."""

    status_code = status.HTTP_409_CONFLICT
    code = "stale_version"
    message = "This item was changed by someone else after you loaded it. Reload it and try again."


# --- Handlers ---------------------------------------------------------------------------------


async def app_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    return app_error_handler_response(cast(AppError, exc))  # registered for AppError only


def violated_constraint(exc: IntegrityError) -> str | None:
    """The name of the constraint an `IntegrityError` reports (psycopg's diagnostics), if any."""
    diag = getattr(exc.orig, "diag", None)
    name = getattr(diag, "constraint_name", None)
    return name if isinstance(name, str) else None


async def integrity_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """A constraint violation the registry maps (`app.state.constraint_errors`, built from each
    constraint's `user_error(...)`) is a 422 field error; any other is a 500, logged, as if
    unhandled (build plan, "Errors from constraints")."""
    exc = cast(IntegrityError, exc)
    registry: dict[str, Any] = getattr(request.app.state, "constraint_errors", {})
    name = violated_constraint(exc)
    mapped = registry.get(name) if name else None
    if mapped is None:
        # Only the constraint name and Postgres's primary message: its DETAIL, and the
        # traceback's statement text, can hold the clashing value (a token's hash, an email).
        diag = getattr(exc.orig, "diag", None)
        logger.error(
            "error.unmapped_constraint",
            extra={
                "constraint": name,
                "pg_message": getattr(diag, "message_primary", None),
                "method": request.method,
                "route": route_template(request.scope),
            },
        )
        return error_response(
            status.HTTP_500_INTERNAL_SERVER_ERROR, AppError.code, AppError.message
        )
    return app_error_handler_response(ValidationFailedError([mapped.as_field_error()]))


def app_error_handler_response(exc: AppError) -> JSONResponse:
    return error_response(exc.status_code, exc.error_code, exc.error_message, exc.details)


async def validation_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    """422 with one entry per invalid field, so the UI can show each next to its input."""
    exc = cast(RequestValidationError, exc)
    fields = [
        {"loc": list(error["loc"]), "message": error["msg"], "type": error["type"]}
        for error in exc.errors()
    ]
    return error_response(
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        "validation_error",
        "The request is invalid.",
        {"fields": jsonable_encoder(fields)},
    )


_HTTP_CODES: dict[int, tuple[str, str]] = {
    status.HTTP_404_NOT_FOUND: (NotFoundError.code, NotFoundError.message),
    status.HTTP_405_METHOD_NOT_ALLOWED: ("method_not_allowed", "Method not allowed."),
}


async def http_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    """Starlette's own errors (an unknown route, a wrong method) in the standard shape."""
    exc = cast(StarletteHTTPException, exc)
    code, message = _HTTP_CODES.get(exc.status_code, ("http_error", str(exc.detail)))
    response = error_response(exc.status_code, code, message)
    if exc.headers:
        response.headers.update(exc.headers)
    return response


class UnhandledErrorMiddleware:
    """An exception no handler covers becomes a 500 `internal_error` in the standard body, and is
    logged here with its traceback; nothing about it reaches the client. (Starlette's fallback
    returns plain text.) If the response has already started, the status can't change: the
    exception is re-raised for the server to log and close the connection."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def send_tracking_start(message: Message) -> None:
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        try:
            await self.app(scope, receive, send_tracking_start)
        except Exception:
            if started:
                raise
            logger.exception(
                "error.unhandled",
                extra={"method": scope["method"], "route": route_template(scope)},
            )
            response = error_response(
                status.HTTP_500_INTERNAL_SERVER_ERROR, AppError.code, AppError.message
            )
            await response(scope, receive, send)


DEADLOCK_DETECTED = "40P01"


async def operational_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """A deadlock Postgres broke is a 503 with `Retry-After: 1`: the request's transaction was
    rolled back, so a retry is safe (the handoff's Package 4 item 4, interim for TD-83). Any other
    is re-raised, a 500 as if unhandled."""
    exc = cast(OperationalError, exc)
    if getattr(exc.orig, "sqlstate", None) != DEADLOCK_DETECTED:
        raise exc
    logger.warning(
        "db.deadlock", extra={"method": request.method, "route": route_template(request.scope)}
    )
    response = app_error_handler_response(ServiceUnavailableError())
    response.headers["Retry-After"] = "1"
    return response


async def unstorable_text_handler(_request: Request, exc: Exception) -> JSONResponse:
    """Text Postgres can't store, wherever it was sent (a body, a search), is a 422 that names no
    field: the error doesn't say which. It's a NUL, which the driver refuses, or half of a
    surrogate pair, which isn't UTF-8 (both are valid in JSON). Any other data error is
    re-raised, a 500 as if unhandled."""
    if isinstance(exc, DataError) and "NUL" not in str(exc.orig):
        raise exc
    message = "The text has a character that can't be saved. Remove it and try again."
    return app_error_handler_response(
        ValidationFailedError.on((), message, "unsupported_character")
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, app_error_handler)
    app.add_exception_handler(IntegrityError, integrity_error_handler)
    app.add_exception_handler(OperationalError, operational_error_handler)
    app.add_exception_handler(DataError, unstorable_text_handler)
    app.add_exception_handler(UnicodeEncodeError, unstorable_text_handler)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    app.add_exception_handler(StarletteHTTPException, http_error_handler)
    app.add_middleware(UnhandledErrorMiddleware)
