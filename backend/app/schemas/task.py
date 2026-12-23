"""Tasks (design-doc §5, §6 "Task"; build plan, S3-C5)."""

import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field

from app.authz.actions import Action
from app.enums import (
    Priority,
    RestrictionCategory,
    RestrictionLevel,
    Severity,
    TaskStatus,
    TaskType,
)
from app.schemas.limits import (
    TASK_DESCRIPTION_MAX,
    TASK_TITLE_MAX,
    TIME_DECIMAL_PLACES,
    TIME_MAX_DIGITS,
)
from app.schemas.move import ItemMove


class TaskCreate(BaseModel):
    """A new task: `todo`, reported by the caller, at the bottom of the project's order. `type`
    one the project's type offers (DL-352); `requirement_id`, `phase_id`, and `workstream_id` in
    the same project (anything else a 404; an archived workstream a 422, DL-409); the
    restriction may raise the item's level and add categories (design-doc §3.1)."""

    title: str = Field(max_length=TASK_TITLE_MAX)
    description_md: str = Field(default="", max_length=TASK_DESCRIPTION_MAX)
    type: TaskType = TaskType.FEATURE
    priority: Priority = Priority.MEDIUM
    severity: Severity | None = None
    requirement_id: uuid.UUID | None = None
    phase_id: uuid.UUID | None = None
    workstream_id: uuid.UUID | None = None
    restriction_level: RestrictionLevel | None = None
    restriction_categories: list[RestrictionCategory] = []


class TaskUpdate(BaseModel):
    """Only the fields sent change; null clears a nullable one. `version` is the one the caller
    read (a stale one is a 409). `status` through design-doc §5's table, judged on the people
    stored before this request (a denied move a 403); a newly named assignee or reviewer may
    update tasks here and is active (DL-347); `reporter_id` needs `task.reassign_reporter`
    (DL-211); a changed `type` is one the project offers (DL-352); a newly set requirement,
    phase, or workstream is the project's (404), the workstream live (DL-409)."""

    version: int
    title: str | None = Field(default=None, max_length=TASK_TITLE_MAX)
    description_md: str | None = Field(default=None, max_length=TASK_DESCRIPTION_MAX)
    type: TaskType | None = None
    status: TaskStatus | None = None
    priority: Priority | None = None
    severity: Severity | None = None
    start_date: date | None = None
    due_date: date | None = None
    time_estimate: Decimal | None = Field(
        default=None, ge=0, max_digits=TIME_MAX_DIGITS, decimal_places=TIME_DECIMAL_PLACES
    )
    time_taken: Decimal | None = Field(
        default=None, ge=0, max_digits=TIME_MAX_DIGITS, decimal_places=TIME_DECIMAL_PLACES
    )
    assignee_id: uuid.UUID | None = None
    reviewer_id: uuid.UUID | None = None
    reporter_id: uuid.UUID | None = None
    requirement_id: uuid.UUID | None = None
    phase_id: uuid.UUID | None = None
    workstream_id: uuid.UUID | None = None


class TaskSeen(BaseModel):
    """Where the client's list showed a task: the tasks just before (`after_id`) and just after
    (`before_id`) it there (null at an end), and the column (`status`) it was in. A list is a
    filtered view of the project's one order (DL-345), so these are the neighbors it could see."""

    after_id: uuid.UUID | None
    before_id: uuid.UUID | None
    status: TaskStatus


class TaskMove(ItemMove):
    """`POST …/tasks/{number}/move`: the place in the project's one order (DL-345), and for a
    cross-column drop on the board the new `status`, both in one request: the transition is
    checked first, and nothing is saved if it's denied (design-doc §6, "Manual ordering").
    `seen`: where the client's list showed it; when that's no longer true, a 409 (DL-456)."""

    status: TaskStatus | None = None
    seen: TaskSeen | None = None


class TaskRestrictionUpdate(BaseModel):
    """`PUT …/tasks/{number}/restriction` (DL-162): `level` (null: inherit the project's) and
    `categories` replace the current ones. No `version` (DL-168)."""

    level: RestrictionLevel | None
    categories: list[RestrictionCategory]


class TaskItem(BaseModel):
    """A row of the project's task list (the backlog and the board)."""

    id: uuid.UUID
    number: int
    title: str
    type: TaskType
    status: TaskStatus
    priority: Priority
    severity: Severity | None
    # Each person's name and whether their account is active ("Deactivated", TD-77), or None.
    assignee_id: uuid.UUID | None
    assignee_name: str | None
    assignee_is_active: bool | None
    reviewer_id: uuid.UUID | None
    reviewer_name: str | None
    reviewer_is_active: bool | None
    requirement_id: uuid.UUID | None
    phase_id: uuid.UUID | None
    workstream_id: uuid.UUID | None
    due_date: date | None
    restriction_level: RestrictionLevel | None
    restriction_categories: list[RestrictionCategory]


class TaskRequirementRef(BaseModel):
    """The requirement a task delivers, as its detail names and links it (S3-C23, DL-437);
    `deleted` when it's in the trash, still named (DL-438)."""

    number: int
    title: str
    deleted: bool


class TaskRead(TaskItem):
    """One task, with what the caller may do to it: `allowed_actions`, and `allowed_transitions`,
    the statuses design-doc §5's table lets them move it to (a hint; the update checks). Its
    requirement, phase, and workstream are named too, for its detail (DL-437)."""

    description_md: str
    reporter_id: uuid.UUID
    reporter_name: str
    reporter_is_active: bool
    start_date: date | None
    time_estimate: Decimal | None
    time_taken: Decimal | None
    # What applies: the stricter of its and the project's levels, all their categories (DL-265).
    effective_restriction_level: RestrictionLevel | None
    effective_restriction_categories: list[RestrictionCategory]
    # The checklist's "3 of 5 done" (S3-C8).
    subtasks_done: int
    subtasks_total: int
    # The lowercase ID and a title slug, to copy (design-doc §6; DL-408).
    branch_name: str
    version: int
    created_at: datetime
    updated_at: datetime
    allowed_actions: list[Action]
    allowed_transitions: list[TaskStatus]
    # Named, for the detail: null when there's none (DL-437). Who reads the task may read its
    # requirement, phase, and workstream: their view actions share the task's gate
    # (`_CONTENT_VIEWERS`).
    requirement: TaskRequirementRef | None
    phase_name: str | None
    workstream_name: str | None


class TaskList(BaseModel):
    """The project's tasks, the matches of the declared filters in the requested display order
    (rank by default): complete up to 2,000, with `truncated` above it (DL-159, DL-351)."""

    items: list[TaskItem]
    truncated: bool


class TaskWorkItem(BaseModel):
    """A task on My work (design-doc §11): the task, and the project and org it opens in."""

    id: uuid.UUID
    number: int
    title: str
    type: TaskType
    status: TaskStatus
    priority: Priority
    due_date: date | None
    assignee_name: str | None
    assignee_is_active: bool | None
    project_key: str
    project_name: str
    organization_slug: str
