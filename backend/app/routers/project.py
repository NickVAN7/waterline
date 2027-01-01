"""Projects (build plan, "The projects API", DL-76)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.authz.actions import Action
from app.core.db import SessionDep
from app.core.lists import Page
from app.routers.deps import (
    ERRORS,
    AuthzContextDep,
    SignedInUserDep,
    authorized,
    load_org,
    load_project,
)
from app.schemas.project import (
    MemberCandidate,
    MemberProject,
    ModuleGuidance,
    MyProjectItem,
    ProjectAccessReview,
    ProjectCreate,
    ProjectMemberAdd,
    ProjectMemberCreate,
    ProjectMemberRead,
    ProjectMemberRoleUpdate,
    ProjectRead,
    ProjectUpdate,
    RestrictionUpdate,
)
from app.schemas.workspace import SlugAvailability
from app.services.org import OrgEntity
from app.services.project import (
    OrgProjectQuery,
    ProjectEntity,
    ProjectService,
    module_guidance,
)
from app.services.project_members import (
    APPROVER_CANDIDATES,
    MEMBER_CANDIDATES,
    MEMBER_PROJECTS,
    PROJECT_MEMBERS,
    ProjectMemberService,
)

router = APIRouter(tags=["project"])

OrgViewed = Annotated[OrgEntity, Depends(authorized(load_org, Action.ORG_VIEW))]
Creating = Annotated[OrgEntity, Depends(authorized(load_org, Action.PROJECT_CREATE))]
FirstAdminAssigning = Annotated[
    OrgEntity, Depends(authorized(load_org, Action.PROJECT_ASSIGN_FIRST_ADMIN))
]
Viewed = Annotated[ProjectEntity, Depends(authorized(load_project, Action.PROJECT_VIEW))]
Updated = Annotated[ProjectEntity, Depends(authorized(load_project, Action.PROJECT_UPDATE))]
Archived = Annotated[ProjectEntity, Depends(authorized(load_project, Action.PROJECT_ARCHIVE))]
Unarchived = Annotated[ProjectEntity, Depends(authorized(load_project, Action.PROJECT_UNARCHIVE))]
Favorited = Annotated[ProjectEntity, Depends(authorized(load_project, Action.PROJECT_FAVORITE))]
MembersManaged = Annotated[
    ProjectEntity, Depends(authorized(load_project, Action.PROJECT_MEMBER_MANAGE))
]
AccessViewed = Annotated[
    ProjectEntity,
    Depends(authorized(load_project, Action.PROJECT_VIEW_ACCESS, hide_denial=True)),
]
ProjectQuery = Annotated[OrgProjectQuery, Query()]
MemberQuery = Annotated[PROJECT_MEMBERS.query_model, Query()]  # pyright: ignore[reportInvalidTypeForm]
TasksUpdated = Annotated[ProjectEntity, Depends(authorized(load_project, Action.TASK_UPDATE))]
RequirementsUpdated = Annotated[
    ProjectEntity, Depends(authorized(load_project, Action.REQUIREMENT_UPDATE))
]
CandidateQuery = Annotated[MEMBER_CANDIDATES.query_model, Query()]  # pyright: ignore[reportInvalidTypeForm]
ApproverCandidateQuery = Annotated[APPROVER_CANDIDATES.query_model, Query()]  # pyright: ignore[reportInvalidTypeForm]
MemberProjectQuery = Annotated[MEMBER_PROJECTS.query_model, Query()]  # pyright: ignore[reportInvalidTypeForm]
OrgMembersManaged = Annotated[OrgEntity, Depends(authorized(load_org, Action.ORG_MEMBER_MANAGE))]


@router.post("/orgs/{org_id}/projects", status_code=status.HTTP_201_CREATED, responses=ERRORS)
async def create_project(
    org: Creating, body: ProjectCreate, ctx: AuthzContextDep, session: SessionDep
) -> ProjectRead:
    """Create a project; its first admin (the caller, or `first_admin_id` with
    `project.assign_first_admin`) becomes its lead. 422 on `key`: the key rule's problems or
    `taken`; on `first_admin_id`: `account_inactive`."""
    return await ProjectService(session).create(ctx, org, body)


@router.get("/orgs/{org_id}/first-admin-candidates", responses=ERRORS)
async def first_admin_candidates(
    org: FirstAdminAssigning, query: CandidateQuery, session: SessionDep
) -> Page[MemberCandidate]:
    """The create dialog's picker: the org's active members and the workspace's active staff,
    offset-paged with `?q=` (DL-152). Needs `project.assign_first_admin`."""
    return await ProjectMemberService(session).first_admin_candidates(org, query)


@router.get("/orgs/{org_id}/projects", responses=ERRORS)
async def list_projects(
    org: OrgViewed,
    query: ProjectQuery,
    ctx: AuthzContextDep,
    session: SessionDep,
) -> Page[MyProjectItem]:
    """The org's projects the caller can open; archived ones with `include_archived`, or alone
    with `archived_only`; only those you starred with `favorite`. Each with `is_favorite` and
    `allowed_actions`."""
    return await ProjectService(session).list_in_org(ctx, org, query)


@router.get("/orgs/{org_id}/project-key-availability", responses=ERRORS)
async def project_key_availability(
    org: Creating, key: str, session: SessionDep
) -> SlugAvailability:
    """Whether `key`, uppercased, could be a new project's key in the workspace."""
    return await ProjectService(session).key_availability(org, key)


