# Review record: S5-C0i (Requirements page and filters)

- **Checkpoint:** Slice 5, row C0i (T0i.2 by the orchestrator; T0i.1, T0i.3, and T0i.4 by the builder)
- **Base commit:** `56fa7ae`

## Questions and answers

The stop rule doesn't apply: the last two builder rows (S5-C0g, S5-C0h) needed no `fix` commit. The owner approved
the row on Jan 1, 2027, and with it S5-C0h's open question (U4): Back from "Add current member" keeps the email and
role already given. It is T0i.4, added to the row's file.

| Who | Question | Answer | Source |
|---|---|---|---|
| Builder, readiness run 1 (1 of 2) | With the columns as narrow as what they hold, do "Open" (by the ID) and "Awaiting approval" (by the status) stay on the line, or go under? | Under | the row's own test, "the Title cell is the widest"; measured on the dev stack at 1440 px with the panel open: on one line Title is 129 px and the tree scrolls, stacked 214 px and it doesn't. Without the panel, a requirement awaiting approval has a taller row (74 px, not 42) |
| Builder, readiness run 1 (2 of 2) | Where is the headings' color set: a class in `FilterBar`, or the preset? | The preset's `navigation.submenuLabel` | UI-TOK-12: "The preset is the only place PrimeVue's colors are set"; no other menu has groups |
| Builder, readiness run 1 (a mismatch noted) | The row says focus goes to the Tab stop "as the backlog's does"; the backlog has no such move | The words go; the tree's move stays | `TaskBacklog.vue` |

Readiness run 2: `READY`.

