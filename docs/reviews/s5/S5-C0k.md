# Review record: S5-C0k (Restriction: categories hidden, exports marked)

- **Checkpoint:** Slice 5, row C0k (T0k.1 and T0k.3 by the orchestrator; T0k.2 by the builder)
- **Base commit:** `819e526`

## Questions and answers

The stop rule doesn't apply: of the last two builder rows only S5-C0i has `fix` commits, and the owner's last look found
three items. The owner approved the row on Jan 2, 2027. Readiness run 1: `READY`, no questions.

| Who | Question | Answer | Source |
|---|---|---|---|
| Builder, readiness run 1 (note) | `activity.spec.ts` and `RestrictionFields.spec.ts` don't exist; some line pointers are old | The cases named in the specs that cover them (`RestrictionDialog.spec.ts` doesn't exist either); the pointers corrected | `common.md`, "A spec named here that doesn't exist"; `grep` |
| `row-test-writer` (to confirm) | The wording when export control is removed, or unchanged while another category moves | "from Export-controlled to none"; "changed the restriction" | the row: "names `export_controlled` when it was added or removed", "otherwise reads 'changed the restriction'" |
| `row-test-writer` (to confirm) | "Actions" is too short to reach the window's edge, which the tooltip's clamp check needs | The test widens the tooltip to 8rem for that step; with the clamp removed it fails | judgment: it keeps the check in a real browser |
| `row-test-writer` (note) | A literal `restriction_categories: []` breaks the create body's cast | Typed, as the builder finds (T0k.2's Change allows it) | `vue-tsc` |

## Spec tests

By `spec-test-writer`, before `strictest` exists: 6 test functions (19 cases) added to `test_restriction.py`, the older tests
unchanged. No questions. Before the code the file fails to import (`cannot import name 'strictest'`); against stand-ins held
in memory, "always none" fails 17 cases, "always Confidential with every category" 14, "the last item only" 6, "the project
ignored" 9, and `effective` folded over the items passes all 71.

| # | Behavior | Source | Test |
|---|---|---|---|
| 1 | No items: the project's alone (5 cases) | T0k.1; DL-488 | `test_strictest_is_the_projects_alone_with_no_items` |
| 2 | The strictest level wins, wherever it is; none Confidential, not Confidential; None with Internal is Internal; a stricter project wins (8 cases) | DL-488; design-doc §3.1 | `test_the_strictest_level_among_the_project_and_the_items_wins` |
| 3 | Categories are the union (3 cases) | DL-488; design-doc §3.1 | `test_the_strictest_categories_are_the_union_of_the_projects_and_every_items` |
| 4 | The level from one item, a category from another | design-doc §3.1 | `test_strictest_takes_the_level_and_the_categories_from_different_items` |
| 5 | None and none is none | R0k.3 | `test_strictest_of_none_and_none_is_none` |
| 6 | For any rows, exactly the highest level and every category, from a one-shot iterator (Hypothesis) | DL-488; design-doc §3.1 | `test_strictest_is_exactly_the_highest_level_with_exactly_every_category` |

| File | git hash-object |
|---|---|
| `backend/tests/unit/rules/test_restriction.py` | `4a4d8b4013745b53b483f3a604310293ae7f3562` |

## Row tests

By `row-test-writer`, before the code. Each fails before the row but the four marked "regression"; it proved they can pass on
a throwaway trial in a copy, since deleted.

