# Review record: S5-C0b (One actions menu, one announcer)

- **Checkpoint:** Slice 5, row C0b (built by the orchestrator)
- **Base commit:** `7fa7af0`

## Row tests

By `row-test-writer`, before the code. It asked nothing. Paths are under `frontend/`.

| # | File › name | Layer | Proves | Failed before the row with |
|---|---|---|---|---|
| 1 | `src/components/MoreActionsMenu.spec.ts` › on a row › shows its name as a tooltip on keyboard focus too (moved) | Vitest | R0b.1 | 'More actions' is not 'Actions' |
| 2 | same › is one menu button named with the row's identity (moved) | Vitest | R0b.1 | 'More actions for Jane Doe' is not 'Actions for Jane Doe' |
| 3 | same › keeps its own title, small size, and borderless look | Vitest | R0b.1 | title is 'More actions' |
| 4 | same › makes a page to go to a link (moved) | Vitest | R0b.1 | `href` is null |
| 5 | same › runs the chosen action; puts focus back on its button…; renders nothing for a row with no actions (moved) | Vitest | R0b.1 | passed already (regressions) |
| 6 | 22 specs importing `ANNOUNCE_DELAY_MS`, the import moved | Vitest | R0b.2 | 39 tests in 17 specs: the constant isn't exported, so the wait is undefined |
| 7 | `src/composables/useCopy.spec.ts` › says done once the clipboard took it | Vitest | R0b.4 | `./useCopy` doesn't exist |
| 8 | same › says failed when it's blocked | Vitest | R0b.4 | same |
| 9 | same › says it again on a second copy | Vitest | R0b.4 | same |
| 10 | `src/components/PersonPicker.spec.ts` › personSearch leaves an empty q out and counts the rest | Vitest | R0b.5 | `personSearch is not a function` |
| 11 | `src/views/project/ProjectSettingsView.spec.ts` › finds a lead by searching the members | Vitest | R0b.5 | the field holds the lead's id, not 'Liam Lead' |
| 12 | same › clearing the lead saves none | Vitest | R0b.5 | the no-lead help isn't shown |
| 13 | same › keeps a deactivated lead until it's changed | Vitest | R0b.5, DL-296 | 'u-dee' is not 'Dee Gone' |
| 14 | same › asks for no members until the field is used | Vitest | R0b.5 | 1 members request on load, 0 expected |
| 15 | same › blocks Save again when the saved lead is chosen again | Vitest | T0b.5 | Save is still blocked after picking Ann |
| 16 | same › reads the project again when a lead search is refused, keeping what was typed | Vitest | T0b.5 (403) | 1 read of the project, 2 expected |
| 17 | same › puts focus on the h1 when a refused lead search took the edit away | Vitest | T0b.5 (403) | the form is still there |
| 18 | `e2e/projects.spec.ts` › a project is created from the project selector, and opens | Playwright | R0b.5 | `toHaveValue('Olivia Ortiz')` gets the select's UUID |

Replaced in `ProjectSettingsView.spec.ts`: "offers the project's active members as lead, and No lead…" and
"keeps a deactivated lead, from the project, marked and selected…" (by 11 to 14). `RowActions.spec.ts` is
deleted, its cases moved. R0b.3 is covered by `WorkstreamsView.spec.ts`'s lead cases, as the row says.
Changed on the orchestrator's request once the code existed: `SelectField.spec.ts`'s `wide` case, since the
prop's one user has gone.

