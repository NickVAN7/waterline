# S5-C0j — Item panel and subtasks

Read `common.md` first.

- **Prerequisites:** S5-C0c, S5-C0e, S5-C0f (the tab look)
- **Built by:** T0j.1, T0j.3, T0j.4 (O; T0j.4 stops for the owner's pick); T0j.2 builder
- **Size:** the slice's largest web row. If the read at its start puts it over 2,000 lines, T0j.3
  and T0j.4 become a row of their own, by the owner's word
- **Owner's look:** the subtasks pick during the row; the whole panel at G2's end (after C0m)
- **Tech debt:** resolves TD-160
- **Leaves out:** what the details hold; the forms; the approvals themselves

## What exists

- `components/ItemPanel.vue`'s header is three lines: the buttons (Open full page, Copy link, Close), the
  `meta` slot (ID and badges), then the `h2` title. The item's own component (`TaskDetail.vue`,
  `RequirementDetail.vue`) follows in the default slot, starting with a `header` that holds
  `ItemActionsMenu` and, on a requirement, **Add task**. On the full page the same block is
  `PageHeader`'s, beside the `h1`.
- `ItemActionsMenu.vue` lists Edit, then the statuses with a check icon that indents every one of them,
  then the rest. `components/StatusMenu.vue`, a "Change status" button with its own menu, exists and is
  used on the project home.
- The bottom tabs are PrimeVue `Tabs` in both detail components, small text.
- `ApprovalSection.vue` shows beside a blocked Request approval either "A request is pending: cancel it to
  request approval again." or the rejected status's reason, as plain text.
- `TaskBacklog.vue`'s drag handle: a 32 px box with a `size-5` grip.
- `TaskSubtasks.vue`: per row a checkbox, the title, the ID, an "Add description" / "Description" ghost
  button, and a ⋯ menu (Rename, moves, Delete…).

## Requirements

- **R0j.1** Open full page, Copy link, and Close share the top line with the ID and status (DL-489).
- **R0j.2** Actions, the status button, and Add task share the title's line.
- **R0j.3** The bottom tabs have C0f's look.
- **R0j.4** The Approval section's hint looks like a hint, and shows only when it applies.
- **R0j.5** Status is a button beside the title, not in Actions; its list isn't indented for the check. It is
  the board's non-drag alternative.
- **R0j.6** More details' rows are closer together.
- **R0j.7** Subtasks: two versions tried live, the owner picks (Q10); it covers TD-160.
- **R0j.8** The backlog's drag handles are larger and darker.

## Tasks

### T0j.1 (O) (WTL-163) The panel's header, and the status button
- **Files:** `components/ItemPanel.vue`, `ItemActionsMenu.vue`, `StatusMenu.vue`;
  `views/task/TaskDetail.vue`, `views/requirement/RequirementDetail.vue`,
  `composables/useItemDetail.ts`; their specs; `e2e/board.spec.ts`, `task-detail.spec.ts`,
  `requirements.spec.ts`, `approvals.spec.ts`.
- **Change:**
  - `ItemPanel`: line 1 is the `meta` slot at the left (it wraps) and the three buttons at the
    right, `items-start`; line 2 is the title (`min-w-40 flex-1`, `gap-x-3` before the box: measured at
    the default 560 px, the line is 488 px and a requirement's three buttons 305 px) and an empty
    box with the exported id `ITEM_PANEL_ACTIONS`, `flex flex-wrap items-center gap-2`. Below that
    width the box wraps under the title.
  - In the panel each detail component teleports its actions there (`<Teleport defer>`), as the tree does
    to `#requirement-actions`; on the full page they stay in `PageHeader`. While editing there are none.
  - The buttons, in order: **Change status**, Actions, then Add task on a requirement.
  - Status: `StatusMenu` as it is, given what `ItemActionsMenu`'s `statuses` prop was given; that prop, its
    items, and its `change` event go. A requirement's note "Approved is set by an approval." moves with it.
  - `StatusMenu`'s check: only the current item has the icon, at the row's right end (`order-last ml-auto`:
    the icon comes before the label in the markup), so no label is indented. The project home changes with it.
- **Visible text:** "Change status"; pending "Changing…"; the current item "In progress (current)", as today.
  Accessible name "Change status of ERP-TA-45".
- **States:** the status button shows only with `task.update` or `requirement.update`, as the menu's
  statuses did; Actions isn't shown when nothing is left in it.
- **Reading and Tab order:** ID and badges, the three buttons, the title, then the actions. The title's
  description is still the `meta` line. Shift+Tab from the title reaches Close (DL-469).
- **Focus:** after a status change it returns to the status button; dismissing a failed change's
  alert too, else Actions, else the heading (`composables/useItemDetail.ts`, UI-FBK-13).
  `actionsMenu`'s other uses stay; `ItemActionsMenu`'s `pending` goes with the statuses.
- **Rules:** UI-SHL-11 "from S5-C0j the three buttons share the ID and status's line, Actions the title's,
  and status has its own button beside the title, DL-489"; UI-SVR-6 (its status button is the board's
  alternative).
