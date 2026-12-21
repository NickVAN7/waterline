/** Display labels for stored values (`frontend/CLAUDE.md`): the one place their words live. */
import type { components } from '@/api/schema'
import type { IconName } from '@/components/Icon.vue'

type ProjectStatus = components['schemas']['ProjectStatus']
type ProjectType = components['schemas']['ProjectType']
type Priority = components['schemas']['Priority']
type Severity = components['schemas']['Severity']
type TaskStatus = components['schemas']['TaskStatus']
type TaskType = components['schemas']['TaskType']
type RequirementStatus = components['schemas']['RequirementStatus']
type RestrictionLevel = components['schemas']['RestrictionLevel']
type RestrictionCategory = components['schemas']['RestrictionCategory']
export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'

export type BadgeLabel = { label: string; tone: Tone; icon: IconName }

/** A badge's text, tone, and icon, so the status never relies on color alone (UI-FBK-5; the
 * guide's mapping for project status). */
export const PROJECT_STATUS: Record<ProjectStatus, BadgeLabel> = {
  planning: { label: 'Planning', tone: 'neutral', icon: 'circle' },
  active: { label: 'Active', tone: 'success', icon: 'check' },
  on_hold: { label: 'On hold', tone: 'warning', icon: 'warning' },
  completed: { label: 'Completed', tone: 'info', icon: 'check' },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: 'x' },
}

/** A phase's status on the Timeline, toned as a project's (DL-445): phases may overlap, so
 * several can be active. */
export const PHASE_STATUS: Record<components['schemas']['PhaseStatus'], BadgeLabel> = {
  planned: { label: 'Planned', tone: 'neutral', icon: 'circle' },
  active: { label: 'Active', tone: 'success', icon: 'check' },
  completed: { label: 'Completed', tone: 'info', icon: 'check' },
}

/** An archived project's badge, beside its status on My work's lists (DL-330). */
export const PROJECT_ARCHIVED: BadgeLabel = { label: 'Archived', tone: 'neutral', icon: 'pause' }
/** An archived workstream's badge on the Workstreams page, as a project's (DL-444). */
export const WORKSTREAM_ARCHIVED: BadgeLabel = PROJECT_ARCHIVED
/** A phase whose end is later than its baseline end, in its End cell (S4-C19, R19.3). */
export const phaseLate = (days: number): BadgeLabel => ({
  label: days === 1 ? '1 day late' : `${days} days late`,
  tone: 'warning',
  icon: 'warning',
})

/** Project types (design-doc §1.1): the type seeds the modules and picks the labels. */
export const PROJECT_TYPE: Record<ProjectType, string> = {
  software: 'Software',
  erp: 'ERP implementation',
  general: 'General',
}

/** Requirement and task priority (design-doc §7), most urgent first. */
export const PRIORITY: Record<Priority, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

/** Task types (design-doc §6, DL-352). */
export const TASK_TYPE: Record<TaskType, string> = {
  feature: 'Feature',
  bug: 'Bug',
  chore: 'Chore',
  spike: 'Spike',
  config: 'Configuration',
  data: 'Data',
  training: 'Training',
}

/** A task type's label in a project of this type: a bug is a Defect on an ERP project (design-doc
 * §1.1). */
export function taskTypeLabel(type: TaskType, projectType: ProjectType): string {
  return type === 'bug' && projectType === 'erp' ? 'Defect' : TASK_TYPE[type]
}

/** Task statuses (design-doc §7) as badges, never color alone (UI-FBK-5; the owner's tones, S3-C18). */
export const TASK_STATUS: Record<TaskStatus, BadgeLabel> = {
  todo: { label: 'To do', tone: 'neutral', icon: 'circle' },
  in_progress: { label: 'In progress', tone: 'info', icon: 'info' },
  blocked: { label: 'Blocked', tone: 'danger', icon: 'alert' },
  in_review: { label: 'In review', tone: 'info', icon: 'eye' },
  done: { label: 'Done', tone: 'success', icon: 'check' },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: 'x' },
}

/** The board's columns before sprints, in order: Cancelled left off (DL-346). */
export const BOARD_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'blocked', 'in_review', 'done']

