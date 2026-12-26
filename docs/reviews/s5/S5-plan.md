# Review record: Slice 5 plan (Dec 24, 2026)

**Status:** the plan as committed in S5-C0: Part 5's questions answered Dec 24, but Q11 (the
Documentation examples), open until C0m. Built from the Slice 4 retro (DL-477 to DL-481,
`docs/reviews/s4/S4-C21.md`), the owner's UI feedback (`docs/reviews/s4/S4-ui-feedback.md`), the
open tech debt due in Slice 5, the build plan's "Later slices", design-doc §1.1, §6, §6.2, §7, §9
and §10, the schema doc, the screen inventory, and the code on `s5` at `9499099` (Slice 4's merge).

- Part 1: the slice's goal, groups, and rows
- Part 2: each row's requirements, endpoints, and actions
- Part 3: decisions to record, and doc changes
- Part 4: threat model
- Part 5: questions for the owner
- Part 6: the owner's UI feedback, item by item
- Part 7: tech debt, entry by entry
- Part 8: Slice 4's audit findings and earlier placements

**Conventions.** Rows C0a to C0m come before the features (DL-457); features start at C1. A
requirement is `R<row>.<n>`. Each row's tasks go in `docs/reviews/s5/rows/S5-<row>.md`, their only
copy (DL-478), with what the rows share in `common.md`. They were written after this plan, against
the code, so where the two differ the row file wins (DL-482). Tests come first, by `row-test-writer` (DL-479); a row marked
**spec** also starts with `spec-test-writer`.

---

# Part 1: Goal, groups, rows

**Goal:** a project plans its work in sprints, from the backlog to a completed sprint's summary;
it tracks milestones, gates, and releases against their baselines, and signs gates off through
approvals; the Timeline shows the plan as a picture beside its table; a module can be turned off;
and the Slice 4 retro's findings and the owner's UI feedback are in.

| Group | Rows | Review point |
|---|---|---|
| G1 Cleanup | C0a to C0e | after C0e |
| G2 Feedback and polish | C0f to C0m | after C0i, and after C0m |
| G3 Sprints | C1 to C7 | after C5 (planning), and after C7 |
| G4 Milestones and gates | C8 to C15 | after C11, and after C15 |
| Verification | C16 | slice end |

| # | Checkpoint | Includes |
|---|---|---|
| 0 | Planning | This record; the build plan's Slice 5 section; the decision-log entries; the readiness review and `docs-consistency`; docs only |
| 0a | Tooling and process deletions | Simplicity 5, 7, 12, 13; one tech-debt regex |
| 0b | One actions menu, one announcer | Simplicity 1, 2, 6; the double clipboard announcement; one person-picker adapter, the Lead picker's search |
| 0c | One side-panel composable | Simplicity 3 |
| 0d | Item services' shared loading and locks | Simplicity 4 |
| 0e | Our own focus tooltip | TD-156 |
| 0f | Tabs, spacing, and forms | One tab style; "No changes to save" on hover and focus; admin-page spacing and columns; My work's rows |
| 0g | Shell and navigation | The organization menu; favorites in the project menu; the project de-selected on Account; Documentation's groups open |
| 0h | Adding people | The "already a member" bug; a way back; Users' missing add; TD-168, TD-169 |
| 0i | Requirements page and filters | The toolbar, the hint, the filter menu; TD-158, TD-159, TD-161 |
| 0j | Item panel and subtasks | The panel's header, tabs, Approval hint, status, More details; subtasks (TD-160) |
| 0k | Restriction: categories hidden, exports marked | The UI hides categories; the CSV header and file name (DL-488) |
| 0l | Smaller list fixes | TD-162, TD-163, TD-164, TD-165; a task count per workstream |
| 0m | Documentation text | The guide pages rewritten |
| 1 | Sprints: table and API | `sprint`; list, create, read, edit, delete |
| 2 | Tasks in sprints | `task.sprint_id`; filter; move into a sprint |
| 3 | Starting and completing a sprint | Start, complete, summary |
| 4 | Sprints page and the module | The page and dialogs; `sprints` ships; the turned-off page |
| 5 | Sprint planning in the backlog | Sprint sections; Move to sprint |
| 6 | The task's sprint, and the sprint filter | Sprint on the task, in Create task, and as a filter |
| 7 | Completing a sprint, and its summary | The complete dialog; the summary page |
| 8 | Milestones: table and API | `milestone`; list, create, read, edit, delete |
| 9 | Tasks in milestones | `task.milestone_id`; filter; progress |
| 10 | Milestones on the Timeline | The table, its dialogs, slippage; phase-order warnings (TD-167); the dialogs' shared code |
| 11 | Milestone page and the task's milestone | Panel and full page; Milestone on the task, lists, and board |
| 12 | Gate approvals: requests | Request, read, cancel, approve by hand |
| 12a | Gate approvals: decisions | Decide, re-open, replacement, My work, the feed |
| 13 | Gate approvals: screens | The Approval section on a gate; My work |
| 14 | The visual timeline | Phases as bars and milestones as markers, read-only |
| 15 | Project home | Current sprint and next milestone; the checklist |
| 16 | Slice verification | `slice-end` |

That is 31 rows with this one: the owner kept all 30 (Q5), and the readiness review split C12.

---

# Part 2: The rows

Common to every row: `checkpoint-reviewer`; `ui-reviewer` when the frontend changes;
`security-reviewer` when the `checkpoint` skill's list says so, and where named below. Every
mutation keeps the existing order: `authorize()`, change, `log_change()`.

## G1: Cleanup

### S5-C0a: Tooling and process deletions
- **Kind:** chore. **Leaves out:** any behavior a user sees.
- R0a.1 `wl tokens` loses `--json`, with its test.
- R0a.2 The audit lens loses its React, Verification, and idempotency sections (DL-405).
- R0a.3 The spec-test freeze goes: `wl spec-freeze`, `.claude/spec-freeze.txt`, its part of
  `protect_files.py`, and its steps in the skills. The recorded hashes stay: `checkpoint-reviewer`
  compares them. This needs a session started with `WATERLINE_GUARDRAIL_EDIT=1` (DL-465).
- R0a.4 `enqueue.py` loses `queueing_lock` (DL-404); the design doc and `backend/CLAUDE.md` follow.
- R0a.5 The tech-debt log's format is parsed by one regular expression, not two.

### S5-C0b: One actions menu, one announcer
- R0b.1 `RowActions` merges into `MoreActionsMenu`, which gains link items (`to`). Each caller keeps
  its button's size and accessible name.
- R0b.2 Every hand-written announce timer whose behavior matches uses `useAnnouncer`;
  `ANNOUNCE_DELAY_MS` moves there. A timer that differs on purpose is listed in the review record.
- R0b.3 `WorkstreamDialog`'s member search uses `useMemberNames`.
- R0b.4 Copying to the clipboard and saying so is written once (the audit found the code twice).
- R0b.5 The dialogs that hand-write the person picker's adapter share one, and the Lead picker searches
  instead of loading every member page.

### S5-C0c: One side-panel composable
- R0c.1 `TasksView` and `RequirementsView` share one composable for `?open=`, opening and swapping,
  the discard check, closing, and Back. No behavior changes: their specs and e2e pass unedited.
- Runs before C11, which would otherwise make a third copy.

### S5-C0d: Item services' shared loading and locks
- R0d.1 The requirement and task services share `load`, `load_deleted`, `_project`, and
  `_lock_live`. The lock order is unchanged: project first, then item (DL-235). The race tests pass
  unedited.

### S5-C0e: Our own focus tooltip
- R0e.1 A small tooltip shows an icon button's name on keyboard focus and on hover, above the narrow
  panel's modal dialog.
- R0e.2 Esc dismisses the tooltip alone; a second Esc closes the panel (WCAG 1.4.13).
- R0e.3 Every `v-tooltip.focus` uses it; PrimeVue's tooltip import goes.
- After C0b, so the merged menu changes once.

## G2: Feedback and polish

### S5-C0f: Tabs, spacing, and forms
- R0f.1 One tabs component: Tasks' style (`text-lg`, `px-3 pb-3`, the accent bar) on Tasks, Project
  settings, and every later page with tabs. A UI-guide rule says so.
- R0f.2 "No changes to save" shows when the blocked Save is hovered or focused, and stays its
  description for screen readers; in all four forms. This changes UI-TOK-10's visible reason (Q8, DL-486).
- R0f.3 The space under the header and search box on Staff, Users, and Project members matches the
  Organizations page.
- R0f.4 Organizations' Owners column is centered.
- R0f.5 Account shows Email as a read-only field in the same style as Name.
- R0f.6 The whole project row on My work opens the project. The star stays its own control, and the
  row has one link for keyboard and screen readers.

### S5-C0g: Shell and navigation
- R0g.1 The organization menu shows each option's whole highlight, uncut.
- R0g.2 The selected organization is marked as the sidebar marks a page, with Overview, Members, and
  Settings visibly under it.
- R0g.3 The project menu sets Favorites apart from all projects: a heading, a divider, and the star.
- R0g.4 Account's pages de-select the project, as My work does.
- R0g.5 Documentation's sidebar groups start open, and still collapse (DL-489).

### S5-C0h: Adding people
- **Reviewers:** also `security-reviewer`
- R0h.1 Adding someone already in the organization says so at the first step, under Email, before
  the projects step; a deactivated account is refused there too. The cause: the first step's user
  check says only whether an account exists (DL-66). New: `GET /api/orgs/{org_id}/member-check?email=`
  under `org_member.manage`, returning `already_member` and `inactive`; `user-check` is unchanged.
- R0h.2 The projects step doesn't offer a project the person is already on: `GET
  /api/orgs/{org_id}/member-projects` takes an optional `email` and leaves those out. Today it lists
  the organization's projects whoever is being added, and someone removed from the organization can
  keep their projects. A caller without `org_member.manage` learns nothing from either (tests).
- R0h.3 Adding to a project from "Add current <org> member" has a Back to the email step.
- R0h.4 The Users page has an Add member menu with two links, to Staff and to Organizations, where
  people are added; it creates no account itself (Q9, DL-75).
- R0h.5 The staff dialog offers only the roles the user may give (TD-168).
- R0h.6 A suggested username on a quick submit: reproduced with a test, then fixed, or closed with
  the evidence (TD-169).

### S5-C0i: Requirements page and filters
- R0i.1 "Select a requirement to expand or move it." goes; Expand and Move show once a requirement is
  selected, as the backlog's Move does (TD-158).
- R0i.2 Choosing a value in a filter's popover applies it and closes the popover; another value of
  the same filter is added by opening its chip again (DL-489).
- R0i.3 The filter menu's groups (filters, Sort by, Saved filters) are set apart by headings and
  dividers. The list settings button sits at the bar's right end.
- R0i.4 In the split pane the tree's Title column takes the spare width (TD-159).
- R0i.5 The count says how many of the matches the collapsed tree shows (TD-161).
- Saved filters inside Add filter: built in S4-C15 for Requirements too, so nothing is left to do.

### S5-C0j: Item panel and subtasks
- R0j.1 Open full page, Copy link, and Close share the top line with the ID and status (DL-489).
- R0j.2 Actions (and a requirement's Add task) share the title's line.
- R0j.3 The bottom tabs use C0f's component.
- R0j.4 The Approval hint shows as hint text, only in the statuses it applies to.
- R0j.5 Status leaves the Actions menu's indented list for a status button beside the title, which
  opens the statuses the user may choose (Q10, DL-489). It becomes the board's non-drag alternative.
- R0j.6 More details' rows are closer together.
- R0j.7 Subtasks: two versions tried live, the owner picks (Q10); it covers TD-160.
- R0j.8 The backlog's drag handles are larger and darker.

### S5-C0k: Restriction: categories hidden, exports marked
- **Reviewers:** also `security-reviewer`
- R0k.1 No screen shows or edits Financial, Proprietary, or PII: the project and item forms, the
  badges, Activity, and History (a change to them alone reads "changed the restriction"). An item or
  project with only those has no badge; an `export_controlled` badge stays. The API and stored values
  stay: a form that saves a restriction sends the stored categories back unchanged.
- R0k.2 A CSV export is marked by the strictest effective restriction among the project and the
  exported rows: the level, and `export-controlled` when set, in the file name; the level and every
  category in an HTTP response header; never a line in the file (DL-488).
- R0k.3 With nothing restricted in the project or the exported rows, the export is unchanged.

### S5-C0l: Smaller list fixes
- R0l.1 At widths where the board is cut off, something visible says it scrolls (TD-162).
- R0l.2 Activity and History have day headings (TD-163).
- R0l.3 Trash's Type filter uses the filter bar, hidden on an empty Trash (TD-164).
- R0l.4 On a phone My work's tiles are two by two (TD-165).
- R0l.5 Workstreams shows each one's open task count, linked to the backlog filtered to it (DL-448).
  API: `task_count` on the workstream list.

### S5-C0m: Documentation text
- **Kind:** docs
- **Prerequisites:** the owner's examples (Q11)
- R0m.1 Every `docs/user-guide/` page is rewritten against the owner's examples, its steps, names,
  and rules unchanged.
- **Done when:** the owner reads three pages of their choice.

## G3: Sprints

All sprint endpoints are under `/api/projects/{key}` and are a 404 when the project's `sprints`
module is off (`authorized(..., module=ProjectModule.SPRINTS)`, which exists).

### S5-C1: Sprints: table and API (spec)
- **Actions:** `sprint.view` (viewer and up), `sprint.manage` (member and up); both content, so the
  export-control gate applies.
- **Endpoints:** `GET, POST /sprints`; `GET, PATCH, DELETE /sprints/{sprint_id}`.
- R1.1 The `sprint` table as in the schema doc, plus `completed_at` (Q7), and at most one active
  sprint per project, enforced by the partial unique index.
- R1.2 Name required and unique in the project (422 `taken`); both dates required, the end not before
  the start (422 `before_start`).
- R1.3 The list is ordered active, planned by start date, completed latest first.
- R1.4 Only a planned sprint can be deleted; another is a 422.
- R1.5 A completed sprint's own fields can't be edited.
- R1.6 The project read's `modules_holding_data` names `sprints` when the project has any (today it is
  always empty), for the warning before turning it off.

### S5-C2: Tasks in sprints
- **Endpoints:** `sprint_id` on `POST /tasks`, `PATCH /tasks/{number}`, and
  `POST /tasks/{number}/move`; the task list's `sprint` and `sprint__is_null` filters; `progress` (done of total, cancelled left
  out) on the sprint list and read.
- R2.1 `task.sprint_id`, with `ix_task_sprint_id`; a newly given sprint must be in the task's project
  (404) and not completed (422). A task may leave a completed sprint (DL-487).
- **Layers:** `task` is layer 4 and `sprint` layer 5, so the task service never calls the sprint
  service: it holds and checks the sprint through `SprintRepository`, and `SprintService` changes
  tasks through the task service.
- R2.2 A move sets the sprint and the rank in one request. `TaskSeen` gains `sprint_id`: a task someone
  else has moved to another sprint is a 409 `stale_version`, even with the same neighbors.
- R2.3 Every `sprint_id` change is logged. Deleting a planned sprint returns its tasks to the backlog,
  those in the trash included, each logged. The feed and History name the sprint, a deleted one too.
- R2.4 With the module off, sending `sprint_id` or a sprint filter is a 422 `module_unavailable`;
  stored values are kept, and reads, CSV, and History leave them out.

### S5-C3: Starting and completing a sprint
- **Endpoints:** `POST /sprints/{id}/start`; `POST /sprints/{id}/complete`
  (`unfinished: next | backlog`); `GET /sprints/{id}/summary`.
- R3.1 Starting needs a planned sprint and no other active one; two starts at once leave one active
  (a race test).
- R3.2 Completing moves every task not Done or Cancelled, those in the trash included, in one
  transaction, to the next planned sprint (earliest start date, then lowest ID) or the backlog.
  `next` with no planned sprint is a 422.
- R3.3 Each move is logged. `completed_at` is the database's `now()`, the same instant as those
  entries' `changed_at`.
- R3.4 The summary lists the sprint's tasks as they are now (Done; Cancelled, apart; reopened) and
  what rolled over (the log entries that left it at `completed_at`). An earlier move isn't a rollover.
  Its tasks stay editable, so it says it shows them as they are now (DL-487).
- R3.5 **Lock order:** starting, completing, and deleting take the project's full lock, then the sprint,
  then its tasks. A race test completes a sprint while a task is added to it.

### S5-C4: Sprints page and the module
- R4.1 `/sprints` lists active, planned, and completed sprints with dates, goal, and C2's progress.
  Create, edit, start, and delete, each by `allowed_actions`.
- R4.2 `sprints` joins `_SHIPPED`: seeded on new software projects, and offered in project creation
  and settings (DL-402). Its guidance warns before turning off a module that holds data.
- R4.3 A migration turns it on for existing software projects (the owner, Dec 24). Its downgrade
  leaves the projects alone.
- R4.4 The sidebar shows Sprints only while the module is on. Its URL on a project where it's off is
  the explanatory page (UI-SHL-13).

### S5-C5: Sprint planning in the backlog
- R5.1 With the module on, the backlog shows a section per active and planned sprint, then the tasks
  with no sprint (DL-346). With it off, the backlog is as today. Each section follows the one **Show
  done and cancelled** setting.
- R5.2 Dragging a task into a section sets its sprint and place in one request.
- R5.3 The Move menu gains the sprints, so nothing needs a drag (WCAG 2.5.7). Move up and Move down stay
  within a section.
- R5.4 A filter or sort applies inside every section.
- R5.5 An open task still in a completed sprint (reopened there) shows in the last section, naming that
  sprint, so it is never left out of the backlog.
- **Risk:** PrimeVue's row drag works within one table, so sections are rows of one table, not a
  table each. The row starts with a short try-out of that, dropping into an empty section and in a list longer than
  the drawn window; if it fails, it stops for the owner.

### S5-C6: The task's sprint, and the sprint filter
- R6.1 The board keeps showing every task (the owner, Dec 24): opening on the active sprint is a later
  slice's, and TD-142 waits for it.
- R6.2 Sprint is a field in the task's planning details and in Create task.
- R6.3 Sprint is a filter on the backlog and the board, and in saved filters.

### S5-C7: Completing a sprint, and its summary
- R7.1 Complete asks where the unfinished tasks go, with their count, and names the next sprint. With
  no planned sprint only the backlog is offered.
- R7.2 `/sprints/:id` shows a sprint and its tasks, and for a completed one the summary, saying it shows
  its tasks as they are now.

## G4: Milestones and gates

### S5-C8: Milestones: table and API (spec)
- **Actions:** `milestone.view` (viewer and up), `milestone.manage` (member and up),
  `milestone.approve_manually` (project admin).
- **Endpoints:** `GET, POST /milestones`; `GET, PATCH, DELETE /milestones/{milestone_id}`.
- R8.1 The `milestone` table as in the schema doc, its name unique in the project (422 `taken`); its
  phase must be in the project.
- R8.2 `approved` is refused on anything but a gate. A `PATCH` to `approved` is a 403 for a member and a
  422 `use_approve` for a project admin, as a requirement's (DL-161); only a project admin moves a gate
  out of it, by `PATCH`. `kind` can't change while the gate is approved or has any request (DL-490).
- R8.3 Status, target date, and baseline changes are logged, and the feed names the milestone.
- R8.4 Not deleted while any approval request names it. A phase is also in use while a milestone names
  it.
- R8.5 Ordered by target date, undated last, then name.

### S5-C9: Tasks in milestones
- **Endpoints:** `milestone_id` on the task's create and edit; the `milestone` and
  `milestone__is_null` filters; `progress` on the milestone list and read;
  `GET /milestones/{id}/activity` (`milestone.view`).
- R9.1 `task.milestone_id`, with `ix_task_milestone_id`; same project (404); changes logged, the feed
  naming the milestone. A milestone isn't deleted while a task names it, one in the trash included.
- R9.2 Progress is Done out of all but Cancelled, counted in one query for the list.

### S5-C10: Milestones on the Timeline
- R10.1 A Milestones table under Phases: name, kind, phase, status, target date with days late, and a
  progress bar with its numbers as text. Create, edit, and delete, as phases have.
- R10.2 A phase that starts before the one above it, by the page's order, shows a warning naming it
  (the owner's feedback). An overlap alone isn't a warning, since phases may overlap (design-doc §6,
  TD-167).
- R10.3 The milestone dialog shares `PhaseDialog` and `WorkstreamDialog`'s common code, not a third copy.

### S5-C11: Milestone page and the task's milestone
- R11.1 A milestone opens in the side panel or its own page: its details, its tasks with statuses,
  and its history.
- R11.2 Milestone is a field on the task and a filter on the backlog and the board, which is how a
  release is followed (DL-199).
- R11.3 A task whose phase differs from its milestone's says so, and nothing is blocked.

### S5-C12: Gate approvals: requests (spec)
- **Reviewers:** also `security-reviewer`
- **Endpoints:** `GET, POST /milestones/{id}/approval-requests`; `POST /milestones/{id}/approve`
  (`milestone.approve_manually`); `GET /api/approval-requests/{id}` and its cancel, which pick the area
  by the request's `entity_type`.
- R12.1 Only a gate takes a request, and not a `cancelled` or `released` one; one pending at a time;
  approvers follow §6.2's rules.
- R12.2 The request's read fits both kinds: the fields only a requirement has are null for a gate.
- R12.3 Approving by hand, cancelling, or releasing a gate cancels its pending request, logged
  (DL-490).
- R12.4 Archiving a project cancels its gates' pending requests.

### S5-C12a: Gate approvals: decisions (spec)
- **Reviewers:** also `security-reviewer`
- **Endpoints:** the existing decide endpoint, for a gate's request; My work's approvals, whose items
  gain the entity's type and its own link fields.
- R12a.1 Approved moves the gate to `approved`. Rejected changes nothing, except a re-open round, which
  moves it to `in_progress`. A released milestone can't be re-opened (DL-195).
- R12a.2 An approver who loses access is replaced on a gate's request as on a requirement's.
- R12a.3 Every query that assumes a request is a requirement's handles both: My work, the project
  home's count, the feed's naming, and a gate's own activity.

### S5-C13: Gate approvals: screens
- R13.1 The gate's page has the Approval section requirements have, and Decide shows the gate's tasks
  with their statuses (DL-196).
- R13.2 My work lists gate approvals beside requirement ones, each opening its gate.

### S5-C14: The visual timeline
- R14.1 Above the Timeline's tables, a read-only picture on one date axis: phases as bars, milestones
  as markers by kind, and today as a line. Items without dates are named as not shown.
- R14.2 No drag, dependencies, or zoom: the Gantt chart stays v2 (DL-199). Our own markup, so no new
  dependency.
- R14.3 The tables stay the accessible version (UI-SVR-9's rule), and nothing is told by color alone.

### S5-C15: Project home
- R15.1 The home page shows the active sprint with its progress, and the next milestone with its date
  and days late. API: `active_sprint` (null with the module off) and `next_milestone` on the project
  read.
- R15.2 A dated milestone also ticks **Compile your plan** (DL-354).

### S5-C16: Slice verification
- The `slice-end` skill; the tech-debt review (Part 7); the manual pass, with S4-C21's list and
  TD-139 on a backlog longer than the drawn window; an Impeccable critique of the changed screens;
  the retro.

---

# Part 3: Decisions to record, and doc changes

| Decision | Supersedes |
|---|---|
| DL-482: Slice 5's plan, rows, and review points | none |
| DL-483: Existing software projects get Sprints turned on when it ships (Q2) | none: DL-136 and DL-155 left it open |
| DL-484: A simple read-only visual timeline in Slice 5; the Gantt chart stays v2 (Q3) | DL-199, in part |
| DL-485: Restriction categories hidden from the UI (Q4) | design-doc §3.1's badge row; S4 plan's Q19 |
| DL-486: The blocked Save's reason on hover and focus (Q8) | DL-476 (2), in part |
| DL-487: `sprint.completed_at`; a completed sprint's tasks may still move; the board unchanged for now (Q6, Q7, Q13) | none |
| DL-488: A CSV export's name carries the level, not the categories (Q14) | DL-481 (2), in part |
| DL-489: The panel's header and status button; a choice closes a filter's popover; Documentation's groups open | DL-469 (1), in part; UI-SHL-5, UI-SHL-11, UI-TBL-10, UI-SVR-6, in part |
| DL-490: A gate's rules follow a requirement's (Q15) | none |
| DL-491: What the row files settle beyond the plan | DL-449, in part |

**Docs:** the build plan (a Slice 5 section; "Later slices" loses what is placed); design-doc §1.1,
§3.1, and §6; the schema doc (`sprint`); the screen inventory (the milestone page, the visual
timeline, the planning sections); the UI guide (tabs, the Save reason); the tech-debt log (each
entry's row).

The exit sign-off question (DL-195) is **not** this slice's. DL-448 says "Slice 5", but it predates
DL-455's renumbering; the build plan and design doc correctly say Slice 6.

---

# Part 4: Threat model

| Threat | Control | Row |
|---|---|---|
| A sprint or milestone read or changed from another project | Loaded within its project; otherwise 404 | C1, C8 |
| A task pointed at another project's sprint or milestone | Same-project check, 404 | C2, C9 |
| A turned-off module reached through its API | The module check, before `authorize()` | C1 to C3 |
| Export-controlled content seen by an inherited admin | The new actions are content, so the gate applies | C1, C8, C12, C12a |
| A member approves a gate by editing its status | `milestone.approve_manually`, project admins only | C8 |
| Someone decides another approver's row on a gate | `approval.decide` stays personal | C12a |
| Two sprints started at once | The partial unique index and a race test | C3 |
| A task added to a sprint while it completes, or a deadlock between the two | One lock order: project, sprint, tasks; a race test | C3 |
| A pending request approves a cancelled gate | Cancelling or releasing a gate cancels its request | C12 |
| Adding a person reveals who belongs to an organization or its projects | Memberships only to those who manage that organization's roster | C0h |
| Hiding categories silently clears them | The forms send the stored values back; a test | C0k |
| A restriction in a header or file name breaks out of it | Values from fixed enums only | C0k |

---

# Part 5: Questions for the owner

| # | Question | Recommendation | Answer |
|---|---|---|---|
| Q1 | One slice, split, or features first? | One slice, in groups | As recommended (Dec 24) |
| Q2 | Sprints on for existing software projects? | On | As recommended (Dec 24) |
| Q3 | A visual timeline now? | A simple read-only one | As recommended (Dec 24) |
| Q4 | Hide categories? | Hide in the UI | As recommended (Dec 24) |
| Q5 | The plan is 30 rows, not about 25. Keep them all? | Keep: the features need them, and G2 can be cut at its first review point if it drags. Judgment | Keep all 30 (Dec 24) |
| Q6 | What does the board show once sprints exist? | The active sprint when there is one, with a control to show all tasks; as today when there is none. Source: design-doc §1.1 ("sprint board") and TD-142 | As it is for now; the active sprint in a later slice (Dec 24, asked twice: the first answer read both ways) |
| Q7 | Add `completed_at` to `sprint`? | Yes: sprint changes aren't logged, so without it a summary can't tell a rollover from an ordinary move. Judgment | As recommended, for now (Dec 24) |
| Q8 | "No changes to save" only on hover and for screen readers | On hover and keyboard focus. Hover alone would hide it from keyboard users. Source: the feedback, and WCAG 2.1.1 | As recommended (Dec 24) |
| Q9 | Users has no Add member: accounts come through Staff and the organizations (DL-75). Add one? | An Add member menu with two links, to Staff and to Organizations: no third way to create an account. Source: DL-75 | As recommended (Dec 24) |
| Q10 | Status and subtasks in the panel | Status: a status button beside the title that opens the list. Subtasks: try two versions live, a plain checklist and a compact table, then pick. Judgment | As recommended (Dec 24) |
| Q11 | What reads as AI-written in Documentation? | Yes, please point at two or three passages: S4-C20 already ran the humanizer over every page, so a second run without examples may miss the same things | **Open:** the owner is collecting examples; needed before C0m, which blocks no other row |
| Q12 | Keyboard shortcuts and bulk edit on the lists (TD-166) | Close as accepted: bulk edit is already v2 (screen inventory), and shortcuts fit Slice 7's search better. Judgment | As recommended (Dec 24): TD-166 closed |
| Q13 | May tasks move out of a completed sprint? | No, frozen. Judgment | Yes, still editable; the summary says it shows them as they are now (Dec 24) |
| Q14 | What does a restricted CSV export's file name carry? | The level, by the strictest exported row; categories in the header only | As recommended (Dec 24) |
| Q15 | The reviews' eight smaller points: C12 split; a gate's rules as a requirement's (DL-161); unique milestone names; no badge for hidden categories alone; cancelled apart in the summary; sections follow the done toggle; TD-142 accepted for "show all tasks"; the picker cleanup in C0b | Accept all | Accepted (Dec 24). TD-142's part assumed the board would open on the sprint; it doesn't yet, so TD-142 stays open and moves with it |

---

# Part 6: The owner's UI feedback, by item

| Page | Item | Row |
|---|---|---|
| Overall | Uniform, clearer tabs | C0f (R0f.1) |
| My work | Whole project row clickable | C0f (R0f.6) |
| My work | More tweaking as it grows | No action now; C13 adds gate approvals |
| Organization menu | The highlight is cut off | C0g (R0g.1) |
| Organization menu | Which is selected, and what belongs to it | C0g (R0g.2) |
| Account | Save's reason on hover | C0f (R0f.2, Q8) |
| Account | De-select the project | C0g (R0g.4) |
| Account | Email like Name | C0f (R0f.5) |
| Documentation | AI-sounding text | C0m (Q11) |
| Documentation | Groups open by default | C0g (R0g.5) |
| Workspace settings | Save's reason on hover | C0f (R0f.2) |
| Organizations | Owners column | C0f (R0f.4) |
| Staff | Space under the header | C0f (R0f.3) |
| Users | Space under the header | C0f (R0f.3) |
| Users | No Add member | C0h (R0h.4, Q9) |
| Organization settings | Save's reason on hover | C0f (R0f.2) |
| Add a person | "Already a member" too late | C0h (R0h.1) |
| Add a person | Which projects the list shows | C0h (R0h.2) |
| Project menu | Favorites set apart | C0g (R0g.3) |
| Project settings | Do categories do anything? | C0k (R0k.1, Q4) |
| Project members | Space around the filter bar | C0f (R0f.3) |
| Add a member | No way back | C0h (R0h.3) |
| Requirements | Saved filters inside Add filter | Built in S4-C15 |
| Requirements | The "Select a requirement" hint | C0i (R0i.1) |
| Requirements | A choice closes the menu | C0i (R0i.2) |
| Requirement panel | Three buttons on the ID's line | C0j (R0j.1) |
| Requirement panel | Actions and Add task on the title's line | C0j (R0j.2) |
| Requirement panel | Clearer bottom tabs | C0j (R0j.3) |
| Requirement panel | The Approval hint | C0j (R0j.4) |
| Requirement panel | Status in the menu | C0j (R0j.5, Q10) |
| Backlog | Larger drag handles | C0j (R0j.8) |
| Backlog | Settings button to the far right | C0i (R0i.3) |
| Backlog | Clearer filter menu groups | C0i (R0i.3) |
| Task panel | Three buttons on the ID's line | C0j (R0j.1) |
| Task panel | Actions on the title's line | C0j (R0j.2) |
| Task panel | More details closer together | C0j (R0j.6) |
| Task panel | Subtasks another way | C0j (R0j.7, Q10) |
| Timeline | A real timeline | C14 (Q3) |
| Timeline | Warn when order and dates disagree | C10 (R10.2) |
| Workstreams | Plans for the page | C0l (R0l.5): task counts; workstream members and rollups are later slices' |

---

# Part 7: Tech debt due in Slice 5

| TD | Row |
|---|---|
| TD-19, TD-86, TD-116 (advisories and overrides) | C16's review, and any `chore(deps):` before it |
| TD-64 (the action registry's size) | C16's review: 471 lines, and about 5 actions are added |
| TD-139 (the backlog's Home and End) | C16's manual pass; C5 rebuilds that table first |
| TD-142 (the board's Done tasks) | Moved to Slice 6's planning, with the board opening on the active sprint |
| TD-156 (the focus tooltip) | C0e |
| TD-158, TD-159, TD-161 (the requirements toolbar, Title width, count) | C0i |
| TD-160 (subtask rows) | C0j |
| TD-162, TD-163, TD-164, TD-165 (board edge, day headings, Trash filter, phone tiles) | C0l |
| TD-166 (shortcuts, bulk edit) | Closed as accepted in S5-C0 (Q12) |
| TD-167 (overlapping phases) | C10 (R10.2) |
| TD-168, TD-169 (the staff dialog) | C0h |

---

# Part 8: Slice 4's findings and earlier placements

| Source | Item | Row |
|---|---|---|
| Simplicity 1, 2, 6 | Menus, announcers, the member search | C0b |
| Simplicity 3 | The side-panel code | C0c |
| Simplicity 4 | The item services | C0d |
| Simplicity 5, 7, 12, 13 | `--json`, the lens, the freeze, `queueing_lock` | C0a |
| Smaller: the clipboard announced twice | | C0b |
| Smaller: the person-picker adapter in about 9 dialogs; the Lead picker loading every page | | C0b (R0b.5) |
| Smaller: the tech-debt regex twice | | C0a |
| Smaller: `PhaseDialog` and `WorkstreamDialog`'s shared code | | C10, whose milestone dialog would be a third copy |
| Smaller: `FilterBar`'s size (891 lines) | | Not placed: C0i, C6, and C11 change it; C16's audit looks again |
| `repo-auditor` 3, DL-481 | CSV restriction marking | C0k |
| DL-199, DL-239, DL-346 | Sprints, milestones, releases, the turned-off page | C1 to C15 |
| DL-448 | A task count per workstream | C0l |
