"""Saved filters (design-doc §11, "Lists"; schema-doc "saved_filter"; build plan, S3-C32). Layer 1:
calls no other service. Personal: every read and change is the caller's own, so no action is
authorized beyond seeing the project; not logged (design-doc §10)."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.admin_event import apply_changes
from app.authz.context import AuthzContext
from app.authz.scoping import project_scope
from app.core.errors import FieldError, NotFoundError, ValidationFailedError
from app.core.lists import Filter, FilterType, ListSpec, Page, fetch_page
from app.enums import SavedFilterList
from app.models.project import Project
from app.models.saved_filter import SavedFilter
from app.repositories.project import ProjectRepository
from app.repositories.saved_filter import SavedFilterRepository
from app.schemas.saved_filter import SavedFilterCreate, SavedFilterRead, SavedFilterUpdate

SAVED_FILTERS = ListSpec(
    name="SavedFilter",
    id_column=SavedFilter.id,  # pyright: ignore[reportArgumentType]
    sorts={
        "project": Project.key,  # pyright: ignore[reportArgumentType]
        "list": SavedFilter.list,  # pyright: ignore[reportArgumentType]
        "name": SavedFilter.name,  # pyright: ignore[reportArgumentType]
    },
    default_sort=("project", "list", "name"),
    filters=(
        Filter("project_id", SavedFilter.project_id, FilterType.REFERENCE),  # pyright: ignore[reportArgumentType]
        Filter("list", SavedFilter.list, FilterType.ENUM, enum=SavedFilterList),  # pyright: ignore[reportArgumentType]
    ),
)


def _name(value: str) -> str:
    """The name, trimmed; 422 `missing` on `name` when blank."""
    if not value.strip():
        raise ValidationFailedError([FieldError(("body", "name"), "This is required.", "missing")])
    return value.strip()


def _read(row: SavedFilter, project: Project) -> SavedFilterRead:
    return SavedFilterRead(
        id=row.id,
        project_id=row.project_id,
        project_key=project.key,
        project_name=project.name,
        list=row.list,
        name=row.name,
        query=row.query,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


class SavedFilterService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repository = SavedFilterRepository(session)

    async def list(self, ctx: AuthzContext, query: object) -> Page[SavedFilterRead]:
        page = await fetch_page(
            self.session,
            self.repository.visible(ctx.user_id, project_scope(ctx)),
            SAVED_FILTERS,
            query,  # pyright: ignore[reportArgumentType] -- SAVED_FILTERS.query_model
        )
        rows: list[SavedFilter] = page.items
        return page.with_items([_read(row, row.project) for row in rows])

    async def _own(self, ctx: AuthzContext, filter_id: uuid.UUID) -> SavedFilter:
        row = await self.repository.get_own(ctx.user_id, project_scope(ctx), filter_id)
        if row is None:
            raise NotFoundError
        return row

    async def create(self, ctx: AuthzContext, values: SavedFilterCreate) -> SavedFilterRead:
        """Save the setup. 422 on `project_id` (`not_found`: a project the caller can't see) and
        on `name` (`missing`, `taken` on the same list)."""
        name = _name(values.name)
        project = (
            await self.session.scalars(
                ProjectRepository(self.session)
                .visible(project_scope(ctx))
                .where(Project.id == values.project_id)
            )
        ).one_or_none()
        if project is None:
            raise ValidationFailedError.on(
                ("body", "project_id"), "This project doesn't exist.", "not_found"
            )
        row = SavedFilter(
            user_id=ctx.user_id,
            project_id=project.id,
            list=values.list,
            name=name,
            query=values.query,
        )
        self.session.add(row)
        await self.session.flush()
        return _read(row, project)

    async def rename(
        self, ctx: AuthzContext, filter_id: uuid.UUID, values: SavedFilterUpdate
    ) -> SavedFilterRead:
        """Rename it. 404 unless it's the caller's, of a project they can see; 422 on `name`
        (`missing`, `taken`)."""
        name = _name(values.name)
        row = await self._own(ctx, filter_id)
        # The re-read under the lock unloads the relationship: the project as loaded.
        project = row.project
        await apply_changes(self.session, row, {"name": name})
        return _read(row, project)

    async def delete(self, ctx: AuthzContext, filter_id: uuid.UUID) -> None:
        """Delete it for good. 404 unless it's the caller's, of a project they can see."""
        await self.session.delete(await self._own(ctx, filter_id))
        await self.session.flush()
