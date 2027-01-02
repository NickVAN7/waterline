# Review record: S5-C0g (Shell and navigation)

- **Checkpoint:** Slice 5, row C0g (T0g.1 to T0g.3 by the builder; T0g.4 by the orchestrator)
- **Base commit:** `f9934ae`

## Questions and answers

The stop rule doesn't apply: the last builder row (S5-C0f) needed no `fix` commit. The owner approved the row, the
builder, and T0g.4 (S5-C0f's U5) on Dec 31, 2026.

| Who | Question | Answer | Source |
|---|---|---|---|
| Orchestrator, reading the row | The names move to `pl-3`; what of the popover's other text? | It moves too, so all of it lines up | `ProjectSelector.vue`'s comment, "lined up with the rows", and `e2e/projects.spec.ts`, which checks it for New project; the headings, judgment |
| Builder, readiness run 1 (2 questions) | Is `pl-8` on the links or on their `ul`? | On each link | the row, T0g.1: "the three administration links … indented `pl-8`" |
| | Does the open filter field's label move to `pl-3` too? | No, it stays at its field's edge | `FormField.vue`: every label starts at its field's edge |
| Builder, readiness run 1 (note) | The current project's key turns bold with its name | Yes | the row: "A current row takes the sidebar's classes (above)", `font-semibold` among them |
| `row-test-writer` (a reading to check) | With no favorites, is it today's flat list, with no heading? | Yes | UI-SHL-6: "one flat list with no favorites" |

Readiness run 2: `READY`.

## Row tests

By `row-test-writer`, before the code, for all four tasks. Component specs are under `frontend/src/`, end-to-end
ones under `frontend/e2e/`.

| # | File › name | Layer | Proves | Fails before the row with |
|---|---|---|---|---|
| 1 | `app/shell/LinkPopover.spec.ts` › the current one has the bar | Vitest | R0g.2 | none of the bar's classes |
| 2 | `app/shell/OrgMenu.spec.ts` › the current organization's pages are listed under it, and no other's | Vitest | R0g.2 | no links in the current row; 4 links after the filter, where 1 is wanted |
| 3 | `app/shell/ProjectSelector.spec.ts` › Favorites has its star and a divider after it | Vitest | R0g.3 | no svg, no divider, neither heading's classes |
| 4 | `shell.spec.ts` › the org menu and project selector work from the keyboard (changed) | Playwright | R0g.1 | 0 px for the ring left, top, and right, where 4 is needed |
| 5 | `ProjectSelector.spec.ts` › no divider without favorites | Vitest | R0g.3 | passes already (regression) |
| 6 | `OrgMenu.spec.ts` › none without the right to manage members (renamed, and no empty list) | Vitest | R0g.2, denied | passes already (regression) |
| 7 | `views/user/AccountView.spec.ts` › no project stays selected | Vitest | R0g.4 | `nav.project` is still ERP |
| 8 | `views/user/AccountPasswordView.spec.ts` › no project stays selected | Vitest | R0g.4 | same |
| 9 | `shell.spec.ts` › account settings save the profile, and change password is its own page (changed) | Playwright | R0g.4 | "Project: Customer Portal" |
| 10 | `views/docs/DocsNav.spec.ts` › every group starts open | Vitest | R0g.5 | only the page's group is open |
| 11 | › a closed group opens again on another page | Vitest | R0g.5 | same |
| 12 | `shell.spec.ts` › the user menu opens Documentation… (changed) | Playwright | R0g.5 | the link isn't shown |
| 13 | `person-picker.spec.ts` › the Lead field's text is the size of the Name field's, and its box as high (changed) | Playwright | R0g.6 | padding 10 px, option text 14 px |

Replaced in `DocsNav.spec.ts`, as the row names: "opens the current page's group only", "moving to another page opens
that page's group only…", "a closed group opens on click".

| File (under `frontend/`) | New / changed | git hash-object |
|---|---|---|
| `src/app/shell/LinkPopover.spec.ts` | changed | `5c486fd96151ff7cca33b202557d17fb7debf03b` |
| `src/app/shell/OrgMenu.spec.ts` | changed | `32ab8ed88cedd2f91255eda0765f7f634f5398cb` |
| `src/app/shell/ProjectSelector.spec.ts` | changed | `e619d22b60171cbcd6e6f9c641e501337467c353` |
| `src/views/docs/DocsNav.spec.ts` | changed | `eb33f069f4fb82237eee1f681f6b8212d2d3229c` |
| `src/views/user/AccountView.spec.ts` | changed | `0996008092b7866fec5d91647eee7338fbe6dc3a` |
| `src/views/user/AccountPasswordView.spec.ts` | changed | `668f226c430ffe5ed086fce14437c1050fe53d1e` |
| `e2e/shell.spec.ts` | changed | `d50dc20889d2923162e4af382c385d1b69496db4` |
| `e2e/person-picker.spec.ts` | changed | `fb0ebdc895be99b62231d8a61ef36088c1c02f40` |

The review fixes then changed three test files (written by the session, "Reviews" below); their hashes now:
`e2e/shell.spec.ts` `1738fffbab94f69c05d019bf12cf9cfb3b05d14c`, `e2e/org-admin.spec.ts`
`c0306fc70ccfd75f66434b43bb952dd37c07cde0`, and `src/app/shell/OrgMenu.spec.ts` (a comment)
`8a2d4df953f7e8fa16090bb9b22e359e2bef41c0`.

## Consumers (A2)

| Changed | Callers | Covered by |
|---|---|---|
| `LinkPopover`: the rows' look, `under-current`, a group's `icon` | `OrgMenu`, `ProjectSelector` | `LinkPopover.spec.ts`, `OrgMenu.spec.ts`, `ProjectSelector.spec.ts`; `e2e/shell.spec.ts`, `projects.spec.ts`, `org-admin.spec.ts` |
| `clearProject` (unchanged), two more callers | `AccountView`, `AccountPasswordView`, beside `MyWorkView` | the two views' specs; `e2e/shell.spec.ts` |
| `DocsNav` | the sidebar, on a docs route | `DocsNav.spec.ts`; `e2e/shell.spec.ts` |
| `preset.ts`: `formField.paddingX` | every PrimeVue field: `PersonPicker` (14 files use it), `DateField`, `NumberField`, `RequirementPicker` | `e2e/person-picker.spec.ts`; looked at (Decisions) |
| `preset.ts`: `list.option.fontSize` | `PersonPicker`'s list, the app's only PrimeVue list of options | `e2e/person-picker.spec.ts` |

## Gates

- `wl audit` at the start: green.
- `wl check --closing S5-C0g`'s steps, run as their independent parts to save time, all green: the debt check, the
  frontend (2,554 passed), the CLI (677 passed), the static checks, and the backend (10,078 passed, alone).
  Mutation testing skipped, its inputs unchanged.
- `wl e2e`: green (210 passed, both themes).
- After the review fixes, the same way: the frontend (2,554 passed), the CLI (677 passed), and the static checks
  green. The backend is untouched since its run.
- Last `wl e2e`, on the final code: green (210 passed, both themes).

## Reviews

One snapshot, both reviewers in parallel. No `security-reviewer`: the diff touches nothing on its list. No second
pass: neither found a blocker or a major.
**Totals:** 4 findings: 3 fixed, 1 logged (TD-177).

### Pass 1, `checkpoint-reviewer`: ready after fixes

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| C1 | minor | docs | The behavior reference says only My work leaves the project you were in; Account's pages do now too | Fixed |

### Pass 1, `ui-reviewer`: pass with findings

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U1 | minor | UI-TOK-5, R0g.1 | In a list that scrolls, a row reached by Tab past the fold sits flush with the edge, and its ring is cut off there | Fixed: `scroll-p-1` on both scrolling boxes, with an end-to-end check |
| U2 | note | UI-TOK-9 | Older than the row: the menus' other links can be `aria-current="page"` with no visible mark, and "All projects" can take the focus | Logged, TD-177 |
| U3 | note | none | Two test comments describe the old layout | Fixed, both |

Of its coverage gaps, the ring in a scrolled list and an axe run with the administration links open have checks now.
The project menu's axe run with a project selected, and a popover row's bar in forced colors, have none: the bar is the
same classes as the sidebar's, which that check covers. Its list for the manual pass is for S5-C16's.

**Fail-first proof:**

| Test | Without the fix | With it |
|---|---|---|
| `e2e/shell.spec.ts` › the project selector past eight projects… (ten rows by Tab) | `"bottom":0`, `Expected: > 3.5` | passed |

**Siblings:** the popover's two scrolling boxes, both fixed; `LinkPopover` draws every such list (`grep`).

### Sabotage checks (`checkpoint-reviewer`)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| No administration links without `org_member.manage` | `v-if="manages"` made true | "none without the right to manage members" |
| The links show under the current organization only | The slot drawn in every row | "the current organization's pages are listed under it, and no other's" |
| Change password clears the project | `clearProject()` removed | "no project stays selected" |
| A closed Documentation group opens again on another page | The page taken out of the `key` | "a closed group opens again on another page" |

## Cost

`uv run wl tokens 2027-01-01T01:20`, before the commit (input / cache creation / cache read / output):
main 80 / 281,062 / 9,342,211 / 34,524;
builder 74 / 216,545 / 1,309,647 / 22,141;
checkpoint-reviewer 20 / 118,216 / 705,012 / 14,526;
row-test-writer 24 / 145,950 / 1,087,579 / 22,988;
ui-reviewer 12 / 208,129 / 615,782 / 14,870;
total 210 / 969,902 / 13,060,231 / 109,049.

## Decisions

- **The star and "Favorites" are `gap-2` apart** (the builder's choice; the row gives no value). Source: the Filter
  button in the same popover, an icon and text at `gap-2`.
- **The reader's guide is unchanged:** no page says a group opens when it's selected, or where the administration
  links sit. Source: the row's Docs; DL-335.
- **Found, not this row's:** a long project menu's top edge is off a phone's screen. Measured the same without the
  row's padding. Logged, TD-176.
- **Looked at with the new padding and option size** (T0g.4), on the dev stack: Project settings with Lead's list
  open, the filter bar's person popup, a task's Edit on its page, in the side pane, and at 320 px, and the phase
  dialog. Text starts where our fields' does, every field is still 36 px high, and nothing is clipped.

## Open for the owner

None. For the owner's look: the three administration links scroll with a long list of organizations now, where they were
always in view; and Documentation's sidebar is longer, so the page being read can be below its fold.
