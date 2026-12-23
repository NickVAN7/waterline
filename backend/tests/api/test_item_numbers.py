"""An item number in a URL below 1 or past its 32-bit column is a 422, not a 500 (TD-153): a
requirement's or task's `number`, a subtask's `n`, and a revision's `revision_number`; the largest
the column holds is looked up as usual."""

import pytest
from httpx import AsyncClient

from tests.factories.requirement import RequirementFactory
from tests.factories.task import TaskFactory
from tests.support.authz import persona_user, sign_in_as, tenancy

pytestmark = [pytest.mark.anyio, pytest.mark.usefixtures("session")]

TOO_BIG = 2**31
TOO_SMALL = -(2**31) - 1
LARGEST = 2**31 - 1


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", f"/api/projects/PMT/requirements/{TOO_BIG}"),
        ("GET", f"/api/projects/PMT/requirements/1/revisions/{TOO_BIG}"),
        ("GET", f"/api/projects/PMT/tasks/{TOO_BIG}"),
        ("DELETE", f"/api/projects/PMT/tasks/1/subtasks/{TOO_BIG}"),
        ("GET", f"/api/projects/PMT/tasks/{TOO_SMALL}"),
        ("GET", "/api/projects/PMT/requirements/0"),
    ],
)
async def test_a_number_outside_its_range_is_a_422(
    client: AsyncClient, method: str, path: str
) -> None:
    t = await tenancy()
    # PMT-1 and TA-1 exist, so only the number under test can fail.
    await RequirementFactory.create_async(project=t.project, number=1)
    await TaskFactory.create_async(project=t.project, number=1)
    await sign_in_as(client, await persona_user(t, "project_admin"))

    response = await client.request(method, path)

    assert (response.status_code, response.json()["code"]) == (422, "validation_error")


async def test_the_largest_number_the_column_holds_is_a_404(client: AsyncClient) -> None:
    t = await tenancy()
    await sign_in_as(client, await persona_user(t, "project_admin"))

    response = await client.get(f"/api/projects/PMT/requirements/{LARGEST}")

    assert (response.status_code, response.json()["code"]) == (404, "not_found")
