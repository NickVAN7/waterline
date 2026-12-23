"""The API test client (testing-strategy.md, "Specialized tests")."""

from typing import Any

from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient, Response

# https: httpx won't send the `Secure` session cookie over http, which would make a signed-in
# test silently unauthenticated.
BASE_URL = "https://testserver"


def api_client(app: FastAPI) -> AsyncClient:
    """A client for `app` that, like a browser, sends this site's `Origin` with every request,
    so mutating requests pass the `Origin` check. A test of the check overrides the header.

    It also sends one fixed `X-Request-ID`, which the app keeps, so a test can still compare two
    whole error bodies (a hidden item's 404 and a missing one's)."""
    return AsyncClient(
        transport=ASGITransport(app=app),
        base_url=BASE_URL,
        headers={"Origin": BASE_URL, "X-Request-ID": "test-request-id"},
    )


def body_without_request_id(response: Response) -> dict[str, Any]:
    """An error body to compare whole, less its `request_id` (that it equals the
    header is `tests/api/test_request_id.py`'s)."""
    body = response.json()
    del body["request_id"]
    return body