| # | File › name | Proves | Fails before the row with |
|---|---|---|---|
| 1 | `test_exports.py` › a confidential row marks the name and the header (both lists) | R0k.2 | no `Waterline-Restriction` |
| 2 | same › a category alone is in the header, not the name (both) | R0k.2 | the same |
| 3 | same › export-controlled is in both, the categories by value (both) | R0k.2 | the same |
| 4 | same › an export-controlled project's empty export is marked, without a level (both) | R0k.2 | the same |
| 5 | same › a filtered-out task doesn't count; nor a requirement, even as a match's parent | R0k.2 | the same, on the whole export |
| 6 | same › a marked file has no added line (both) | R0k.2 | the same |
| 7 | same › nothing restricted keeps today's name and adds no header (both) | R0k.3 | passes: regression |
| 8 | `RestrictionBadge.spec.ts` › by its text; no badge for hidden categories alone; export control still shows | R0k.1 | "· Financial, …"; a badge |
| 9 | `ProjectHomeView.spec.ts` › the badge in the header | R0k.1 | names Financial |
| 10 | `CreateProjectDialog.spec.ts` › no categories are offered; a categories 422 in the alert, focused | R0k.1 | a "Categories" legend; no alert |
| 11 | same › sends a level, and no category | R0k.1 | passes: regression |
| 12 | `ProjectSettingsView.spec.ts` › no categories are offered; saving a level sends the stored ones back, as last read; offers no export control, and keeps it; the raise-only sentence | R0k.1 | the legend; a reload's category lost; the old badge and sentence |
| 13 | same › blocks Save restriction for the restriction as loaded | kept | passes: regression |
| 14 | `RequirementView.spec.ts`, `TaskView.spec.ts` › saving a level sends the stored categories back; "None" with only hidden ones; the badge | R0k.1 | the legend; "No restriction level · …" |
| 15 | `ItemHistory.spec.ts` › a hidden category's change says only that the restriction changed (2; the review removed a third, and the 3 of "export control is named", C2) | R0k.1 | "changed the restriction categories from…" |
| 16 | same › words a restriction level's change | kept | passes: regression |
| 17 | `ActivityView.spec.ts` › Field doesn't offer the categories; an old link's chip names it | R0k.1 | the option is offered |
| 18 | `TaskSubtasks.spec.ts` › no border on a row's menu button, named with the row; the names of 23 cases | R0k.4 | `border`; no such button |
| 19 | `e2e/projects.spec.ts` › a project is created from the project selector, and opens | R0k.1 | a "Categories" group |
| 20 | `e2e/task-detail.spec.ts` › the 9 tests using a subtask's ⋯ | R0k.4 | no such button |

| File | git hash-object |
|---|---|
| `backend/tests/api/test_exports.py` | `8c442f209a141fc0253412239a88c21f18d642c1` |
| `frontend/src/views/project/RestrictionBadge.spec.ts` | `7e250f0a4ec2a5ad1338bd36f51435ccdb84f013` |
| `frontend/src/views/project/ProjectHomeView.spec.ts` | `31fdebfaf25318c9950471aad17f9ca228b1a2ee` |
| `frontend/src/views/project/CreateProjectDialog.spec.ts` | `36d2a6e7d956cb01f71033ae2f57bd2d59bbdf33` |
| `frontend/src/views/project/ProjectSettingsView.spec.ts` | `c49482b5afd650969a7943a9c302e1865827d778` |
| `frontend/src/components/ItemHistory.spec.ts` | `4b276e0b25f6700f45a3847210bb7f78084ffe58` (after the review; reviewed `ed57d2ba7b1d18a96fa4fbb99c53b944358eb784`) |
| `frontend/src/views/activity/ActivityView.spec.ts` | `cd4490e7f3043e2d7c8bcc6b06e43d354b6e91a2` |
| `frontend/src/views/requirement/RequirementView.spec.ts` | `b9e0c6bcc6909d773bb55de6276b93ab549dd10c` (after the review; reviewed `2e59ca5ba5d76ba88850c765d8c51bf488ada0a6`) |
| `frontend/src/views/task/TaskView.spec.ts` | `1a82cfeab4cea1c16e30a30925fc1f8d76fb761a` (after the review; reviewed `38b14635daa0d8fd5e62fc45db8b9185911c5ac8`) |
| `frontend/src/views/task/TaskSubtasks.spec.ts` | `666c6502215ba24782f9bc6de91d2b7d503aefb7` (after the review; reviewed `b7c3a53518915a6e0818ade42ee234209afe9f7d`) |
| `frontend/e2e/projects.spec.ts` | `d9c2d5a598ab8cbf96798d0e3084c2e473922559` |
| `frontend/e2e/task-detail.spec.ts` | `62ca949e6559f844238999619f133bba02603114` (after the fix below; first `00ae93f4b2ede12aa4045000b9af83017d43ebe7`) |
| `frontend/e2e/requirements.spec.ts` (a comment only) | `c623a95c3c5b9c01e1aca77fdffe3980abcb60e5` |

