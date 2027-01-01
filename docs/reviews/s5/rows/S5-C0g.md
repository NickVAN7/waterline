# S5-C0g — Shell and navigation

Read `common.md` first.

- **Prerequisites:** S5-C0f
- **Built by:** T0g.4 (O), the theme every PrimeVue field uses; the rest builder
- **Owner's look:** with C0f, after C0i: the organization menu, the project menu, Documentation's sidebar
- **Leaves out:** what the menus list, their search fields, and the header's other menus

## What exists

- `app/shell/LinkPopover.vue` draws both menus: groups of `LinkRow`s in a `max-h-80 overflow-y-auto p-0`
  box, which clips a row's rounded highlight and its focus ring. The current row is only
  `font-semibold` with `aria-current="true"`.
- `app/shell/OrgMenu.vue`: links to each organization's projects, then a footer list
  (`aria-label="<org> administration"`) with Overview, Members, and Settings for those with
  `org_member.manage`.
- `app/shell/ProjectSelector.vue`: groups "Favorites" and "All projects in <org>", with small muted
  headings and nothing between them.
- `clearProject()` (`stores/currentOrg`) is called only by `MyWorkView.vue`.
- `views/docs/DocsNav.vue`: each group a `<details :open="…page in group">`.
- The sidebar's own mark for the current page (`app/shell/SidebarLink.vue`): `ml-px border-l-3
  border-accent bg-selected pl-2 font-semibold`, others `pl-3 hover:bg-hover`.

## Requirements

- **R0g.1** Each option's highlight and focus ring show whole.
- **R0g.2** The selected organization is marked as the sidebar marks a page, and Overview, Members, and
  Settings sit visibly under it.
- **R0g.3** The project menu sets Favorites apart from all projects: a heading, a divider, and the star.
- **R0g.4** Account's pages de-select the project, as My work does.
- **R0g.5** Documentation's sidebar groups start open, and still collapse (DL-489).
- **R0g.6** PrimeVue's fields start their text where ours do, and their options have the text size of ours
  (S5-C0f's U5; added by the owner, Dec 31, 2026).

## Tasks

### T0g.1 (WTL-150) The two menus
- **Files:** `app/shell/LinkPopover.vue` (its rows are its own small `LinkRow`), `OrgMenu.vue`,
  `ProjectSelector.vue`, their specs; `e2e/shell.spec.ts`.
- **Change:**
  - The scrolling box gets `p-1` (room for the ring), with `-mx-1` so rows don't move.
  - A current row takes the sidebar's classes (above) in place of `font-semibold` alone; the others get
    `pl-3`, so names line up.
  - `OrgMenu`: the three administration links leave the footer and follow the current organization's
    row, indented `pl-8`, in a nested `ul` with today's `aria-label`. `LinkPopover` gains a slot,
    `under-current` (`{ close }`), drawn inside the current row's `li`; its `footer` slot stays, for
    `ProjectSelector`'s "All projects" and "New project". An
    organization that isn't current shows no links.
  - A search that hides the current organization hides its links too.
  - `ProjectSelector`: a group may have an `icon`. A group's heading is `text-sm font-semibold
    text-text`; "Favorites" has the filled `star` icon before it (`aria-hidden`), and the second
    group a `border-t border-border-subtle` with `mt-2 pt-2`. With no favorites there is one group
    and no divider.
  - Settled details: all the popover's text starts where the names do (`pl-3`): its heading, the group
    headings, the Filter button, "Showing…", the empty text, and `ProjectSelector`'s footer rows, whose
    comment says they line up with the rows. The open filter field and its label stay as they are: a
    label starts at its field's edge, as `FormField`'s do. The `pl-8` is on each administration link (with
    `pr-2`), not on the `ul`, so its highlight is as wide as the other rows'. The current project's key turns
    bold with its name, since the sidebar's classes are on the row.
- **Visible text:** unchanged: "Favorites", "All projects in <org>", "Overview", "Members", "Settings".
- **States:** loading, empty, and the search's no-match text as today.
- **Rules:** UI-TOK-9 "For a navigation item, `aria-current="page"` plus the same bar" (here the row
  keeps `aria-current="true"`: it is the current organization, not the current page). UI-SHL-4,
  UI-SHL-6 (links in a disclosure popover, not a menu role).
- **Tests:** `LinkPopover.spec.ts` › "the current one has the bar". `OrgMenu.spec.ts` › "the current
  organization's pages are listed under it, and no other's", "none without the right to manage
  members". `ProjectSelector.spec.ts` › "Favorites has its star and a divider after it", "no divider
  without favorites". `e2e/shell.spec.ts` › "the org menu and project selector work from the keyboard"
  gains: a focused row's outline lies inside the popover (its `boundingBox()` within the scroll box's).
  Proves R0g.1, R0g.2, R0g.3.
- **Leaves alone:** the Tab order (search, rows), but the administration links now come right after their
  organization.

### T0g.2 (WTL-151) Account de-selects the project
- **Files:** `views/user/AccountView.vue`, `AccountPasswordView.vue`, their specs; `e2e/shell.spec.ts`.
- **Change:** each calls `useCurrentOrgStore().clearProject()` in setup, as `MyWorkView.vue` does.
- **Tests:** each view's spec › "no project stays selected". `e2e/shell.spec.ts` › "account settings save
  the profile…" gains: from a project, open Account settings; the selector reads "Choose a project" and
  the sidebar lists no project pages. Proves R0g.4.
- **Leaves alone:** the forced change-password page and the no-access page, which have no selector.

### T0g.3 (WTL-152) Documentation's groups
- **Files:** `views/docs/DocsNav.vue`, its spec; `e2e/shell.spec.ts`.
- **Change:** every `<details>` renders `open`. A group the reader closed stays closed until the page
  changes, and then opens again, as today's reset does (`:key="group:slug"`).
- **Tests:** `DocsNav.spec.ts` › "every group starts open", "a closed group opens again on another
  page". `e2e/shell.spec.ts` › "the user menu opens Documentation…" loses any step that opens a
  group first. Replaced: `DocsNav.spec.ts`'s "opens the current page's group only", "moving to
  another page opens that page's group only…", and "a closed group opens on click";
  `e2e/shell.spec.ts` ~260 to 266. Proves R0g.5.

### T0g.4 (O) (WTL-153) PrimeVue's fields: side padding and option text
- **Files:** `app/theme/preset.ts`; `e2e/person-picker.spec.ts`.
- **Change:** `semantic.formField.paddingX` is `calc(3 * var(--spacing))`, our fields' `px-3` (Aura's is
  10 px); `semantic.list.option.fontSize` is `var(--text-base)` (Aura's is 14 px).
- **Visible text, States, API:** unchanged.
- **Tests:** `e2e/person-picker.spec.ts` › "the Lead field's text is the size of the Name field's, and its
  box as high" gains: both have the same `padding-left`, and an option of Lead's open list has `font-size`
  16px. Proves R0g.6.
- **Leaves alone:** the calendar's and the menus' text, and the options' own padding.

## Docs

UI guide: UI-SHL-4 (the current organization's mark and pages), UI-SHL-5 (groups start open; its
"From S5-C0g" becomes the rule), UI-SHL-6 (the groups; Account clears the selection too). Guide pages:
any that says a group opens when you select it.

## Done when

The Owner's look items hold in both themes, at 1440 px and 390 px.