/** Every priority has a badge (S4-C18). */
export const PRIORITY_BADGE: Record<Priority, BadgeLabel> = {
  critical: { label: 'Critical', tone: 'danger', icon: 'alert' },
  high: { label: 'High', tone: 'warning', icon: 'warning' },
  medium: { label: 'Medium', tone: 'neutral', icon: 'minus' },
  low: { label: 'Low', tone: 'neutral', icon: 'arrow-down' },
}

/** A task due before today, on My work (S3-C29), never color alone (UI-FBK-5). */
export const OVERDUE: BadgeLabel = { label: 'Overdue', tone: 'danger', icon: 'alert' }

/** A bug's severity (design-doc §7), S1 the most severe, read as "Severity S1" (S3-C18). */
export const SEVERITY: Record<Severity, BadgeLabel> = {
  s1: { label: 'S1', tone: 'danger', icon: 'alert' },
  s2: { label: 'S2', tone: 'warning', icon: 'warning' },
  s3: { label: 'S3', tone: 'neutral', icon: 'circle' },
  s4: { label: 'S4', tone: 'neutral', icon: 'circle' },
}

/** Requirement statuses (design-doc §7) as badges, never color alone (UI-FBK-5; DL-148's tones). */
export const REQUIREMENT_STATUS: Record<RequirementStatus, BadgeLabel> = {
  draft: { label: 'Draft', tone: 'neutral', icon: 'circle' },
  approved: { label: 'Approved', tone: 'success', icon: 'check' },
  in_progress: { label: 'In progress', tone: 'info', icon: 'info' },
  done: { label: 'Done', tone: 'success', icon: 'check' },
  rejected: { label: 'Rejected', tone: 'danger', icon: 'x' },
  deferred: { label: 'Deferred', tone: 'neutral', icon: 'pause' },
}

/** An approved requirement edited since its approval (design-doc §6.1): the status badge's place
 * takes this, in the warning tone (DL-148). */
export const APPROVED_MODIFIED: BadgeLabel = {
  label: 'Approved · modified',
  tone: 'warning',
  icon: 'warning',
}

/** A requirement's status badge: "Approved · modified" when approved, then edited (design-doc
 * §6.1: an approved revision that isn't the current one). */
export function requirementStatusBadge(requirement: {
  status: RequirementStatus
  approved_revision_id: string | null
  current_revision_id: string | null
}): BadgeLabel {
  const modified =
    requirement.approved_revision_id !== null &&
    requirement.approved_revision_id !== requirement.current_revision_id
  return requirement.status === 'approved' && modified
    ? APPROVED_MODIFIED
    : REQUIREMENT_STATUS[requirement.status]
}

/** Module names (design-doc §1.1), v2 ones included: module guidance lists them all. */
export const MODULE: Record<string, string> = {
  sprints: 'Sprints',
  github: 'GitHub',
  raid: 'RAID log',
  status_reports: 'Status reports',
  budget: 'Budget',
  data_migration: 'Data migration',
  cutover: 'Cutover',
}

/** A module whose slice hasn't shipped, which can't be enabled (design-doc §1.1, DL-136). */
export const NOT_AVAILABLE_YET = 'Not available yet'

/** Restriction levels with the description shown beside each choice (design-doc §3.1, its
 * "Means" column), and the header badge's tone and icon (UI-FBK-6). */
export const RESTRICTION_LEVEL: Record<
  RestrictionLevel,
  BadgeLabel & { tone: 'info' | 'warning'; description: string }
> = {
  internal: {
    label: 'Internal',
    description:
      "For the firm and the client's project team; not for the public. Disclosure is embarrassing, not damaging.",
    tone: 'info',
    icon: 'info',
  },
  confidential: {
    label: 'Confidential',
    description:
      'Disclosure outside the project team would harm the client or the firm, or break a confidentiality agreement.',
    tone: 'warning',
    icon: 'warning',
  },
}

/** The null level's choice (design-doc §3.1): no badge. */
export const NO_RESTRICTION = {
  label: 'None',
  description: 'Not yet restricted; treated like Internal for every rule.',
}

