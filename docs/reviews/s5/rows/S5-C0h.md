# S5-C0h — Adding people

Read `common.md` first.

- **Prerequisites:** S5-C0f
- **Built by:** T0h.1 (O); the rest builder
- **Reviewers:** also `security-reviewer`
- **Owner's look:** with C0f, after C0i: add someone already in the organization; the Users page's button
- **Tech debt:** resolves TD-168, TD-169

## What exists

- `views/roster/AddPersonDialog.vue`: steps email → confirm | create | join → created.
  `checkEmail()` asks `GET /api/workspaces/{id}/user-check?email=`, which says only whether an account
  exists (DL-66), so "This person is already a member." comes from the add itself, at the end.
- The projects step lists `GET /api/orgs/{org_id}/member-projects`: every live project, whoever is being
  added. Someone removed from the organization may have kept their projects.
- On a project, "Add current <org> member" closes this dialog and opens
  `views/project/AddMemberDialog.vue` (person picker, role; "Add member", "Cancel"), with no way back.
- `StaffView.vue` and `OrgMembersView.vue` offer every role. The server lets only those with
  `workspace_staff.manage_admins` (owners, system admins) give Owner or Admin on the staff, and only
  those with `org_member.manage_admins` in an organization (DL-56, DL-68).
- `composables/useUsernameSuggestion.ts` fills the username 300 ms after the name. Submitting before that
  shows "This is required." on Username; the suggestion then fills the field but the error stays. That
  is TD-169's cause, found reading the code in S5-C0.

## Requirements

- **R0h.1** The first step refuses someone already in the organization, or deactivated, under Email.
- **R0h.2** The projects step leaves out projects the person is already on.
- **R0h.3** "Add current <org> member" has a Back to the email step.
- **R0h.4** The Users page leads to where people are added: Staff and Organizations. It creates no
  account itself (DL-75).
- **R0h.5** An add or a role change offers only the roles the user may give (TD-168).
- **R0h.6** A suggested username clears the error it answers (TD-169).
- **R0h.7** Neither endpoint tells anything to someone who may not add members of that organization.

## Tasks

### T0h.1 (O) (WTL-154) The member check, and the projects by person
- **Files:** `backend/app/routers/org.py`, `routers/project.py`, `services/org.py`,
  `services/project_members.py`, `repositories/project.py`, `schemas/org.py`, `schemas/project.py`;
  `backend/tests/api/test_org_member_check.py` (new), `test_org_member_projects.py`.
- **API:**
  - `GET /api/orgs/{org_id}/member-check?email=` → 200 `MemberCheck {already_member: bool, inactive:
    bool}`; both false for an unknown email. Guarded by `routers/org.py`'s `MembersManaged` (the
    projects route keeps its own `OrgMembersManaged`): 404 for someone who doesn't see the
    organization, 403 for one who does without `org_member.manage`. The email is lowercased and
    trimmed as `user-check` does; a missing one is a 422. A read: nothing is logged.
  - `inactive` is true only for an account the caller could learn of by adding it, which is any: the add
    answers "This account is deactivated." today, so nothing new is revealed.
  - `GET /api/orgs/{org_id}/member-projects` takes an optional `email` (a `CustomFilter` on the
    list's spec, as in `services/requirement.py`: its query model forbids other parameters) and
    leaves out projects where that account has an explicit membership; an unknown email leaves out
    none.
- **Layers:** the check is `OrgService`'s; the projects filter is `ProjectMemberService`'s, in the
  `CustomFilter`'s `apply` (no explicit membership for the account with that email, lowercased and
  trimmed); `ProjectRepository.live_in_org` is unchanged.
- **Tests:** `test_org_member_check.py` › "a member", "not a member", "a deactivated account", "an unknown
  email is neither", "an email in capitals", "a missing email is a 422", "a member without the right gets
  a 403", "someone outside the organization gets a 404", "another organization's admin gets a 404".
  `test_org_member_projects.py` › "leaves out the projects the person is on", "unknown email leaves out
  none", "without `email` as before". Proves R0h.1, R0h.2, R0h.7.
- **Leaves alone:** `user-check`, and the add's own checks, which stay the final word.

### T0h.2 (WTL-155) The dialog's first step and projects
- **Files:** `views/roster/roster.ts` (`memberCheck?(email)`, and `memberProjects?(email)`),
  `AddPersonDialog.vue`, `views/org/OrgMembersView.vue`, their specs; `e2e/org-admin.spec.ts`.
- **Change:** on Continue, when the account exists and the roster has `memberCheck`, it is asked next:
  - `already_member`: stay on the email step, the error under Email, focus on it.
  - `inactive`: the same, with its own message. Both true: `already_member`'s message, the order of the
    add's own refusals (`services/roster.py`, `add`).
  - otherwise go on, and load the projects for that email then, not when the dialog opens. A changed
    email loads them again; a kept pick that isn't offered any more is dropped, as `reloadProjects`
    does. The last email's list isn't shown while another's loads.
  - Step 2's Email can still change: `create()`'s re-check runs `memberCheck` too, with its error
    under that Email, and asks for the new email's projects when it is someone's account. With no
    account the list is the same, so it isn't loaded again and the picks stay.
  - Only picks the step shows are sent, counted in the done message, or asked to be confirmed: while the
    list loads for another email, or after a load that failed, there are none. They come back with the
    list, as above.
