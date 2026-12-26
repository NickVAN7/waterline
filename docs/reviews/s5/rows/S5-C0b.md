# S5-C0b — One actions menu, one announcer

Read `common.md` first.

- **Prerequisites:** S5-C0a
- **Built by:** orchestrator (shared code with many callers)
- **Leaves out:** `ItemActionsMenu` (C0j changes it); any change to what a menu offers

## What exists

- `RowActions` (Roster, Users) and `MoreActionsMenu` (saved filters, Timeline, Workstreams,
  subtasks, project members) are two "⋯" menus. The first has links (`to`) and is
  `--control-height-sm` without a border; the second has `danger`, `blockedReason`, and a fixed layer.
- `useAnnouncer` clears a live region, then sets it after `ANNOUNCE_DELAY_MS`. Several files hand-write
  the same timer; the constant lives in `useFormErrors.ts`.
- `WorkstreamDialog`'s `searchMembers` copies `useMemberNames`' `search`. Seven dialogs repeat the
  same adapter: `PERSON_PAGE`, an optional `q`, then `items` and `remaining(page, offset)`.
- Project settings' Lead is a `SelectField` that loads every page of members first (`allMembers`).
- `ItemPanel` and `TemporaryPasswordNotice` each hand-write "copy, then say what happened".

## Requirements

- **R0b.1** One menu component, `MoreActionsMenu`, does what both did. Roster's and Users' buttons keep
  their name ("Actions for <name>"), size, and borderless look.
- **R0b.2** Every hand-written announce timer that behaves as `useAnnouncer` uses it, and
  `ANNOUNCE_DELAY_MS` lives in `useAnnouncer.ts`.
