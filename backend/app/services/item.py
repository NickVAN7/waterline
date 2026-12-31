"""What the requirement and task services share: loading an item by its project's key and its
number, and locking its row (S5-C0d)."""

import uuid
from typing import Protocol, cast

from sqlalchemy.ext.asyncio import AsyncSession

from app.authz.target import Target, project_target
from app.core.errors import NotFoundError
from app.models.project import Project
from app.models.requirement import Requirement
from app.models.task import Task
from app.repositories.project import ProjectRepository


class ItemRepository[M: (Requirement, Task)](Protocol):
    async def get_by_number(self, project_id: uuid.UUID, number: int, /) -> M | None: ...
    async def get_deleted_by_number(self, project_id: uuid.UUID, number: int, /) -> M | None: ...
    async def lock(self, item: M, /) -> None: ...


class ItemService[M: (Requirement, Task)]:
    def __init__(self, session: AsyncSession, items: ItemRepository[M]) -> None:
        self.session = session
        # Not `repository`: a subclass's own is its full repository, which can't narrow this one.
        self._items = items

    async def load(self, key: str, number: int) -> tuple[M, Target] | None:
        """The item `number` in project `key`, as a target inside its project."""
        project = await ProjectRepository(self.session).get_by_key(key)
        if project is None:
            return None
        item = await self._items.get_by_number(project.id, number)
        return None if item is None else (item, project_target(project, item))

    async def load_deleted(self, key: str, number: int) -> tuple[M, Target] | None:
        """The item `number` in project `key` if it's in the trash, as a target inside its
        project."""
        project = await ProjectRepository(self.session).get_by_key(key)
        if project is None:
            return None
        item = await self._items.get_deleted_by_number(project.id, number)
        return None if item is None else (item, project_target(project, item))

    async def _project(self, item: M) -> Project:
        # A foreign key, so never None; the loader's project, an identity-map hit.
        return cast(Project, await self.session.get(Project, item.project_id))

    async def _lock_live(self, item: M) -> None:
        """Lock the row and read it again; one deleted meanwhile is a 404."""
        await self._items.lock(item)
        if item.deleted_at is not None:
            raise NotFoundError
