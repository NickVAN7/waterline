# Slice 4 — draft plan (input to S4-C0)

**Status:** a draft, not a plan. Slice 4 is the new workflow-and-readiness slice (DL-455): the
slices after it moved up by one. S4-C0, Slice 4's planning checkpoint (DL-457), discusses every section with the owner, turns this into
the approved plan record (`docs/reviews/s4/S4-plan.md`, as Slices 2 and 3 did) and the build
plan's Slice 4 section, plans how the new workflow is tested, and cleans up Slice 3's findings.
Nothing here is decided unless it cites a decision.

## 1. The Slice 3 retro's actions

From `docs/reviews/s3/S3-retro.md`, section 5 (A1 to A7). In short: rows planned with a fixed
template before the slice starts; a change to shared code lists every consumer; every fix proves
it fails first; warnings are errors in `wl check`; the owner's UI patterns become `ui-reviewer`
checks; the owner looks at each group's screens at its review point; the new workflow tried on
one group. A1 applies to this slice's own planning in S4-C0.

**For S4-C0:** the row template's fields; which of A2 to A5 are tooling rows here.

## 2. Workflow: an Opus orchestrator and Sonnet subagents

**Goal (owner):** cut token use by having one Opus session define the tasks and todos and
orchestrate Sonnet subagents that do the work.

**What we know:** at S3-C33 the main session re-read about 145M cached tokens and its subagents
about 78M; every agent inherits Opus (no `model:` in `.claude/agents/`); a subagent starts cold
and reads what it needs, so cheap workers only save tokens if their task is self-contained; the
docs are 1.2 MB, the decision log (370 KB) and the build plan (245 KB) the largest.

**First view (to discuss):**
- The orchestrator stays small: it plans, writes each worker's task, reads results, and
  judges; it doesn't read files a worker can read.
