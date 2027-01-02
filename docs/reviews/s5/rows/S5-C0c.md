# S5-C0c — One side-panel composable

Read `common.md` first.

- **Prerequisites:** S5-C0b
- **Built by:** orchestrator
- **Leaves out:** `ItemPanel` itself; what a panel shows; the lists' own loading

## What exists

`TasksView.vue` and `RequirementsView.vue` each hold the same block: `openNumber` from `?open=`,
`panel`, `panelNumber`, `shown`, the watcher that opens, swaps, or closes, `panelClosed`,
`closePanel` (Back, or replace on a shared link), `keepEdits` with its two route guards and the
discard dialog, and `panelDeleted` with the "moved to Trash" message. They differ in:

| | Tasks | Requirements |
|---|---|---|
| ID in the URL | `TA-<n>` | `RQ-<n>` |
| Opened by selecting a row | keeps focus on the list (`bySelection`, DL-435) | never |
| Another tab of the page | "Switching to the backlog discards them." (or "the board") | none |
| Editing kept | the open row is selected again (`selectOpen`) | nothing to do |

## Requirements

- **R0c.1** One composable, `useItemPanel`, holds that block for both pages. Nothing a user sees,
  hears, or can press changes: both pages' specs and end-to-end tests pass unedited.

## Tasks

### T0c.1 (O) (WTL-141) `useItemPanel`
- **Files:** new `frontend/src/composables/useItemPanel.ts` and its spec; `views/task/TasksView.vue`;
  `views/requirement/RequirementsView.vue`.
- **Interface:**

```ts
useItemPanel<Id extends string | number>({
  parse: (open: string) => Id | null, // "TA-7" → 7; C11's milestones: their id
  format: (id: Id) => string,         // 7 → "TA-7"
  projectKey: () => string,
  allowed: Ref<boolean>,        // no panel while the list may not be shown
  tabs?: Record<string, string>, // route name → "the backlog", for the discard text
  kept?: () => void,             // edits kept: select the open row again
  reload: () => Promise<unknown>, // the list, after a delete in the panel
  deletedText?: (id: string) => string, // default "<ID> moved to Trash."; milestones have no Trash (C11)
}): {
  panelId,                                 // a ref: today's panelNumber
  panel, detail, discarding,               // template refs the page binds
  go(id: Id, { bySelection }?): void,      // `openTask`, with the selection flag
  dismiss(): void,                         // `closePanel`
  closed(): void,                          // `panelClosed`
  deleted(id: string): Promise<void>,      // `panelDeleted`
  said: Ref<string>,                       // "<ID> moved to Trash."
}
```

- **Change:** move the code, don't rewrite it: each comment that says why goes with its line. The
  composable registers `onBeforeRouteUpdate` and `onBeforeRouteLeave`, so it is called in `setup`. The
  arrival message (`history.state.deleted`) moves too: both pages have it.
- **Stays in the pages:** `shown` (what the open item is), `detailChanged` and `shownChanged`,
  `panelFallback`, the board's and the backlog's `onSelect` and `onBoardOpen` (they call `go`), and
  the templates.
- **Tests:** the pages' specs and e2e, unedited, are the proof (R0c.1). `useItemPanel.spec.ts` covers
  only what C11 will rely on: "an unknown `?open=` opens nothing", "closes with Back when the list is
  the entry before", "replaces the entry on a shared link", "asks before it drops edits, and stays
  when they're kept". Composables need 90% coverage.
- **Leaves alone:** `useItemDetail` (the panel's content).

## Touches (consumers)

`TasksView` (backlog and board) and `RequirementsView`; from S5-C11 the milestones' panel.

## Docs

None: no rule and no behavior changes.

## Done when

The commit edits no file named `*View.spec.ts` and nothing in `frontend/e2e/`; `keepEdits` exists once.

## Settled details

Settled when the row started (Dec 25, 2026); they win over the text above.

- **`detail`'s type:** each page reads more from it than the composable does (`editing`, and
  requirements' `awaiting`), so the composable has a second type parameter, `Detail extends { dirty:
  boolean }`, and a page names both: `useItemPanel<number, InstanceType<typeof TaskDetail>>({ … })`.
- **`shown`** stays in the pages, so each page clears it when `panelId` changes (the old watcher did
  both at once). A watcher runs before the next render, so the last item's title never shows over the
  next one.
- **`go(id, { bySelection: true })`** on the item already open is no selection: the title takes focus,
  as today. Without the flag, the opened title always takes focus.
- **`kept`** runs only after Keep editing, once the selection flag is cleared, as today.
- **`useItemPanel.spec.ts`** mounts a small host that calls the composable in `setup`, on a real router
  with memory or web history, and binds a stand-in or the real `ItemPanel` and `ConfirmDialog`. One case
  beyond the four named, since no page passes it yet: "says the page's own words for a deleted item"
  (`deletedText`). The rest is covered by the pages' specs.
- **`openId`** isn't returned: nothing reads it, here or in C11's row (`checkpoint-reviewer`'s question).
- **The title's clearing** has a spec of its own, `views/itemPanelSwap.spec.ts`, for both pages (review
  findings 2 and 3), so no `*View.spec.ts` is edited.