- **Visible text:** "This person is already a member." and "This account is deactivated.", the server's
  words for the same refusals. Pending: "Checking the email…", as today.
- **States:** a failed check is the step's alert with Retry, as `user-check`'s. No project left to
  offer: `AlsoAddToProjects`' own "The organization has no projects to add them to.", as today.
- **Rules:** UI-FRM-13, UI-FRM-6 (focus the first invalid field).
- **Tests:** `AddPersonDialog.spec.ts` › "a member is refused under Email, at the first step", "a
  deactivated account too", "asks for the projects of the person typed", "another email asks again",
  "an email changed on step 2 is checked for membership too", "picks the step doesn't show aren't sent" (the
  next email's list loading; failed), "a new person's email corrected on step 2 keeps the picks". `e2e/org-admin.spec.ts` › "adding
  someone already in the organization stops at the email". Proves R0h.1, R0h.2.
- **Leaves alone:** the staff's and a project's rosters, which have no `memberCheck`.

### T0h.3 (WTL-156) Back from "Add current member"
- **Files:** `views/project/AddMemberDialog.vue` (emits `back`), `ProjectMembersView.vue`,
  `views/roster/RosterPage.vue` (its `dialogs` slot also passes `add`), their specs;
  `e2e/project-members.spec.ts`.
- **Change:** a third button, "Back", secondary, between Add member and Cancel: it closes this dialog and
  opens the add-person dialog on its email step, empty, focus on Email. The page wires it as it wires
  `switch` the other way.
- **Visible text:** "Back". Buttons in order: "Add member", "Back", "Cancel".
- **Tests:** `AddMemberDialog.spec.ts` › "Back asks for the email step". `ProjectMembersView.spec.ts` ›
  "Back opens Add a person". `e2e/project-members.spec.ts` › a step: Add current member, Back, Email has
  focus. Proves R0h.3.

### T0h.4 (WTL-157) Roles offered, and the username's error
- **Files:** `views/workspace/StaffView.vue`, `views/org/OrgMembersView.vue`, `views/roster/roster.ts`,
  `RosterPage.vue`, `ChangeRoleDialog.vue`, `NewAccountFields.vue`,
  `composables/useUsernameSuggestion.ts`, their specs.
- **Change:**
  - `roster.roles` (used by Add) keeps Owner and Admin only when the workspace's
    `allowed_actions` has `workspace_staff.manage_admins`, or the organization's has
    `org_member.manage_admins`; otherwise only Member is offered, preselected. The Role filter keeps
    every role: it reads `roleLabels`, not `roles`.
  - Change role lists the person's current role and those the user may give. An admin may still step
    down on their own row (`services/roster.py`), so Admin and Member show there. With only the
    current one left (an admin without `manage_admins` on a Member's row), the row's menu has no
    Change role. `Roster` gains an optional `rolesFor?(row): RoleOption[]`, which these two pages
    set: `ChangeRoleDialog` offers it, else `roles`, and `RosterPage` leaves Change role out when it
    gives only the current role. A project's roster doesn't set it. The roles stay in today's order
    (Owner, Admin, Member).
  - After a role change on the user's own row, `RosterPage` also reloads `/me` (`store.load()`, its
    failure ignored, as `forbidden()` does), beside the list: what they may give has changed (R0h.5).
    Another person's row reloads the list only, as today.
  - When a suggestion fills the username, `NewAccountFields` emits `edit` `'username'`, which clears its
    error; `edited` stays false, so suggestions go on.
- **Rules:** design-doc §5's rank rule ("each control offers only what you may do"); UI-TOK-10.
- **Tests:** `StaffView.spec.ts` › "an admin is offered Member only", "an owner every role";
  `OrgMembersView.spec.ts` the same two; in both, "an admin's own row offers Admin and Member", "no
  Change role on a member's row for an admin"; `StaffView.spec.ts` › "an owner who steps down to Admin is then offered Member
  only". `AddPersonDialog.spec.ts` › "a quick submit's 'This
  is required.' goes when the suggestion arrives" (fails before the fix). Proves R0h.5, R0h.6.
- **Leaves alone:** project rosters: a project admin may give every project role.

### T0h.5 (WTL-158) The Users page's Add member
- **Files:** `views/workspace/UsersView.vue`, its spec; `e2e/workspace-admin.spec.ts`.
- **Change:** in the header, PrimeVue's `Menu` under a `Button`, as `StatusMenu` does: a secondary
  button "Add member" with a chevron, holding two links: "To the workspace's staff" →
  `workspace-staff`, "To an organization" → `workspace-orgs`.
- **Visible text:** as quoted.
- **States:** always there: whoever sees Users may open both pages.
- **Tests:** `UsersView.spec.ts` › "Add member leads to Staff and to Organizations".
  `e2e/workspace-admin.spec.ts` › a step: Users, Add member, To the workspace's staff, the Staff heading.
  Proves R0h.4.

## Docs

Design-doc §4 (adding people: the check at the first step), the behavior reference (add a person), the
user guide's page on adding people. Tech debt: TD-168, TD-169 to Resolved.

## Done when

The two endpoints are in `openapi.json`; `security-reviewer` finds no new way to learn who belongs to an
organization.
