# Review record: S5-C0e (Our own focus tooltip)

- **Checkpoint:** Slice 5, row C0e (built by the orchestrator)
- **Base commit:** `d3f067f`

## Row tests

By `row-test-writer`, before the code, in two passes: the row's Tests block (1 to 16), then what its
Change block states and its Tests block leaves out (17 to 22, asked for by the orchestrator). It asked
nothing.

| # | File › name | Layer | Proves | Fails before the row with |
|---|---|---|---|---|
| 1 | `tip.spec.ts` › shows the name on focus | Vitest | R0e.1 | no module `./tip` (the whole file, so 1 to 10, 17 and 18) |
| 2 | › shows it on hover after a moment | Vitest | R0e.1 | same |
| 3 | › not for a touch | Vitest | R0e.1 | same |
| 4 | › hides on blur | Vitest | R0e.2 | same |
| 5 | › Esc hides it and nothing else hears it | Vitest | R0e.2 | same |
| 6 | › stays while the pointer is on it | Vitest | R0e.2 | same |
| 7 | › goes with its button | Vitest | R0e.1 | same |
| 8 | › nothing without a text | Vitest | R0e.1 | same |
| 9 | › a tap on a blocked button shows it, and it stays until a tap elsewhere | Vitest | T0e.1, Hides | same |
| 10 | › Esc hides one shown by hover | Vitest | R0e.2 | same |
| 11 | `ItemPanel.spec.ts` › shows … as a tooltip on keyboard focus too (3 cases, changed: no `title` too) | Vitest | R0e.1, R0e.3 | expected undefined to be 'Copy link' (each its own) |
| 12 | `ItemActionsMenu.spec.ts` › shows its name as a tooltip on keyboard focus too (changed) | Vitest | R0e.1, R0e.3 | expected undefined to be 'Actions' |
| 13 | `MoreActionsMenu.spec.ts` › same name (changed) | Vitest | R0e.1, R0e.3 | expected undefined to be 'More actions' |
| 14 | › on a row › same name (changed) | Vitest | R0e.1, R0e.3 | expected undefined to be 'Actions' |
| 15 | `e2e/task-detail.spec.ts` › an icon button's name shows on focus in the narrow panel, and Esc hides only it (new) | Playwright | R0e.1 to R0e.3 | not on top (`elementFromPoint`); the first Esc closed the panel |
| 16 | › a task: opened by selecting it… (set-up changed, assertions kept) | Playwright | regression, wide | passes already |
| 17 | `tip.spec.ts` › hides on a click, which cancels a hover still waiting to show it | Vitest | T0e.1, Hides | no module `./tip` |
| 18 | › moves from one button to the next: the first hides, then the second shows | Vitest | T0e.1, Shows and Hides | same |
| 19 | `e2e/task-detail.spec.ts` › an icon button's tooltip is under it, over it with no room below, and inside the window | Playwright | T0e.1, Place | the gap under the button is 36.5 px off |
| 20 | › an icon button's tooltip shows on hover in the narrow panel, and stays under the pointer | Playwright | R0e.1, R0e.2 | no tooltip on hover |
| 21 | › an icon button's tooltip hides when the panel scrolls | Playwright | T0e.1, Place | not on top |
| 22 | › an icon button tabbed to out of view shows its tooltip as it scrolls in, and keeps it | Playwright | R0e.1, R0e.2 | the gap under the button is 38.5 px off |

Changed besides: the `title` assertions are gone, as the row says, which renamed two cases in
`MoreActionsMenu.spec.ts`; `ItemPanel.spec.ts` unmounts after each test; the wide check (16) reaches Copy link
with Shift+Tab, since a scripted `.focus()` after a mouse drag isn't `:focus-visible`.

| File (under `frontend/`) | New / changed | git hash-object |
|---|---|---|
| `src/app/tip.spec.ts` | new | `e8fbbfa67117635599183a666c59391161accb7f`, then `867e611e1f1c267bb849f13c80b67f428077596d`, then `acf6c0db6493d9a14598546c3ef128a89998eb34` |
| `src/components/ItemPanel.spec.ts` | changed | `bb08ffce1a6f1e9d44dec8fd31bacef9bb1d10cf` |
| `src/components/ItemActionsMenu.spec.ts` | changed | `a0f9eaa0be1ac4c426db8ef4f944434106cdf921` |
| `src/components/MoreActionsMenu.spec.ts` | changed | `b7aeb9fe24eb502ba97818b190c9df38abbfac58` |
| `e2e/task-detail.spec.ts` | changed | `0accbed50bbd7803ba1d09f3bc60c952fd861fcf`, then `54feec62075bce815dced37c1f675075affc948d`, then `4ca54666accb73cc0ca088f96532a8f8fe7bbdb1` (a comment moved, F1) |

