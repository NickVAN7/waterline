/**
 * What a roster page (workspace staff; an org's members, S1-C15a; a project's members, S1-C16b)
 * gives the shared roster dialogs: its roles and its endpoints (build plan, "The workspace and org
 * API", "The org members API", "The project members API").
 * The rules are the server's (the roster, DL-59, DL-70); the dialogs only show what it answers.
 */
import type { components } from '@/api/schema'

export type RoleOption = { value: string; label: string }

/** A roster list's request: its page, the filter bar's search and role filter (DL-419), and its
 * admins' "Show deactivated". */
export type RosterListQuery<R extends string = string> = {
  limit: number
  offset: number
  q?: string
  role?: R[]
  include_deactivated?: boolean
}

export type RosterPerson = { user_id: string; name: string; email: string; is_active: boolean }

export type NewPerson = {
  email: string
  username: string
  name: string
  password: string
  role: string
}

/** A project the org add can add the person to as well (Q12g, DL-379). */
export type MemberProject = components['schemas']['MemberProject']

/**
 * A project chosen on the org add's last step: its role, whether it's export-controlled as the
 * list loaded it (so the confirmation is sent only where it applies, DL-116), and the box.
 */
export type ProjectPick = {
  // Kept to name it if a reload drops it.
  name: string
  role: string
  exportControlled: boolean
  confirmed: boolean
}

/**
 * A project add's confirmations (DL-78, design-doc §3.1), which the workspace and org rosters
 * ignore; and the org add's projects (DL-379), keyed by project id, which only the org's uses.
 */
export type AddOptions = {
  joinOrg: boolean
  exportControlConfirmed: boolean
  projects: Record<string, ProjectPick>
}

export type Roster = {
  /** Where the person is added or removed, for the dialogs' words ("the workspace's staff"). */
  scope: string
  /**
   * Where their project memberships are, for the removal option ("the workspace's projects"); none
   * for a project's roster, which has no such option.
   */
  projects?: string
  /** An export-controlled project: every add confirms the person is authorized (design-doc §3.1). */
  exportControlled?: boolean
  roles: RoleOption[]
  /**
   * Change role's options for a row: its current role and those the user may give; none for a
   * project's roster, which offers `roles`.
   */
  rolesFor?: (row: RosterPerson & { role: string }) => RoleOption[]
  /** The workspace whose user check the add-person form uses (DL-66). */
  workspaceId: string
  add: (email: string, role: string, options: AddOptions) => Promise<unknown>
  create: (person: NewPerson, options: AddOptions) => Promise<unknown>
  changeRole: (userId: string, role: string, newOwnerId?: string) => Promise<unknown>
  remove: (userId: string, withProjects: boolean, newOwnerId?: string) => Promise<unknown>
  /**
   * The roster's search, a page of the people matching `q` (all for ''), for the replacement-owner
   * picker (DL-59, DL-422); none for a project's roster, which has no last-owner guard (DL-71).
   */
  searchPeople?: (q: string, offset: number) => Promise<{ items: RosterPerson[]; more: number }>
  /**
   * Whether the email's account is already a member or is deactivated, asked at the add's first step
   * once the account is found; none for the workspace's and a project's rosters.
   */
  memberCheck?: (email: string) => Promise<components['schemas']['MemberCheck']>
  /**
   * The org's projects the person with this email isn't on, for the add's last step, and the project
   * roles to offer there (DL-379); none for the workspace's and a project's rosters.
   */
  memberProjects?: (email: string) => Promise<MemberProject[]>
  projectRoles?: RoleOption[]
}