- **Tests:** `ItemPanel.spec.ts` › "the ID and the three buttons share a line, before the title".
  `StatusMenu.spec.ts` › "only the current status has the check". `ItemActionsMenu.spec.ts` loses its
  status cases. The detail specs › "status is changed from its own button". `e2e/board.spec.ts` › "the
  board: … the panel Change status allowed and refused…" uses the button; `task-detail.spec.ts` › a step at
  1440 px: the title and Actions share a line (`boundingBox()` tops within the title's first line);
  the same step in `requirements.spec.ts` for a requirement with Add task;
  at 1000 px the same in the overlay, and crossing the width keeps the actions. Proves R0j.1, R0j.2, R0j.5.
- **Leaves alone:** the full page's `PageHeader`, which only gains the status button.

### T0j.2 (WTL-164) The tabs, the Approval hint, More details, and the handles
- **Files:** `TaskDetail.vue`, `RequirementDetail.vue`, `views/requirement/ApprovalSection.vue`,
  `components/ItemDetails.vue`, `DetailsGroup.vue`, `views/task/TaskFacts.vue`,
  `views/requirement/RequirementFacts.vue`, `components/TaskBacklog.vue`, `views/timeline/TimelineView.vue`,
  `views/workstream/WorkstreamsView.vue` (their handles), `composables/useItemDetail.ts`; specs.
- **Change:**
  - Tabs: `tabPt` (`composables/useItemDetail.ts`) already draws the bar; it takes C0f's `TAB_TEXT` for
    its text, so its `font-normal` goes and every tab is `font-medium` (which still undoes Aura's 600;
    its comment says so). `tabPt` keeps its own bottom padding, bar, and line: its comment says a tab
    pulled over the line is clipped, so the strip's classes can't be used whole: the tabs stay `gap-6` apart. Still PrimeVue's
    `role="tab"`.
  - Approval hint: the reason beside the blocked button becomes `m-0 flex items-start gap-2 text-sm
    text-text-muted`, out of the buttons' row and directly below it (the section's own gap), with a leading
    `info` icon at its default size (`aria-hidden`); both sentences, still the button's `aria-describedby`. It renders
    only while its cause holds (a pending request, or Rejected), as today; the sentences are unchanged.
  - More details: groups `gap-4` (were `gap-6`), a group's rows `gap-y-1.5` (were `gap-y-3`), and in
    view mode each term sits beside its value on one line, in one column (two leave about 112 px for
    a value): `TaskFacts` and `RequirementFacts` take an `inline` prop, set in view mode only, which
    draws a pair as `flex gap-2` with the term `min-w-28 shrink-0`; `TaskDetail`'s own Severity pair too. The
    edit form keeps its spacing: `DetailsGroup`'s new gap and one column hold only with `list`, and
    `ItemDetails`' `gap-4` only under More details.
  - Handles: `size-6` grip in a `--control-height` box, `rounded-md`, `text-text` (already the darkest: the larger
    dots are the "darker") on `hover:bg-hover`; the same in every
    list with one (backlog, phases, workstreams), so they match. Subtasks and the requirement tree have
    none.