/** An item's None: it inherits the project's level (DL-265). */
export function sameAsProject(level: RestrictionLevel | null): string {
  return `Same as the project (${level ? RESTRICTION_LEVEL[level].label : 'no level'})`
}

/** The badge for categories with no level, in Internal's tone (UI-FBK-6). */
export const NO_RESTRICTION_LEVEL: BadgeLabel = {
  label: 'No restriction level',
  tone: RESTRICTION_LEVEL.internal.tone,
  icon: RESTRICTION_LEVEL.internal.icon,
}

/** Why content is sensitive (design-doc §3.1). */
export const RESTRICTION_CATEGORY: Record<RestrictionCategory, string> = {
  financial: 'Financial',
  proprietary: 'Proprietary',
  pii: 'Personal data (PII)',
  export_controlled: 'Export-controlled',
}

/** A project with no lead is flagged (UI-SHL-6). */
export const NO_LEAD: BadgeLabel = { label: 'No lead', tone: 'warning', icon: 'warning' }

/** The archived project's banner (UI-FBK-6): not dismissible, it says what the page is. */
export const ARCHIVED_BANNER = 'This project is archived. It is read-only.'

type WorkspaceRole = components['schemas']['WorkspaceRole']
type OrgRole = components['schemas']['OrgRole']
type ProjectRole = components['schemas']['ProjectRole']
type AccessReason = components['schemas']['AccessReason']
type AccessKind = components['schemas']['AccessKind']

/** Workspace staff roles, highest first (design-doc §4). */
export const WORKSPACE_ROLE: Record<WorkspaceRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
}

/** Org roles, highest first (design-doc §4). */
export const ORG_ROLE: Record<OrgRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
}

/** Project roles, highest first (design-doc §5). */
export const PROJECT_ROLE: Record<ProjectRole, string> = {
  admin: 'Admin',
  member: 'Member',
  viewer: 'Viewer',
}

/** The user's own access to a project in a list (DL-153): their role, or admin by inheritance. */
export const MY_ACCESS: Record<components['schemas']['MyProjectItem']['my_access'], string> = {
  ...PROJECT_ROLE,
  inherited_admin: 'Admin (inherited)',
}

/** Why someone reaches an org or project, in an access review (design-doc §5, "Access review"). */
export const ACCESS_REASON: Record<AccessReason, string> = {
  system_admin: 'System admin',
  workspace_owner: 'Workspace owner',
  workspace_admin: 'Workspace admin',
  org_owner: 'Org owner',
  org_admin: 'Org admin',
  org_member: 'Org member',
  project_membership: 'A role on one of its projects',
  project_admin: 'Project admin',
  project_member: 'Project member',
  project_viewer: 'Project viewer',
}

/** What a person may do on a project (design-doc §3.1). */
export const ACCESS_KIND: Record<AccessKind, string> = {
  content: 'Content and management',
  management: 'Management only',
}

/** An active account's status, and someone with no workspace role, in the users list's Status
 * and Role columns (DL-137, DL-183); both access reviews' no-role text. */
export const ACTIVE = 'Active'
export const USER = 'User'
export const NO_ROLE = 'None'
/** An access review's project role for someone with none who administers the project through a
 * role above it (Q12h, S3-C0k). */
export const INHERITED_ADMIN_ROLE = 'Admin (inherited)'
/** An org with no active owner, on the workspace's org list (S3-C0k). */
export const NO_OWNERS = 'None'

/** A per-person access review's Access cell on a project that isn't export-controlled, read by
 * screen readers only (DL-184). */
export const NOT_EXPORT_CONTROLLED = 'Not export-controlled'

/** The badge after a deactivated user's name, everywhere it appears (UI-FBK-6). */
export const DEACTIVATED: BadgeLabel = { label: 'Deactivated', tone: 'neutral', icon: 'x' }

/** A task that delivers no requirement: flagged, not blocked (design-doc §6, "Task"). */
export const NO_REQUIREMENT: BadgeLabel = {
  label: 'No requirement',
  tone: 'warning',
  icon: 'alert',
}

