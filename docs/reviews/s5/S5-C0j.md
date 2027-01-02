# Review record: S5-C0j (Item panel and subtasks)

- **Checkpoint:** Slice 5, row C0j (T0j.1, T0j.3, and T0j.4 by the orchestrator; T0j.2 by the builder)
- **Base commit:** `6ac3b69`

## Questions and answers

The stop rule doesn't apply: of the last two builder rows only S5-C0i has `fix` commits, and the owner's look at S5-C0f
to S5-C0i found three items. Size, read at the start: about 1,600 lines added by estimate, under 2,000, so the row
stays whole. The owner approved it on Jan 1, 2027.

| Who | Question | Answer | Source |
|---|---|---|---|
| Builder, readiness run 1 (1 of 4) | The handle's hover fill has no radius given | `rounded-md` | the app's icon buttons (`ItemPanel.vue`'s `iconButton`, `ItemActionsMenu.vue`) |
| Builder, readiness run 1 (2 of 4) | The handles are already `text-text`: what is "darker"? | The larger grip's heavier dots; no other color | the task gives `text-text`, and no text token is darker |
| Builder, readiness run 1 (3 of 4) | The hint's place and its icon's gap | Its own line under the buttons, `flex items-start gap-2`, for both sentences | the place, the task ("under the buttons"); the gap, judgment |
| Builder, readiness run 1 (4 of 4) | Do the tabs take the strip's `gap-x-4` too? | No, `gap-6` stays | the task: "the strip's classes can't be used whole" |
| Builder, readiness run 1 (two readings) | The new gaps and one column only in view mode; `TaskDetail`'s Severity pair drawn as the others | Yes, both | the task: "The edit form keeps its spacing"; DL-491 (6) |
| Builder, readiness run 1 (two notes) | Three specs assert the old handle; there is no `ItemDetails.spec.ts` | Named in the task's Tests; `DetailsGroup.spec.ts` covers both components | `grep`; `common.md`, "A spec named here that doesn't exist" |

Readiness run 2: `READY`.

| Who | Question | Answer | Source |
|---|---|---|---|
| `row-test-writer` (a number that can't work) | With `min-w-44` on the title, a requirement's three buttons wrap under it at 560 px: 176 + 305 of 488 px leaves under 7 px for the gap | `min-w-40` with `gap-x-3` | the row: "measure it first"; R0j.2, they share the line |
| `row-test-writer` (for the owner's pick) | In version B, is an existing description edited from ⋯ or from an Edit button in its opened row, and where does focus go after? | From ⋯, and back to it, in both versions, so only the look differs | T0j.3: "the focus rules … unchanged", "⋯ holds … 'Edit description'"; for B, judgment |

The owner's pick (T0j.4): version A, "Let's show less of the description at first, and the 'Show more' button should be
smaller and have less space surrounding it." Done as one line and a small text button. The same question asked whether ⋯
loses its border; the answer didn't say, so it keeps it, as in the version picked.

## Row tests

By `row-test-writer`, before the code: T0j.1 and T0j.2 in full, and what both versions of T0j.3 share. Before the row 53
component tests fail, and 8 end-to-end tests (run in light). It proved they can pass on a throwaway prototype in its
scratchpad, since deleted (`board`, `task-detail`, and `requirements` in both themes).

| # | File › name | Proves | Fails before the row with |
|---|---|---|---|
| 1 | `ItemPanel.spec.ts` › the ID and the three buttons share a line, before the title | R0j.1 | the ID comes after the buttons |
| 2 | `StatusMenu.spec.ts` › only the current status has the check | R0j.5 | an icon on every item |
| 3 | `TaskView.spec.ts`, `RequirementView.spec.ts` › status is changed from its own button, and the cases of the menus, edit mode, pending, dismissing, 403, and 409 | R0j.2, R0j.5 | no status button |
| 4 | `TasksView.spec.ts`, `RequirementsView.spec.ts` › has the status button, then Actions (and Add task) on the title's line, and neither while editing; the reload cases | R0j.2, in the panel | no status button |
| 5 | `RequirementView.spec.ts` › marks the current bottom tab (changed) | R0j.3 | `font-normal` |
| 6 | `ApprovalSection.spec.ts` › the hint shows while a request is pending; none once it's decided; a rejected requirement says why, once; its place | R0j.4 | no hint with an icon |
| 7 | `DetailsGroup.spec.ts` › draws the facts in one column of close rows, the form as it was; `TaskView`, `RequirementView` › puts each term in More details beside its value | R0j.6 | no `gap-y-1.5`; pairs stacked |
| 8 | `TaskBacklog.spec.ts`, `TimelineView.spec.ts`, `WorkstreamsView.spec.ts` › the handle (changed) | R0j.8 | the old classes |
| 9 | `TaskSubtasks.spec.ts` › descriptions (11 cases) | R0j.7, shared | ⋯ has no "Add description" |
| 10 | `e2e/board.spec.ts` › the board: … the panel Change status allowed and refused… | R0j.5 | no status button |
| 11 | `e2e/task-detail.spec.ts`, `requirements.spec.ts` › the panel's title shares its line with its buttons, across 80rem (new) | R0j.1, R0j.2 | the icon buttons above the ID's line |
| 12 | `e2e/task-detail.spec.ts` › opened by selecting it…; adds a description to a subtask…; an icon button tabbed to out of view… | R0j.5 to R0j.7 | 2 columns; no "Add description"; Tab lands on the old button |
| 13 | `e2e/requirements.spec.ts` › a requirement's side panel…; a requirement's page… | R0j.5 by keyboard | no status button |

`ItemActionsMenu.spec.ts` loses its status cases, as the row says. `itemPanelSwap.spec.ts` and `RequirementsView.spec.ts`
found the title by its place in the old header; they use its description now.

After the pick, by a second `row-test-writer` run, with the code there, so each is proved by breaking what it covers:

| # | File › name | Proves | Fails, broken, with |
|---|---|---|---|
| 14 | `TaskSubtasks.spec.ts` › lists a row's actions in order, the moves it can't make with their reasons (2 cases; replaces "keeps the first one's Move up…") | R0j.7, ⋯'s order | the list differs |
| 15 | same › ties each box to its row's ID…; reads a description rendered…; a viewer reads a description… (extended) | R0j.7: a muted ID, no Description button, none at all for a reader | classes missing; an extra button |
| 16 | same › offers a manager / a reader Show more only while a description is cut, then Show less (new) | R0j.7, the pick | always shown, two lines, never opens, not measured again, a larger button |
| 17 | `e2e/task-detail.spec.ts` › adds a description to a subtask…; a long one opens (extended) | the pick, measured: one line, a 24 px button with no gap above it; a link past the cut opens it | 2 lines; 21 px; 8 px gap |
| 18 | `e2e/backlog.spec.ts` › the backlog: a long list… (one check) | R0j.8: a row is at most 49 px | 53 px without `-my-1` |
| 19 | `e2e/requirements.spec.ts` › creating a requirement…; `task-detail.spec.ts` › opened by selecting it… (320 px) | R0j.3: the tabs are inside the page | a tab past the edge without `flex-wrap` |

| File | git hash-object |
|---|---|
| `frontend/e2e/support/panel.ts` (new) | `b5ee92f42f766928ddfb0eb6bc5205c9a8097f56` |
| `frontend/e2e/backlog.spec.ts` | `4ce829efb186f35fb95894561dc325ce257d9aac` |
| `frontend/e2e/board.spec.ts` | `a6a20cd754e808829b2009e39f50f7e3cd1e4f5f` |
| `frontend/e2e/requirements.spec.ts` | `242d18ef613f5caba17127fb3a553fe4fedee706` |
| `frontend/e2e/task-detail.spec.ts` | `23926af00c27041f318206b993d2a220cd3cd9b1` |
| `frontend/src/components/DetailsGroup.spec.ts` | `08eb14ceff0a0816a7637e22d31d49696acc33dd` |
| `frontend/src/components/ItemActionsMenu.spec.ts` | `af6edd3c87de8e0ef52e281a0d7bc45a8757fb23` |
| `frontend/src/components/ItemPanel.spec.ts` | `57687fa4dac5d5aa12df323617f80975639bbdcb` |
| `frontend/src/components/StatusMenu.spec.ts` | `a1ef1fc95af883cec6492ef22eba248506b027a6` |
| `frontend/src/components/TaskBacklog.spec.ts` | `6e6cf5928d2a8113fc76417216b940dccee6f784` |
| `frontend/src/views/itemPanelSwap.spec.ts` | `c16a8ad8324f89a4de750ce3d2bbab005a7a29e5` |
| `frontend/src/views/requirement/ApprovalSection.spec.ts` | `a63a510a7012f5f1e45b6a7d488d325ee86bb8c5` |
| `frontend/src/views/requirement/RequirementView.spec.ts` | `eed8a6b12eccf7d06d3a7fe38079da1a2960fdf1` |
| `frontend/src/views/requirement/RequirementsView.spec.ts` | `0ac4fe19792fe60fbafc6f2869c321412c1fcd98` |
| `frontend/src/views/task/TaskSubtasks.spec.ts` | `9d83bc8029321c03ff12aba4a79f1583adbf43ec` |
| `frontend/src/views/task/TaskView.spec.ts` | `0cd53fe560298f29917394560a421556637a2472` |
| `frontend/src/views/task/TasksView.spec.ts` | `d355b23267a6d16113bfa99b2de6d6ec544aac78` |
| `frontend/src/views/timeline/TimelineView.spec.ts` | `d4c2ab10d6f21f30b4e22c4a26f7632358362df2` |
| `frontend/src/views/workstream/WorkstreamsView.spec.ts` | `b8c843e844fab43907d52dad937d18e8e6071fe8` |

## Consumers (A2)

| Changed | Callers | Covered by |
|---|---|---|
| `StatusMenu`: a check on the current item only, at the row's end | `TaskDetail`, `RequirementDetail` (new), `ProjectHomeView` | `StatusMenu.spec.ts`; `TaskView`, `RequirementView`, `ProjectHomeView.spec.ts`; `e2e/board`, `task-detail`, `requirements`, `projects.spec.ts` |
| `ItemActionsMenu`: no statuses, `pending`, or `change` | `TaskDetail`, `RequirementDetail` | `ItemActionsMenu.spec.ts`; `TaskView`, `RequirementView.spec.ts` |
| `ItemPanel`: its header's lines; `ITEM_PANEL_ACTIONS` | `TasksView`, `RequirementsView`; the two detail components teleport to it | `ItemPanel.spec.ts`; `TasksView`, `RequirementsView`, `itemPanelSwap.spec.ts`; `e2e/task-detail`, `requirements.spec.ts` |
| `DetailsGroup` (`list`), `ItemDetails`: gaps and one column in view mode | `TaskFacts`, `RequirementFacts`, and, as they were, `EditTaskForm`, `RequirementFields` | `DetailsGroup.spec.ts`; `TaskView`, `RequirementView.spec.ts` |
| `useItemDetail`: `statusMenu`, where a dismissed alert's focus goes; `tabPt`'s text | `TaskDetail`, `RequirementDetail` | `TaskView`, `RequirementView.spec.ts` |

## Gates

- `wl audit` at the start: green.
- `wl check --closing S5-C0j`'s steps, run as their independent parts to save time: no tech debt due, the lockfiles and
  generated client, the static checks, the frontend, the CLI (677 passed), and the backend (10,092 passed, alone), all
  green. Mutation testing skipped by the gate: nothing it depends on changed.
- `wl e2e`: green (216 passed, both themes).
- On the final code, after the review fixes: the frontend (2,634 passed), the static checks, the CLI, and the docs tests,
  green; the backend is untouched by the row. `wl e2e`: green (216 passed, both themes).

## Changes after the builder

T0j.2 was built by the builder (`DONE`). Fixed by the orchestrator after it:

- The detail tabs wrap (`flex-wrap gap-x-6`): at 320 px the third ran off the edge at `text-lg`.
- The backlog's handle has `-my-1`: 36 px plus the cell's padding made rows 53 px, where the scroller assumes 48. They are
  49 px, as before the row; that pixel is older, and logged (TD-180).
- The terms in More details are `leading-6`, so they sit level with their values.
- The builder's own addition, kept: `min-w-0 break-words` on the values (traps.md, WCAG 1.4.10).

## Reviews

One snapshot, two reviewers in parallel, then a second pass of each, as both had a major. No `security-reviewer`: nothing in
the diff is on its list (a description is drawn by `MarkdownView`, unchanged).

### Pass 1, `checkpoint-reviewer`: ready after fixes

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| C1 | major | correctness | A description's box is only as wide as its longest line, so where its first line is that one and more follows, "…" replaces the line's end with room beside it: "Use the vendor she…". Rendered in Chromium | Fixed: `w-full` |
| C2 | major | correctness | Actions opens while a status change is under way, which it didn't before the row: Edit then holds the old version, and its save is refused with "Someone else changed this…" | Fixed: `edit()` does nothing meanwhile, as the old menu did |
| C3 | minor | correctness | A description that starts with a table is never cut: the clamp doesn't count a table's rows (319 px tall) | Fixed: `max-h-12` while closed |
| C4 | minor | accessibility | Opened, then the panel widened until the text fits: Show less takes itself away, and focus goes to `<body>` | Fixed: it isn't measured again as it closes, only as its size changes |

### Pass 1, `ui-reviewer`: pass with findings

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U1 | major | UI-TOK-5 | A link in a description that isn't cut has its focus ring clipped to the line | Fixed: any focused link opens the text |
| U2 | minor | WCAG 2.5.3 | While a change is under way the button reads "Changing…" and is still named "Change status of …"; the project home had this already | Fixed: no label meanwhile |
| U3 | minor | UI-FRM-7 | C2 | C2 |
| U4 | minor | traps.md | C4 | C4 |
| U5 | minor | UI-FRM-15 | The UI guide, the behavior reference, and a comment still put the blocked reason beside the button | Fixed in all three |
| U6 | note | none | TD-160 also named the ID's distance from the title on the full page, which stays: the ID is at the row's right end | Open for the owner (1) |
| U7 | note | none | Under 24rem the ID is hidden, and messages name a subtask by it | Open for the owner (2) |

**Fail-first proof:** the tests, on the code before the fixes, then after:

| Test | Before | After |
|---|---|---|
| `e2e/task-detail.spec.ts` › adds a description to a subtask…: a short first line (C1) | `Expected: 682`, `Received: 86` | passed |
| the same: a table (C3) | no "Show more"; `Expected: <= 48`, `Received: 319` | passed |
| the same: a link in a text that isn't cut (U1) | `Expected: "visible"`, `Received: "hidden"` | passed |
| `TaskView.spec.ts` › doesn't open the form while a status change is under way (C2) | `expected 'Editing ERP-TA-7' to be 'Post the ledger'` | passed |
| `TaskSubtasks.spec.ts` › offers a manager / a reader Show more… (C4) | no button in the row | passed |
| `StatusMenu.spec.ts` › is named by what it shows while a change is under way (U2) | `expected 'Change status of PMT-TA-7' to be undefined` | passed |

**Siblings:** C1, C3, C4, U1: no other text is clamped. C2: `edit()` is the one way into both forms. U2: the other pending
button with a label (Workstreams' Undo) already drops it. U5: `grep` of "reason beside".

Changed by the session for these, their hashes now: `frontend/e2e/task-detail.spec.ts`
`e8114984fcd03503facbabd2e9a417952169b7a4`, `frontend/src/components/StatusMenu.spec.ts`
`b66e093e91b7ddec2a736bb93f0ef74f51220aaf`, `frontend/src/views/task/TaskSubtasks.spec.ts`
`616d6bb7dd93ca7cf7e603ab6d74942f9e1c5f26`, `frontend/src/views/task/TaskView.spec.ts`
`b646f5738a777bf89f41e4723f1e737febbe4f34`, and `frontend/src/views/requirement/RequirementView.spec.ts`
`c33fb95c7cdb71193d76d5fb9172d3661d1e31f2` (these last two find the pending button by its text, U2).

### Pass 2, both, on the fixes: ready; pass with findings

Every fix holds. New:

| # | By | Severity | Finding | Resolution |
|---|---|---|---|---|
| C5 | `checkpoint-reviewer` | minor | U1's fix: a text that fits, opened by focus on its link, stays open once the panel is narrower, with no Show less | Fixed: it closes as focus leaves. Before: `expected "w-full" to contain "line-clamp-1"` in the two "Show more…" tests; after: passed |
| U8 | `ui-reviewer` | minor | A reader's own text spacing can push a text onto a hidden second line with no Show more (WCAG 1.4.12); older than the fixes | Logged, TD-181: confirmed in Chromium, and the fix it suggests, tried there, doesn't work |
| U9 | `ui-reviewer` | note | Edit does nothing, silently, while a status change is under way | Kept: brief, "Changing…" shows beside it, and the old menu ignored the click too |
| U10 | `ui-reviewer` | note | A closed table may be cut through a row | Kept: Show more opens it |

**Totals:** 15 findings (C1 to C5, U1 to U10), 8 fixed, 2 the same as another (U3, U4), 1 logged (TD-181), 2 kept as
they are, 2 open for the owner. Found by the session on the way: a type error in `StatusMenu.spec.ts`, fixed.

### Sabotage checks (`checkpoint-reviewer`)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| The status button is only for those who may update the task (a denial) | The `task.update` check removed | 4 tests of `TaskView`, `TasksView.spec.ts` |
| Dismissing a failed status change returns focus to the status button | `dismiss` always goes to Actions | "dismissing the failure says so…", in both detail specs |
| The Approval hint shows only while it applies | Shown whenever a request exists | "none once it's decided" |
| Closing a description's editor returns focus to ⋯ | The focus call removed | "adds a description and saves it", "cancels with Cancel or Esc…" |
| Edit doesn't open while a status change is under way (pass 2) | The guard in `edit()` removed | "doesn't open the form while a status change is under way" |

## Cost

`uv run wl tokens 2027-01-02T02:13`, before the commit (input / cache creation / cache read / output):
main 162 / 386,703 / 17,254,278 / 84,843;
builder 40 / 183,118 / 979,458 / 17,996;
checkpoint-reviewer 44 / 452,880 / 3,159,077 / 32,879;
row-test-writer 90 / 789,451 / 8,675,667 / 96,124;
ui-reviewer 20 / 621,088 / 1,592,380 / 24,153;
total 356 / 2,433,240 / 31,660,860 / 255,995.

## Decisions

Beside the answers under "Questions and answers" and the owner's pick:

- **The detail tabs wrap** where they don't fit, rather than scroll. Judgment: at 320 px the third ran off the edge.
- **The backlog's rows keep their height** with the larger handle (`-my-1`). Source: `TaskBacklog.vue`, whose scroller assumes it.
- **Edit does nothing while a status change is under way** (C2). Source: the old menu, which didn't open meanwhile.
- **A table in a closed description is cut at 48 px**, about a row and a half (C3). Judgment: the height that leaves a heading
  on its line whole.
- **Screenshots:** the requirement panel's and the approval page's, which both show the status button. Source: `common.md`, "At
  the row's close"; the approval page's is beyond the row's list, its picture out of date without it.

## Open for the owner

1. **A subtask's ID on the full page** sits at the row's right end, by ⋯, up to 600 px from a short title: half of what TD-160
   described. Options: leave it, so the IDs line up in a column, or put it right after the title. Recommendation: leave it;
   it is as in the version picked.
2. **On a phone the ID is hidden**, and a refusal ("You can't change ERP-TA-5.2.") names the subtask only by it. Options:
   leave it, or add the title to those messages. Recommendation: leave it; they are rare, and dismissing one goes back to
   the row.
3. **⋯'s border:** asked with the pick and not answered; it keeps it. Recommendation: drop it, for a quieter row.

**The owner's answers, Jan 2, 2027:** (1) the ID stays at the row's right end; (2) the messages keep naming a subtask by its
ID alone; (3) ⋯ loses its border, built in S5-C0k (T0k.3).
