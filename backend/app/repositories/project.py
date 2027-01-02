"""`project` and `project_membership` (design-doc §1.1, §3)."""

import uuid
from collections.abc import Collection, Sequence
from dataclasses import dataclass

from sqlalchemy import (
    ColumnElement,
    Exists,
    Row,
    ScalarSelect,
    Select,
    and_,
    case,
    delete,
    exists,
    func,
    or_,
    select,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import contains_eager, selectinload

from app.authz.scoping import Scope
from app.enums import (
    ApprovalRequestStatus,
    OrgRole,
    ProjectRole,
    ProjectStatus,
    RestrictionCategory,
    TaskStatus,
    WorkspaceRole,
)
from app.models.approval import ApprovalRequest
from app.models.org import Membership, Organization
from app.models.phase import Phase
from app.models.project import Project, ProjectFavorite, ProjectMembership
from app.models.requirement import Requirement
from app.models.task import Task
from app.models.user import User
from app.models.workspace import WorkspaceMembership
from app.repositories.base import scope_clause
from app.rules.identifiers import normalize_project_key


@dataclass(frozen=True)
class Reachers:
    """Who reaches a project, by route (the per-project access review, design-doc §5): its
    explicit members, the system admins, the workspace's owners/admins, and the org's
    owners/admins."""

    members: list[tuple[User, ProjectRole]]
    system_admins: list[User]
    workspace_admins: list[tuple[User, WorkspaceRole]]
    org_admins: list[tuple[User, OrgRole]]


@dataclass(frozen=True)
class HomeFacts:
    """What the project home's Get started checklist and headline numbers are computed from
    (design-doc §11), live items only."""

    members: int
    has_dated_phase: bool
    has_requirement: bool
    has_task: bool
    blocked_tasks: int
    pending_approvals: int


def without_member(statement: Select[Project], email: str) -> Select[Project]:
    """The projects where the account with this email has no explicit membership; all of them when
    no account has it."""
    on_project = exists().where(
        ProjectMembership.project_id == Project.id,
        ProjectMembership.user_id == User.id,
        User.email == email.strip().lower(),
    )
    return statement.where(~on_project)


class ProjectRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_key(self, key: str) -> Project | None:
        """The project with this key (one workspace, design-doc §4: keys are unique in it)."""
        return await self.session.scalar(
            select(Project).where(Project.key == normalize_project_key(key))
        )

    async def key_taken(self, workspace_id: uuid.UUID, key: str) -> bool:
        return bool(
            await self.session.scalar(
                select(exists().where(Project.workspace_id == workspace_id, Project.key == key))
            )
        )

    async def add_favorite(self, user_id: uuid.UUID, project_id: uuid.UUID) -> None:
        """Star the project for the user; already starred changes nothing (DL-304)."""
        await self.session.execute(
            insert(ProjectFavorite)
            .values(id=uuid.uuid7(), user_id=user_id, project_id=project_id)
            .on_conflict_do_nothing(index_elements=["user_id", "project_id"])
        )

    async def remove_favorite(self, user_id: uuid.UUID, project_id: uuid.UUID) -> None:
        await self.session.execute(
            delete(ProjectFavorite).where(
                ProjectFavorite.user_id == user_id, ProjectFavorite.project_id == project_id
            )
        )

    async def favorite_ids(
        self, user_id: uuid.UUID, project_ids: Collection[uuid.UUID]
    ) -> set[uuid.UUID]:
        """Which of these projects the user starred."""
        rows = await self.session.scalars(
            select(ProjectFavorite.project_id).where(
                ProjectFavorite.user_id == user_id, ProjectFavorite.project_id.in_(project_ids)
            )
        )
        return set(rows)

    @staticmethod
    def favorites_only(statement: Select[Project], user_id: uuid.UUID) -> Select[Project]:
        """`statement` narrowed to the projects the user starred (DL-302)."""
        return statement.where(
            Project.id.in_(
                select(ProjectFavorite.project_id).where(ProjectFavorite.user_id == user_id)
            )
        )

    def visible(self, scope: Scope) -> Select[Project]:
        """The projects in `scope` (the user's `project_scope`, or `content_scope`), archived
        included, each org and lead loaded."""
        return (
            select(Project)
            .join(Organization, Project.organization_id == Organization.id)
            .options(contains_eager(Project.organization), selectinload(Project.lead))
            .where(in_scope(scope))
        )

    async def ranked_by_org(
        self, scope: Scope, first: int
    ) -> Sequence[Row[uuid.UUID, bool, int, int]]:
        """For My work's organization sections (DL-359): the first `first` open projects in
        `scope` of each org (Active, Planning, On hold, each by name), as `(id, open)`, with the
        org's open count (`open_total`) and its projects that aren't archived (`listed_total`). An
        org with none open gives one row, `open` false, so it keeps its section. One query,
        however many orgs."""
        live = Project.archived_at.is_(None)
        is_open = and_(live, Project.status.in_(OPEN_STATUSES))
        org = Project.organization_id
        ranked = (
            select(
                Project.id,
                is_open.label("open"),
                func.row_number()
                .over(partition_by=org, order_by=(is_open.desc(), *MY_WORK_ORDER))
                .label("rank"),
                func.count(case((is_open, 1))).over(partition_by=org).label("open_total"),
                func.count(case((live, 1))).over(partition_by=org).label("listed_total"),
            )
            .where(in_scope(scope))
            .subquery()
        )
        rows = await self.session.execute(
            select(ranked.c.id, ranked.c.open, ranked.c.open_total, ranked.c.listed_total).where(
                ranked.c.rank <= first, or_(ranked.c.open, ranked.c.rank == 1)
            )
        )
        return rows.all()

    async def in_my_work_order(self, scope: Scope, ids: Collection[uuid.UUID]) -> list[Project]:
        """These projects of `scope`, each org and lead loaded, by org name, then in My work's
        order (`MY_WORK_ORDER`, as `ranked_by_org` picked them)."""
        return list(
            await self.session.scalars(
                self.visible(scope)
                .where(Project.id.in_(ids))
                .order_by(Organization.name, Organization.id, *MY_WORK_ORDER)
            )
        )

    async def org_member_or_staff(self, org: Organization, user_id: uuid.UUID) -> bool:
        """Whether the user is a member of the org or staff of its workspace: the people a first
        admin or a project member may be chosen from (design-doc §4, §5, "Org roles"). Both rows,
        if any, are held `FOR SHARE` until the transaction ends: a removal "with their projects"
        waits for the add, or the add for the removal (and finds the person gone), so no one keeps
        a project role through a membership being removed (S1-C12 review). Callers take the
        project's lock first, as the removal does (DL-235)."""
        org_member = await self.session.scalar(
            select(Membership.id)
            .where(Membership.organization_id == org.id, Membership.user_id == user_id)
            .with_for_update(read=True)
        )
        staff = await self.session.scalar(
            select(WorkspaceMembership.id)
            .where(
                WorkspaceMembership.workspace_id == org.workspace_id,
                WorkspaceMembership.user_id == user_id,
            )
            .with_for_update(read=True)
        )
        return org_member is not None or staff is not None

    async def home_facts(self, project_id: uuid.UUID) -> HomeFacts:
        """The project's `HomeFacts`, in one round trip (the soft-delete filter reaches each
        subquery)."""

        def has(entity: type[Phase | Requirement | Task], *where: ColumnElement[bool]) -> Exists:
            return exists().where(entity.project_id == project_id, *where)

        def count(
            entity: type[ProjectMembership | Task | ApprovalRequest], *where: ColumnElement[bool]
        ) -> ScalarSelect[int]:
            return (
                select(func.count())
                .select_from(entity)
                .where(entity.project_id == project_id, *where)
                .scalar_subquery()
            )

        row = (
            await self.session.execute(
                select(
                    count(ProjectMembership),
                    has(Phase, or_(Phase.start_date.is_not(None), Phase.end_date.is_not(None))),
                    has(Requirement),
                    has(Task),
                    count(Task, Task.status == TaskStatus.BLOCKED),
                    count(ApprovalRequest, ApprovalRequest.status == ApprovalRequestStatus.PENDING),
                )
            )
        ).one()
        return HomeFacts(*row)

    async def is_member(self, project_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        return bool(
            await self.session.scalar(
                select(
                    exists().where(
                        ProjectMembership.project_id == project_id,
                        ProjectMembership.user_id == user_id,
                    )
                )
            )
        )

    async def lock(self, project: Project) -> None:
        """Re-read the project's row and hold it until the transaction ends."""
        await self.session.refresh(project, with_for_update=True)

    async def lock_order(self, project: Project) -> None:
        """Hold the project's phase and workstream orders until the transaction ends, so moves
        in them run one at a time: the requirement tree's lock (`FOR NO KEY UPDATE` on the
        project row, DL-214), which task moves share too (DL-345)."""
        await self.session.refresh(project, with_for_update={"key_share": True})

    async def hold(self, project: Project) -> None:
        """Re-read the project's row and hold it `FOR KEY SHARE` until the transaction ends: a
        project edit (its restriction raise included) waits, or is waited for, so a check
        against its level stays true until commit (TD-72); moves' tree lock doesn't conflict."""
        await self.session.refresh(project, with_for_update={"read": True, "key_share": True})

    async def lock_all(self, project_ids: Collection[uuid.UUID]) -> list[Project]:
        """The projects, locked in ID order and read again (DL-235: projects first)."""
        if not project_ids:
            return []
        return list(
            await self.session.scalars(
                select(Project)
                .where(Project.id.in_(project_ids))
                .order_by(Project.id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
        )

    # --- Members ------------------------------------------------------------------------------

    def members(self, project_id: uuid.UUID) -> Select[ProjectMembership]:
        """The project's memberships, each with its user loaded (for a `ListSpec`)."""
        return (
            select(ProjectMembership)
            .join(User, ProjectMembership.user_id == User.id)
            .options(contains_eager(ProjectMembership.user))
            .where(ProjectMembership.project_id == project_id)
        )

    async def membership(
        self, project_id: uuid.UUID, user_id: uuid.UUID, *, lock: bool = False
    ) -> ProjectMembership | None:
        """The user's membership, with the user loaded; with `lock`, its row held until the
        transaction ends."""
        statement = self.members(project_id).where(ProjectMembership.user_id == user_id)
        if lock:
            statement = statement.with_for_update(of=ProjectMembership)
        return await self.session.scalar(statement)

    async def member_ids(self, project_id: uuid.UUID) -> set[uuid.UUID]:
        """The user IDs of the project's explicit members, every role."""
        rows = await self.session.scalars(
            select(ProjectMembership.user_id).where(ProjectMembership.project_id == project_id)
        )
        return set(rows)

    def first_admin_candidates(
        self, organization_id: uuid.UUID, workspace_id: uuid.UUID
    ) -> Select[User]:
        """The create dialog's picker: the org's active members and its workspace's active
        staff, whom a first admin may be chosen from (design-doc §5; DL-152; for a `ListSpec`)."""
        org_members = select(Membership.user_id).where(
            Membership.organization_id == organization_id
        )
        staff = select(WorkspaceMembership.user_id).where(
            WorkspaceMembership.workspace_id == workspace_id
        )
        return select(User).where(User.is_active, or_(User.id.in_(org_members), User.id.in_(staff)))

    async def in_org(self, organization_id: uuid.UUID, ids: Collection[uuid.UUID]) -> list[Project]:
        """Those of the projects that are the org's, in one query (an org add's projects,
        DL-379)."""
        return list(
            await self.session.scalars(
                select(Project).where(
                    Project.organization_id == organization_id, Project.id.in_(ids)
                )
            )
        )

    def live_in_org(self, organization_id: uuid.UUID) -> Select[Project]:
        """The org's projects that aren't archived (an org add's projects step, DL-379)."""
        return select(Project).where(
            Project.organization_id == organization_id, Project.archived_at.is_(None)
        )

    def candidates(self, project: Project) -> Select[User]:
        """The members picker: the same people for the project's org, less those already on it."""
        on_project = select(ProjectMembership.user_id).where(
            ProjectMembership.project_id == project.id
        )
        return self.first_admin_candidates(project.organization_id, project.workspace_id).where(
            User.id.not_in(on_project)
        )

    async def memberships_in(
        self,
        user_id: uuid.UUID,
        *,
        organization_id: uuid.UUID | None = None,
        workspace_id: uuid.UUID | None = None,
    ) -> list[ProjectMembership]:
        """The user's memberships on the org's projects, or the workspace's, archived included,
        each with its project loaded, locked, and read again: projects in ID order, the lock every
        member and lead change takes first. The removal has locked the projects already, before
        the org or staff row (`member_project_ids`, DL-235), so an add waits on the project and
        then finds the person gone (`org_member_or_staff`; S1-C12 review). An add that committed
        first, while the removal waited on the org row, is locked only here: after the person's
        rows (TD-83)."""
        return list(
            await self.session.scalars(
                select(ProjectMembership)
                .join(Project, ProjectMembership.project_id == Project.id)
                .options(contains_eager(ProjectMembership.project))
                .where(ProjectMembership.user_id == user_id, _in(organization_id, workspace_id))
                .order_by(Project.id)
                # Each project, then its membership (the direct removal's order); a membership
                # removed or changed meanwhile is skipped or read again, never acted on twice.
                .with_for_update(of=(Project, ProjectMembership))
                .execution_options(populate_existing=True)
            )
        )

    async def member_project_ids(
        self, user_id: uuid.UUID, *, organization_id: uuid.UUID | None, workspace_id: uuid.UUID
    ) -> list[uuid.UUID]:
        """The projects of the user's memberships in the org, or the workspace, archived included
        (a removal "with their projects" locks them first, DL-235)."""
        return list(
            await self.session.scalars(
                select(Project.id)
                .join(ProjectMembership, ProjectMembership.project_id == Project.id)
                .where(ProjectMembership.user_id == user_id, _in(organization_id, workspace_id))
            )
        )

    def content_people(
        self, project: Project, roles: Collection[ProjectRole], *, export_controlled: bool
    ) -> Select[User]:
        """Whom a content action granted from these project roles reaches, as `authorize()`
        decides it (design-doc §3.1, §5; for a `ListSpec`): active users holding one of `roles`
        on the project, and its inherited admins (the system admins, the workspace's and org's
        owners and admins), who on an export-controlled project need a membership of any role
        (the gate) (the task person and approver pickers, DL-347, §6.2)."""
        on_project = select(ProjectMembership.user_id).where(
            ProjectMembership.project_id == project.id
        )
        inherited = or_(
            User.is_system_admin,
            User.id.in_(
                select(WorkspaceMembership.user_id).where(
                    WorkspaceMembership.workspace_id == project.workspace_id,
                    WorkspaceMembership.role.in_([WorkspaceRole.OWNER, WorkspaceRole.ADMIN]),
                )
            ),
            User.id.in_(
                select(Membership.user_id).where(
                    Membership.organization_id == project.organization_id,
                    Membership.role.in_([OrgRole.OWNER, OrgRole.ADMIN]),
                )
            ),
        )
        if export_controlled:
            inherited = and_(inherited, User.id.in_(on_project))
        holds_role = User.id.in_(on_project.where(ProjectMembership.role.in_(roles)))
        return select(User).where(User.is_active, or_(holds_role, inherited))

    async def reachers(self, project: Project) -> Reachers:
        members = await self.session.execute(
            select(User, ProjectMembership.role)
            .join(ProjectMembership, ProjectMembership.user_id == User.id)
            .where(ProjectMembership.project_id == project.id)
        )
        system_admins = await self.session.scalars(select(User).where(User.is_system_admin))
        workspace_admins = await self.session.execute(
            select(User, WorkspaceMembership.role)
            .join(WorkspaceMembership, WorkspaceMembership.user_id == User.id)
            .where(
                WorkspaceMembership.workspace_id == project.workspace_id,
                WorkspaceMembership.role.in_([WorkspaceRole.OWNER, WorkspaceRole.ADMIN]),
            )
        )
        org_admins = await self.session.execute(
            select(User, Membership.role)
            .join(Membership, Membership.user_id == User.id)
            .where(
                Membership.organization_id == project.organization_id,
                Membership.role.in_([OrgRole.OWNER, OrgRole.ADMIN]),
            )
        )
        return Reachers(
            members=[(user, role) for user, role in members],
            system_admins=list(system_admins),
            workspace_admins=[(user, role) for user, role in workspace_admins],
            org_admins=[(user, role) for user, role in org_admins],
        )


def _in(organization_id: uuid.UUID | None, workspace_id: uuid.UUID | None) -> ColumnElement[bool]:
    """The org's projects, or the workspace's when there's no org (a staff removal)."""
    if organization_id is not None:
        return Project.organization_id == organization_id
    return Project.workspace_id == workspace_id


# My work's open projects, in their order there (DL-330).
OPEN_STATUSES = (ProjectStatus.ACTIVE, ProjectStatus.PLANNING, ProjectStatus.ON_HOLD)
# The open statuses, then Completed, then Cancelled (also the org list's `status` sort).
STATUS_ORDER = case(
    {status: index for index, status in enumerate((*OPEN_STATUSES, ProjectStatus.COMPLETED))},
    value=Project.status,
    else_=len(OPEN_STATUSES) + 1,
)
# My work's order within an org: one definition, for the ranking that picks the first projects and
# the query that shows them.
MY_WORK_ORDER = (STATUS_ORDER, Project.name, Project.id)


def in_scope(scope: Scope) -> ColumnElement[bool]:
    """The projects in `scope`: `visible`'s filter."""
    return scope_clause(
        scope,
        Project.id,
        Project.workspace_id,
        Project.organization_id,
        export_controlled=export_controlled(),
    )


def export_controlled() -> ColumnElement[bool]:
    """Whether a project is export-controlled, for a content scope's `scope_clause`."""
    return Project.restriction_categories.contains([RestrictionCategory.EXPORT_CONTROLLED])