- **R0b.3** `WorkstreamDialog` searches through `useMemberNames`' `search`.
- **R0b.4** Copying to the clipboard and saying what happened is written once. (The audit's finding is
  the code written twice; the plan's "announced twice" misread it.)
- **R0b.5** The dialogs share one person-search adapter, and Lead is a searching `PersonPicker`.

## Tasks

### T0b.1 (O) (WTL-136) One actions menu
- **Files:** `components/MoreActionsMenu.vue`, `RowActions.vue` and its spec (deleted),
  `views/roster/RosterPage.vue`, `views/workspace/UsersView.vue`, `views/user/AccountActions.vue`
  (the type), and their specs, all under `frontend/src/`.
- **Change:** `MoreAction` becomes `{ label } & ({ run } | { to: RouteLocationRaw }) & { danger?,
  blockedReason? }`; a `to` item renders as `RowActions` does today (a `RouterLink` with `custom`).
  A new prop `row?: boolean`: with it the button is named `Actions for ${name}`, its `title` is that
  too, its focus tooltip is "Actions", and its classes are `RowActions`' today. Without it, nothing
  changes. The fixed layer serves both.
- **Tests:** `MoreActionsMenu.spec.ts` gains `RowActions.spec.ts`' cases, on `row`: the button's
  name, the tooltip "Actions", a link item with its `href`, focus back on the button before an action
  runs, and nothing without actions. Roster's and Users' specs pass unedited. Proves R0b.1.

### T0b.2 (O) (WTL-137) One announcer
- **Files:** `composables/useAnnouncer.ts` (exports `ANNOUNCE_DELAY_MS`), `useFormErrors.ts`,
  `useActionFailure.ts`, `app/shell/LinkPopover.vue`, `views/requirement/RequirementRevisions.vue`,
  `components/TaskBacklog.vue`, `RequirementsTree.vue`, `CursorFeed.vue`, `FilterBar.vue` (`say` only),
  and every spec's import of the constant.
- **Change:** each uses `announce(text)` and `quiet()` for its own timer. `useFormErrors` and
  `useActionFailure` keep their returned names (`announcement`, `said`, `quiet`).
- **Kept as they are, and listed in the review record:** `FilterBar`'s typed-search timer (it waits
  for `SEARCH_DELAY_MS` too, and builds its text when it fires), and `NameSlugSettings`' arrival
  message (it sets `useSettingsSave`'s `done`, which other code clears).
- **Tests:** existing specs pass with only the import's path changed. Proves R0b.2.
  `grep -rn "ANNOUNCE_DELAY_MS" frontend/src --include=*.vue` finds only `FilterBar` and
  `NameSlugSettings`.

### T0b.3 (O) (WTL-138) Copy, once
- **Files:** new `composables/useCopy.ts` with its spec, `components/ItemPanel.vue`,
  `components/TemporaryPasswordNotice.vue`.
- **Change:** `useCopy()` returns `{ said, copy(text, { done, failed }), quiet }`: it writes to the
  clipboard, then announces `done`, or `failed` when the write throws. Messages stay the callers':
  "Link copied." and its two failures; "Copied" and "Couldn't copy. Select the password and copy it
  yourself."
- **Tests:** `useCopy.spec.ts`: "says done once the clipboard took it", "says failed when it's
  blocked", "says it again on a second copy". Both components' specs pass unedited. Proves R0b.4.

### T0b.4 (O) (WTL-139) One person-search adapter
- **Files:** `components/PersonPicker.vue`'s module script, `composables/useMemberNames.ts`,
  `views/workstream/WorkstreamDialog.vue`, `views/task/EditTaskForm.vue`,
  `views/requirement/EditRequirementForm.vue`, `views/requirement/RequestApprovalDialog.vue`,
  `views/project/AddMemberDialog.vue`, `views/project/CreateProjectDialog.vue`,
  `views/workspace/CreateOrgDialog.vue`, `views/workspace/StaffView.vue`, `views/org/OrgMembersView.vue`.
- **Change:** beside `remaining`, one exported function:
  `personSearch(fetch: (query: { limit: number; offset: number; q?: string }) => Promise<{ items: T[];
  total: number }>, toPeople = (items) => items)`, returning the picker's `search`. Each dialog passes
  its request and, where it leaves people out or renames fields, `toPeople` (`CreateProjectDialog`,
  `RequestApprovalDialog`, `CreateOrgDialog`). `more` still counts what the server returned.
  `WorkstreamDialog` calls `useMemberNames(() => projectKey, () => []).search`.
- **Leaves alone:** `RequirementPicker` (it searches a list in memory); `ReplacementOwnerField` (its
  caller gives it a search); each dialog's `searchFailed`.
- **Tests:** a new `PersonPicker.spec.ts` case, "personSearch leaves an empty q out and counts the
  rest": no `q` for `''`, and `more` = total − offset − the page's items even when `toPeople` drops
  one. The dialogs' specs pass unedited. Proves R0b.3, R0b.5.

### T0b.5 (O) (WTL-140) The Lead picker searches
- **Files:** `views/project/ProjectSettingsView.vue`, its spec, `views/project/members.ts`
  (`allMembers`: deleted if this was its last caller), `frontend/e2e/projects.spec.ts` where it
  chooses a lead.
- **Change:** the Lead `SelectField` becomes a `PersonPicker` with `useMemberNames`' `search`, as
  `WorkstreamDialog`'s Lead is. The form's `lead_id` stays a string: `useSettingsSave`
  compares values as JSON, so a `Person` there would make re-choosing the same lead a change. The picker's
  `Person` is a ref of its own.
- **Visible text:** label "Lead" and the three help texts as today. The "No lead" option goes: the
  empty field means it, as on a workstream.
- **States:** a deactivated lead stays shown until replaced, by name, and the help says it
  (`<name> is deactivated. Name an active member to replace them.`); a failed search shows the
  picker's own message; a 403 on a search reloads the page's permissions as a failed save does.
- **API:** `GET /api/projects/{key}/members`; the `PATCH` body is unchanged (`lead_id`, null for none).
- **Rules:** UI-FRM-12 (the person picker), DL-296 (a deactivated lead stays until replaced).
- **Tests:** `ProjectSettingsView.spec.ts`: "finds a lead by searching the members"; "clearing the
  lead saves none" (the `PATCH` has `lead_id: null`); "keeps a deactivated lead until it's changed";
  "asks for no members until the field is used" (no `GET …/members` on load). The cases
  asserting the "No lead" and "· Deactivated" options (~294 to 335) are replaced by these. Proves R0b.5.

## Settled details

Settled when the row started (Dec 25, 2026); they win over the text above.

- **T0b.1, T0b.2:** `row-test-writer` moves `RowActions.spec.ts`' cases into `MoreActionsMenu.spec.ts`
  and deletes the file, and changes the specs' import of `ANNOUNCE_DELAY_MS` to
  `@/composables/useAnnouncer`; no assertion changes.
- **T0b.1, a link item** has only `label` and `to`: no caller blocks a link or marks one as danger (the
  review's finding 4).
- **T0b.5, a refused search (403):** the project is read again, as after a failed save. If the user may
  still change the details, the form keeps what was typed. If not, the form is gone and focus goes to
  the `h1`, as a dismissed alert's does when its form has gone (UI-FBK-13): the search has no alert to
  hold it.
- **T0b.5, the name shown:** the project's read has no email for the lead, so a saved lead shows by name
  alone ("Liam Lead"), and one just picked as "Liam Lead (liam@acme.example)", as in `WorkstreamDialog`.
- **T0b.5, end to end:** no e2e test chooses a lead in Project settings today. `projects.spec.ts` gains a
  step where it is already on that page, on the project it made, whose one member is Olivia Ortiz (its
  lead): clear Lead and save ("Settings saved.", the header's badge "No lead"), then search for her, pick
  her by keyboard, and save (the header's "Lead: Olivia Ortiz").

## Touches (consumers)

The callers named above are every caller at `338d72b`; `grep` again at the start.

## Docs

The three lines naming `RowActions` (`docs/developer-guide.md`, twice;
`.claude/skills/vue-screen/SKILL.md`) name `MoreActionsMenu`. UI-FBK-6, design-doc §4, and the screen
inventory: a deactivated lead is named in the picker's help text, not badged. User guide, project
settings page: only if it says how a lead is chosen. The plan's R0b.4 is already reworded.

## Done when

`grep -rn "RowActions'\|RowActions.vue\|allMembers" frontend/src` finds nothing (`useRowActions`, the
drag and focus composable, stays).
