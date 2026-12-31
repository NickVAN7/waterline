# Review record: S5-C0f (Tabs, spacing, and forms)

- **Checkpoint:** Slice 5, row C0f (T0f.1, T0f.2, T0f.6 by the orchestrator; T0f.3 to T0f.5 by the builder)
- **Base commit:** `b4f1e47`

## Questions and answers

The stop rule (S4-C19 and S4-C20 each needed a fix commit): asked with S5-C0e's report; the owner started the row,
the builder included (Dec 31, 2026).

| Who | Question | Answer | Source |
|---|---|---|---|
| Orchestrator, reading the row | `e2e/person-picker.spec.ts` also asserts the visible reason, and isn't listed | Replaced like the others | the row, T0f.2: "Replaced, not kept: the assertions that the text is visible at rest" |
| Orchestrator | Is the email above or below the "* Required field" line? | Below it, directly above Name | judgment; the row: "first in the form, above Name" |
| Orchestrator | How does the page know a name is typed over the lead? | `PersonPicker` exposes its `hasText()` | judgment |
| Builder, readiness run 1 (1 question) | The read-only email's text is 4.09:1 in light, under the 4.5:1 for text | Grey fill, muted text, the normal border | **the owner**, Dec 31, 2026 (recommended; no written source) |
| Builder, readiness run 1 (notes) | `AccountView.spec.ts` ~70 will fail; the star's click changes shared demo data | Replaced; clicked twice | the row's tests; `e2e/` runs both themes on one stack |
| Orchestrator | T0f.4 is built before T0f.3 | `TextField.spec.ts` doesn't type-check without `readonly`, so `wl fast` is red until then | judgment |

Readiness run 2: `READY`.

## Row tests

By `row-test-writer`, before the code, for all six tasks. It asked nothing. Component specs are under
`frontend/src/`, end-to-end ones under `frontend/e2e/`.

| # | File › name | Layer | Proves | Fails before the row with |
|---|---|---|---|---|
| 1 | `components/PageTabs.spec.ts` › marks the current tab | Vitest | R0f.1 | no `./PageTabs.vue` |
| 2 | › names its nav | Vitest | R0f.1 | same |
| 3 | › draws the current tab with an accent bar, the others with no border at all | Vitest | T0f.1 Look, TD-112 | same |
| 4 | `views/task/TasksView.spec.ts` › has its views on a strip that wraps | Vitest | R0f.1 | no `flex-wrap` |
| 5 | `views/project/ProjectSettingsView.spec.ts` › draws its tabs as Tasks' views are, the strip pulled up to the header | Vitest | R0f.1 | `px-1 pb-2`, no `text-lg` |
| 6 | `components/Button.spec.ts` › a blocked button's reason is its description, and shows on focus | Vitest | R0f.2 | no `aria-describedby` |
| 7 | › a reason says nothing once the button is not blocked, a tooltip that shows going too | Vitest | T0f.2 States | no tooltip |
| 8 | › two blocked buttons each point at their own reason | Vitest | T0f.2 | descriptions undefined |
| 9 | `views/user/AccountView.spec.ts` › blocks Save until a field changes (changed) | Vitest | R0f.2 | reason not hidden |
| 10 | `views/workspace/WorkspaceSettingsView.spec.ts` › blocks Save until a field changes (changed) | Vitest | R0f.2 | reason not hidden |
| 11 | `ProjectSettingsView.spec.ts` › blocks Save until a field changes; blocks Save restriction until the restriction changes (both changed) | Vitest | R0f.2 | reason not hidden |
| 12 | `shell.spec.ts` › account settings save the profile, and change password is its own page (changed) | Playwright | R0f.2, R0f.5 | no Email textbox |
| 13 | `person-picker.spec.ts` › text that names no one never replaces the project's lead (changed) | Playwright | R0f.2 | reason visible |
| 14 | `workspace-admin.spec.ts` › the people pages keep one spacing | Playwright | R0f.3 | 48 px where 24 is wanted, on all five pages |
| 15 | `views/workspace/OrgsView.spec.ts` › the Owners column is centered | Vitest | R0f.4 | passes already (built in S4-C14a) |
| 16 | `components/TextField.spec.ts` › read-only, takes focus and is grey with muted text | Vitest | T0f.4 | no `readonly` |
| 17 | `AccountView.spec.ts` › the email is a read-only field with who to ask | Vitest | R0f.5 | no `#profile-email` |
| 18 | › saving sends no email | Vitest | R0f.5 | same |
| 19 | › shows the profile, filled in, … (changed) | Vitest | R0f.5 | same |
| 20 | `views/my_work/MyWorkView.spec.ts` › each row is one link and one star | Vitest | R0f.6 | row not `relative isolate` |
| 21 | `shell.spec.ts` › My work lists the projects the user can open, in the shell (changed) | Playwright | R0f.6 | the URL stays `/` |
| 22 | `ProjectSettingsView.spec.ts` › the lead's help says how to have none, and doesn't say there's none while a name is typed | Vitest | R0f.7 | no "Empty for no lead." |
| 23 | › stays a deactivated lead's while a name is typed | Vitest | T0f.6, settled | says there is no lead |
| 24 | › says there is none while a name is typed on a project with no lead | Vitest | T0f.6, settled | no "Empty for no lead." |
| 25 | `person-picker.spec.ts` › the Lead field's text is the size of the Name field's | Playwright | R0f.7 | Lead isn't 16 px |

