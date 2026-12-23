"""`saved_filter` constraints (schema-doc "saved_filter")."""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import SavedFilterList
from tests.factories.project import ProjectFactory
from tests.factories.saved_filter import SavedFilterFactory
from tests.factories.user import UserFactory

pytestmark = pytest.mark.anyio


async def test_a_name_is_unique_per_user_project_and_list(session: AsyncSession) -> None:
    user = await UserFactory.create_async()
    project = await ProjectFactory.create_async()
    await SavedFilterFactory.create_async(user=user, project=project, name="Mine")

    with pytest.raises(IntegrityError, match="uq_saved_filter_user_id_project_id_list_name"):
        await SavedFilterFactory.create_async(user=user, project=project, name="Mine")


async def test_a_name_can_repeat_on_another_list_project_or_user(session: AsyncSession) -> None:
    user = await UserFactory.create_async()
    project = await ProjectFactory.create_async()
    await SavedFilterFactory.create_async(user=user, project=project, name="Mine")
    await SavedFilterFactory.create_async(
        user=user, project=project, name="Mine", list=SavedFilterList.REQUIREMENTS
    )
    await SavedFilterFactory.create_async(user=user, name="Mine")
    await SavedFilterFactory.create_async(project=project, name="Mine")

    count = await session.scalar(text("SELECT count(*) FROM saved_filter WHERE name = 'Mine'"))
    assert count == 4


async def test_the_list_is_one_of_the_project_lists(session: AsyncSession) -> None:
    row = await SavedFilterFactory.create_async()

    with pytest.raises(IntegrityError, match="ck_saved_filter_list"):
        await session.execute(
            text("UPDATE saved_filter SET list = 'board' WHERE id = :id"), {"id": row.id}
        )


async def test_the_list_is_no_longer_trash(session: AsyncSession) -> None:
    """Dropped in S4-C15 (TD-149): Trash has no filter bar."""
    row = await SavedFilterFactory.create_async()

    with pytest.raises(IntegrityError, match="ck_saved_filter_list"):
        await session.execute(
            text("UPDATE saved_filter SET list = 'trash' WHERE id = :id"), {"id": row.id}
        )
