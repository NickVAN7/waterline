# S5-C0f — Tabs, spacing, and forms

Read `common.md` first.

- **Prerequisites:** S5-C0e (the tooltip the blocked Save uses)
- **Built by:** T0f.1, T0f.2 and T0f.6 (O), shared code later rows build on; the rest builder
- **Owner's look:** with C0g to C0i, after C0i: every page with tabs, the four forms, My work's rows
- **Leaves out:** the item panel's bottom tabs (C0j uses this row's look), the markdown editor's
  Write and Preview

## What exists

- Two strips of page tabs, drawn differently: `views/task/TasksView.vue` (`nav aria-label="Task
  views"`, `text-lg`, a 3 px bar on the current one) and `views/project/ProjectSettingsTabs.vue`
  (smaller, `px-1 pb-2`). Both are `RouterLink`s with `aria-current="page"`, which is right: they are
  pages, not `role="tab"`.
- "No changes to save" always beside a blocked Save, in four places: `ProjectSettingsView.vue`
  (`details-unchanged`, `restriction-unchanged`), `ProfileForm.vue` (`profile-unchanged`),
  `NameSlugSettings.vue` (`name-slug-unchanged`: the organization's and the workspace's settings).
- Pages are `flex flex-col gap-6`, and an empty `SuccessStatus`, always in the page so it can announce,
  doubles the gap: Staff, organization members and project members (`RosterPage.vue`), and Users.

## Requirements

- **R0f.1** One look for a page's tabs, on Tasks and Project settings, and for every later page.
- **R0f.2** "No changes to save" shows when the blocked Save is hovered or focused, and is always its
  description for screen readers, in all four places (DL-486).
- **R0f.3** The space above and below the search box on Staff, organization members, Users, and Project
  members is 24 px, and Organizations matches.
- **R0f.4** Organizations' Owners column is centered. Built in S4-C14a (`8e64c32`), after the owner's
  note: only checked, by T0f.3's test.
- **R0f.5** Account shows the email as a field like Name, which can't be edited.
- **R0f.6** The whole project row on My work opens the project; the star stays its own control, and the
  row is one link for a keyboard and a screen reader.
- **R0f.7** Project settings' Lead says how to have no lead, and PrimeVue's fields have the text size of
  ours (TD-171, TD-172).

## Tasks

### T0f.1 (O) (WTL-144) One page-tabs component
- **Files:** new `frontend/src/components/PageTabs.vue` and `tabLook.ts` beside it, with a spec;
  `views/task/TasksView.vue`; `views/project/ProjectSettingsTabs.vue`; the UI guide.
- **Interface:** `<PageTabs label="Task views" :tabs="[{ label, to, current }]" />`. `tabLook.ts` exports
  the class strings (`TAB_STRIP`, `TAB`, `TAB_CURRENT`, `TAB_OTHER`) and `TAB_TEXT` (`px-3 text-lg
  font-medium`), part of `TAB`, which C0j also uses.
- **Look:** Tasks' own, unchanged: strip `flex flex-wrap gap-x-4 border-b border-border-subtle` (it wraps,
  as Project settings' does at 320 px); link `-mb-px px-3 pb-3 text-lg font-medium no-underline`; the
  current one `border-b-3 border-accent text-text`; the others `text-text-muted hover:text-text`, with no
  transparent border (forced colors would draw it: TD-112). Each strip keeps its own `-mt-3`.
- **Visible text:** unchanged: "Backlog", "Board"; "General", "Members", "Activity", "Trash". The navs
  keep their names.
- **Rules:** UI-TOK-9 (`aria-current="page"` plus the bar). The UI guide gains **UI-SHL-16**: "A page's
  tabs are links in `PageTabs`: 20 px text, the current one with `aria-current="page"` and a 3 px accent
  bar. Tabs inside a page use the same look on PrimeVue's `Tabs`."
- **Tests:** `PageTabs.spec.ts`: "marks the current tab", "names its nav", axe. `TasksView.spec.ts` and
  `ProjectSettingsTabs`' existing cases pass unedited. `e2e/shell.spec.ts` › "Project settings' tabs
  stay inside the page at 320 CSS px, text spaced out" passes unedited. Proves R0f.1.