| File (under `frontend/`) | New / changed | git hash-object |
|---|---|---|
| `src/components/PageTabs.spec.ts` | new | `7fdf253d464ea43fbd37f065318b6626fe93a7a8` |
| `src/components/Button.spec.ts` | changed | `892e99d996b83c73152440e39a70a88eb6079344` |
| `src/components/TextField.spec.ts` | changed | `3003073ad6b465ae22d0b68ad91c3573f52e1bbb` |
| `src/views/user/AccountView.spec.ts` | changed | `3cac45b4d3e7700d425230ce78fdc765379827e0` |
| `src/views/workspace/WorkspaceSettingsView.spec.ts` | changed | `db0e111289186aa2764c76e215671545cc32c2d1` |
| `src/views/workspace/OrgsView.spec.ts` | changed | `e47c880285fbb9d74b65a9676dbfae65dbe05201` |
| `src/views/project/ProjectSettingsView.spec.ts` | changed | `3e91afde47f3e3d38282b994c153d87e90a1755e` |
| `src/views/my_work/MyWorkView.spec.ts` | changed | `f9f0bfa3cdddec033ef9198280c66880e7019836` |
| `src/views/task/TasksView.spec.ts` | changed | `4898585ba2a146a73fce369cf8470e3a9e9d9a25` |
| `e2e/shell.spec.ts` | changed | `a895dae044f64b21657e24971222807bf6c3e08c` |
| `e2e/person-picker.spec.ts` | changed | `0d2eb10482ddfc966632b99342b22bdb8d158c59` |
| `e2e/workspace-admin.spec.ts` | changed | `baab972ecc2b924e250c83a018fa33d94dfd2e9d` |

The review fixes then changed two test files (written by the session, "Reviews" below); their hashes now:
`src/app/tip.spec.ts` `5dca0e83c3140c51b561541bccc994158b525792`, and `e2e/person-picker.spec.ts`
`67340e168f137b1afeb60350bb5f3a9d3a14c907`.

## Consumers (A2)

| Changed | Callers | Covered by |
|---|---|---|
| `PageTabs`, `tabLook.ts` (new) | `TasksView`; `ProjectSettingsTabs` (General, Members, Activity, Trash) | `PageTabs.spec.ts`, `TasksView.spec.ts`, `ProjectSettingsView.spec.ts`, the four pages' specs, `e2e/shell.spec.ts` at 320 px |
| `Button`: `reason` (new, optional) | `ProjectSettingsView` (two), `ProfileForm`, `NameSlugSettings` (organization and workspace settings) | `Button.spec.ts` and their specs |
| `Button`, without `reason` | 64 files use it; the 20 that set their own `aria-describedby` still win over `Button`'s | `Button.spec.ts`' earlier cases and the callers' specs, unedited |
| `TextField`: `readonly` (new, optional) | `ProfileForm` | `TextField.spec.ts`, `AccountView.spec.ts` |
| `TextField`, without `readonly` | 19 files; the same classes as before | `TextField.spec.ts` (the usual classes without `readonly`) and the callers' specs, unedited |
| `PersonPicker`: exposes `hasText` | `ProjectSettingsView` alone reads it | `ProjectSettingsView.spec.ts` |
| `RosterPage`, `UsersView`, `OrgsView` (spacing) | Staff, organization members, and project members use `RosterPage` | `e2e/workspace-admin.spec.ts`, all five pages |
| `tip.ts`: `hover` does nothing without a text (review fix) | every `v-tip`: `Button`, `MoreActionsMenu`, `ItemPanel`, `ItemActionsMenu` | `tip.spec.ts`, `Button.spec.ts`, the end-to-end tooltip tests |
| `preset.ts`: `formField`'s text size and padding | every PrimeVue field: `PersonPicker` (13 callers), `RequirementPicker`, `DateField`, `NumberField` | `e2e/person-picker.spec.ts`; looked at (Decisions) |

## Gates

- `wl audit` at the start: green.
- `wl check --closing S5-C0f`'s steps, run as their independent parts to save time, all green: the debt check, the
  frontend (2,548 passed), the CLI (677 passed), the static checks, and the backend (10,078 passed, alone).
  Mutation testing skipped, its inputs unchanged.
- `wl e2e`: green (210 passed, both themes).
- After the review fixes, the same way: the frontend (2,549 passed), the CLI (677 passed), and the static checks
  green, and the contrast check (154, 0 failed). The backend is untouched since its run.
- Last `wl e2e`, on the final code: green (210 passed, both themes).

## Reviews

One snapshot, both reviewers in parallel. No `security-reviewer`: the diff touches nothing on its list. No second
pass: neither found a blocker or a major.
**Totals:** 7 findings: 5 fixed, 1 logged (TD-175), 1 for the owner (U5).

