# S5-C0k — Restriction: categories hidden, exports marked

Read `common.md` first.

- **Prerequisites:** S5-C0j (the details' layout)
- **Built by:** T0k.1 (O); T0k.2 builder
- **Reviewers:** also `security-reviewer`
- **Owner's look:** G2's end (after C0m): a restricted project's badge, form, and export
- **Leaves out:** the API's restriction endpoints and the stored values (DL-485); what
  `export_controlled` does

## What exists

- `views/project/RestrictionFields.vue`: the level's radios and a "Categories" group (Financial,
  Proprietary, PII; Export control isn't offered, DL-133), used by `CreateProjectDialog.vue`,
  `ProjectSettingsView.vue`, and `views/requirement/RestrictionDialog.vue` (requirements and tasks).
- `views/project/RestrictionBadge.vue`: "Confidential · Financial, PII"; categories with no level read "No
  restriction level · Financial".
- `app/activity.ts` and `labels.ts`'s `HISTORY_FIELD` name "restriction categories" in the feed, in
  History, and in Activity's Field filter.
- CSV: `core/csv.py` (`CsvExport`, `csv_response`, `Waterline-Truncated`), built in
  `RequirementService.export` and `TaskService.export`; file name `<KEY>-tasks-<date>.csv`.
  `rules/restriction.py`'s `effective(item, project)` gives the stricter level and the union.

## Requirements

- **R0k.1** No screen shows or edits Financial, Proprietary, or PII. An item or project with only those
  has no badge; an `export_controlled` badge stays. A form that saves a restriction sends the stored
  categories back unchanged (DL-485).
- **R0k.2** An export is marked by the strictest effective restriction among the project and the exported
  rows: the level, and `export-controlled` when set, in the file name; the level and every category in a
  response header; never a line in the file (DL-488).
- **R0k.3** With nothing restricted, the export is unchanged: same name, no new header.

## Tasks

### T0k.1 (O) The export's mark
- **Files:** `backend/app/core/csv.py`, `rules/restriction.py`, `services/requirement.py`,
  `services/task.py`; `backend/tests/unit/rules/test_restriction.py` (**spec**: `spec-test-writer`),
  `backend/tests/api/test_exports.py`, `backend/tests/unit/core/test_csv.py` (which builds a
  `CsvExport`, so `restriction` defaults to `Restriction()`).
- **Rule:** `strictest(project: Restriction, items: Iterable[Restriction]) -> Restriction`: `effective`
  folded over the items, starting from the project's. No items: the project's.
- **API:** `CsvExport` gains `restriction: Restriction`. `csv_response` adds, when it has a level or a
  category:
  - the header `Waterline-Restriction: level=confidential; categories=export_controlled,pii`, each part left
    out when empty, categories sorted by value;
  - to the file name before `.csv`: `-<level>` when there is a level, then `-export-controlled` when that
    category is set: `ERP-tasks-2026-12-24-confidential-export-controlled.csv`. Other categories never
    change the name.
  - Both are built from enum values only, so nothing a user typed reaches a header (Part 4 of the plan).
- **Scope of "exported rows":** the rows in the file, so the filter counts: one Confidential task filtered
  out of an unrestricted project's export leaves it unmarked.
- **Tests:** spec: "the project's alone with no items", "the strictest item wins", "categories are the
  union", "none and none is none". API, for both lists: "a confidential row marks the name and the header",
  "a category alone is in the header, not the name", "export-controlled is in both", "a filtered-out row
  doesn't count", "nothing restricted: today's name and no header", "the file has no added line". Proves
  R0k.2, R0k.3.
- **Leaves alone:** who may export, the columns, `Waterline-Truncated`.

### T0k.2 The categories leave the screens
- **Files:** `views/project/RestrictionFields.vue`, `RestrictionBadge.vue`, `CreateProjectDialog.vue`,
  `ProjectSettingsView.vue`, `views/requirement/RestrictionDialog.vue`, `RequirementFacts.vue`,
  `views/task/TaskFacts.vue`, `views/activity/ActivityView.vue`, `app/activity.ts`, `app/labels.ts`; their
  specs; `e2e/projects.spec.ts`, `requirements.spec.ts`.
- **Change:**
  - `RestrictionFields` loses the group, its model, props, and event. Creating a project sends
    `restriction_categories: []`. Project settings and the dialog send the categories they loaded, with
    no field to change them; a 409 reload takes the new ones.
  - `RestrictionBadge` shows the level, then `export_controlled` alone: "Confidential", "Confidential ·
    Export-controlled", "No restriction level · Export-controlled". With no level and no
    `export_controlled` it draws nothing, and the callers that show "None" instead test the same
    thing, from one exported `hasRestrictionBadge(restriction)`.
  - Activity and History: an entry on `restriction_categories` names `export_controlled` when it was added or
    removed ("changed the restriction from none to Export-controlled"), otherwise reads "changed the
    restriction".
  - Activity's Field filter no longer offers "Restriction categories"; `ActivityView` adds the
    option only while the address has it, so an old link still works and its chip isn't "Unknown".
    `HISTORY_FIELD` keeps its entry.
  - `categories` leaves the three `useFormErrors` calls (`RestrictionDialog`, `ProjectSettingsView`,
    `CreateProjectDialog`), so a 422 on it shows in the alert, not at a field that isn't there.
- **Visible text:** in Project settings, for those who may only raise: "You can raise this project's
  restriction. Lowering its level needs one of its explicit project admins."
- **Rules:** UI-FBK-6 (the badge is text, icon, and tone).
- **Tests:** `RestrictionFields.spec.ts` › "no categories are offered". `RestrictionBadge.spec.ts` ›
  "no badge for hidden categories alone", "export control still shows".
  `ProjectSettingsView.spec.ts`, `RestrictionDialog.spec.ts` › "saving a level sends the stored
  categories back". `activity.spec.ts` › "a hidden category's change says only that the restriction
  changed", "export control is named". `ActivityView.spec.ts` › "Field doesn't offer the categories;
  an old link's chip names it". `e2e/projects.spec.ts` › a step: no "Categories" on the create
  dialog or in settings. Replaced: the category assertions in `ProjectHomeView.spec.ts` (~111),
  `ItemHistory.spec.ts` (~323), `RequirementView.spec.ts` (~874, ~927), `RestrictionBadge.spec.ts` (~26,
  ~36), `ProjectSettingsView.spec.ts` (~208 to 222, ~606 to 628, which tick `pii`; ~640, the old
  sentence), `CreateProjectDialog.spec.ts` (~325, which ticks `financial`; ~358, whose 422 now shows in
  the alert), and `e2e/projects.spec.ts` (~71, ~78, which tick "Financial"). Proves R0k.1.
- **Leaves alone:** the export-control confirmation on adding people; the 403 for lowering without the
  right.

## Docs

UI-FBK-6 (its "From S5-C0k" becomes the rule); the screen inventory's three "until S5-C0k" lines;
design-doc §3.1 (as built), the build plan's CSV convention, the behavior reference (exports), the guide's
project settings and requirements pages. Screenshots: Project settings, New project.

## Done when

`grep -rn "Categories" frontend/src --include=*.vue` finds nothing;
`security-reviewer` confirms no save clears a stored category.