| File | New / changed | git hash-object |
|---|---|---|
| `e2e/projects.spec.ts` | changed | `dd88ab1c408a64ca4a7dd0a00802d5ac46cdb282` |
| `src/app/router.spec.ts` | import only | `806ca8999d6053a9479bb7feff17318d8807e15a` |
| `src/app/shell/ProjectSelector.spec.ts` | import only | `8c7cd23b8beaee38298aaf9a3ff607fe0a97d977` |
| `src/components/CursorFeed.spec.ts` | import only | `778a5029b96835b9926e82cd189d4f48597bb2bf` |
| `src/components/ItemHistory.spec.ts` | import only | `5e0681273bf49a1b8643204e75f03ef3c6567cba` |
| `src/components/ItemPanel.spec.ts` | import only | `eecacbab1a706f05e2210a0b3c5ab11be8f68503` |
| `src/components/MoreActionsMenu.spec.ts` | changed | `9bce5364d6add4fbeb57e7b2753376d391f0c99a` |
| `src/components/PersonPicker.spec.ts` | changed (import too) | `3403a25c5eeccca010d83175a2b73dec24b2baad` |
| `src/components/RequirementsTree.spec.ts` | import only | `6fd90ff86ec0d97376dc161ce6834c4ca64a4e26` |
| `src/components/SelectField.spec.ts` | changed (the `wide` case's second half goes) | `efebb315475b2f668b32b5af178aeb56a41a2d15` |
| `src/components/TaskBacklog.spec.ts` | import only | `f2ed9a77c990439b77921cf0693eeb172bf0694a` |
| `src/components/TaskBoard.spec.ts` | import only | `817bcfc19c1614cbc448bff12e24392565585556` |
| `src/components/TemporaryPasswordNotice.spec.ts` | import only | `47d45fcf185502af7635055bb36ad04d7510ae06` |
| `src/composables/useActionFailure.spec.ts` | import only | `8c81489633d468e92826971393efe25dfe41049d` |
| `src/composables/useAnnouncer.spec.ts` | import only | `ce276443bca4bbe7c6ba3e4a69cc0b9d567dd8ab` |
| `src/composables/useCopy.spec.ts` | new | `a4835d6363491f5947d24d132cc12ce2302e824d` |
| `src/composables/useFormErrors.spec.ts` | import only | `ce5cda5aa0ba5de87476b61552217e7cbd424aaf` |
| `src/views/org/OrgSettingsView.spec.ts` | import only | `9eed8c8d9572884f52dbcc717d1e77e5fdac8b69` |
| `src/views/project/ProjectSettingsView.spec.ts` | changed | `80df3e4cda2f1e92025553ee2865e7278d5bf6a5` |
| `src/views/project/TrashView.spec.ts` | import only | `6fc201f0c912c48dceb0856984e313e8d112f604` |
| `src/views/requirement/ApprovalSection.spec.ts` | import only | `f0dea0cae24b834b3f2d47fee93707a2be2b376b` |
| `src/views/requirement/DecidePanel.spec.ts` | import only | `2e967710f355ac4d1407603af6ad83d43ba09a9e` |
| `src/views/requirement/RequirementRevisions.spec.ts` | import only | `91f2748f98fecd8d891575f63467d382d55401a6` |
| `src/views/requirement/RequirementView.spec.ts` | import only | `918aee45655d5d8f2384c4800979aac8c0eeb1ce` |
| `src/views/task/TaskSubtasks.spec.ts` | import only | `fa1b8166518de06630b1cebb7e4f1c6cebcb2167` |
| `src/views/timeline/TimelineView.spec.ts` | import only | `c95d6284dcbb893b43f761e6a6637cc635080774` |
| `src/views/workstream/WorkstreamsView.spec.ts` | import only | `9c7743548f232eb89eabe352b55aba88a7180a97` |

## Shared code and its callers

| Changed | Callers | Covered by |
|---|---|---|
| `MoreActionsMenu` | `RosterPage`, `UsersView` (`row`); `TaskSubtasks`, `SavedFiltersSection`, `TimelineView`, `ProjectMembersView`, `WorkstreamsView` | each one's spec, and `MoreActionsMenu.spec.ts` |
| `RunAction` (the type of an action that isn't a link) | `ItemActionsMenu`, `TaskDetail`, `RequirementDetail` | the type check; their specs |
| `useAnnouncer` | new: `useFormErrors`, `useActionFailure`, `useCopy`, `LinkPopover`, `RequirementRevisions`, `TaskBacklog`, `RequirementsTree`, `CursorFeed`, `FilterBar`; unchanged: `PersonPicker`, `TaskBoard`, `useItemDetail`, `useSignOut`, `MyWorkSection`, `ProjectHomeView`, `TrashView`, `ApprovalSection`, `RequirementsView`, `TaskSubtasks`, `TasksView`, `TimelineView`, `WorkstreamsView` | their specs; `useAnnouncer.spec.ts` |
| `useFormErrors`, `useActionFailure` | 27 and 15 components; what they return is unchanged | `useFormErrors.spec.ts`, `useActionFailure.spec.ts`, and the views' specs |
| `useCopy` | `ItemPanel`, `TemporaryPasswordNotice` | `useCopy.spec.ts`, both specs |
| `personSearch` | `useMemberNames`, `EditTaskForm`, `EditRequirementForm`, `RequestApprovalDialog`, `AddMemberDialog`, `CreateProjectDialog`, `CreateOrgDialog`, `StaffView`, `OrgMembersView` | `PersonPicker.spec.ts`, and each one's view's spec |
| `useMemberNames`' `search` | `TasksView`, `RequirementsView`, `ActivityView`; new: `WorkstreamDialog`, `ProjectSettingsView` | their specs |
| `SelectField` (no `wide`) | every select; Lead was `wide`'s only user | `SelectField.spec.ts` |

**Timers kept as they are (R0b.2):** `FilterBar`'s typed-search timer, which waits for `SEARCH_DELAY_MS` too and
builds its text when it fires; and `NameSlugSettings`' arrival message, which sets `useSettingsSave`'s `done`,
which other code clears.

## Gates

- Before the reviews: `wl e2e` green (190 passed); `wl check --closing S5-C0b` green twice, the second on
  the tree the reviewers got (backend 10,077 passed, frontend 2,499, CLI 677; mutation testing had nothing
  to run). In between, the self-review's one fix: after a refused lead search, focus went to the `h1` even
  when the user had moved it elsewhere; it now moves only when it was dropped on `<body>`.
- After pass 1's fixes: `wl check --closing S5-C0b` green (frontend 2,504) and `wl e2e` green (192 passed).
- After pass 2's: `wl check --closing S5-C0b` green on the final code (backend 10,077, frontend 2,507, CLI
  677). `wl e2e`, run beside it, had one failure, `requirements.spec.ts:466` in light, at sign-in (over 5
  seconds), before any changed code; run again alone, green (192 passed).

## Reviews

One snapshot, both reviewers in parallel. No `security-reviewer`: the diff touches nothing on its list.
**Totals:** 11 findings: 8 fixed, 2 logged (TD-171, TD-172), 1 note kept and reported.

### Pass 1, `checkpoint-reviewer`: ready after fixes

| # | Severity | Area | Finding | Resolution |
|---|---|---|---|---|
| C1 | major | correctness | Two refused lead searches close together erased what was typed in Project settings: the first reload's end turned off the flag marking the second as ours, so its answer refilled both forms. Reproduced by the reviewer. | Fixed: `background` counts reloads. Test: "keeps what was typed through two refused lead searches, the reloads overlapping" |
| C2 | major (sabotage rule) | tests | Nothing tested that closing the filter popover drops a ticked box's message, now a second timer | Fixed: `FilterBar.spec.ts` "says nothing of a tick made just before the popover closes" |
| C3 | minor | design | Lead is back to 20rem, undoing an owner-ordered fix from S4-C21 (a name and email cut off) | Fixed: `PersonPicker` has `wide`, set on Lead. The other pickers keep 20rem |
| C4 | minor | lean | A blocked or danger link in the menu is supported, but unused and untested | Fixed: a link has only `label` and `to`; the row's settled details say so |

### Pass 1, `ui-reviewer`: pass with findings

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U1 | major | UI-FRM-12 | Typing over the lead, then Enter with no option highlighted, saved the project with no lead and said "Settings saved."; so did clicking Save. | Fixed in `PersonPicker`, for every caller: Enter over such text doesn't submit, and leaving the field puts back the choice. The rule is added to UI-FRM-12 (DL-493). Tests: `person-picker.spec.ts` (e2e), two in `PersonPicker.spec.ts` |
| U2 | minor | UI-FRM-3 | The help never says that an empty field means no lead, and says "no lead" while a name is being typed | Logged: TD-172 (the row keeps the texts; the owner's wording) |
| U3 | minor | UI-FRM-16 | As C3 | Fixed with C3 |
| U4 | minor | UI-TOK-4 | Lead's text is 14px beside 16px fields: PrimeVue's own size, in every such field already | Logged: TD-171 (the fix changes every PrimeVue field) |
| U5 | note | | Roster's and Users' menu items now have the other ⋯ menus' text size | Kept: one menu, one look. Reported to the owner |

Its coverage gaps: focus moved elsewhere during a refused search has a test now ("leaves focus where the
user moved it when a refused lead search takes the edit away"); the others are C2, C4, and U1.

**Fail-first proofs.** With the fixes' files put back as reviewed (for C2 the `quiet()` line, and for the
focus test the `<body>` check, taken out of them):

| Test | Without the fix | With it |
|---|---|---|
| `vitest run PersonPicker.spec.ts` › puts the choice back… | `expected null to deeply equal { user_id: 'u-ann', …(2) }` | passed |
| `vitest run ProjectSettingsView.spec.ts` › keeps what was typed through two refused… | `expected '' to be 'Typed description'` | passed |
| same › leaves focus where the user moved it… | `expected <h1 …(3)></h1> to be <a aria-current="page" …(2)></a>` | passed |
| `vitest run FilterBar.spec.ts` › says nothing of a tick… | `expected 'Me unticked.' to be ''` | passed |
| `wl e2e person-picker` | light: `Expected: "zz"`, `Received: ""` (the lead saved as none); dark: the lead already gone | 2 passed |

`PersonPicker.spec.ts` › "stays empty once emptied and left…" passes without the fix: it guards the fix
from putting back a choice the user removed.

**Siblings:** U1's cause is in the shared picker, so every caller is covered, `RequirementPicker` too (it
already put its choice back on leaving; Enter is new for it). C1: no other view has a true-or-false
reload flag (`grep` for `background`, `reloading`).

### Pass 2, `checkpoint-reviewer`: ready, no findings

It ran the real pickers in Chromium: Enter over typed text never submits; clicking Save puts the choice back
first; choosing by mouse or keyboard, an emptied field, and a dialog closed and opened again all behave.

### Pass 2, `ui-reviewer`: pass with findings

| # | Severity | Rule | Finding | Resolution |
|---|---|---|---|---|
| U6 | minor | UI-FRM-12 | Enter over typed text let PrimeVue close the list, and Down couldn't reopen it | Fixed: the key stops at the picker when no option is highlighted. Test: "keeps its list open on Enter with nobody highlighted…" (without the fix: `expected 'false' to be 'true'`), and a line in the e2e |
| U7 | minor | WCAG 4.1.3 | The choice was put back without being announced | Fixed: "Lead is still Liam Lewis.", in the picker's own live region. Test: "says the choice it puts back" (without: `expected '' to be 'Person is still Ann Lee.'`) |

Its gap, that nothing asserted `wide`, has a test: "gives the lead the whole width of the field" (without
`wide`: the class isn't there). Its cases for the manual pass (the mouse, a dialog closed and opened again)
are among those `checkpoint-reviewer` ran in a browser.

Two of `row-test-writer`'s files gained tests written by the session (step 5), none of its own changed:
`src/components/PersonPicker.spec.ts` is now `0c9b1c1312dff5bb7d9d22ee9ff5f6a6ccdb2506`,
`src/views/project/ProjectSettingsView.spec.ts` `4e71db6a56ba06b2638c2b196f571c7d523f9f75`.

### Sabotage checks (`checkpoint-reviewer`)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| A refused lead search moves focus to the `h1` when the form goes | Focus move off | "puts focus on the h1 when…" |
| A refused lead search reads the project again | Reload removed | that test, and "reads the project again when…" |
| Clearing the lead saves none | Clearing keeps the old id | "clearing the lead saves none" |
| Roster's and Users' buttons keep their name | `row` removed | 10 tests in `OrgMembersView` and `StaffView`, 2 in `UsersView` |
| `more` counts everyone on the server | Counted after `toPeople` | "personSearch leaves an empty q out and counts the rest" |
| Never a false "Copied" | Always `done` | 4 tests in `useCopy`, `ItemPanel`, `TemporaryPasswordNotice` |
| `WorkstreamDialog` searches its own project | Wrong key | "creates it with its lead from the project's members…" |
| Closing the popover drops a ticked box's message | `quiet()` removed | none (C2; caught now) |
| A blocked link doesn't navigate | Guard removed | none (C4; no such link now) |
| Text that names no one puts the choice back (pass 2) | Puts back no one | "puts the choice back when the text left behind names no one" |

## Cost

`uv run wl tokens 2026-12-26T02:55`, before the commit (input / cache creation / cache read / output):
main 118 / 316,058 / 12,716,000 / 80,336; checkpoint-reviewer 52 / 435,201 / 4,036,492 / 39,439;
row-test-writer 30 / 198,590 / 1,833,475 / 30,617; ui-reviewer 28 / 545,032 / 1,975,005 / 29,493; total
228 / 1,494,881 / 20,560,972 / 179,885

## Decisions

- **DL-493, a deactivated lead is named in the help, not badged, and an empty field means no lead.** Source:
  the row (T0b.5, "The 'No lead' option goes"; "Docs").
- **DL-493, in every people picker, text that names no one is never taken as no one.** Judgment, after U1;
  `RequirementPicker` already put its choice back.
- **A refused lead search that takes the form away moves focus to the `h1`.** Source: UI-FBK-13, by
  analogy with a dismissed alert.
- **The Lead field keeps its full width** (`PersonPicker`'s `wide`). Source: the owner's S4-C21 fix.
- **Beyond the row's files:** `SelectField` loses `wide`, unused now; `ItemActionsMenu`, `TaskDetail` and
  `RequirementDetail` name the menu's action type `RunAction` (no behavior). Source: "the smallest complete
  change" (DL-40).
- **The end-to-end step for the lead**, which the row left open. Judgment.
- **The guide's settings screenshot is retaken** though its page's text is unchanged: it shows the Lead field.
  Judgment.

## Open for the owner

- TD-172: the Lead field's wording. Recommended: "Who to ask about the project. It gives no extra
  permissions. Empty for no lead.", as the workstream dialog's help says it.