| Who | Question | Answer | Source |
|---|---|---|---|
| `row-test-writer` (a reading to check) | The button reads "Move" in the row's text, "Move PMT-RQ-2" today | Today's, with the ID | the row: "Leaves alone: moving, expanding, and their messages"; `MoveToMenu.vue` |
| `row-test-writer` (a reading to check) | With nothing selected, no row is a Tab stop: where does focus go? | Any Tab stop inside the tree's region: the region itself, or a row made one again | the row: "focus goes to the tree's Tab stop"; the test accepts either |
| `row-test-writer` (a changed test the row doesn't name) | "says nothing of a tick made just before the popover closes" (S5-C0b) | Reversed | the row: "'Me unticked.' and 'None unticked.' are still said once the popover has closed" |
| Builder, T0i.1 | In a project with a longer key, Status (203 px, for "Awaiting approval") is wider than Title (197 px), so "the Title cell is the widest" fails. Change the test, or let the badge break? | The test: Title wider than ID and Tasks, no sideways scroll, the others no wider than what they hold | UI-SHL-11: "the tree's status badges stay whole"; R0i.4 asks for the spare width only |

## Row tests

By `row-test-writer`, before the code, for all four tasks. Before the row, 36 component tests fail, and 9 end-to-end
tests in each theme. It proved they can pass on a throwaway prototype in its scratchpad, since deleted.
Short names: **Bar** `FilterBar.spec.ts`, **Tree** `RequirementsTree.spec.ts`, **RV** `RequirementsView.spec.ts`,
**PMV** `ProjectMembersView.spec.ts`.

| # | File › name | Layer | Proves | Fails before the row with |
|---|---|---|---|---|
| 1 | Tree › no actions until a requirement is selected | Vitest | R0i.1 | Expand button is there |
| 2 | Tree › Expand alone, and only once one is selected, for someone who may not move | Vitest | R0i.1 | Expand button is there |
| 3 | Tree › focus isn't lost when the selection ends: a reload or a filter × Move or Expand; a refused move's reload; focus elsewhere stays | Vitest | UI-FRM-14 | Move still there; focus not in the tree |
| 4 | Tree › dismissing a refusal once Move has gone puts focus on the page's heading; closing a move's picker once Move has gone… | Vitest | UI-FRM-14 | `focusHeading()` never called |
| 5 | RV › the count says how many show; … of a capped tree; just the count when all show | Vitest | R0i.5 | `4 requirements` |
| 6 | `e2e/requirements.spec.ts` › the requirements page: the tree and its moves, in our colors | Playwright | R0i.1, R0i.4, R0i.5 | Expand is there; with the old widths, Title 138 px against 236 |
| 7 | Bar › choosing a value applies it, closes the popover, and focuses the chip; unticking the last value focuses Add filter; None closes it; a person added closes it; the host answers a tick later… | Vitest | R0i.2 | popover still open |
| 8 | Bar › the key Enter / Space ticks an unticked box, then closes it; Space unticks a ticked box, then closes it | Vitest | R0i.2 | popover still open |
| 9 | Bar › an arrow key on a sort doesn't close the popover, Enter does; the key Enter / Space chooses a sort not chosen yet, then closes it | Vitest | R0i.2 | popover still open |
| 10 | `e2e/backlog.spec.ts` › the backlog filtered by a person…; a long Workstream filter… | Playwright | R0i.2; the same key doesn't reopen it | chip not focused |
| 11 | `e2e/requirements.spec.ts` › the tree filtered…; `activity.spec.ts` › Activity…; `workspace-admin.spec.ts` › the filter bar works by keyboard… | Playwright | R0i.2 | chip not focused |
| 12 | `e2e/workspace-admin.spec.ts` › a filter picked from Add filter with the mouse closes on the choice, focus on the chip | Playwright | R0i.2 | popover not hidden |
| 13 | Bar › the groups have headings and dividers | Vitest | R0i.3 | no "Filters" heading |
| 14 | `e2e/backlog.spec.ts` › the backlog: a long list moved by the menu… | Playwright | R0i.3: List settings at the table's right edge | more than 1 px off |
| 15 | PMV › Back opens Add a person, on its email step, with the email and role kept | Vitest | R0i.6 | email is empty |
| 16 | PMV › Add member opens it empty after a Cancel (either dialog) | Vitest | R0i.6 | `['', 'member']` after Back |
| 17 | `e2e/project-members.spec.ts` › a project's members are added by email… | Playwright | R0i.6 | email is empty |

Pass already (guards): Bar › "a date doesn't close the popover…", "one group has no heading"; RV › "just the count of
the matches when filtered, a flat list". Changed because the behavior changes: the four Bar tests the row names are
gone, others open the chip once per choice; Tree's hint tests are replaced by 1 and 2; specs that used Expand or Move
select a row first; `MoveToMenu.spec.ts` loses its null-name case; `TasksView.spec.ts` expects three headings;
`SavedFiltersMenu.spec.ts`'s helper reads the last heading.

Changed after T0i.1 was built: test 6's width check, as answered above (the hash below is the new one). It passes in
both themes, and with the old widths set in the page it fails in both.

| File (all changed) | git hash-object |
|---|---|
| `frontend/e2e/activity.spec.ts` | `62d19c445d6772f53d3373e9541ba2fcff39c534` |
| `frontend/e2e/backlog.spec.ts` | `31addef4f2b580cfea7e35e6e263f5d9220f7f18` |
| `frontend/e2e/project-members.spec.ts` | `48c47709f71036836605779e9abc262f628a356a` |
| `frontend/e2e/requirements.spec.ts` | `583f0a9df2b554e33bfcaa2fd9fb4a00c33f9b8b` |
| `frontend/e2e/workspace-admin.spec.ts` | `9bbb7ee818a3d1a069969d771c2df8772fb10732` |
| `frontend/src/components/FilterBar.spec.ts` | `114a9e6bdc3af3b85323282a7ece5ab156220736` |
| `frontend/src/components/MoveToMenu.spec.ts` | `3ed1bfd76b2d9e6bc4737f580c256b752403f75a` |
| `frontend/src/components/RequirementsTree.spec.ts` | `dcd69b664e0ac39314a1e0b983e5f8034285bd8f` |
| `frontend/src/components/SavedFiltersMenu.spec.ts` | `d7598d407a7f7eb1e5b2896583696838dc0747dc` |
| `frontend/src/views/project/ProjectMembersView.spec.ts` | `e7349f7e5ffb2bd2016567c31066c07aa8360b4c` |
| `frontend/src/views/requirement/RequirementsView.spec.ts` | `9533d5e601f0f4c27ef791f99ae541a881420b1a` |
| `frontend/src/views/task/TasksView.spec.ts` | `94a9c1afcd2c5dcffd7373d7833cdbfb0222d975` |

## Consumers (A2)

| Changed | Callers | Covered by |
|---|---|---|
| `FilterBar`: a choice closes the popover; the menu's headings; `settingsTo` | `TasksView` (backlog and board), `RequirementsView`, `ActivityView`, `RosterPage` (organization, staff, and project members), `UsersView`, `OrgProjectsView` (search only) | `FilterBar.spec.ts`; `TasksView.spec.ts`; `e2e/backlog`, `requirements`, `activity`, `workspace-admin`, `saved-filters.spec.ts` |
| `MoveToMenu`: no null `name`, no `reasonShownAt` | `RequirementsTree`, `TaskBacklog` (already passes a name) | `MoveToMenu.spec.ts`, `RequirementsTree.spec.ts`, `TaskBacklog.spec.ts` |
| `RequirementsTree`: actions on a selection, column widths, `shown` | `RequirementsView` | `RequirementsTree.spec.ts`, `RequirementsView.spec.ts`, `e2e/requirements.spec.ts` |
| `AddPersonDialog.open(keep)`; `RosterPage`'s `dialogs` slot's `add` | `ProjectMembersView` (the slot's only user of `add`); the page's own button and the `header` slot open it empty | `ProjectMembersView.spec.ts`, `e2e/project-members.spec.ts` |
| `preset.ts`: `navigation.submenuLabel` | Every PrimeVue menu with group headings: `FilterBar`'s, with `SavedFiltersMenu`'s group in it | none asserts the color; the contrast pair (text on the surface) is in `check_contrast.py` |
| `ListSettingsMenu` | comment only | |

## Gates

- `wl audit` at the start: green.
- `wl check --closing S5-C0i`'s steps, run as their independent parts to save time: the debt check, the lockfiles and
  generated client, the static checks, the frontend (2,613 passed), the CLI (677 passed), and the backend (10,092
  passed, alone), all green. Mutation testing skipped by the gate: nothing it depends on changed.
- `wl e2e`: green (212 passed, both themes).
- After the review fixes, the same way: the frontend (2,618 passed), the CLI (677 passed), the static checks, and the
  docs tests, green. The backend is untouched by the row.
- Last `wl e2e`, on the final code: green (212 passed, both themes).

## Reviews

One snapshot, two reviewers in parallel (no `security-reviewer`: nothing in the diff is on its list), then a second pass of
`ui-reviewer`, which had a major.
**Totals:** 9 findings: 8 fixed, 1 open for the owner (U2). One older flaw they led to is logged (TD-179).

### Pass 1, `checkpoint-reviewer`: ready after fixes

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| C1 | minor | correctness | Enter or Space held down on a filter's value closes the popover, then presses the chip (or Add filter) focus landed on, opening it again; the value is sent once | Fixed: the bar's buttons ignore a key's repeats |
| C2 | minor | docs | The developer guide's filter-bar how-to doesn't mention `settingsTo` | Fixed |
| C3 | question | docs | UI-TBL-10 says no heading "when there is one group"; the code leaves out only "Filters" | Fixed in the guide: "**Filters** only when another group follows" (the row's words) |

### Pass 1, `ui-reviewer`: pass with findings

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U1 | major | UI-TBL-10 | When the backlog's line wraps and Move isn't shown, List settings drops to the left, beside the count. Measured: at 1440 px with the panel open and a sort, its right edge is at 370 px, not 856 | Fixed: one box at the line's right end holds both; measured at 1440, 1280, and 320 px |
| U2 | note | none | A selected requirement with nothing under it may bring TD-158's three lines back. Measured: yes, 136 px at 1440 px with the panel open (88 px for one with requirements under it) | Open, for the owner ("Open for the owner"): the row keeps the reason beside Expand |
| U3 | note | UI-TBL-3 | The guide page and a comment say "Awaiting approval" is beside the status (in the tree it's under it); UI-TBL-3 says focus stays on the control used | Fixed |

Its coverage gaps have tests now: List settings on a wrapped line, the Sort popover in a real browser, a key held on a
box, and a click on a sort after the arrow keys. Its list for the manual pass is for S5-C16's.

**Fail-first proof:**

| Test | Without the fix | With it |
|---|---|---|
| Bar › the key "Enter" / " " held down never presses the bar again (C1) | `expected true to be false` | passed |
| `e2e/backlog.spec.ts` › the backlog: a long list…, the wrapped line (U1), both themes | `Expected: <= 1`, `Received: 364.75` | passed |
| Bar › a key held down on a box chooses once (a gap) | with the `event.repeat` check removed: failed | passed |
| Bar › a click on a sort closes the popover after the arrow keys… (a gap) | with the `keyup` handler removed: failed | passed |

**Siblings:** C1: the bar's popover already ignores repeats; List settings on the page's line was missed (U5); PrimeVue's
menus elsewhere do the same, and are older than the row (TD-179). U1: `#requirement-actions` is alone at its line's end, so its own `ml-auto` holds it
there. U3: `grep` of "beside its status" and "stays on the control".

Changed by the session for these and pass 2's; their hashes now: `frontend/src/components/FilterBar.spec.ts`
`504e14d0b480c87e6cd16223bd9a7caa4a9215fe`, `frontend/e2e/backlog.spec.ts`
`262ffcb7ae122a6246d9387faa079272eacc5460`, and one line of `frontend/src/views/task/TasksView.spec.ts` (the box is one
level up) `fc212fd15d3e3232fcc757b75f7afa4c5b33e871`.

### Pass 2, `ui-reviewer`, on the fixes: pass with findings

U1, U3, C1, C2, and C3 hold, but for the two below.

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U4 | minor | UI-SVR-6 | On the board, U1's box, empty, still takes its 16 px gap: the count ends short of the right edge (1400 px, not 1416) | Fixed: the box shows only while it holds a button; measured at 1416 |
| U5 | minor | none | C1's fix misses List settings on the backlog, which is outside the bar: a held key opens it again | Fixed, with a test (before: `expected true to be false`); a held Enter in Chromium leaves no menu open. The same in PrimeVue's other menus is older: TD-179 |
| U6 | note | none | This record had no "Open for the owner" section | Added |

### Sabotage checks (`checkpoint-reviewer`)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| A new filter's chip stays until the page passes the value back, and takes focus | `onValue` closes the popover at once | "the host answers a tick later: focus is still on the chip" |
| Focus goes to the tree when the selection ends | The focus call removed | 5 tests of `RequirementsTree.spec.ts` |
| The page's Add member opens the dialog empty | The `header` slot's `add` keeps the email | "Add member opens it empty after a Cancel" |
| List settings moves to the page's line | The teleport always off | No component test; `e2e/backlog.spec.ts` measures it (read, not run, by the reviewer) |

## Cost

`uv run wl tokens 2027-01-01T14:20-05:00`, before the commit (input / cache creation / cache read / output):
main 124 / 247,959 / 14,572,100 / 61,961;
builder 106 / 358,163 / 3,245,220 / 40,734;
checkpoint-reviewer 38 / 204,862 / 2,717,164 / 32,872;
row-test-writer 64 / 661,152 / 7,061,763 / 68,627;
ui-reviewer 24 / 425,491 / 1,333,548 / 35,662;
total 356 / 1,897,627 / 28,929,795 / 239,856.

## Decisions

Beside the answers under "Questions and answers":

- **Back from "Add current member" keeps the email and role** (T0i.4). Source: the owner, Jan 1, 2027 (S5-C0h's U4).
- **Choosing a person already in the filter just closes the popover** (T0i.2). Judgment: nothing changes, and every other
  choice closes it.
- **When the selection ends with focus on Expand or Move, focus goes to the tree's scroll region**, not a row. Source: the
  row ("the tree's Tab stop"); with nothing selected, no row is one.
- **The count sits at the line's right end until Expand, Move, or Open shows** (their empty boxes take no gap). Judgment.
- **Screenshots:** only the Requirements page's. Source: `common.md`, "At the row's close".

## Open for the owner

None: both items were answered at the owner's look (below).

## The owner's look (G2's first review point)

Jan 1, 2027, at S5-C0f to S5-C0i. Three findings, so the stop rule doesn't apply. All are fixed in the follow-up
commit `fix(S5-C0i)`, with U2's answer (DL-494):

| # | Owner | Change |
|---|---|---|
| 1 | Title takes the whole page, the other columns pushed to the right | 55% for Title and 15% each for the others; with a requirement open beside the tree, as before. At 1920 px: 898, 245, 245, and 245 px, from 1254, 104, 203, and 71 |
| 2 | The count doesn't belong on the filters' line | Under the tree and the backlog, at the left, none for an empty list. The board keeps its own beside the filters |
| 3 | Too much room between Add filter and the table, in both lists | 12 px, from 24; the board's too, which shares it |
| U2 | Leave Expand requirement out with nothing under it | Done; UI-TOK-10 names the exception |

- **Judgment:** the backlog's count is at the window's foot, not under the last row of a short list: the list fills the
  window, and sizing it to its rows would squeeze it when an error shows above them.
- **Found on the way:** switching the widths in the columns' `pt` redraws every row as the panel closes, and focus went
  to the page's heading instead of the ID (`RequirementsView.spec.ts`, 3 tests). They switch in CSS instead.
- **Tests:** written by the session, as a review fix's are; changed in `RequirementsTree.spec.ts`,
  `RequirementsView.spec.ts`, `TasksView.spec.ts`, `e2e/requirements.spec.ts`, and `e2e/backlog.spec.ts`, so their
  hashes above are S5-C0i's own commit's. No agent reviewed this commit: the gate, `wl e2e`, and CI did.

| Checked | Before the fix | After |
|---|---|---|
| Title's share of the table, 1440 px | 67% (`toBeLessThan(0.6)` fails) | 53% |
| Smallest other column's share | 6% (`toBeGreaterThan(0.12)` fails) | 15% |
| Filters to table, both lists | 24 px (`toBe(12)` fails) | 12 px |
| Expand, a requirement with nothing under it | shown, blocked | not there |

- **Gates, on the follow-up's code:** every step of `wl check`, green (frontend 2,618 passed, CLI 677, backend 10,092;
  mutation testing skipped, its inputs unchanged), and `wl e2e` (212 passed, both themes).
- **CI on it** (run 53230269638) failed one end-to-end test of 212, `projects.spec.ts` in the dark theme, on a page the
  commit doesn't touch: the status menu, still fading out, had the new badge's text. Reproduced with the fade slowed to
  1.5 s (the same error; the menu does close), and gone once the test waits for the menu. The suite's other checks after
  a menu choice look for text no menu item has. Fixed in a second `fix(S5-C0i)` commit, a test only.
