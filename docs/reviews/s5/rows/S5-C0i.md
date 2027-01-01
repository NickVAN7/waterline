# S5-C0i — Requirements page and filters

Read `common.md` first.

- **Prerequisites:** S5-C0c (the page's panel code has moved), S5-C0f
- **Built by:** T0i.2 (O), shared by every filtered page; the rest builder
- **Owner's look:** after this row, with C0f to C0h (G2's first review point): Requirements with a
  requirement open; a filter chosen on each list; the backlog's bar
- **Tech debt:** resolves TD-158, TD-159, TD-161
- **Leaves out:** the filter bar's size (891 lines: S5-C16's audit looks again); saved filters inside Add
  filter, built in S4-C15

## What exists

- `components/RequirementsTree.vue` teleports **Expand requirement** and the Move menu to
  `#requirement-actions` (`RequirementsView.vue`), always shown, blocked until a requirement is
  selected by one visible hint: "Select a requirement to expand or move it." (or "…to expand it.").
  `TaskBacklog.vue` shows its Move only once a task is selected (DL-466).
- `components/FilterBar.vue`: a value's checkbox applies at once (`onValue`, `onNone`, `onPerson`,
  `setSort`) and the popover stays open. **Add filter**'s menu (`addItems`) lists the filters with no
  heading, then "Sort by", then "Saved filters". List settings (`ListSettingsMenu`) is inside the bar in
  an `ml-auto` box; the count and the page's actions follow the bar on the page's own line.
- The count: `countText` in `RequirementsView.vue` ("11 requirements"), with its own announcement.

## Requirements

- **R0i.1** No hint above the tree; Expand and Move show once a requirement is selected (TD-158).
- **R0i.2** Choosing a value applies it and closes the popover; another value is added from the chip.
- **R0i.3** Add filter's groups each have a heading, set apart by a divider; List settings is at the line's
  right end.
- **R0i.4** With a requirement open in the split pane, the tree's Title column takes the spare width
  (TD-159).