@router.get("/projects/{key}", responses=ERRORS)
async def get_project(project: Viewed, ctx: AuthzContextDep, session: SessionDep) -> ProjectRead:
    """The project, with the actions the caller may take on it."""
    return await ProjectService(session).read(ctx, project)


@router.patch("/projects/{key}", responses=ERRORS)
async def update_project(
    project: Updated, body: ProjectUpdate, ctx: AuthzContextDep, session: SessionDep
) -> ProjectRead:
    """Change the project's details. 422 on `lead_id`: `not_member` or `account_inactive`."""
    return await ProjectService(session).update(ctx, project, body)


@router.put("/projects/{key}/restriction", responses=ERRORS)
async def set_project_restriction(
    project: Viewed, body: RestrictionUpdate, ctx: AuthzContextDep, session: SessionDep
) -> ProjectRead:
    """Set the project's restriction level and categories (DL-81): raising needs
    `project.raise_restriction`, lowering `project.lower_restriction`. 422 on
    `export_control_confirmed` and `confirmed_member_ids`: `confirmation_required`,
    `members_changed`, or `confirmation_not_needed`."""
    return await ProjectService(session).set_restriction(ctx, project, body)


@router.post("/projects/{key}/archive", status_code=status.HTTP_204_NO_CONTENT, responses=ERRORS)
async def archive_project(project: Archived, ctx: AuthzContextDep, session: SessionDep) -> None:
    """Archive the project: read-only until unarchived."""
    await ProjectService(session).archive(ctx, project)


@router.post("/projects/{key}/unarchive", status_code=status.HTTP_204_NO_CONTENT, responses=ERRORS)
async def unarchive_project(project: Unarchived, ctx: AuthzContextDep, session: SessionDep) -> None:
    """Unarchive the project."""
    await ProjectService(session).unarchive(ctx, project)


@router.put(
    "/projects/{key}/get-started/hidden", status_code=status.HTTP_204_NO_CONTENT, responses=ERRORS
)
async def hide_get_started(project: Updated, ctx: AuthzContextDep, session: SessionDep) -> None:
    """Hide the home's Get started checklist (DL-201); hiding it again changes nothing."""
    await ProjectService(session).set_get_started_hidden(ctx, project, hidden=True)


@router.delete(
    "/projects/{key}/get-started/hidden", status_code=status.HTTP_204_NO_CONTENT, responses=ERRORS
)
async def show_get_started(project: Updated, ctx: AuthzContextDep, session: SessionDep) -> None:
    """Show the home's Get started checklist again; showing a shown one changes nothing."""
    await ProjectService(session).set_get_started_hidden(ctx, project, hidden=False)


@router.put("/projects/{key}/favorite", status_code=status.HTTP_204_NO_CONTENT, responses=ERRORS)
async def favorite_project(project: Favorited, ctx: AuthzContextDep, session: SessionDep) -> None:
    """Star the project on your My work; starring a favorite changes nothing (DL-304)."""
    await ProjectService(session).favorite(ctx, project)


@router.delete("/projects/{key}/favorite", status_code=status.HTTP_204_NO_CONTENT, responses=ERRORS)
async def unfavorite_project(project: Favorited, ctx: AuthzContextDep, session: SessionDep) -> None:
    """Unstar the project; unstarring one that isn't a favorite changes nothing (DL-304)."""
    await ProjectService(session).unfavorite(ctx, project)


