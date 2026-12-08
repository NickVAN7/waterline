"""Saved filters (schema-doc "saved_filter"): always the caller's own, of projects they can see."""

import uuid

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import contains_eager

from app.authz.scoping import Scope
from app.models.project import Project
from app.models.saved_filter import SavedFilter
from app.repositories.project import in_scope


class SavedFilterRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    def visible(self, user_id: uuid.UUID, scope: Scope) -> Select[SavedFilter]:
        """The user's saved filters of projects in `scope` (their `project_scope`), each project
        loaded: one of a project they can no longer open stays, left out (schema-doc)."""
        return (
            select(SavedFilter)
            .join(Project, SavedFilter.project_id == Project.id)
            .options(contains_eager(SavedFilter.project))
            .where(SavedFilter.user_id == user_id, in_scope(scope))
        )

    async def get_own(
        self, user_id: uuid.UUID, scope: Scope, filter_id: uuid.UUID
    ) -> SavedFilter | None:
        return (
            await self.session.scalars(
                self.visible(user_id, scope).where(SavedFilter.id == filter_id)
            )
        ).one_or_none()
