"""Requirements (design-doc §6, §6.1; build plan, "Requirements"; S2-C5)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.authz.actions import Action
from app.enums import (
    Priority,
    RequirementStatus,
    RestrictionCategory,
    RestrictionLevel,
    TrashItemType,
)
from app.schemas.limits import (
    CHANGE_NOTE_MAX,
    REQUIREMENT_DESCRIPTION_MAX,
    REQUIREMENT_TITLE_MAX,
)


class RequirementCreate(BaseModel):
    """A new requirement: `draft`, reported by the caller, at the bottom of its siblings.
    `parent_id` is a requirement in the same project (anything else is a 404); the restriction
    may raise the item's level and add categories (design-doc §3.1; `export_controlled` is
    project-only)."""

    title: str = Field(max_length=REQUIREMENT_TITLE_MAX)
    description_md: str = Field(default="", max_length=REQUIREMENT_DESCRIPTION_MAX)
    priority: Priority = Priority.MEDIUM
    parent_id: uuid.UUID | None = None
    restriction_level: RestrictionLevel | None = None
    restriction_categories: list[RestrictionCategory] = []


class RequirementUpdate(BaseModel):
    """Only the fields sent change. `version` is the one the caller read (a stale one is a
    409). A new revision, with `change_note`, only when `title` or `description_md` changes
    (design-doc §6.1). `status` may not be `approved` (DL-161); `reporter_id` needs
    `requirement.reassign_reporter` (DL-211). A newly set `workstream_id` is one of the
    project's live workstreams (404 outside it, 422 `archived`)."""

    version: int
    title: str | None = Field(default=None, max_length=REQUIREMENT_TITLE_MAX)
    description_md: str | None = Field(default=None, max_length=REQUIREMENT_DESCRIPTION_MAX)
    change_note: str | None = Field(default=None, max_length=CHANGE_NOTE_MAX)
    status: RequirementStatus | None = None
    priority: Priority | None = None
    reporter_id: uuid.UUID | None = None
    # Null clears it; a newly set one is a live workstream of the project.
    workstream_id: uuid.UUID | None = None


class RequirementRestrictionUpdate(BaseModel):
    """`PUT …/requirements/{number}/restriction` (DL-162): `level` (null: inherit the project's)
    and `categories` replace the current ones. No `version` (DL-168)."""

    level: RestrictionLevel | None
    categories: list[RestrictionCategory]


class RequirementApprove(BaseModel):
    """Approve by hand the revision the admin saw: `version` the one they read (a stale one is a
    409, DL-169)."""

    version: int


class RequirementPlace(BaseModel):
    """Where a requirement sits: under `parent_id` (null: the top level), just after the sibling
    `after_id` (null: first)."""

    parent_id: uuid.UUID | None
    after_id: uuid.UUID | None


class RequirementMove(BaseModel):
    """`POST …/requirements/{number}/move`: under `parent_id` (null: the top level), just after
    the sibling `after_id` or just before `before_id`, or with neither at the bottom of the
    parent's children (design-doc §6, "Manual ordering"). `seen`: where the client's tree showed
    the requirement; when it's no longer there, the move is a 409 (DL-453)."""

    parent_id: uuid.UUID | None
    after_id: uuid.UUID | None = None
    before_id: uuid.UUID | None = None
    seen: RequirementPlace | None = None


class RequirementAncestor(BaseModel):
    """One of a requirement's ancestors: its number, shown as its ID, and its title, for the
    Parent row (DL-328, TD-106)."""

    number: int
    title: str


class RequirementRead(BaseModel):
    """One requirement, with the actions the caller may take on it. "Approved · modified" is
    derived: `approved_revision_id` set and not `current_revision_id` (design-doc §6.1)."""

    id: uuid.UUID
    number: int
    parent_id: uuid.UUID | None
    title: str
    description_md: str
    status: RequirementStatus
    priority: Priority
    workstream_id: uuid.UUID | None
    reporter_id: uuid.UUID
    reporter_name: str
    # False shows the "Deactivated" badge after the reporter's name (TD-77).
    reporter_is_active: bool
    restriction_level: RestrictionLevel | None
    restriction_categories: list[RestrictionCategory]
    # What applies: the stricter of its and the project's levels, all their categories (DL-265).
    effective_restriction_level: RestrictionLevel | None
    effective_restriction_categories: list[RestrictionCategory]
    current_revision_id: uuid.UUID | None
    approved_revision_id: uuid.UUID | None
    # Its number, null while never approved (DL-280).
    approved_revision_number: int | None
    # Whether it has a live child: the delete dialog asks about children only then (DL-288).
    has_children: bool
    # Whether the caller may delete the whole subtree with it (`?children=delete`, DL-222).
    can_delete_children: bool
    # Its live linked tasks, cancelled ones included, and with its live descendants': the tasks a
    # delete touches, so the dialog asks about them only then (design-doc §9, DL-440). Not the
    # tree row's `task_count`, which is coverage and leaves cancelled ones out (DL-199).
    linked_task_count: int
    subtree_linked_task_count: int
    # Whether the caller may delete the tasks linked to it and its live descendants with it
    # (`?tasks=delete`, design-doc §9).
    can_delete_tasks: bool
    approved_at: datetime | None
    version: int
    created_at: datetime
    updated_at: datetime
    allowed_actions: list[Action]
    # Its ancestors, root first, for the breadcrumb trail and the Parent row (DL-327, DL-328):
    # under the read's own scope, since v1 access is per project (design-doc §3).
    ancestors: list[RequirementAncestor]


class RequirementItem(BaseModel):
    """A row of the requirement tree."""

    id: uuid.UUID
    number: int
    parent_id: uuid.UUID | None
    title: str
    status: RequirementStatus
    priority: Priority
    restriction_level: RestrictionLevel | None
    restriction_categories: list[RestrictionCategory]
    current_revision_id: uuid.UUID | None
    approved_revision_id: uuid.UUID | None
    # A pending approval request on it: the tree's "Awaiting approval" badge (Q12b).
    awaiting_approval: bool
    # Its live tasks and those done, cancelled ones left out (coverage, DL-199).
    task_count: int
    tasks_done: int
    # Not a match of the tree's filters: shown as the ancestor of one (DL-351).
    context: bool


class RequirementTree(BaseModel):
    """The project's requirements matching the filters, with their ancestors as context, in
    `(rank, id)` order, siblings in rank order (the client nests them by `parent_id`); at most
    2,000 matches, with `truncated` above it (DL-159, DL-351)."""

    items: list[RequirementItem]
    truncated: bool


class RevisionItem(BaseModel):
    """A row of the requirement's revision list, newest first (design-doc §6.1); the author's
    name is resolved at read time, and `created_by_is_active` false shows the "Deactivated"
    badge."""

    id: uuid.UUID
    revision_number: int
    title: str
    change_note: str | None
    created_by_id: uuid.UUID
    created_by_name: str
    created_by_is_active: bool
    created_at: datetime


class RevisionRead(RevisionItem):
    """One revision's snapshot, for the compare (DL-145: computed in the browser)."""

    description_md: str


class TrashItem(BaseModel):
    """A row of the project's trash: the item, who deleted it, and when (design-doc §9)."""

    type: TrashItemType
    id: uuid.UUID
    number: int
    title: str
    deleted_at: datetime
    deleted_by_id: uuid.UUID | None
    deleted_by_name: str | None
    # False shows the "Deactivated" badge after the deleter's name (TD-77).
    deleted_by_is_active: bool | None
    allowed_actions: list[Action]