/** A requirement named in another's history while it's in the trash (DL-276). */
export const DELETED: BadgeLabel = { label: 'Deleted', tone: 'neutral', icon: 'x' }

/** A requirement with a pending approval request, beside its status on the tree and in its
 * header (Q12b, DL-386; the S3-C26 filter uses the same words). */
export const AWAITING_APPROVAL: BadgeLabel = {
  label: 'Awaiting approval',
  tone: 'info',
  icon: 'circle',
}

/** The requirement tree's approval filter's values (DL-441). */
export const APPROVAL_STATE: Record<components['schemas']['ApprovalState'], string> = {
  awaiting: AWAITING_APPROVAL.label,
  approved: 'Approved',
  not_approved: 'Not approved',
}

/** An approval request's status (design-doc §6.2) as a badge; a pending one reads as the
 * requirement does while it waits (DL-386). */
export const APPROVAL_REQUEST_STATUS: Record<
  components['schemas']['ApprovalRequestStatus'],
  BadgeLabel
> = {
  pending: AWAITING_APPROVAL,
  approved: { label: 'Approved', tone: 'success', icon: 'check' },
  rejected: { label: 'Rejected', tone: 'danger', icon: 'x' },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: 'x' },
}

/** One approver's decision (design-doc §6.2): `replaced` when they lost access and the requester
 * took their place. */
export const APPROVAL_DECISION: Record<components['schemas']['ApprovalDecision'], BadgeLabel> = {
  pending: { label: 'Not decided', tone: 'neutral', icon: 'circle' },
  approved: { label: 'Approved', tone: 'success', icon: 'check' },
  rejected: { label: 'Rejected', tone: 'danger', icon: 'x' },
  replaced: { label: 'Replaced', tone: 'neutral', icon: 'pause' },
}

/** A Trash row's type (design-doc §9; test cases join in Slice 6). */
export const TRASH_ITEM_TYPE: Record<components['schemas']['TrashItemType'], string> = {
  requirement: 'Requirement',
  task: 'Task',
}

/** History's actor for a change an app command made (design-doc §10, DL-274, DL-275). */
export const SYSTEM_ACTOR = 'System'

/** The items the project's Activity feed names, for its Item filter (DL-416). Test cases,
 * milestones, and test results join with their slices. */
export const ACTIVITY_ITEM: Partial<Record<components['schemas']['ActivityEntityType'], string>> = {
  requirement: 'Requirement',
  task: 'Task',
  approval_request: 'Approval request',
  phase: 'Phase',
  project: 'Project',
}

/** The requirement fields its History names (design-doc §10, "Logged fields"). */
export const HISTORY_FIELD: Partial<Record<components['schemas']['ActivityField'], string>> = {
  status: 'status',
  priority: 'priority',
  reporter_id: 'reporter',
  restriction_level: 'restriction level',
  restriction_categories: 'restriction categories',
  parent_requirement_id: 'parent',
  workstream_id: 'workstream',
  assignee_id: 'assignee',
  reviewer_id: 'reviewer',
  phase_id: 'phase',
  severity: 'severity',
  start_date: 'start date',
  due_date: 'due date',
  requirement_id: 'requirement',
  time_estimate: 'estimate',
  // A phase's and the project's (the Activity feed, S3-C28).
  end_date: 'end date',
  baseline_start: 'baseline start',
  baseline_end: 'baseline end',
  lead_id: 'lead',
  // An approval's, named in the Activity feed's Field filter; their sentences are their own.
  approved_revision_id: 'approved revision',
  approver_id: 'approver',
}

// A day is a day in every zone: built and formatted in UTC, so neither the browser's zone nor a
// formatter made in another one moves it.
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' })
/** A date-only value (`2026-12-02`) as its calendar day, never the day before or after. */
export function calendarDay(value: string): string {
  const [year, month, date] = value.split('-').map(Number)
  return dayFormat.format(new Date(Date.UTC(year!, month! - 1, date!)))
}

/** The browser's local date as `2026-12-02`: My work's due counts are as of the user's day
 * (DL-415). */
export function localDay(at = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
}

/** A person's workspace role and system admin as text ("Owner, System admin"), or `none` with
 * neither: the users list's Role ("User") and the access review's ("None") (DL-188, DL-189). */