### Pass 1, `checkpoint-reviewer`: ready after fixes

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| C1 | minor | correctness | `Button.vue`: `v-tip` is now on every `Button`, and the pointer resting on one without a reason hid the tooltip of the button that has keyboard focus, showing nothing in its place (reproduced in a probe test; WCAG 1.4.13) | Fixed in `tip.ts`: `hover` does nothing for a button without a text |
| C2 | minor | tests | Nothing failed with `preset.ts`' `paddingY` removed: the Lead field 38 px beside Name's 36 | Fixed: the end-to-end test compares the two heights |

Its question, whether the tooltip should show right after a save by keyboard, is under "Open for the owner".

### Pass 1, `ui-reviewer`: pass with findings

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U1 | minor | UI-FRM-17 | The same as C1 | Fixed with C1 |
| U2 | minor | UI-SHL-16 | The new rule said tabs inside a page use the same look, which the markdown editor's never will and an item's do only from S5-C0j | Fixed: the rule says so |
| U3 | minor | UI-TOK-3 | The guide said 150 contrast checks twice; there are 154. UI-FRM-17 could name the blocked Save | Fixed, both |
| U4 | note | UI-TOK-10 | Enter in a field of an unchanged form shows Save's tooltip, though the rule said hover and focus only (seen in the browser since) | Fixed: the rule adds "when pressed"; the behavior is under "Open for the owner" |
| U5 | note | R0f.7 | The pickers' options are still 14 px, and PrimeVue's fields pad 10 px at the side to our 12, so Lead's text starts 2 px left of Name's | Open for the owner |
| U6 | note | R0f.3 | Trash, My work, Timeline, and an organization's projects keep the doubled gap; not in the row | Logged, TD-175 |

Its coverage gaps: field heights and a tooltip beside a plain button have a test now. The spacing of a status **with**
text has none: a visual detail, the class copied from Tasks. Its list for the manual pass is for S5-C16's.

**Fail-first proofs.** Each fix taken out, its test run, the fix put back:

| Test | Without the fix | With it |
|---|---|---|
| `tip.spec.ts` › stays when the pointer rests on a button without a text | `expected null to be 'Copy link'`; 17 passed | 18 passed |
| `e2e/person-picker.spec.ts` › the Lead field's text is the size of the Name field's, and its box as high | `Expected: < 1, Received: 2` | passed |

**Siblings:** `hover` is the only way the pointer opens a tooltip (`grep`), so every `v-tip` gets the fix.
**Found by the session, not a reviewer:** `CLAUDE.md`'s Status named the next row "Account & lists" (S2-C0g's title);
now "Shell and navigation".

### Sabotage checks (`checkpoint-reviewer`)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| A blocked Save's reason shows on focus | `v-tip="said"` removed from `Button.vue` | "a blocked button's reason is its description, and shows on focus", and one more |
| The star stays its own control above the row's link | The star's `relative z-(--z-header)` removed | "each row is one link and one star" |
| The help stays the saved lead's while a name is typed | `leadHelp`'s `hasText()` removed | "the lead's help says how to have none…", "stays a deactivated lead's while a name is typed" |

## Cost

`uv run wl tokens 2026-12-31T18:45`, before the commit (input / cache creation / cache read / output):
main 128 / 252,278 / 13,555,064 / 51,311; builder 74 / 195,369 / 1,198,827 / 18,982; checkpoint-reviewer
22 / 132,767 / 925,733 / 17,912; row-test-writer 36 / 226,444 / 2,709,003 / 42,214; ui-reviewer
16 / 256,487 / 1,144,051 / 18,072; total 276 / 1,063,345 / 19,532,678 / 148,491.

## Decisions

- **PrimeVue fields' padding too** (`formField.paddingY`, 5 px for 6). At 16 px text they were 38 px high beside our
  36 px ones; now 36. Judgment, from R0f.7 ("the text size of ours") and `--control-height`.
- **Looked at with the new size** (TD-171), on the dev stack: Project settings, the filter bar's person popup, a
  task's Edit on its page, in the side pane, and at 320 px, and the phase dialog. All 16 px text, 36 px high, nothing
  clipped.
- **A read-only field's look is a rule now** (UI-FRM-1). Source: the owner's answer above.
- **The reader's guide says a My work row opens its project** (`my-work.md`), though the row's Docs don't name it.
  Source: DL-335, the guide changes when what a user does changes.
- **The behavior reference is unchanged**, though the row names "the settings forms' line": it has none, and tests
  assert all of it. Source: DL-393.

## Open for the owner

1. **PrimeVue fields' last two differences** (U5): match the option text (14 px to 16) and the side padding (10 px to
   12)? Recommended: yes, both, in S5-C0g; judgment.
2. **Enter in an unchanged form** shows "No changes to save" at Save, with focus still in the field (U4). Recommended:
   keep it, since it says why nothing happened; judgment.
3. **Right after a save by keyboard**, focus stays on the now blocked Save and its tooltip shows only once focus comes
   back. Recommended: keep it, since the success message shows at that moment; judgment.