- **R0i.5** The count says how many of the requirements the collapsed tree shows (TD-161).
- **R0i.6** Back from "Add current <org> member" keeps the email and role already given (UI-FRM-13; the
  owner, Jan 1, 2027, answering S5-C0h's U4).

## Tasks

### T0i.1 (WTL-159) The tree's actions, columns, and count
- **Files:** `components/RequirementsTree.vue`, `MoveToMenu.vue`,
  `views/requirement/RequirementsView.vue`, their specs; `e2e/requirements.spec.ts`.
- **Change:**
  - The teleported block renders only while a requirement is selected. `expandBlocked`'s "Select a
    requirement…" branch and the Move menu's hint go. "`<ID>` has no requirements under it." stays,
    beside the blocked Expand.
  - When a reload, a filter, or a move ends the selection while focus is on one of the two buttons,
    focus goes to the tree's Tab stop (UI-FRM-14). The alert's dismiss and the move
    picker's close fall back to `focusHeading()` when Move isn't there, as `TaskBacklog.vue` does.
  - `MoveToMenu`'s `reasonShownAt` and its null `name` lose their last user: both go, with their cases.
  - Title: its header and cells `w-full`; ID, Status, and Tasks are `w-px whitespace-nowrap`, so they
    take only what they hold.
    "Open" under the ID and "Awaiting approval" under the status badge go on a second line (both cells
    keep their `flex-wrap`): on one line, at 1440 px with the panel open, Title is 129 px and the tree
    scrolls; stacked, it's 197 to 222 px, by the length of the project's key, and it doesn't. Each badge and ID stays whole.
  - Count: the tree emits `shown` (rows drawn, its collapsed branches left out) and the page says it when
    it's fewer than the matches.
- **Visible text:** "Expand requirement", "Move"; the count: "11 requirements" when all show, "11
  requirements, 6 shown" when some are inside closed branches, "1 requirement" for one, and for a capped
  tree "2,000+ requirements, 6 shown". Filtered (a flat
  list, all shown): "3 requirements", as today.
- **States:** the count's announcement stays the number of matches alone ("11 requirements"), so opening a
  branch says nothing new.
- **Rules:** UI-TOK-10's exception "a selection toolbar's action may stay hidden until something is
  selected (DL-466)"; UI-SHL-11 "the tree's status badges stay whole".
- **Tests:** `RequirementsTree.spec.ts` › "no actions until a requirement is selected", "Expand is blocked
  with its reason for one with nothing under it", "focus isn't lost when the selection ends".
  `RequirementsView.spec.ts` › "the count says how many show", "just the count when all show".
  `e2e/requirements.spec.ts` › "the requirements page: the tree and its moves, in our colors" selects a row
  before it presses either button; at 1440 px with the panel open, the Title cell is wider than
  ID and Tasks (a long status, "Awaiting approval" or "Approved · modified", may be wider: badges stay whole, UI-SHL-11), the
  tree doesn't scroll sideways, and ID, Status, and Tasks are no wider than what they hold and its padding. Proves R0i.1, R0i.4, R0i.5.
- **Leaves alone:** moving, expanding, and their messages; the 500-row limit.

### T0i.2 (O) (WTL-160) A choice closes the popover
- **Files:** `components/FilterBar.vue`, `FilterBar.spec.ts`; `e2e/backlog.spec.ts`,
  `requirements.spec.ts`, `activity.spec.ts`, `saved-filters.spec.ts` (steps that tick two values),
  `workspace-admin.spec.ts` (~162 to 180: "stays open to choose from" becomes "closes on the choice,
  focus on the chip"); `frontend/e2e/screenshots` steps that do.
- **Change:** `onValue`, `onNone`, `onPerson`, and `setSort` close the popover, whether the value
  was ticked or unticked: not in the handler, but once the host has passed the changed values back
  (a one-shot watch on `values` and `sort`, `flush: 'post'`). Closed at once, `onHide` clears
  `added` before the URL has changed, and a new filter's chip is gone when focus looks for it. Focus
  goes to the filter's chip (`chipButtons[name]`); when unticking the last value takes the chip
  away, to Add filter, as `remove` does. Date filters stay open: they are two fields. A search in
  Find doesn't close it.
- **Keyboard:** Enter and Space on a focused box or radio are handled on `keydown`: a box they toggle,
  ticked or not; a radio they choose if it isn't chosen; then the popover closes (a native box ignores
  Enter, and Space on a chosen radio fires no `change`). The arrow keys on Sort's radios choose as they
  move: a `change` made while an arrow key is down applies and doesn't close. Esc closes as today.
  Sort's field and direction are two choices, so setting both takes two openings.
- **Announcement:** the count's, as today (UI-TBL-3). "Me unticked." and "None unticked." are still said
  once the popover has closed: `onHide` clears only Find's waiting message.
- **Rules:** UI-TBL-10 "each change applies at once, and from S5-C0i closes the popover (DL-489)".
- **Tests:** `FilterBar.spec.ts` › "choosing a value applies it, closes the popover, and focuses the
  chip", "unticking the last value focuses Add filter", "None closes it", "a person added closes
  it", "a date doesn't", "an arrow key on a sort doesn't, Enter does", "Space unticks a ticked box, then
  closes it", "the host answers a tick
  later: focus is still on the chip". The specs that ticked two values in one opening now open the
  chip again: a changed behavior, so those edits are expected. Replaced, since they assert that the
  popover stays open: `FilterBar.spec.ts` › "keeps a chip whose last value is unticked until its
  popover closes…", "keeps a person unticked in the popover listed…", "keeps a long list in its
  order…", "keeps the chip expanded and controlling the popover after a tick…"; and the Assignee
  steps of `e2e/backlog.spec.ts` (~171 to 213). "says the values None unticked, and None a value
  unticked…" stays, one tick to an opening. `e2e/backlog.spec.ts` › "a long Workstream filter: found
  by name…" follows. Proves R0i.2.
- **Leaves alone:** what is sent, the URL, and the order of values while it is open.

### T0i.3 (WTL-161) The menu's groups, and List settings
- **Files:** `components/FilterBar.vue`, `ListSettingsMenu.vue`; `views/task/TasksView.vue`;
  `app/theme/preset.ts`; specs.
- **Change:**
  - `addItems`: the filters get the heading "Filters" when another group follows; every group after the
    first starts with a separator. Headings are PrimeVue's group items (not focusable), drawn
    `text-sm font-semibold text-text`, their items indented as today's groups are. The color is the
    preset's `navigation.submenuLabel` (`text-muted` today, UI-TOK-12); no other menu has groups.
  - List settings (only the Tasks page has it; the Requirements page passes no `toggle`): the Tasks
    page's line becomes bar, count, page actions, then List settings at the far right. `FilterBar`
    gains `settingsTo?: string`, an element to teleport it to, as the board's `actionsTo`; without
    it (Members, Users) it stays at the bar's own right end.
- **Visible text:** "Filters", "Sort by", "Saved filters".
- **Rules:** UI-TBL-10.
- **Tests:** `FilterBar.spec.ts` › "the groups have headings and dividers", "one group has no heading".
  `e2e/backlog.spec.ts` › a step: List settings' right edge is within 1 px of the table's, before and
  after a task is selected. Proves R0i.3.
- **Leaves alone:** List settings' own menu and the menu's Tab and arrow behavior.

### T0i.4 (WTL-162) Back keeps the email and role
- **Files:** `views/roster/AddPersonDialog.vue`, `views/roster/RosterPage.vue`; specs:
  `AddPersonDialog.spec.ts`, `views/project/ProjectMembersView.spec.ts`; `e2e/project-members.spec.ts`.
- **Change:** on a project, **Add current <org> member** then **Back** opens the email step with the email
  and the role as they were when the user left it. `RosterPage`'s `dialogs` slot passes an `add` that
  opens the dialog keeping the two; its `header` slot's `add`, and its own Add member button, still open
  it empty, on Member. Everything else `open()` resets is reset either way: the other account fields, the
  confirmations, the project picks, and the errors.
- **Visible text:** unchanged.
- **States:** focus on the email, as Back's today. A role no longer offered since is Member (the dialog's
  watch on the roles, S5-C0h). After Cancel in either dialog, the page's Add member opens it empty.
- **Rules:** UI-FRM-13 "a multi-step flow keeps what the user typed"; UI-FRM-14.
- **Tests:** `ProjectMembersView.spec.ts` › "Back opens Add a person, on its email step, empty" becomes
  "…, with the email and role kept" (a changed behavior), and "Add member opens it empty after a Cancel"
  (new). `e2e/project-members.spec.ts`'s Back step types an email and picks a role first, and finds both.
  Proves R0i.6.
- **Leaves alone:** the picker dialog (`AddMemberDialog.vue`) and its own role, which starts at Member; the
  other two rosters, which have no second way to add.

## Docs

UI guide: UI-FRM-13 (Back from the picker keeps both). Guide page: Members and roles, if its Back
sentence needs it.

UI guide: UI-TBL-10 (its "From S5-C0i" becomes the rule; the groups; List settings' place), the
`RequirementsTree` line. Guide pages: Requirements, Backlog, and Filtering, where they say the menu stays
open or show the hint. Tech debt: TD-158, TD-159, TD-161 to Resolved.

## Done when

`grep -rn "Select a requirement to expand" frontend docs/user-guide` finds nothing.
