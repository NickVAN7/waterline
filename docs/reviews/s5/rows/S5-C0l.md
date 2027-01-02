# S5-C0l — Smaller list fixes

Read `common.md` first.

- **Prerequisites:** S5-C0i (the filter bar as changed)
- **Built by:** T0l.1 (O); the rest builder
- **Owner's look:** G2's end (after C0m)
- **Tech debt:** resolves TD-162, TD-163, TD-164, TD-165
- **Leaves out:** workstream members and rollups (later slices)

## What exists

- `components/TaskBoard.vue` wraps SVAR's Kanban, which scrolls sideways inside itself with nothing saying
  so; at 1100 px the Done column is cut off.
- `components/CursorFeed.vue` draws Activity, History, and Revisions as one `ol`; "Show more" focuses the
  first new `li` by its index in it.
- `views/project/TrashView.vue` filters with a native select "Type" (`?type=requirement`), shown above an
  empty Trash too.
- `views/my_work/SummaryTiles.vue`: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`.
- Workstreams: `WorkstreamItem` (`schemas/workstream.py`), built by `_item` in `services/workstream.py`.
  The backlog reads `?workstream=<id>` and hides done and cancelled tasks unless asked.

## Requirements

- **R0l.1** Where the board is cut off, something visible says it scrolls.
- **R0l.2** Activity and History have day headings.
- **R0l.3** Trash's Type filter uses the filter bar, and isn't shown on an empty Trash.
- **R0l.4** On a phone My work's tiles are two by two.
- **R0l.5** Workstreams shows each one's open task count, linked to the backlog filtered to it (DL-448).

## Tasks

### T0l.1 (O) A workstream's task count
- **Files:** `backend/app/schemas/workstream.py`, `services/workstream.py`, `repositories/task.py`; the
  workstream API tests.
- **API:** `WorkstreamItem` gains `task_count: int`, so the list, the read, and a save's answer have it: its
  live tasks that are neither done nor cancelled. One grouped query for the list
  (`TaskRepository.open_counts(workstream_ids)`), as `coverage` does.
- **Tests:** "counts open tasks only" (done, cancelled, and deleted ones left out), "zero for none",
  "another project's tasks aren't counted", "one query whatever the number of workstreams" (as the
  existing query-count tests). Proves R0l.5's half.
- **Leaves alone:** permissions: whoever may see workstreams may see tasks (both content viewers).

### T0l.2 The Workstreams page
- **Files:** `views/workstream/WorkstreamsView.vue`, its spec; `e2e/workstreams.spec.ts`.
- **Change:** a column "Open tasks" after Lead, right-aligned. A count above zero is a link to
  `project-backlog` with `?workstream=<id>`; zero is plain "0".
- **Visible text:** header "Open tasks"; the link's accessible name "3 open tasks in Finance", "1 open
  task in Finance".
- **Rules:** UI-TBL-1 (the table's own scroll region), UI-TOK-13.
- **Tests:** `WorkstreamsView.spec.ts` › "the count links to its backlog", "zero isn't a link".
  `e2e/workstreams.spec.ts` › a step: the count opens the backlog with as many rows. Proves R0l.5.

### T0l.3 The board says it scrolls
- **Files:** `components/TaskBoard.vue`, its spec; `e2e/board.spec.ts`.
- **Change:** the `ResizeObserver` the component already has sets `cut`, from SVAR's scroller
  (`.wx-scroll`), while `scrollWidth > clientWidth`. While `cut`, a line shows over the board, under
  the filter bar.
- **Visible text:** "Scroll sideways to see every column."
- **Look:** `text-sm text-text-muted`, with the `info` icon; its space is there only while it shows.
- **Tests:** `TaskBoard.spec.ts` › "says it scrolls when it's cut off", "nothing when it fits".
  `e2e/board.spec.ts` › a step: at 1100 px the line shows; at 1440 px it doesn't. Proves R0l.1.
- **Leaves alone:** column widths, drags, and SVAR's own scrollbar.

### T0l.4 Day headings
- **Files:** `components/CursorFeed.vue`, `ItemHistory.vue`, `views/activity/ActivityView.vue`,
  `app/labels.ts` (`feedDay`), specs; `e2e/activity.spec.ts`.
- **Change:** `CursorFeed` takes an optional `timeOf: (item) => string` (the entry's ISO time). With
  it, each day is a `div` holding a heading at `emptyLevel` (from `feedDay(at: string, today = new
  Date()): string`), then an `ol` of that day's entries. "Show more" focuses the first new entry
  whatever list it is in (count `li` across the feed's lists); a day split over two pages stays one
  group. Without `timeOf` (Revisions) nothing changes.
- **Days:** the viewer's own time zone, as each entry's time is shown: "Today", "Yesterday", then "Dec 22,
  2026" (`dateStyle: 'medium'`). Activity's Date filter stays UTC days and still says so.
- **Look:** heading `m-0 text-base font-semibold`, `pt-4` after the first. The entries keep their full date
  and time.
- **Rules:** UI-TBL-9.
- **Tests:** `CursorFeed.spec.ts` › "groups by day", "a day over two pages is one group", "Show more focuses
  the first new entry", "no `timeOf`: one list". `labels.spec.ts` › "Today, Yesterday, then the date", at
  midnight in a zone behind UTC. `e2e/activity.spec.ts` › a step: a "Today" heading. Proves R0l.2.

### T0l.5 Trash's filter, and the tiles
- **Files:** `views/project/TrashView.vue`, `views/my_work/SummaryTiles.vue`, specs;
  `e2e/trash.spec.ts`, `my-work.spec.ts`.
- **Change:** Trash uses `FilterBar` with one filter, `{ name: 'type', label: 'Type', options:
  Requirement, Task }`, through `useListQuery({ limit: 25, multi: ['type'] })`: the API takes a
  list, and the links that open Trash with `?type=requirement` still work. The bar goes only when an
  unfiltered load has answered with nothing (after Clear the last, filtered answer is still held);
  if focus was in it, it goes to the `h1`. Unknown types in a link are dropped, as `ActivityView`
  does. No search and no saved filters. Tiles: `grid-cols-2 lg:grid-cols-4`.
- **Visible text:** no match: "No deleted items match these filters" with "Try other filters, or clear
  them." and **Clear filters**, as Activity's.
- **Rules:** UI-TBL-10, UI-FBK-8.
- **Tests:** `TrashView.spec.ts` › "filters by type from the bar", "a link's type is its chip", "no
  bar on an empty Trash", "a filter that matches nothing keeps the bar", "clearing a filter keeps
  the bar and its focus until the list answers". `e2e/my-work.spec.ts` › a step at 390 px: the first
  two tiles share a line, and no text is cut at 320 px. Proves R0l.3, R0l.4.
- **Leaves alone:** restoring, paging, the tiles' order and links.

## Docs

UI guide: UI-TBL-9 (days), UI-TBL-10 (Trash), UI-SVR (the board's line). Guide pages: Workstreams, Trash,
Activity. Tech debt: TD-162 to TD-165 to Resolved.

## Done when

No list in Project settings filters with a native select.