- **Rules:** UI-TOK-9, UI-TOK-10 (a blocked action's reason stays visible), UI-TOK-6 (24 px targets).
- **Tests:** `ApprovalSection.spec.ts` › "the hint shows while a request is pending", "none once it's
  decided", "a rejected requirement says why, once". `DetailsGroup.spec.ts` (it covers `ItemDetails` too) › axe with the
  new layout. The handle's old classes are asserted in `TaskBacklog.spec.ts` (R18.2), `TimelineView.spec.ts`, and
  `WorkstreamsView.spec.ts`: they change.
  The detail specs' tab cases are unedited but one: `RequirementView.spec.ts` ~344 expects
  `font-medium` on the other tab too, not `font-normal`. Proves R0j.3, R0j.4, R0j.6, R0j.8.
- **Leaves alone:** which facts each group holds; drag behavior.

### T0j.3 (O) (WTL-165) Two versions of subtasks to try
- **Files:** `views/task/TaskSubtasks.vue`, and a second version beside it while the owner chooses.
- **Version A, a checklist:** each row is the checkbox and the title alone. Its ID shows at the
  title's right, muted, only from `@sm`; ⋯ holds Rename, "Add description" or "Edit description",
  the moves, and Delete…. A description, when there is one, sits under the title in `text-sm`,
  clamped to two lines, opening whole by its own button, there only when the text is cut: "Show
  more", then "Show less", named "Show more of ERP-TA-4.1", `aria-expanded`. No separate Description
  button.
- **Version B, a compact table:** columns Done (checkbox), Subtask (title, with a `file` icon button
  when it has a description), ID, and ⋯; `text-sm`, rows at `--control-height`, a `border-b
  border-border-subtle` between; the description opens in a full-width row under its own, as do
  Rename and the description's form. The table is named "Subtasks", its last heading "Actions"
  (screen readers only), the icon button "Description of ERP-TA-4.1"; at 390 px it scrolls in its
  own region (UI-TBL-1).
- **Shared:** the Add field under the list as today; the count line; the empty text "No subtasks."; every
  message, the focus rules, and the discard check unchanged; for readers, the same without the controls.
- **How it's tried:** the picked version is chosen by `?subtasks=b` in development builds only
  (`import.meta.env.DEV`); nothing of the switch is committed.

### T0j.4 (O) (WTL-166) The owner's pick
- **Stops for the owner:** both versions on one task with six subtasks, two with descriptions, one done; in
  the panel at 560 px, on the full page, and at 390 px. Recommendation: A, since TD-160 is about noise.
- **Picked:** A, with less of a description shown at first and a smaller "Show more" with less space
  around it: one line (`line-clamp-1`), then directly under it, no gap, an underlined `text-xs`
  `text-text-muted` button, `min-h-(--target-min)` and no side padding. ⋯ keeps its border.
- **Then:** the other version and the switch are deleted before the commit.
- **Tests:** written with the version picked: `row-test-writer` first writes what both share (the existing
  `TaskSubtasks.spec.ts` cases, the description reached from ⋯ or its icon), and the version's own look
  after the pick. `e2e/task-detail.spec.ts`'s subtask steps follow it. Proves R0j.7.

## Touches (consumers)

`StatusMenu`: the project home. `ItemPanel`: tasks and requirements, and milestones from C11.
`DetailsGroup`: both edit forms.

## Docs

UI guide: UI-SHL-11's Header and UI-SVR-6 (their "from S5-C0j" becomes the rule); UI-SHL-11's details:
one column in view mode, the edit form keeping two (DL-491 (6)), and its "the statuses as the status menu
lists them"; §8's `ItemPanel`, `StatusMenu`, and `ItemActionsMenu` lines. The developer guide's lines on
`StatusMenu` and `ItemActionsMenu` (~999, ~1241).
Design-doc §6 where it says the Actions menu changes a card's status. The guide pages on tasks, the board,
and requirements. Screenshots: the task and requirement panels. Tech debt: TD-160 to Resolved.

## Done when

`ItemActionsMenu` knows nothing of statuses; one version of subtasks is in the tree.
