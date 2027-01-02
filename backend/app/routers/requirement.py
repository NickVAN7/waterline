"""Requirements and their approval requests (design-doc §6, §6.1, §6.2; build plan, S2-C5 to
S2-C10)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.authz.actions import Action
from app.core.csv import csv_response
from app.core.db import SessionDep
from app.core.lists import Feed, Page
from app.enums import DeletedChildren, LinkedTasks
from app.routers.deps import (
    ERRORS,
    AuthzContextDep,
    ItemNumber,
    authorized,
    load_approval_request,
    load_approval_request_to_decide,
    load_deleted_requirement,
    load_project,
    load_requirement,
)
from app.schemas.approval import (
    ApprovalDecisionCreate,
    ApprovalRequestCreate,
    ApprovalRequestItem,
    ApprovalRequestRead,
)
from app.schemas.requirement import (
    RequirementApprove,
    RequirementCreate,
    RequirementMove,
    RequirementRead,
    RequirementRestrictionUpdate,
    RequirementTree,
    RequirementUpdate,
    RevisionItem,
    RevisionRead,
    TrashItem,
)
from app.services.project import ProjectEntity
from app.services.requirement import (
    REQUIREMENT_EXPORT,
    REVISIONS,
    TRASH,
    TREE,
    ApprovalRequestEntity,
    RequirementEntity,
    RequirementService,
)
from app.services.requirement_approvals import APPROVAL_REQUESTS, RequirementApprovalService

router = APIRouter(tags=["requirement"])

Creating = Annotated[ProjectEntity, Depends(authorized(load_project, Action.REQUIREMENT_CREATE))]
ProjectContentViewed = Annotated[
    ProjectEntity, Depends(authorized(load_project, Action.REQUIREMENT_VIEW))
]
Viewed = Annotated[
    RequirementEntity, Depends(authorized(load_requirement, Action.REQUIREMENT_VIEW))
]
Updated = Annotated[
    RequirementEntity, Depends(authorized(load_requirement, Action.REQUIREMENT_UPDATE))
]
Deleted = Annotated[
    RequirementEntity, Depends(authorized(load_requirement, Action.REQUIREMENT_DELETE))
]
Restored = Annotated[
    RequirementEntity, Depends(authorized(load_deleted_requirement, Action.REQUIREMENT_RESTORE))
]
TreeQuery = Annotated[TREE.query_model, Query()]  # pyright: ignore[reportInvalidTypeForm]
ExportQuery = Annotated[REQUIREMENT_EXPORT, Query()]  # pyright: ignore[reportInvalidTypeForm]
TrashQuery = Annotated[TRASH.query_model, Query()]  # pyright: ignore[reportInvalidTypeForm]
RevisionsQuery = Annotated[REVISIONS.query_model, Query()]  # pyright: ignore[reportInvalidTypeForm]
ApprovalRequestsQuery = Annotated[APPROVAL_REQUESTS.query_model, Query()]  # pyright: ignore[reportInvalidTypeForm]
Requesting = Annotated[
    RequirementEntity, Depends(authorized(load_requirement, Action.APPROVAL_REQUEST_CREATE))
]
RequestViewed = Annotated[
    ApprovalRequestEntity, Depends(authorized(load_approval_request, Action.REQUIREMENT_VIEW))
]
Deciding = Annotated[
    ApprovalRequestEntity,
    Depends(authorized(load_approval_request_to_decide, Action.APPROVAL_DECIDE)),
]
ApprovedByHand = Annotated[
    RequirementEntity, Depends(authorized(load_requirement, Action.REQUIREMENT_APPROVE_MANUALLY))
]
RequestCancelled = Annotated[
    ApprovalRequestEntity,
    Depends(authorized(load_approval_request, Action.APPROVAL_REQUEST_CANCEL)),
]


@router.post("/projects/{key}/requirements", status_code=status.HTTP_201_CREATED, responses=ERRORS)
async def create_requirement(
    project: Creating, body: RequirementCreate, ctx: AuthzContextDep, session: SessionDep
) -> RequirementRead:
    """Create a requirement: the next `RQ` number, `draft`, revision 1, at the bottom of its
    siblings. 404 for a `parent_id` outside the project; 422 on `title` (`missing`) and on
    `restriction_categories` (`project_only`: `export_controlled` is set on the project)."""
    return await RequirementService(session).create(ctx, project, body)


@router.get("/projects/{key}/requirements", responses=ERRORS)
async def requirement_tree(
    project: ProjectContentViewed, query: TreeQuery, ctx: AuthzContextDep, session: SessionDep
) -> RequirementTree:
    """The project's requirements matching the filters, with their ancestors as context
    (`context`), siblings in rank order: complete up to 2,000 matches, with `truncated` above
    it (DL-159, DL-351). Each with its tasks and those done, cancelled ones left out."""
    return await RequirementService(session).tree(ctx, project, query)


# Before `…/requirements/{number}`, which would read `export.csv` as a number.
@router.get(
    "/projects/{key}/requirements/export.csv",
    responses={200: {"content": {"text/csv": {}}, "description": "The CSV file"}, **ERRORS},
    response_class=Response,
)
async def export_requirements(
    project: ProjectContentViewed, query: ExportQuery, ctx: AuthzContextDep, session: SessionDep
) -> Response:
    """The tree's matches as a CSV file, without their context ancestors (DL-351): the tree's
    filters, `columns=` in the order asked (every column by default), at most 2,000 rows with
    `Waterline-Truncated: true` above it; every cell formula-escaped (S3-C14). With
    anything restricted in the project or the rows, the file name and `Waterline-Restriction` say
    so (DL-488)."""
    return csv_response(await RequirementService(session).export(ctx, project, query))


@router.get("/projects/{key}/requirements/{number}", responses=ERRORS)
async def get_requirement(
    requirement: Viewed, ctx: AuthzContextDep, session: SessionDep
) -> RequirementRead:
    """The requirement, with the actions the caller may take on it."""
    return await RequirementService(session).read(ctx, requirement)


@router.patch("/projects/{key}/requirements/{number}", responses=ERRORS)
async def update_requirement(
    requirement: Updated, body: RequirementUpdate, ctx: AuthzContextDep, session: SessionDep
) -> RequirementRead:
    """Change the fields sent. 409 on a stale `version`; a new revision only when the title or
    description changes. `status` `approved`: 403 without `requirement.approve_manually`, else
    422 `use_approve`; `reporter_id` needs `requirement.reassign_reporter`, 422
    `account_inactive` or `not_member`."""
    return await RequirementService(session).update(ctx, requirement, body)


@router.put("/projects/{key}/requirements/{number}/restriction", responses=ERRORS)
async def set_requirement_restriction(
    requirement: Viewed,
    body: RequirementRestrictionUpdate,
    ctx: AuthzContextDep,
    session: SessionDep,
) -> RequirementRead:
    """Set the requirement's restriction level and categories (no `version`, DL-162): raising
    needs `requirement.raise_restriction`, lowering `requirement.lower_restriction`. 422 on
    `level` (`below_project`) and on `categories` (`project_only`)."""
    return await RequirementService(session).set_restriction(ctx, requirement, body)


@router.post("/projects/{key}/requirements/{number}/move", responses=ERRORS)
async def move_requirement(
    requirement: Updated, body: RequirementMove, ctx: AuthzContextDep, session: SessionDep
) -> RequirementRead:
    """Move the requirement under `parent_id` (null: the top level), just after `after_id` or
    just before `before_id`, or to the bottom. 404 for a parent outside the project; 422 on
    `parent_id` (`cycle`), `after_id` or `before_id` (`not_sibling`), and `before_id` with both
    (`conflict`)."""
    return await RequirementService(session).move(ctx, requirement, body)


@router.delete(
    "/projects/{key}/requirements/{number}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=ERRORS,
)
async def delete_requirement(
    requirement: Deleted,
    ctx: AuthzContextDep,
    session: SessionDep,
    children: DeletedChildren = DeletedChildren.PROMOTE,
    tasks: LinkedTasks = LinkedTasks.DETACH,
) -> None:
    """Move the requirement to the trash: its children promoted to its parent (`promote`, the
    default) or deleted with it (`delete`, 403 if the caller may not delete each of them); the
    tasks linked to each deleted one detached (`detach`, the default) or deleted with it
    (`delete`, 403 if the caller may not delete each task); a pending approval request on each
    is cancelled."""
    await RequirementService(session).delete(ctx, requirement, children, tasks)


@router.post("/projects/{key}/requirements/{number}/restore", responses=ERRORS)
async def restore_requirement(
    requirement: Restored, ctx: AuthzContextDep, session: SessionDep
) -> RequirementRead:
    """Bring the requirement back from the trash with the descendants deleted with it (403 if
    the caller may not restore each of them); at the bottom of the top level if its parent is
    still in the trash. 404 for one not in the trash."""
    return await RequirementService(session).restore(ctx, requirement)


@router.get("/projects/{key}/trash", responses=ERRORS)
async def project_trash(
    project: ProjectContentViewed, query: TrashQuery, ctx: AuthzContextDep, session: SessionDep
) -> Page[TrashItem]:
    """The project's deleted items the caller may restore, newest first."""
    return await RequirementService(session).trash(ctx, project, query)