Added by the orchestrator, since the first `wl e2e` needed it (Gates): `tip.spec.ts` › "is at its button as soon
as it shows"; the second hash is with it. Without the fix: `expected '' to be '136px'`, 1 failed, 12 passed;
with it, 13 passed. The third hash, and the e2e file's second, are with the review fixes' tests (Reviews). None of
`row-test-writer`'s cases changed.

## Consumers (A2)

| Changed | Callers | Covered by |
|---|---|---|
| `vTip` (new) | `ItemPanel`, `ItemActionsMenu`, `MoreActionsMenu` | `tip.spec.ts`, their specs, `e2e/task-detail.spec.ts` |
| `ItemPanel` (its three buttons) | `TasksView`, `RequirementsView` | `ItemPanel.spec.ts`; both pages' specs, unedited |
| `ItemActionsMenu` (its button) | `TaskDetail`, `RequirementDetail` | `ItemActionsMenu.spec.ts`; the details' specs, unedited |
| `MoreActionsMenu` (its button) | `TaskSubtasks`, `SavedFiltersSection`, `TimelineView`, `RosterPage`, `ProjectMembersView`, `UsersView`, `WorkstreamsView` | `MoreActionsMenu.spec.ts`; the views' specs, unedited |

## Gates

- First `wl e2e`: 201 passed, 1 failed, `project-members.spec.ts` in dark: with Shift+Tab up the table, the
  focused ⋯ button was covered by its own tooltip, still where the last button's was until the next frame. A
  bug of this row: the tooltip is now placed as it shows too. Then both affected specs, both themes: 30 passed.
- `wl check --closing S5-C0e`'s steps, run as their independent parts to save time, all green: the debt check, the
  frontend (2,528 passed), the CLI (677 passed), the static checks, and the backend (10,078
  passed, alone). Mutation testing skipped, its inputs unchanged.
- After the review fixes, the same way: the frontend (2,532 passed), the CLI (677 passed), and the static checks
  green. The backend is untouched since its run.
- Last `wl e2e`, after the fixes: green (206 passed, both themes). Only a comment in `task-detail.spec.ts` moved since (F1).
- `wl audit` was red at the start on a new `glob` advisory: fixed first, in its own `chore(deps):` commit. Every gate
  above ran with that fix in the tree.

## Reviews

One snapshot, both reviewers in parallel. No `security-reviewer`: the diff touches nothing on its list.
**Totals:** 6 findings in pass 1: 6 fixed (U3's remaining buttons logged, TD-174). 1 in pass 2, fixed.

### Pass 1, `checkpoint-reviewer`: ready after fixes

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| C1 | major | correctness | `tip.ts`: the tooltip kept its place when its button moved. "Move down" by keyboard on a task's first subtask moves the row under the focused ⋯ button, and the tooltip then covered the button and its focus ring (reproduced in Chromium; WCAG 2.4.11, UI-TOK-5) | Fixed: placed again each frame while it shows (the reviewer's recommended fix) |
| C2 | major | tests | `tip.spec.ts`: nothing failed with the cancel of the waiting hide removed, so the name could go while the pointer is back on the button | Fixed: a case for it |

### Pass 1, `ui-reviewer`: pass with findings

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U1 | minor | UI-FRM-17 | A tooltip shown by keyboard focus hid when the pointer crossed the button and left, though focus was still there | Fixed: keyboard focus keeps it |
| U2 | minor | UI-FRM-17 | Hovering a menu button while its menu is open put the tooltip over the menu's first item, and a click on it closed the menu | Fixed: no tooltip on hover while `aria-expanded` is true |
| U3 | minor | UI-FRM-17 | The guide's new sentence said every icon button has `v-tip`; six controls keep a native `title`, which the row leaves alone | Fixed: the sentence names the buttons that have it. The six logged, TD-174 |
| U4 | note | UI-FRM-17 | §2's row for 1.4.13 left out the end-to-end checks | Fixed: E added |