**Changed after the code, by `row-test-writer`:** the first full `wl e2e` failed one test in light, "an icon button's tooltip
is under it, over it with no room below, and inside the window" (`Cannot read properties of null (reading 'y')`). A race in
the test: the subtask's ⋯ and the item's Actions both have the tooltip "Actions" now, so the wait for the text passed on the
first one's, still showing. It now moves off the first and waits for its tooltip to go; no assertion, retry, or timeout
changed. Its probe: the text passed on the old tooltip in 50 of 50 rounds before, 0 of 50 after. Repeated 10 times with
the other tooltip tests in both themes: 120 passed.

## Consumers (A2)

| Changed | Callers | Covered by |
|---|---|---|
| `csv_response`, `CsvExport.restriction` | the task and the requirement export | `test_exports.py`, `test_csv.py` |
| `_restriction` (`services/project.py`): any entity with the two columns | its project callers, as before; `export_restriction` (new: both exports) | `test_exports.py`; the project and restriction API tests |
| `RestrictionFields`: the level only | `CreateProjectDialog`, `ProjectSettingsView`, `RestrictionDialog` | their specs; `RequirementView`, `TaskView.spec.ts`; `e2e/projects.spec.ts` |
| `RestrictionBadge`, `hasRestrictionBadge` | `ProjectHeader`, `RequirementFacts`, `TaskFacts` | `RestrictionBadge`, `ProjectHomeView`, `RequirementView`, `TaskView.spec.ts` |
| `RestrictionDialog`; `useItemDetail`'s `saveRestriction`, which takes the level and adds the stored categories | `RequirementDetail`, `TaskDetail` | `RequirementView`, `TaskView.spec.ts` |
| `entrySentence` | `ActivityEntryText` (History and Activity) | `ItemHistory`, `ActivityView.spec.ts` |

## Gates

- `wl audit` at the start: green.
- `wl check --closing S5-C0k`'s steps, run as their independent parts to save time: no tech debt due, the static checks, the
  backend (10,125 passed, 99.72%), mutation testing (all 771 mutants killed), the frontend (2,650 passed), and the CLI with
  the docs tests (677 passed), all green.
- `wl e2e`: 215 passed and 1 failed (the test race under "Row tests"), then, fixed, green (216 passed, both themes).
- `wl docs-screenshots`: Project settings is unchanged (its Restriction section is below the picture), and there is no shot of
  New project. Three others differed only by their dates, so they're left as they were.
- On the final code, after the review fixes: the frontend (2,648 passed), the static checks, the CLI with the docs tests, the
  backend (10,125 passed), and `wl e2e` (216 passed, both themes), all green; mutation testing's inputs are unchanged.

## Changes after the builder

T0k.2 was built by the builder (`DONE`, no question, no test changed). Fixed by the orchestrator after it: a comment in
`useSettingsSave.ts` whose example was a category's checkbox, and one overlong comment line.

Beyond the row's file list: `services/project.py` holds `export_restriction`, so neither service repeats the conversion of
the stored strings; both endpoints' descriptions name the header, so `openapi.json` and `schema.d.ts` are regenerated.

## Reviews

One snapshot, three reviewers in parallel. No major or blocker finding, so no second pass.

**Not run:** auto mode's permission check refused `checkpoint-reviewer` the command `wl review-copy --with-env` (it copies
`.env` into the copy), so it ran no database test: it read `test_exports.py` and called `csv_response` itself. Nobody
worked around it. The export tests were run by the gate (the full backend suite), and CI runs them on the push. The sabotage
it suggested was made by the session in the working tree and undone: `export_restriction(project, [])` in both services fails
10 of the 34 export tests; restored, 34 pass.

### `checkpoint-reviewer`: ready after fixes

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| C1 | minor | docs | The behavior reference says filtering the restricted rows out always unmarks an export; a restricted project's stays marked | Fixed |
| C2 | minor | lean | "changed the restriction from none to Export-controlled" can't occur: only a requirement's or a task's category change is logged, and those refuse `export_controlled` | Fixed: the branch, its cases, and the row's sentence removed |
| C3 | question | none | Can a save clear a category added since the page was opened? | S1 |

### `security-reviewer`: ready

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| S1 | minor | authz | The endpoints replace every category with no version check, so a save from an out-of-date page, by someone who may lower the restriction, removes one added through the API since; `export_controlled` on a project included. Logged, rare, and the same at the base | Logged, TD-182: the fix changes the endpoints, which the row leaves out. **Open for the owner** (1) |

On "no save clears a stored category": confirmed for an up-to-date page, on all three screens; S1 is the exception.

