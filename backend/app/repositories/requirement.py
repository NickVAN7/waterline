"""Requirements (schema-doc "Requirements"; design-doc §6)."""

import uuid
from collections.abc import Collection
from datetime import datetime
from typing import cast

from sqlalchemy import (
    DateTime,
    Select,
    String,
    Uuid,
    column,
    exists,
    false,
    literal,
    or_,
    select,
    union_all,
)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload
from sqlalchemy.sql.expression import ColumnClause

from app.core.base_model import INCLUDE_DELETED
from app.enums import (
    ApprovalEntityType,
    ApprovalRequestStatus,
    ApprovalState,
    TaskStatus,
    TrashItemType,
)
from app.models.approval import ApprovalRequest
from app.models.project import Project
from app.models.requirement import Requirement, RequirementRevision
from app.models.task import Task

# The project trash's rows (design-doc §9): one per deleted item, whatever its table, so the list
# filters, sorts, and pages them together (`TRASH`). Unqualified, so they name the columns of the
# one union `trash()` selects from; each table's part selects these three.
TRASH_TYPE: ColumnClause[str] = column("type", String)
TRASH_ID: ColumnClause[uuid.UUID] = column("id", Uuid)
TRASH_DELETED_AT: ColumnClause[datetime] = column("deleted_at", DateTime(timezone=True))


# The requirement tree's filters that read other tables (S3-C10), as `EXISTS`, never a join, so a
# requirement is listed once (DL-35).
HAS_TASKS = (
    select(Task.id)
    .where(
        Task.requirement_id == Requirement.id,
        Task.deleted_at.is_(None),
        # Left out of the coverage counts, so of "has tasks" too (owner, Nov 25, 2026).
        Task.status != TaskStatus.CANCELLED,
    )
    .exists()
)
AWAITING_APPROVAL = (
    select(ApprovalRequest.id)
    .where(
        ApprovalRequest.entity_type == ApprovalEntityType.REQUIREMENT,
        ApprovalRequest.entity_id == Requirement.id,
        ApprovalRequest.status == ApprovalRequestStatus.PENDING,
    )
    .exists()
)


def with_approval_state(
    statement: Select[Requirement], states: list[ApprovalState]
) -> Select[Requirement]:
    """The requirements in any of these approval states (the tree's `approval` filter)."""
    conditions = {
        ApprovalState.AWAITING: AWAITING_APPROVAL,
        ApprovalState.APPROVED: Requirement.approved_revision_id.is_not(None),
        ApprovalState.NOT_APPROVED: Requirement.approved_revision_id.is_(None),
    }
    return statement.where(or_(*(conditions[state] for state in states)))


class RequirementRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_number(self, project_id: uuid.UUID, number: int) -> Requirement | None:
        """The project's requirement with this number; a deleted one is hidden (design-doc §9)."""
        return await self.session.scalar(
            select(Requirement).where(
                Requirement.project_id == project_id, Requirement.number == number
            )
        )

    async def get_deleted_by_number(self, project_id: uuid.UUID, number: int) -> Requirement | None:
        """The project's requirement with this number if it's in the trash (design-doc §9)."""
        return await self.session.scalar(
            select(Requirement)
            .where(
                Requirement.project_id == project_id,
                Requirement.number == number,
                Requirement.deleted_at.is_not(None),
            )
            .execution_options(**{INCLUDE_DELETED: True})
        )

    async def get_many_in_project(
        self, project_id: uuid.UUID, requirement_ids: Collection[uuid.UUID]
    ) -> dict[uuid.UUID, Requirement]:
        """The project's requirements with these IDs, by ID, deleted ones included: History
        names a moved requirement's parent, a deleted one with its badge (DL-276)."""
        if not requirement_ids:
            return {}
        requirements = await self.session.scalars(
            select(Requirement)
            .where(Requirement.project_id == project_id, Requirement.id.in_(requirement_ids))
            .execution_options(**{INCLUDE_DELETED: True})
        )
        return {requirement.id: requirement for requirement in requirements}

    async def get_in_project(
        self,
        project_id: uuid.UUID,
        requirement_id: uuid.UUID,
        *,
        hold: bool = False,
        include_deleted: bool = False,
    ) -> Requirement | None:
        """The requirement with this ID if it's in the project; a deleted one is hidden unless
        `include_deleted` (a task naming its requirement in the trash, DL-438). With `hold`, it's
        held `FOR SHARE` until the transaction ends, so a delete waits (TD-71)."""
        statement = select(Requirement).where(
            Requirement.project_id == project_id, Requirement.id == requirement_id
        )
        if include_deleted:
            statement = statement.execution_options(**{INCLUDE_DELETED: True})
        return await self.session.scalar(
            statement.with_for_update(read=True) if hold else statement
        )

    async def last_sibling_rank(
        self, project_id: uuid.UUID, parent_id: uuid.UUID | None
    ) -> str | None:
        """The rank of the last of the parent's children (top level with None), if any."""
        return await self.session.scalar(
            select(Requirement.rank)
            .where(
                Requirement.project_id == project_id,
                Requirement.parent_requirement_id.is_(None)
                if parent_id is None
                else Requirement.parent_requirement_id == parent_id,
            )
            .order_by(Requirement.rank.desc())
            .limit(1)
        )

    def in_project(self, project_id: uuid.UUID) -> Select[Requirement]:
        """The project's live requirements, for the tree's filters and order (`fetch_ranked`)."""
        return select(Requirement).where(Requirement.project_id == project_id)

    async def missing_ancestors(self, rows: Collection[Requirement]) -> list[Requirement]:
        """The live ancestors of these requirements that aren't among them (a recursive query):
        a filtered tree's context (DL-351)."""
        ids = {row.id for row in rows}
        parents = {row.parent_requirement_id for row in rows} - ids - {None}
        if not parents:
            return []
        chain = (
            select(Requirement.id, Requirement.parent_requirement_id)
            .where(Requirement.id.in_(parents))
            .cte(recursive=True)
        )
        chain = chain.union_all(
            select(Requirement.id, Requirement.parent_requirement_id).join(
                chain, Requirement.id == chain.c.parent_requirement_id
            )
        )
        found = await self.session.scalars(
            select(Requirement).where(Requirement.id.in_(select(chain.c.id)))
        )
        return [row for row in found if row.id not in ids]

    async def lock(self, requirement: Requirement) -> None:
        """Re-read the requirement's row, in the trash or not, and hold it until the transaction
        ends; the caller checks `deleted_at`, which a delete or restore may have changed."""
        await self.session.execute(
            select(Requirement)
            .where(Requirement.id == requirement.id)
            .with_for_update()
            .execution_options(populate_existing=True, **{INCLUDE_DELETED: True})
        )

    async def lock_children(
        self, parent_ids: Collection[uuid.UUID], *, deleted_at: datetime | None = None
    ) -> list[Requirement]:
        """The parents' live children (or, with `deleted_at`, those deleted at that moment),
        locked, in `(rank, id)` order. Locking a level before reading the next means a child
        created under a locked row is either seen or waits (its parent is held `FOR SHARE`)."""
        return list(
            await self.session.scalars(
                select(Requirement)
                .where(
                    Requirement.parent_requirement_id.in_(parent_ids),
                    Requirement.deleted_at.is_(None)
                    if deleted_at is None
                    else Requirement.deleted_at == deleted_at,
                )
                .order_by(Requirement.rank, Requirement.id)
                .with_for_update()
                .execution_options(populate_existing=True, **{INCLUDE_DELETED: True})
            )
        )

    async def has_children(self, requirement_id: uuid.UUID) -> bool:
        """Whether a live requirement sits directly below this one."""
        child = await self.session.scalar(
            select(Requirement.id)
            .where(Requirement.parent_requirement_id == requirement_id)
            .limit(1)
        )
        return child is not None

    async def live_descendants(self, requirement_id: uuid.UUID) -> list[Requirement]:
        """Every live requirement below this one (a recursive query, never Python recursion)."""
        chain = (
            select(Requirement.id)
            .where(Requirement.parent_requirement_id == requirement_id)
            .cte(recursive=True)
        )
        chain = chain.union_all(
            select(Requirement.id).join(chain, Requirement.parent_requirement_id == chain.c.id)
        )
        return list(
            await self.session.scalars(
                select(Requirement).join(chain, Requirement.id == chain.c.id)
            )
        )

    async def deleted_with(
        self, roots: Collection[Requirement]
    ) -> list[tuple[uuid.UUID, Requirement]]:
        """For each requirement in the trash, the descendants deleted in the same action (the
        same `deleted_at`, design-doc §9), as `(root id, descendant)`."""
        chain = (
            select(Requirement.id.label("root"), Requirement.id, Requirement.deleted_at)
            .where(Requirement.id.in_([r.id for r in roots]))
            .cte(recursive=True)
        )
        chain = chain.union_all(
            select(chain.c.root, Requirement.id, Requirement.deleted_at).join(
                chain,
                (Requirement.parent_requirement_id == chain.c.id)
                & (Requirement.deleted_at == chain.c.deleted_at),
            )
        )
        rows = await self.session.execute(
            select(chain.c.root, Requirement)
            .join(Requirement, Requirement.id == chain.c.id)
            .where(chain.c.id != chain.c.root)
            .execution_options(**{INCLUDE_DELETED: True})
        )
        return [(root, requirement) for root, requirement in rows]

    def trash_rows(
        self, project_id: uuid.UUID, reporter_id: uuid.UUID | None, *, empty: bool = False
    ) -> Select[str, uuid.UUID, datetime | None]:
        """The project's requirements in the trash as the trash's rows; with `reporter_id`, only
        that reporter's never-approved ones (design-doc §9: each user sees what they may
        restore); with `empty`, none."""
        statement = select(
            literal(TrashItemType.REQUIREMENT.value).label("type"),
            Requirement.id,
            Requirement.deleted_at,
        ).where(Requirement.project_id == project_id, Requirement.deleted_at.is_not(None))
        if empty:
            statement = statement.where(false())
        if reporter_id is not None:
            statement = statement.where(
                Requirement.reporter_id == reporter_id, Requirement.approved_revision_id.is_(None)
            )
        return statement

    def trash(self, *parts: Select[str, uuid.UUID, datetime | None]) -> Select[uuid.UUID]:
        """The trash's item IDs from each table's part (its `TRASH_TYPE`, `TRASH_ID`, and
        `TRASH_DELETED_AT`), still paged as asked."""
        rows = union_all(*parts).subquery("trash")
        return select(rows.c.id).execution_options(**{INCLUDE_DELETED: True})

    def revisions(self, requirement_id: uuid.UUID) -> Select[RequirementRevision]:
        """The requirement's revisions, with their authors (the feed orders them)."""
        return (
            select(RequirementRevision)
            .where(RequirementRevision.requirement_id == requirement_id)
            .options(joinedload(RequirementRevision.creator))
        )

    async def revision(
        self, requirement_id: uuid.UUID, revision_number: int
    ) -> RequirementRevision | None:
        """The requirement's revision `revision_number`, with its author."""
        return await self.session.scalar(
            self.revisions(requirement_id).where(
                RequirementRevision.revision_number == revision_number
            )
        )

    async def revision_numbers(
        self, requirement_ids: Collection[uuid.UUID], revision_ids: Collection[uuid.UUID]
    ) -> dict[uuid.UUID, int]:
        """The numbers of these requirements' revisions with these IDs, by ID (DL-276)."""
        if not revision_ids:
            return {}
        rows = await self.session.execute(
            select(RequirementRevision.id, RequirementRevision.revision_number).where(
                RequirementRevision.requirement_id.in_(requirement_ids),
                RequirementRevision.id.in_(revision_ids),
            )
        )
        return dict(rows.all())

    async def revision_number(self, revision_id: uuid.UUID) -> int:
        """The number of a revision that exists (the current one)."""
        number = await self.session.scalar(
            select(RequirementRevision.revision_number).where(RequirementRevision.id == revision_id)
        )
        return cast(int, number)

    async def siblings(
        self, project_id: uuid.UUID, parent_id: uuid.UUID | None, *, excluding: uuid.UUID
    ) -> list[tuple[uuid.UUID, str]]:
        """The parent's other children (top level with None), `(id, rank)` in `(rank, id)`
        order."""
        rows = await self.session.execute(
            select(Requirement.id, Requirement.rank)
            .where(
                Requirement.project_id == project_id,
                Requirement.parent_requirement_id.is_(None)
                if parent_id is None
                else Requirement.parent_requirement_id == parent_id,
                Requirement.id != excluding,
            )
            .order_by(Requirement.rank, Requirement.id)
        )
        return [(id_, rank) for id_, rank in rows]

    async def ancestors(self, requirement: Requirement) -> list[tuple[int, str]]:
        """The requirement's live ancestors' numbers and titles, root first (DL-328; a recursive
        query). A live requirement's ancestors are all live: a delete moves its children up or
        takes them with it, and a restore under a parent in the trash goes to the top (DL-217)."""
        chain = (
            select(Requirement.parent_requirement_id, literal(1).label("depth"))
            .where(Requirement.id == requirement.id)
            .cte(recursive=True)
        )
        chain = chain.union_all(
            select(Requirement.parent_requirement_id, (chain.c.depth + 1).label("depth")).join(
                chain, Requirement.id == chain.c.parent_requirement_id
            )
        )
        rows = await self.session.execute(
            select(Requirement.number, Requirement.title)
            .join(chain, Requirement.id == chain.c.parent_requirement_id)
            .order_by(chain.c.depth.desc())
        )
        return [(number, title) for number, title in rows]

    async def is_in_ancestry(self, requirement_id: uuid.UUID, of: uuid.UUID) -> bool:
        """Whether `requirement_id` is `of` or one of its ancestors (a recursive query, so the
        depth a user can build never reaches Python's recursion limit)."""
        chain = (
            select(Requirement.id, Requirement.parent_requirement_id)
            .where(Requirement.id == of)
            .cte(recursive=True)
        )
        chain = chain.union_all(
            select(Requirement.id, Requirement.parent_requirement_id).join(
                chain, Requirement.id == chain.c.parent_requirement_id
            )
        )
        return bool(await self.session.scalar(select(exists().where(chain.c.id == requirement_id))))

    async def lock_tree(self, project: Project) -> None:
        """Hold the project's requirement tree until the transaction ends, so moves in it run one
        at a time. `FOR NO KEY UPDATE` on the project row: creates' foreign-key checks
        (`FOR KEY SHARE`) still pass. The row is read again, so a check made under the lock sees
        an export-control change or archive that committed while this waited (TD-80)."""
        await self.session.refresh(project, with_for_update={"key_share": True})
