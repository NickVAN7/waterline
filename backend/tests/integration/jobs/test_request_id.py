"""A job's log lines carry the ID of the request that enqueued it (design-doc §13)."""

import logging

import pytest
from sqlalchemy import URL

from app.core.db import SessionMaker
from app.core.request_context import request_id
from app.jobs.enqueue import enqueue_ping
from app.jobs.worker import run_worker

pytestmark = [
    pytest.mark.anyio,
    pytest.mark.concurrency("procrastinate_jobs", "procrastinate_workers"),
]


async def test_a_job_logs_with_its_requests_id(
    concurrency: SessionMaker, migrated_database: URL, caplog: pytest.LogCaptureFixture
) -> None:
    seen: list[str] = []

    class Recorder(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            seen.append(request_id.get())

    async with concurrency() as session:
        with request_id.set("abcdefgh-1234"):
            await enqueue_ping(session, "hello", queueing_lock="ping")
        await session.commit()
    logger, recorder = logging.getLogger("app.jobs.tasks.ping"), Recorder()
    logger.addHandler(recorder)
    try:
        with caplog.at_level(logging.INFO, logger="app.jobs.tasks.ping"):
            await run_worker(migrated_database, wait=False, install_signal_handlers=False)
    finally:
        logger.removeHandler(recorder)

    assert seen == ["abcdefgh-1234"]