### `ui-reviewer`: pass with findings

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U1 | minor | traps.md, UI-FRM-7 | The item's dialog sends the categories as it was opened with, even after its own 403 has reloaded the item, so a member's retry is refused until it's reopened | Fixed: `useItemDetail` adds the item's as last read. The row's own sentence was the cause, corrected |
| U2 | note | UI-TBL-4 | Timeline's, Workstreams', and the saved filters' row menus still have the border and "More actions for …" | **Open for the owner** (2); the row's "as every other row's" corrected |
| U3 | note | none | Project settings reads "Restriction" twice in a row, the heading and the field's legend | **Open for the owner** (3) |
| U4 | note | none | The guide's sentence on the export's name has no condition | Fixed, in both pages |
| U5 | note | none | A trap's example is "a restriction badge with every category" | Fixed |
| U6 | note | none | The labels of the three hidden categories have no reader left | Fixed: one `EXPORT_CONTROLLED` label |

**Fail-first proof,** by `row-test-writer` on the code before the fix (A3):

| Test | Before | After |
|---|---|---|
| `RequirementView.spec.ts` › after a refused save, sends the categories the page's reload returned (U1) | expected `["financial", "pii"]`, received `["financial"]` | passed |
| `TaskView.spec.ts` › the same (U1) | the same | passed |

C2 has none: it removes a branch no logged entry reaches.

**Siblings:** U1: the three places that send stored categories are Project settings (already as last read) and the two items'
pages (fixed in the one composable). C1, U4: every doc sentence on the export's name, from a `grep` of "file name" and
"file's name". U5: `grep` of "every category".

**Totals:** 9 findings and a question: 6 fixed (C1, C2, U1, U4, U5, U6), 1 logged (S1, TD-182; C3 is the same), 2 open for the
owner (U2, U3).

### Sabotage checks (`checkpoint-reviewer`)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| The project's own restriction counts in an export's mark | `strictest` starts from an empty restriction | 9 tests, `test_strictest_is_the_projects_alone_with_no_items` among them |
| An item's save keeps the hidden categories | The dialog sends `[]` | "saving a level sends the stored categories back", in both specs |
| Project settings' save keeps them, as last read | The view sends `[]` | 3 tests of `ProjectSettingsView.spec.ts` |

## Cost

`uv run wl tokens 2027-01-02T15:00`, before the commit (input / cache creation / cache read / output):
main 136 / 568,592 / 13,279,483 / 59,396;
builder 32 / 175,707 / 781,044 / 22,365;
checkpoint-reviewer 26 / 176,486 / 1,379,091 / 20,338;
row-test-writer 78 / 761,478 / 6,645,777 / 57,597;
security-reviewer 12 / 127,571 / 316,850 / 9,642;
spec-test-writer 10 / 60,381 / 156,907 / 6,611;
ui-reviewer 12 / 238,496 / 712,118 / 14,440;
total 306 / 2,108,711 / 23,271,270 / 190,389.

## Decisions

Beside the answers under "Questions and answers":

- **History never names export control** (C2), against the row's first text. Source: `CLAUDE.md`, "The smallest complete change"; no
  logged entry has it.
- **An item's page sends the categories as last read,** not as the dialog was opened with (U1). Source: traps.md, "A value a form
  keeps but doesn't render … is sent from the latest server data on every save".
- **The export's header is in both endpoints' descriptions.** Source: `Waterline-Truncated`, described there.
- **One label, `EXPORT_CONTROLLED`,** replaces the four categories' (U6). Judgment: three had no reader.

## Open for the owner

1. **A save from an out-of-date page removes a category added since** (S1, TD-182). On a project that category can be export
   control, its removal noticed only in the audit log. Options: (a) fix the endpoints at S5-C16, categories left out meaning
   "unchanged"; (b) a row sooner; (c) accept it. Recommendation: (a): only the API sets a category, and the
   change is logged.
2. **Timeline's, Workstreams', and the saved filters' row menus** still have a border, and "More actions" (U2), against UI-TBL-4.
   Options: leave them, or give them the subtasks' look, with their tests and the guide's "⋯ More actions". Recommendation:
   change them in S5-C0l, for one look in every row.
3. **"Restriction" twice in a row in Project settings** (U3): the section's heading, then the field's. Options: leave it, or call
   the field "Level" there and in the item's dialog. Recommendation: "Level", in S5-C0l; the sentence above it already says
   "Lowering its level".