- Sonnet for well-specified work: tests from a written spec, screenshots, doc edits, reading CI,
  gates, narrow-checklist reviewers. Opus for planning, cross-cutting code, and judgment
  (`checkpoint-reviewer` caught S3-C33's blocker).
- A task template a worker can follow without the design docs: the files, the rule it applies
  (quoted, not cited), the tests that prove it, and what it must not touch.
- Smaller reads: the decision log and the build plan split or indexed, so an agent reads only
  what a row needs (TD-64's split is related).
- The auto-continue trial runs inside this one (DL-454 (4)).

**For S4-C0:** which agents move to `model: sonnet`; the task template; how the trial is measured
(tokens per checkpoint, `fix(...)` commits, re-cuts, against Slice 3) and on which group; how
the orchestrator records its tasks (sections 2 and 3 may share one answer).

## 3. Waterline used to build Waterline

**Goal (owner):** start testing and using Waterline for its own development. The build plan said
this was possible after Slice 3; it isn't yet (DL-455).

**What's missing:**
- **Data that survives:** the dev database is wiped by `wl seed`, `--manual-pass`, and test
  runs. It needs its own Compose project and volume, a backup (`pg_dump`) and restore, and only
  forward migrations against it.
- **A way for agents to use it:** the API takes only browser sessions. API tokens are designed
  and deferred until first need (design-doc, "Deferred until first need": hashed, prefixed,
  expiring, revocable, resolving to a user so `authorize()` is unchanged); this is that need.
  Then a small client (a `wl` command, or an MCP server) for the orchestrator to read and update
  tasks.
- **The plan's import:** Slice 4's rows (and later slices') as tasks, phases for slices,
  perhaps requirements for the design's rules; a one-off script or the API with a token.
- **Source of truth:** the repo's docs are the source of truth today (DL-14). If Waterline's
  tasks hold the plan, what stays in the build plan?
- **Features that will pinch, none blocking a trial:** no comments, links or dependencies (Slice
  7); no sprints (Slice 5); no screen deletes a task (DL-454 (2)); the owner's UI items.

**For S4-C0:** the source-of-truth decision; how far the trial goes (one group's rows tracked in
Waterline alongside the build plan, first); tokens' scope (one user, a bot user for agents?).

## 4. The owner's Slice 3 UI feedback

`docs/reviews/s3/S3-ui-feedback.md`, about 90 items. S4-C0 maps every item to a row or a logged
decision, as Slice 3 did with Slice 2's. A first grouping:

| Group | Items (by the feedback's headings) |
|---|---|
| Layout and text | Walls of text, header-to-hint spacing, unneeded hint text (Overall, Sign in, Workspace users, Project settings); instruction sentences removed (backlog, board) |
| Shell and navigation | My work de-selects the project; the project selector's Favorites section; an easier way to the Organization overview; Members, Activity and Trash under Project settings; Access review in ⋯ |
| My work | The tiles (number centred, text as title); "Showing 5 of 10 projects" with All projects beside it, no hidden-projects link; project names stand out more |
| Forms | Save disabled until something changes (account, workspace, organization); add member (org and project): one form, defaulting to by email, Role beside Project, "Add member" |
| Lists and filters | Saved filters inside Add filter; Expand and Move on the filter line; Show done and cancelled in a settings menu; the Order dropdown (fold into filters? what Manual means, a reset); the project list ordered by status; Owners column alignment; Deactivated rows like Org members' |
| Item panel (requirement, task) | The three buttons at the very top; Info condensed (**the owner picks the method first**); tabs set apart; History and Revisions with the date on one line; Compare behind a button; Approve by hand outlined; Approval by status; Edit and Change status into one menu by the title; Subtasks reworked; Copy branch name hidden until GitHub |
| Backlog and board | Backlog and Board tabs bigger; drag handles larger; Title then Assignee beside the ID; priority shown one way everywhere; board tiles (title first, ID bottom right, Phase, no "Open"); Move and Change status off the board; Trash (how does a task get there?) |
| Timeline and Workstreams | A real Gantt timeline (planned?); drag to reorder; "Move to bottom" indent; Start/End vs Baseline; Workstreams' purpose, and phase vs workstream |
| Documentation | The humanizer pass; collapsible sidebar sections, set apart from pages; Next as a button |
| Questions to answer | Do Categories do anything (hide until used)? Is "Get started" needed? Is a Gantt planned? How does a task reach the Trash? |

## 5. The outside chat handoff

The owner has a handoff from a Claude chat session, to be brought into S4-C0 (owner, Dec 10:
kept out of Slice 3's close). Its decisions are applied in S4-C0's own commit (DL-457).

## 6. Carried over from Slice 3

**Code the retro decided (DL-454 (5)):**
- `wl seed --manual-pass` on its own stack, as `wl e2e` does, never the dev database.
- Simplicity audit 1: one `useAnnouncer` for the about 20 hand-written announce helpers.
- Simplicity audit 2: `useItemDetail` shared by `TaskDetail` and `RequirementDetail`, kept if it
  works well.
- Simplicity audit 4: `pickFilters` and `toApiQuery` merged; `Object.hasOwn` once the
  TypeScript lib allows it.
- Simplicity audit 5: `ListSpec`'s unused text, number, and restricted filters removed, or kept
  disabled if a planned slice uses them.
- A screen to delete a task on its own: a later slice, placed here (DL-454 (2)).
- Code comments naming a slice, re-numbered for DL-455: `backend/app/enums.py`,
  `services/requirement.py`, `schemas/project.py` (then `wl gen-client`), `core/request_guard.py`,
  `repositories/phase.py`, `repositories/approval.py`; `frontend/src/app/labels.ts`,
  `views/task/TaskDetail.vue`, `views/my_work/WorkItemHeading.vue`,
  `views/timeline/TimelineView.vue`; `docker-compose.yml`; the tests
  `tests/unit/core/test_request_guard.py` and `tests/unit/rules/test_modules.py` (a spec test:
  the owner's approval).

**Tech debt targeting Slice 4:** TD-19, 64, 86, 107, 109, 110, 114, 116, 117, 118, 119, 125, 139,
143, 144, 145, 147, 149 (TD-142 moved to Slice 5 with sprints). Most say "its first polish row"
or "its tech-debt review"; S4-C0 places each.

## 7. Slice 3's open decisions, decided

Owner, Dec 10 (DL-456); each is built or applied in Slice 4.

| # | Decision | Background | Decided |
|---|---|---|---|
| O1 | Task moves on an out-of-date view | DL-453 made a requirement move on a stale tree a 409; a board drop or backlog move can still override a status or place someone else just set | The same fix: the client sends what it saw, a mismatch is a 409 and a reload |
| O2 | `useRowActions` (simplicity 3) | One composable for Timeline's and Workstreams' row moves; the moves' core is already shared (`listMoves`) | Timeline gets drag to reorder in Slice 4; the composable is decided with it |
| O3 | Impeccable's detector (simplicity 7) | Part A, a model-written design review (every useful finding); part B, a fixed scanner (`impeccable detect`, nothing in 16 runs) | Drop B, keep A |
| O4 | A sort's value as a column (Impeccable (b)) | Sorted by Last updated, the value isn't shown; showing it needs `updated_at` on `TaskItem` | Decided with the Order dropdown's rework (section 4) |
| O5 | A note on moves in a filtered list (Impeccable (c)) | A move places the task among the shown ones (DL-351); nothing says so | Decided with the Order rework |
| O6 | Opening a task selects its row (Impeccable (d)) | True from 80rem wide | Kept as is |
| O7 | A visible match count (DL-443 (5)) | UI-TBL-3 announces it only | Shown beside the filters, if the bar's rework leaves room |
| O8 | The details groups (DL-452 (2)) | A requirement's People holds only the Reporter | Folded into "Info condensed" (section 4), the owner picking the method first |
| O9 | The overdue tech-debt guard | CI failed at S3-C33 on entries due at the closing checkpoint, which `wl check` can't see | `wl check` fails on them (retro A4) |