@router.get("/projects/{key}/requirements/{number}/revisions", responses=ERRORS)
async def requirement_revisions(
    requirement: Viewed, query: RevisionsQuery, session: SessionDep
) -> Feed[RevisionItem]:
    """The requirement's revisions, newest first (`?before=` the previous page's
    `next_cursor`)."""
    return await RequirementService(session).revisions(requirement, query)


@router.get("/projects/{key}/requirements/{number}/revisions/{revision_number}", responses=ERRORS)
async def get_requirement_revision(
    requirement: Viewed, revision_number: ItemNumber, session: SessionDep
) -> RevisionRead:
    """One revision's title, description, change note, and author; 404 for a number the
    requirement doesn't have."""
    return await RequirementService(session).revision(requirement, revision_number)


@router.post(
    "/projects/{key}/requirements/{number}/approval-requests",
    status_code=status.HTTP_201_CREATED,
    responses=ERRORS,
)
async def request_approval(
    requirement: Requesting, body: ApprovalRequestCreate, ctx: AuthzContextDep, session: SessionDep
) -> ApprovalRequestRead:
    """Request approval of the requirement's current revision from the named approvers. 404 for
    an approver without access to the project; 422 on `approver_ids` (`duplicate`,
    `account_inactive`) and on the body (`pending_exists`: one pending request at a time)."""
    return await RequirementApprovalService(session).request_approval(ctx, requirement, body)