export function workspaceRoleText(
  role: WorkspaceRole | null | undefined,
  isSystemAdmin: boolean,
  none: string,
): string {
  const parts = [role && WORKSPACE_ROLE[role], isSystemAdmin && ACCESS_REASON.system_admin]
  return parts.filter(Boolean).join(', ') || none
}

/** One of a user's orgs on the workspace users list (S3-C0k): "Acme · Admin · 2 projects", the
 * role left out when they're on its projects alone. */
export function orgMembershipText(m: {
  org_name: string
  role: OrgRole | null
  project_count: number
}): string {
  const projects = m.project_count === 1 ? '1 project' : `${m.project_count} projects`
  return [m.org_name, m.role && ORG_ROLE[m.role], m.project_count > 0 && projects]
    .filter(Boolean)
    .join(' · ')
}

/** What a live availability check says about a slug or username (UI-FRM-9), after the field's
 * name: the identifier rule's problems (design-doc §3, §4) and `taken`. */
export const IDENTIFIER_PROBLEM: Record<string, string> = {
  taken: 'is taken',
  reserved: 'is reserved',
  too_short: 'is too short',
  too_long: 'is too long',
  must_start_with_letter: 'must start with a letter',
  invalid_characters: 'may use only lowercase letters, digits, and hyphens',
}

/** A project key's problems (design-doc §3: 3–6 uppercase letters or digits, starting with a
 * letter): the identifier rule's, with the key's own characters. */
export const KEY_PROBLEM: Record<string, string> = {
  ...IDENTIFIER_PROBLEM,
  invalid_characters: 'may use only letters and digits',
}

/** A session's device from its stored `User-Agent` ("Firefox on Windows"), with no parsing
 * library (DL-242, DL-299). Checked in order: Edge and Opera say "Chrome" too, Chrome says
 * "Safari", and Android says "Linux". */
const BROWSERS: [RegExp, string][] = [
  [/Edg\/|EdgA\/|EdgiOS\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
]
const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux/, 'Linux'],
]
export const UNKNOWN_DEVICE = 'Unknown device'

/** The session list's current session (DL-298). */
export const THIS_SESSION: BadgeLabel = { label: 'This session', tone: 'info', icon: 'check' }

export function deviceLabel(userAgent: string | null): string {
  const find = (names: [RegExp, string][]) =>
    userAgent ? names.find(([pattern]) => pattern.test(userAgent))?.[1] : undefined
  const browser = find(BROWSERS)
  const system = find(SYSTEMS)
  if (browser && system) return `${browser} on ${system}`
  return browser ?? (system ? `A browser on ${system}` : UNKNOWN_DEVICE)
}

/** The project list a saved filter belongs to (DL-450); the backlog and the board share Tasks. */
export const SAVED_FILTER_LIST: Record<components['schemas']['SavedFilterList'], string> = {
  requirements: 'Requirements',
  tasks: 'Tasks',
  activity: 'Activity',
  project_members: 'Members',
}

/** A list's sort: a field and its two directions, each a `sort` value and how it reads (S4-C15). */
export type SortField = {
  label: string
  directions: [{ value: string; label: string }, { value: string; label: string }]
}
const both = (key: string, label: string, first: string, second: string): SortField => ({
  label,
  directions: [
    { value: key, label: first },
    { value: `-${key}`, label: second },
  ],
})
/** The backlog's sorts, as Add filter's Sort by group lists them (S4-C15); Manual is no sort. */
export const TASK_SORTS: SortField[] = [
  both('priority', 'Priority', 'highest first', 'lowest first'),
  both('due_date', 'Due date', 'earliest first', 'latest first'),
  both('number', 'ID', 'lowest first', 'highest first'),
  {
    label: 'Last updated',
    directions: [
      { value: '-updated_at', label: 'newest first' },
      { value: 'updated_at', label: 'oldest first' },
    ],
  },
  both('status', 'Status', 'workflow order', 'reverse'),
  both('title', 'Title', 'A to Z', 'Z to A'),
  both('assignee', 'Assignee', 'A to Z', 'Z to A'),
]
