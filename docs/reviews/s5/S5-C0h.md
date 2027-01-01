# Review record: S5-C0h (Adding people)

- **Checkpoint:** Slice 5, row C0h (T0h.1 by the orchestrator; T0h.2 to T0h.5 by the builder)
- **Base commit:** `6f27b09`

## Questions and answers

The stop rule doesn't apply: the last two builder rows (S5-C0f, S5-C0g) needed no `fix` commit. The owner approved
the row on Jan 1, 2027.

| Who | Question | Answer | Source |
|---|---|---|---|
| Builder, readiness run 1 (1 question) | After an owner steps down on their own row, the roles offered still come from the `/me` loaded before. Reload it? | Yes, after a role change on one's own row | the row, R0h.5: "An add or a role change offers only the roles the user may give" |
| Builder, readiness run 1 (a reading to check) | A deactivated account that is also a member: which message? | "This person is already a member." | `services/roster.py`, `add`: "in this order, when it's already on the roster … or is deactivated" |
| | In what order are Change role's options? | Owner, Admin, Member | today's order, `app/labels.ts` |

Readiness run 2: `READY`.

| Who | Question | Answer | Source |
|---|---|---|---|
| `row-test-writer` (a mismatch to settle) | The row says a failed member check's alert has "Try again", as `user-check`'s, whose button reads "Retry" | Retry; the row's wording is corrected | the row: "as `user-check`'s"; `FormAlert.vue` |
| Builder, T0h.2 (an edge the task didn't cover) | Picks made for one email are sent for the next one if Add is pressed while its list loads, or after that failed. Drop or block them? | Neither: only picks the step shows are sent. They return with the list. An email corrected to another without an account doesn't reload the list, which is the same | judgment: a person could be added to a project nobody saw chosen for them |

## Row tests

By `row-test-writer`, before the code, for all five tasks. Short names: **check** `test_org_member_check.py`,
**projects** `test_org_member_projects.py`, **APD** `AddPersonDialog.spec.ts`, **Org** `OrgMembersView.spec.ts`,
**Staff** `StaffView.spec.ts`, **Users** `UsersView.spec.ts`, **AMD** `AddMemberDialog.spec.ts`, **PMV**
`ProjectMembersView.spec.ts`.

| # | File › name | Layer | Proves | Fails before the row with |
|---|---|---|---|---|
| 1 | check › a member | API | R0h.1 | 404, no route |
| 2 | check › not a member (in another org, and on one of this org's projects) | API | R0h.1 | 404 |
| 3 | check › a deactivated account (not a member; a member) | API | R0h.1 | 404 |
| 4 | check › an unknown email is neither | API | R0h.1 | 404 |
| 5 | check › an email in capitals (and spaces) | API | R0h.1 | 404 |
| 6 | check › a missing email is a 422 | API | R0h.1 | 404 |
| 7 | check › a member without the right gets a 403 | API | R0h.7 | 404 |
| 8 | check › someone outside the organization gets a 404 (its own admin then gets the answer) | API | R0h.7 | 404 for the admin |
| 9 | check › another organization's admin gets a 404 (the same) | API | R0h.7 | 404 for the admin |
| 10 | projects › the step leaves out the projects the person is on (as stored; capitals and spaces) | API | R0h.2 | 422 `extra_forbidden` |
| 11 | projects › the step with an unknown email leaves out none | API | R0h.2 | 422 |
| 12 | APD › a member is refused under Email, at the first step (active; deactivated too) | Vitest | R0h.1 | `memberCheck` never called |
| 13 | APD › a deactivated account too | Vitest | R0h.1 | no error under Email |
| 14 | APD › an email changed on step 2 is checked for membership too | Vitest | R0h.1 | `memberCheck` never called |
| 15 | APD › asks for the projects of the person typed, once Continue is pressed | Vitest | R0h.2 | loaded when the dialog opens |
| 16 | APD › another email asks again, never showing the last one's, and drops a pick not offered to them | Vitest | R0h.2 | loaded once, with no email |
| 17 | APD › an email changed on step 2 to someone's account asks for their projects | Vitest | R0h.2 | called without the email |
| 18 | APD › asks for the projects again each time it opens and goes on (changed) | Vitest | R0h.2 | 2 calls, not 1 |
| 19 | APD › a quick submit's "This is required." goes when the suggestion arrives (TD-169) | Vitest | R0h.6 | the error stays |
| 20 | AMD › Back asks for the email step | Vitest | R0h.3 | no Back |
| 21 | PMV › Back opens Add a person, on its email step, empty | Vitest | R0h.3 | no Back |
| 22 | Staff, Org › an admin is offered Member only | Vitest | R0h.5 | every role |
| 23 | Staff, Org › an admin's own row offers Admin and Member | Vitest | R0h.5 | Owner too |
| 24 | Staff, Org › no Change role on a member's row for an admin | Vitest | R0h.5 | Change role is listed |
| 25 | Staff › an owner who steps down to Admin is then offered Member only | Vitest | R0h.5 | every role |
| 26 | Org › adds a person to the org, checking the email in the org's workspace, then in the org (changed) | Vitest | R0h.1 | no `member-check` request |
| 27 | Org › adds them to the projects chosen on the last step… (changed) | Vitest | R0h.2 | no `email` in the request |
| 28 | Users › Add member leads to Staff and to Organizations | Vitest | R0h.4 | no button |
| 29 | Users › creates no accounts here (DL-75): its one button for adding is a menu (changed) | Vitest | R0h.4 | no button |
| 30 | `org-admin.spec.ts` › adding someone already in the organization stops at the email | Playwright | R0h.1 | the confirm step shows |
| 31 | `project-members.spec.ts` › a project's members are added by email and from the picker… (a step) | Playwright | R0h.3 | no Back |
| 32 | `workspace-admin.spec.ts` › the organizations and users pages list the workspace (a step) | Playwright | R0h.4 | no Add member |
| 33 | APD › picks the step doesn't show aren't sent: the next email's list loading; failed | Vitest | R0h.2 | the button is blocked by a hidden pick; without one, the picks are sent and counted |
| 34 | APD › … a new account, its list arriving afterwards | Vitest | R0h.2 | the same |
| 35 | APD › a new person's email corrected on step 2 keeps the picks | Vitest | R0h.2 | the list is asked for twice |
| 36 | APD › … the reload after a refusal (403, 404, changed export control) failed | Vitest | R0h.2 | the hidden pick is sent |
| 37 | APD › picks a failed reload hides don't block the button, and come back with the list | Vitest | R0h.2 | the button is blocked |
| 38 | Org › an admin who steps down to Member gets the 403 page, its heading focused, on the first page of a visit | Vitest | R0h.5, UI-SHL-9 | focus is on `<body>` |

38 was added after T0h.4 was built, for a gap the session's own review found against `traps.md` (`replacedPage()`).
33 to 37 were added after T0h.2 was built, for the edge its builder found ("Questions and answers"): 33 to 35 failed on
the builder's code, 36 and 37 on the fix without its check of the list's error.

Pass already (regressions): projects › the step without `email` as before; Staff, Org › an owner every role; and five
tests of Staff and Org whose signed-in user now holds `manage_admins`, since the row hides what they use otherwise.

| File | New / changed | git hash-object |
|---|---|---|
| `backend/tests/api/test_org_member_check.py` | new | `f3d4716ff722f2ffebab38002fab561d2fe82a64` |
| `backend/tests/api/test_org_member_projects.py` | changed | `4ccf38ef5674408655a93ab04fe6966d9c4fb074` |
| `frontend/src/views/roster/AddPersonDialog.spec.ts` | changed | `6b494a6e6919cb9b89cfafa227141a8db7347523` |
| `frontend/src/views/org/OrgMembersView.spec.ts` | changed | `d79bae14bdb294f3885c33e7190c2ebcaac78f54` |
| `frontend/src/views/workspace/StaffView.spec.ts` | changed | `d03b4dfbf3f1f73a3763e93d1a3f05cf4f69af55` |
| `frontend/src/views/workspace/UsersView.spec.ts` | changed | `2ae1eb8ce0e200dba9cf6fbde70c1e7257ac02e0` |
| `frontend/src/views/project/AddMemberDialog.spec.ts` | changed | `fb60800c22bf1b9a7194b34512e349c7a1a569fb` |
| `frontend/src/views/project/ProjectMembersView.spec.ts` | changed | `5c14c68273cf0203d8adaeb04561878619de2a29` |
| `frontend/e2e/org-admin.spec.ts` | changed | `18db115177713da409aa93dc64990c94f9cae228` |
| `frontend/e2e/project-members.spec.ts` | changed | `d65090e0da1ed9a525d66a08bd5ce532e7561394` |
| `frontend/e2e/workspace-admin.spec.ts` | changed | `77da39c89a1cb51050a365fae3929b039664ac45` |

The review fixes then changed five test files (written by the session, "Reviews" below); their hashes now:
`frontend/src/views/roster/AddPersonDialog.spec.ts` `5f39ba69a50b989208684ab7cdc0051d191e9089`,
`frontend/src/views/workspace/StaffView.spec.ts` `d77abc6328cf23cde68e7eb713cc1cf90b870136`,
`frontend/src/views/project/ProjectMembersView.spec.ts` `3ba065c4e7ad7411d010955205fe210ad45be7f1`,
`frontend/e2e/workspace-admin.spec.ts` `feb851e4cae50a7c4ad7fb902f92e66a87325dae`,
`frontend/src/views/roster/ChangeRoleDialog.spec.ts` `5925960c4b6958428fdefc55b6339562bb6cdfde`.

## Consumers (A2)

| Changed | Callers | Covered by |
|---|---|---|
| `AddPersonDialog`: the member check, projects by email, only the picks shown | `RosterPage` | `AddPersonDialog.spec.ts`; `OrgMembersView.spec.ts`, `StaffView.spec.ts`, `ProjectMembersView.spec.ts`; `e2e/org-admin.spec.ts`, `project-members.spec.ts`, `workspace-admin.spec.ts` |
| `RosterPage`: Change role left out, `/me` after one's own change, `add` in its `dialogs` slot | `OrgMembersView`, `StaffView`, `ProjectMembersView` | the three views' specs |
| `Roster`: `rolesFor`, `memberCheck`, `memberProjects(email)` | `OrgMembersView` (all three), `StaffView` (`rolesFor`), `ProjectMembersView` (none) | the three views' specs |
| `ChangeRoleDialog`: `rolesFor`, else `roles` | `RosterPage` | `ChangeRoleDialog.spec.ts`; the three views' specs |
| `NewAccountFields`, `useUsernameSuggestion`: a suggestion clears the username's error | `AddPersonDialog`, `CreateOrgDialog` | `AddPersonDialog.spec.ts` (TD-169's test); `CreateOrgDialog.spec.ts` (its `@edit` clears the error the same way) |
| `AlsoAddToProjects`: the busy region no longer holds its note | `AddPersonDialog` | `AddPersonDialog.spec.ts` |
| `AddMemberDialog`: `back` | `ProjectMembersView` | `AddMemberDialog.spec.ts`, `ProjectMembersView.spec.ts`; `e2e/project-members.spec.ts` |
| `MEMBER_PROJECTS`: the `email` filter | `GET /api/orgs/{org_id}/member-projects` | `test_org_member_projects.py` |

## Gates

- `wl audit` at the start: green.
- `wl check --closing S5-C0h`'s steps, run as their independent parts to save time: the debt check, the lockfiles and
  generated client, the frontend (2,584 passed), the CLI (677 passed), the static checks, and the backend (10,092
  passed, alone), all green.
- Mutation testing: green (the backend changed).
- `wl e2e`: green (212 passed, both themes).
- After the review fixes, the same way: the frontend (2,591 passed), the CLI (677 passed), the static checks, and the
  docs tests, green. The backend is untouched since its run.
- Last `wl e2e`, on the final code: green (212 passed, both themes).

## Reviews

One snapshot, three reviewers in parallel; then a second pass of `ui-reviewer`, which had majors.
**Totals:** 7 findings (C1 and U3 are one problem, found twice): 5 fixed, 1 logged (TD-178), 1 open for the owner (U4).

### Pass 1, `checkpoint-reviewer`: ready after fixes

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| C1 | minor | correctness | After a 403 reloads the user's rights, a role no longer offered leaves the Role field blank in Add member and Change role, and is still sent; the server refuses it each time | Fixed: back to Member in Add, to the current role in Change role |

### Pass 1, `security-reviewer`: ready, no findings

Neither endpoint tells its callers anything the members list, the project member lists, and the add don't already.

### Pass 1, `ui-reviewer`: pass with findings

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U1 | major | UI-FBK-11, UI-FBK-2 | The projects load after focus has passed them, and a screen reader hears nothing of it: not loading, arrived, or failed; the note of a dropped pick sits in the busy region | Fixed: a polite region says each; the busy region holds the skeleton only |
| U2 | major | UI-FRM-14, UI-FRM-7 | A project admin who steps down loses focus to `<body>` (older than the row) and keeps the page's admin controls | Fixed: the page reloads its own rights too, and focus goes to the `h1` |
| U3 | minor | UI-FRM-7 | As C1 | Fixed with it |
| U4 | minor | UI-FRM-13 | Back from "Add current member" empties the email typed before it | Open, for the owner ("Open for the owner"): built empty, as the row asks |
| U5 | note | none | "To an organization" opens Organizations, and the guide stops there | Fixed in the guide; the link is the row's, for the owner's look |

Its coverage gaps have tests now: a member check that fails, the Users menu by the keyboard, and another person's role
change leaving `/me` alone. Its list for the manual pass is for S5-C16's.

**Fail-first proof** (`vitest run`, the tests before the fixes: 6 failed, 140 passed; after: all pass):

| Test | Without the fix | With it |
|---|---|---|
| APD › goes back to Member when the chosen role is no longer offered (C1) | `expected '' to be 'member'` | passed |
| `ChangeRoleDialog.spec.ts` › goes back to the current role when the chosen one is no longer offered (C1) | `expected '' to be 'owner'` | passed |
| APD › says the projects are loading, then how many there are, or that they failed (U1) | `expected [] to deeply equal [ 'Loading the projects…' ]` | passed |
| APD › says a dropped pick outside the busy region… (U1) | `expected <fieldset …> to be null` | passed |
| PMV › an admin who steps down loses the admin controls, with focus on the h1… (U2) | Add member still there | passed |

The sixth failure was the new test of a failed check, which looked for Retry after a 500; only a network failure offers
it. Corrected, it passes: the behavior was there, untested.

**Siblings:** C1: no other select's options follow `allowed_actions` (`grep` of every `:options`). U1:
`AlsoAddToProjects` is the only list that loads inside a dialog's step. U2: `RosterPage` serves all three rosters.

### Pass 2, `ui-reviewer`, on the fixes: pass

U1, U2, U3, and U5 are resolved. It read U4 as decided by the owner; it is still open.

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U6 | note | UI-FRM-14 | With Show deactivated on, stepping down on a project may still lose focus, in one order of answers; not reproduced | Logged, TD-178 |

### Sabotage checks (`checkpoint-reviewer`)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| Only those who may add the org's members can use the member check | Guarded by `Viewed` | "a member without the right gets a 403" |
| The projects step leaves out the person's own projects, not everyone's | The email condition removed | "the step leaves out the projects the person is on", "… with an unknown email leaves out none" |
| An email changed on step 2 is checked for membership | The refusal removed from `create()` | "an email changed on step 2 is checked for membership too" |
| Changing your own role reloads your rights | `finished` in place of `roleChanged` | "an owner who steps down to Admin is then offered Member only"; "an admin who steps down to Member gets the 403 page…" |

## Cost

`uv run wl tokens 2027-01-01T12:45-05:00`, before the commit (input / cache creation / cache read / output):
main 156 / 342,429 / 16,834,253 / 66,724;
builder 96 / 389,171 / 2,297,901 / 40,391;
checkpoint-reviewer 30 / 182,975 / 1,786,834 / 26,206;
row-test-writer 68 / 923,113 / 6,718,327 / 56,778;
security-reviewer 14 / 123,205 / 366,657 / 9,179;
ui-reviewer 22 / 560,005 / 1,341,907 / 29,183;
total 386 / 2,520,898 / 29,345,879 / 228,461.

## Decisions

Beside the answers under "Questions and answers":

- **Only picks the step shows are sent** (T0h.2). Judgment: otherwise a person could be added to a project nobody saw
  chosen for them. The session fixed the builder's code for it, after the tests.
- **A new person's email corrected on step 2 doesn't load the projects again.** Judgment: with no account the list is
  the same, and loading it again would hide the picks.
- **After stepping down to Member, the 403 page's heading has focus on a visit's first page too** (T0h.4). Source:
  `traps.md`, `replacedPage()`.
- **A role no longer offered goes back to Member in Add, and to the current role in Change role** (C1). Source: both
  reviewers' fix.
- **What a screen reader hears of the projects** (U1): "Loading the projects…", "2 projects to choose from.",
  "Couldn't load the organization's projects." Source: the UI review's wording.
- **Screenshots:** only the Users page's, the one guide page with a shot this row changes. Source: `common.md`, "At the
  row's close".

## Open for the owner

- **Back from "Add current member" empties the email typed before it** (U4). The row asks for it empty; UI-FRM-13 says
  a multi-step flow keeps what the user typed. Keep the email and role (the confirmations still cleared), or keep it
  empty and say so in UI-FRM-13? Recommendation: keep them, as UI-FRM-13 says; a small change, in S5-C0i or a
  `fix(S5-C0h)` commit.
- **For the owner's look:** the Users page's "To an organization" opens Organizations; from there it's still two steps
  to that organization's Add member (U5).
