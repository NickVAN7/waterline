# Review record: S5-C0c (One side-panel composable)

- **Checkpoint:** Slice 5, row C0c (built by the orchestrator)
- **Base commit:** `03ee8f8`

## Row tests

By `row-test-writer`, before the code. It asked nothing. The file is new:
`frontend/src/composables/useItemPanel.spec.ts`. Before the row it couldn't load (`./useItemPanel` doesn't
exist), so each case was also run against broken versions of a throwaway composable, kept outside the repo.

| # | Name | Layer | Proves | Also fails when the composable… |
|---|---|---|---|---|
| 1 | an unknown ?open= opens nothing | Vitest | R0c.1 | skips `parse` |
| 2 | closes with Back when the list is the entry before | Vitest | R0c.1 | always replaces |
| 3 | replaces the entry on a shared link | Vitest | R0c.1 | always goes Back, or pushes |
| 4 | asks before it drops edits, and stays when they're kept | Vitest | R0c.1 | has no update guard, or lets the navigation through |
| 5 | says the page's own words for a deleted item | Vitest | R0c.1 (`deletedText`) | ignores `deletedText` |

| File | New / changed | git hash-object |
|---|---|---|
| `frontend/src/composables/useItemPanel.spec.ts` | new | `bbb8e67f80c3de2b5dc9bc01eb7e5f2a1ac4e739` |

The pages' specs (`TasksView.spec.ts`, `RequirementsView.spec.ts`) and `frontend/e2e/` are unedited.
Review fixes (step 5), written by the session: `useItemPanel.spec.ts` gained "says an item deleted on its own
page once, not on a reload" (and `mountAt` a `state` argument), and is now
`7ff7bc5a2151266a6657249a371381a59d8f02e4`; none of `row-test-writer`'s cases changed. New:
`frontend/src/views/itemPanelSwap.spec.ts`, `8cee39d0bc8044f1267dda342e3afcefa80dae96`.

## Consumers (A2)

| Changed | Callers | Covered by |
|---|---|---|
| `useItemPanel` (new) | `TasksView` (backlog and board) | `TasksView.spec.ts`, `itemPanelSwap.spec.ts`, `e2e/backlog.spec.ts`, `board.spec.ts`, `task-detail.spec.ts` |
| | `RequirementsView` | `RequirementsView.spec.ts`, `itemPanelSwap.spec.ts`, `e2e/requirements.spec.ts` |

## Gates

- Before the reviews: `wl check --closing S5-C0c` green (backend 10,077 passed, frontend 2,512, CLI 677),
  then `wl e2e` green, run alone (192 passed), no e2e file edited.
- After the fixes: `wl check --closing S5-C0c` green on the final tree (frontend 2,515). `wl e2e` wasn't run
  again here: the only app code changed since is an unused return value removed. CI runs it on the commit.

## Reviews

One snapshot, both reviewers in parallel. No `security-reviewer`: the diff touches nothing on its list.
**Totals:** 7 findings (two of them the same gap): 6 fixed, 1 note with nothing to do. No second pass: the
fixes are tests and docs, and one unused return value removed.

### Pass 1, `checkpoint-reviewer`: ready after fixes

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| C1 | major | docs | The developer guide's "Side panels" still told each list page to open, swap, and close the panel and guard its own routes, and the composables list left out `useItemPanel` | Fixed: the section says what the page passes and binds; the composable is listed |
| C2 | major | tests | Nothing failed with the line that clears the last item's title on a swap removed from either page; focus would land on the wrong title | Fixed: `itemPanelSwap.spec.ts`, one case per page. A new file, so no `*View.spec.ts` is edited |
| C3 | major | tests | Nothing failed when "moved to Trash" stayed in the history entry, to be said again on a reload; `TasksView.spec.ts`'s check of it can't fail (memory history) | Fixed: the added case in `useItemPanel.spec.ts`, on the browser's own history |
| C4 | minor | docs | The record had no consumer list | Fixed: above |
| Q1 | question | lean | `openId` is returned, and nothing reads it, C11's row included | Fixed: removed from the return value and the row's interface |

### Pass 1, `ui-reviewer`: pass

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U1 | note | UI-SHL-11 | As C2 | Fixed with C2 |
| U2 | note | UI-SHL-11 | The discard question names an item by `format(id)`, which for a milestone would be its UUID | Nothing to do: C11 edits milestones in a dialog, so its panel is never `dirty` (the type makes its detail say so) |

**Fail-first proofs.** `vitest run useItemPanel.spec.ts itemPanelSwap.spec.ts`, with the line each case guards
taken out:

| Test | Without the line | With it |
|---|---|---|
| never shows the last task's title or status | `expected 'Tax codes' to be 'ERP-TA-1'` | passed |
| never shows the last requirement's title or status | `expected 'Payments' to be 'ERP-RQ-1'` | passed |
| says an item deleted on its own page once, not on a reload | `expected 'ERP-TA-7' to be undefined` | passed |

**Siblings:** no other page has `history.state.deleted` or a panel of its own (`grep`).

### Sabotage checks (`checkpoint-reviewer`)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| Keep editing stops the navigation | `keepEdits` always true | "asks before it drops edits…" and 3 page tests |
| Leaving the page asks first | No `onBeforeRouteLeave` | "Open full page with unsaved edits asks first…", "names the tab when switching to the board…" |
| A selection keeps focus on the list | Flag always false | 3 `TasksView` tests |
| The flag is cleared after Keep editing | Reset removed | "after Keep editing, an opening by its ID moves focus…" |
| No panel until the list may be shown | `allowed` ignored | 22 page tests |
| The list reloads after a delete | `reload()` removed | one test in each page |
| A swap replaces the history entry | Always `push` | "opens the backlog row selected, and swaps in the next in place" |
| The last title never over the next item | The page's watcher removed | none (C2; caught now) |
| A deleted item is said once | The entry's state kept | none (C3; caught now) |

## Cost

`uv run wl tokens 2026-12-26T04:39`, before the commit (input / cache creation / cache read / output):
main 60 / 166,012 / 3,567,539 / 28,424; checkpoint-reviewer 20 / 118,106 / 741,364 / 16,093;
row-test-writer 22 / 89,506 / 664,950 / 17,035; ui-reviewer 12 / 167,820 / 526,092 / 10,946; total
114 / 541,444 / 5,499,945 / 72,498

## Decisions

- **A page names its detail's type** (`useItemPanel<number, InstanceType<typeof TaskDetail>>`): the pages read
  more from it than the composable does. Judgment.
- **`openId` isn't returned**, though the row's interface listed it. Source: DL-393, nothing ahead of its
  first consumer.
- **The developer guide changes**, though the row says "Docs: None". Source: C1.
- **The new swap tests are in their own file**, since the row allows no edit to a page's spec. Judgment.

## Open for the owner

None.