@router.get("/projects/{key}/members", responses=ERRORS)
async def list_project_members(
    project: Viewed, query: MemberQuery, ctx: AuthzContextDep, session: SessionDep
) -> Page[ProjectMemberRead]:
    """The project's explicit memberships, each row with the actions the caller may take on it."""
    return await ProjectMemberService(session).list_members(ctx, project, query)


@router.get("/orgs/{org_id}/member-projects", responses=ERRORS)
async def org_member_projects(
    org: OrgMembersManaged, query: MemberProjectQuery, session: SessionDep
) -> Page[MemberProject]:
    """An org add's projects step (DL-379): the org's live projects, by name, with whether each
    is export-controlled; for whoever may add org members. `email` leaves out those its account is
    an explicit member of."""
    return await ProjectMemberService(session).member_projects(org, query)


@router.get("/projects/{key}/member-candidates", responses=ERRORS)
async def project_member_candidates(
    project: MembersManaged, query: CandidateQuery, session: SessionDep
) -> Page[MemberCandidate]:
    """The picker: the org's members and the workspace's staff not yet on the project."""
    return await ProjectMemberService(session).member_candidates(project, query)


@router.get("/projects/{key}/task-person-candidates", responses=ERRORS)
async def task_person_candidates(
    project: TasksUpdated, query: CandidateQuery, session: SessionDep
) -> Page[MemberCandidate]:
    """The assignee and reviewer pickers: active people who may update the project's tasks
    (DL-347), offset-paged with `?q=`."""
    return await ProjectMemberService(session).task_person_candidates(project, query)


@router.get("/projects/{key}/approver-candidates", responses=ERRORS)
async def approver_candidates(
    project: RequirementsUpdated, query: ApproverCandidateQuery, session: SessionDep
) -> Page[MemberCandidate]:
    """The approver picker: active people an approval request may name (design-doc §6.2),
    inherited admins included unless the project is export-controlled; offset-paged with `?q=`,
    and `user_id` for Re-request's earlier approvers (DL-422)."""
    return await ProjectMemberService(session).approver_candidates(project, query)


@router.post("/projects/{key}/members", status_code=status.HTTP_201_CREATED, responses=ERRORS)
async def add_project_member(
    project: MembersManaged, body: ProjectMemberAdd, ctx: AuthzContextDep, session: SessionDep
) -> ProjectMemberRead:
    """Add someone by `user_id` (the picker; anyone else is a 404) or by `email` (422 on `email`:
    `already_member`, `no_account`, `account_inactive`, or `outside_org` unless `join_org`)."""
    return await ProjectMemberService(session).add_member(ctx, project, body)


@router.post("/projects/{key}/members/new", status_code=status.HTTP_201_CREATED, responses=ERRORS)
async def create_project_member(
    project: MembersManaged, body: ProjectMemberCreate, ctx: AuthzContextDep, session: SessionDep
) -> ProjectMemberRead:
    """Create the account, its org membership, and the project membership in one step; the
    user must change the temporary password at their first sign-in."""
    return await ProjectMemberService(session).create_member(ctx, project, body)


@router.patch("/projects/{key}/members/{user_id}", responses=ERRORS)
async def change_project_member_role(
    project: MembersManaged,
    user_id: uuid.UUID,
    body: ProjectMemberRoleUpdate,
    ctx: AuthzContextDep,
    session: SessionDep,
) -> ProjectMemberRead:
    """Change a member's role."""
    return await ProjectMemberService(session).change_member_role(ctx, project, user_id, body.role)


@router.delete(
    "/projects/{key}/members/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=ERRORS,
)
async def remove_project_member(
    project: MembersManaged, user_id: uuid.UUID, ctx: AuthzContextDep, session: SessionDep
) -> None:
    """Remove a member; removing the lead clears the project's lead."""
    await ProjectMemberService(session).remove_member(ctx, project, user_id)


@router.get("/projects/{key}/access", responses=ERRORS)
async def project_access_review(project: AccessViewed, session: SessionDep) -> ProjectAccessReview:
    """Everyone who reaches the project, and why (design-doc §5, "Access review")."""
    return await ProjectService(session).access_review(project)


@router.get("/module-guidance", responses=ERRORS)
async def get_module_guidance(_user: SignedInUserDep) -> ModuleGuidance:
    """Which modules each project type recommends, a note per module, and which have shipped."""
    return module_guidance()