@router.get("/projects/{key}/requirements/{number}/approval-requests", responses=ERRORS)
async def requirement_approval_requests(
    requirement: Viewed, query: ApprovalRequestsQuery, session: SessionDep
) -> Page[ApprovalRequestItem]:
    """The requirement's approval requests, newest first, with their approvers."""
    return await RequirementApprovalService(session).approval_requests(requirement, query)


@router.get("/approval-requests/{request_id}", responses=ERRORS)
async def get_approval_request(
    request: RequestViewed, ctx: AuthzContextDep, session: SessionDep
) -> ApprovalRequestRead:
    """The approval request, with the actions the caller may take on it; 404 for a deleted
    requirement's."""
    return await RequirementApprovalService(session).read_approval_request(ctx, request)


@router.post("/approval-requests/{request_id}/cancel", responses=ERRORS)
async def cancel_approval_request(
    request: RequestCancelled, ctx: AuthzContextDep, session: SessionDep
) -> ApprovalRequestRead:
    """Cancel the pending request; 422 on `id` (`not_pending`) for one already decided or
    cancelled."""
    return await RequirementApprovalService(session).cancel_approval_request(ctx, request)


@router.post("/approval-requests/{request_id}/decision", responses=ERRORS)
async def decide_approval_request(
    request: Deciding, body: ApprovalDecisionCreate, ctx: AuthzContextDep, session: SessionDep
) -> ApprovalRequestRead:
    """Approve or reject on your own row, finally (403 once it's decided); 422 on `id`
    (`not_pending`) for a request already completed or cancelled. The last approval completes
    the request; any rejection rejects it."""
    return await RequirementApprovalService(session).decide(ctx, request, body)


@router.post("/projects/{key}/requirements/{number}/approve", responses=ERRORS)
async def approve_requirement(
    requirement: ApprovedByHand, body: RequirementApprove, ctx: AuthzContextDep, session: SessionDep
) -> RequirementRead:
    """Approve the requirement's current revision by hand; a pending approval request on it is
    cancelled. 409 on a stale `version`."""
    return await RequirementApprovalService(session).approve(ctx, requirement, body)
