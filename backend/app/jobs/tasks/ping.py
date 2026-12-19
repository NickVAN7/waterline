"""A trivial job for checking the queue end to end."""

import logging

from app.core import request_context
from app.jobs import task_names
from app.jobs.app import jobs_app

logger = logging.getLogger(__name__)


@jobs_app.task(name=task_names.PING)
async def ping(message: str, request_id: str = "-") -> None:
    with request_context.request_id.set(request_id):
        logger.info("job.ping", extra={"ping_message": message})