### T0f.2 (O) (WTL-145) The Save's reason on hover and focus
- **Files:** `components/Button.vue`; `views/project/ProjectSettingsView.vue`;
  `views/user/ProfileForm.vue`; `components/NameSlugSettings.vue` (the organization's and the
  workspace's settings); their specs.
- **Change:** `Button` gains an optional `reason: string`. With `blocked` and `reason` it puts the text
  in a `<span hidden>` inside the button (`hidden` keeps it out of the button's name, and
  `aria-describedby` still reads it; outside, `Button` would have two roots), points its own
  `aria-describedby` at it, and shows the same text with `v-tip` (C0e). The four places drop their
  visible `<span>` and their own `:aria-describedby` (it would win over `Button`'s), and pass
  `:reason="unchanged ? 'No changes to save' : undefined"`.
- **Visible text:** "No changes to save", in the tooltip only.
- **Look:** the tooltip's (C0e). Nothing else beside the button.
- **States:** changed form: no tooltip, no description. Pending: as today. Touch: a tap on the blocked
  button shows the tooltip (C0e).
- **Accessibility:** unlike an icon button's tooltip, this text isn't the name, so it stays the
  description. Hover alone would hide it from a keyboard (WCAG 2.1.1).
- **Rules:** UI-TOK-10 "From S5-C0f a settings form's unchanged Save shows its reason on hover and
  keyboard focus only, still its description (DL-486)."
- **Tests:** `Button.spec.ts` › "a blocked button's reason is its description, and shows on focus".
  In each of the three views' specs: the reason isn't visible at rest, is the Save's accessible
  description, and goes after an edit. `e2e/shell.spec.ts` › "account settings save the profile, and
  change password is its own page" gains the step: focus Save, the tooltip shows. Replaced, not
  kept: the assertions that the text is visible at rest (`e2e/shell.spec.ts` ~395,
  `AccountView.spec.ts` ~150 to 173, `WorkspaceSettingsView.spec.ts` ~64,
  `ProjectSettingsView.spec.ts` ~197 to 239), and the lookups of Save by its exact `text()` in those
  specs, which now match its start. Proves R0f.2.
- **Leaves alone:** every other blocked action's visible reason (`aria-describedby` with text beside it).

### T0f.3 (WTL-146) The space on the people pages
- **Files:** `views/roster/RosterPage.vue`, `views/workspace/UsersView.vue`,
  `views/workspace/OrgsView.vue`; `e2e/workspace-admin.spec.ts`; `OrgsView.spec.ts`.
- **Change:** each page's `<SuccessStatus>` gets the class `TasksView.vue` already uses for this,
  `not-empty:-mb-3 empty:-mb-6`, which takes back the gap of the empty status. Organizations has the
  same doubled gap, over its table, so it gets the class too: the four pages match.
- **Look:** 24 px (`gap-6`) between the header and the search bar, and between the bar and the table; on
  Project members, 24 px between the tabs and the bar.
- **Tests:** `e2e/workspace-admin.spec.ts` › "the people pages keep one spacing": on Staff, Users, and a
  project's Members, the bar's top is 24 px (to within 1 px, by `boundingBox()`) below what is above it,
  and the table's top 24 px below the bar; on Organizations the table's top is 24 px below the header.
  `OrgsView.spec.ts` › "the Owners column is centered". Proves R0f.3, R0f.4.
- **Leaves alone:** `SuccessStatus` itself, and that it stays in the page while empty (a live region that
  appears with its words isn't read).

### T0f.4 (WTL-147) Account's email as a field
- **Files:** `components/TextField.vue`, `views/user/ProfileForm.vue`, their specs.
- **Change:** `TextField` gains `readonly?: boolean`, passed to the input, with the disabled tokens'
  background and text (`bg-disabled-bg text-disabled-text border-disabled-border`). `ProfileForm`'s
  email `dl` becomes `<TextField id="profile-email" label="Email" readonly :model-value="me.email" />`,
  first in the form, above Name.
- **Visible text:** label "Email"; help "To change your email, ask an administrator."
- **Accessibility:** `readonly`, not `disabled`: it takes focus, so it can be read and copied. It isn't
  sent on save and never makes the form "changed".
- **Rules:** UI-FRM-1 (visible label), UI-TOK-3 (the disabled pair is already checked).
- **Tests:** `AccountView.spec.ts` › "the email is a read-only field with who to ask", "saving sends no
  email". Proves R0f.5.

### T0f.5 (WTL-148) My work's project rows
- **Files:** `views/my_work/MyProjectRows.vue`, `MyWorkView.spec.ts`; `e2e/shell.spec.ts`.
- **Change:** the row's one `RouterLink` (the project's name) covers the row: the `li` is
  `relative`, the link gets `after:absolute after:inset-0`, and the star is `relative
  z-(--z-header)` above it, the `li` also `isolate`, which keeps that order inside the row (UI-STY-1:
  z-indexes come from tokens). The key, the organization, the
  role, and the status stay plain text.
- **Look:** as today, `hover:bg-hover` on the row; the focus ring stays on the name.
- **Accessibility:** one link per row, named with the project's name; the star's button first, as today.
- **Tests:** `MyWorkView.spec.ts` › "each row is one link and one star". `e2e/shell.spec.ts` › "My
  work lists the projects the user can open, in the shell" gains: click the row (`li`) at its status
  badge's position (the link covers the badge, so a click on the badge itself times out), the
  project opens; Back; click the star, the page stays. Proves R0f.6.
- **Leaves alone:** the order, the star's behavior, `SummaryTiles`.

### T0f.6 (O) (WTL-149) The Lead field's help, and PrimeVue fields' text size (TD-171, TD-172)
- **Files:** `views/project/ProjectSettingsView.vue`, `app/theme/preset.ts`, their specs.
- **Change:** the help for an active lead adds "Empty for no lead."; while a name is typed over the lead,
  the help stays the saved lead's, and "This project has no lead." shows only for an emptied field or a
  project with none. `preset.ts` maps `formField.fontSize` to `--text-base`, so the person picker, date,
  and number fields match ours at 16 px; look at each place that has one, the filter bar included.
- **Visible text:** "Who to ask about the project. It gives no extra permissions. Empty for no lead."
  (owner, Dec 25, 2026)
- **Tests:** `ProjectSettingsView.spec.ts` › "the lead's help says how to have none, and doesn't say
  there's none while a name is typed". `e2e/person-picker.spec.ts`: the Lead field's computed font size is
  the Name field's. Proves R0f.7.

## Settled details (when the row started, Dec 31, 2026)

- **T0f.2:** `e2e/person-picker.spec.ts` (~31) also asserts "No changes to save" is visible at rest: replaced
  like the others.
- **T0f.4:** the "* Required field" line stays first; the email field comes next, directly above Name. The
  input's border, background, and text classes for `readonly` replace the usual ones, they aren't added to
  them. Its value is `store.me?.user.email ?? ''`. No `autocomplete`.
- **T0f.4, the look** (owner, Dec 31, 2026; replaces the task's Change and Rules on color): a read-only field is
  `border border-border bg-disabled-bg text-text-muted`. The disabled text and border fall short on a field that
  takes focus and is read (4.09:1 and 1.64:1 in light, UI-TOK-3). `check_contrast.py` has the two new pairs
  (the orchestrator's).
- **T0f.4, tests:** also replaced: `AccountView.spec.ts` ~70, which finds the email in the page's text.
- **T0f.5, tests:** the star is clicked twice, so casey's favorites in the shared demo data end as they were.
- **T0f.6:** also changes `components/PersonPicker.vue`, which alone knows whether text is typed: it exposes its
  `hasText()`. While that's true and no one is chosen, the help is the one the saved lead has (deactivated,
  active, or none); a project with no saved lead still says "This project has no lead." while a name is typed.

## Touches (consumers)

`Button` and `TextField` are used across the app: with no `reason` and no `readonly` they render exactly
as before.

## Docs

UI guide: UI-SHL-16 (new), UI-TOK-10 (its "From S5-C0f" becomes the rule). Behavior reference: the
settings forms' line. Screenshots: Account settings, My work, Members, if a guide page shows them.

## Done when

The Owner's look items above hold; `grep -rn "unchanged\"" frontend/src/views` finds no visible reason.