Its coverage gaps: focus and hover together, the open menu, the return to the button, axe while a tooltip shows,
and the forced-colors edge each have a test now. Its proposed rule stays in `tip.spec.ts`, as it suggests.
Its list for the manual pass (Firefox and Safari's Esc, zoom, a screen reader) is for S5-C16's.

**Fail-first proofs.** Each fix taken out, its test run, the fix put back:

| Test | Without the fix | With it |
|---|---|---|
| `tip.spec.ts` › stays when the pointer comes back to its button | 1 failed, 16 passed | 17 passed |
| › one shown by keyboard focus stays when the pointer leaves | 1 failed, 16 passed | 17 passed |
| › not on hover while its button's menu is open | 1 failed, 16 passed | 17 passed |
| › follows its button while it shows | 1 failed, 16 passed | 17 passed |
| `e2e/task-detail.spec.ts` › an icon button whose row moves keeps its tooltip off it | `Expected: <= 1, Received: 40` | passed |
| › an icon button's tooltip passes axe, and has an edge in forced colors (the outline taken out) | `Expected: "solid", Received: "none"` | passed |

**Siblings:** `v-tip` is the app's only tooltip code (`grep`); every button that has it gets the fixes.

### Pass 2, `checkpoint-reviewer` (the fixes only, since C1 and C2 were major): ready after fixes

It confirmed C1, C2 and U1 to U4 as fixed.

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| F1 | minor | docs | The two new end-to-end tests had been put between the checklist test and its comment | Fixed: the comment is back above its test |

Its sabotage check: with the next frame's request removed, "follows its button while it shows" fails
(`expected '136px' to be '176px'`).

### Sabotage checks (`checkpoint-reviewer`, pass 1)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| Esc hides the tooltip and nothing else hears it | `stopPropagation()` removed | "Esc hides it and nothing else hears it", "Esc hides one shown by hover" |
| It stays while the pointer is back on the button | The cancel of the waiting hide removed | none (C2; caught now) |
| It goes inside the open modal dialog | Always appended to `body` | not by the component tests (no top layer there); `row-test-writer` had seen the e2e cases 15, 20 and 21 fail for it, on its throwaway directive |

## Cost

`uv run wl tokens 2026-12-31T17:30`, before the commit (input / cache creation / cache read / output):
main 110 / 221,018 / 7,953,101 / 55,672; checkpoint-reviewer 42 / 292,315 / 1,859,002 / 28,559;
row-test-writer 54 / 176,173 / 2,817,142 / 53,175; ui-reviewer 12 / 168,687 / 556,842 / 15,596; total
218 / 858,193 / 13,186,087 / 153,002. Main includes the dependency fix.

## Decisions

- **The focus's own scroll doesn't hide the tooltip.** The row says it hides on scroll; a browser scrolls a
  button tabbed to into view just after its `focus` event, so the name would vanish as it appeared. The
  tooltip is placed, and scrolling listened for, from the next frame. Judgment, from R0e.1 and R0e.2.
- **A transparent outline**, which only forced colors draw. The row says no border, and there is none: forced
  colors drop the background, and the tooltip would have no edge. Source: UI-TOK-9 and the forced-colors trap in
  `.claude/skills/vue-screen/traps.md`.
- **Keyboard focus keeps the tooltip when the pointer leaves.** The row says it hides 100 ms after the pointer has
  left. Source: U1, and WCAG 1.4.13 (until the hover or focus is removed).
- **No tooltip on hover over a button whose menu is open.** The row doesn't mention it. Judgment, from U2.
- **TD-174's target, S5-C16.** Judgment: the slice's tech-debt review.
- **`glob`'s override goes**, in the dependency fix. Source: TD-86, "at any dependency bump before it: remove".
- **Six tests beyond the row's Tests block** (17 to 22). Judgment: the row's Change block states the behavior.

## Open for the owner

1. The row's Decisions above marked "judgment": confirm or overrule.
2. TD-174: when the six other icon buttons get `v-tip`. Recommendation: S5-C16, as logged; each has its accessible
   name, so nothing is broken meanwhile.
