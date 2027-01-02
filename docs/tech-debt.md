# Waterline — Tech-Debt Log

Every known shortcut, with its reason and the checkpoint or slice that will fix it. The goal is
an empty log (every entry resolved); nothing is left unrecorded. Open entries come first. A
resolved entry moves to **Resolved**, at the end, shrunk to its heading, Added, and Status
(DL-313); its full text stays in git history and in the review record that resolved it.

Entry format:

```
### TD-<n>: <short title>
- **Added:** <checkpoint ID>
- **What:** <the shortcut or gap>
- **Why:** <reason it was accepted>
- **Fix by:** <checkpoint or slice>
- **Status:** open | resolved in <checkpoint ID>
```

---

### TD-12: Password minimum is 8 characters
- **Added:** S1 planning (Sept 30, 2026)
- **What:** `rules/password_policy.py` requires 8 characters. NIST accepts 8 only alongside a
  second factor; 12 is the intended minimum.
- **Why:** v1 runs locally for a few users; the owner chose 8 for now.
- **Fix by:** Slice 8 (before the first non-local deployment, and by the end of v1 at the
  latest; re-target if deployment moves later): raise the minimum to 12, and at sign-in
  (the only time the plaintext is available) set `must_change_password` when the entered
  password fails the current policy, so existing short passwords are changed at next sign-in.
- **Status:** open

### TD-13: End-to-end tests run on Chromium only; no local HTTPS
- **Added:** S1 planning (Sept 30, 2026)
- **What:** Production cookie settings (`__Host-session`, `Secure`) are kept in dev and test.
  Chromium treats `http://localhost` as secure; WebKit has historically not, so Playwright runs
  Chromium only, and the dev server works only at `localhost` (not a LAN IP or custom
  hostname).
- **Why:** Avoids an insecure-cookie switch that could reach production (build plan,
  implementation decision 9); cross-browser coverage matters little for a few local users.
- **Fix by:** Slice 8 (before the first non-local deployment, and by the end of v1 at the
  latest; re-target if deployment moves later): local HTTPS for the dev server (e.g.
  mkcert with Vite's `https` option) and end-to-end runs on Firefox and WebKit.
- **Status:** open

### TD-14: The pre-deployment items in design-doc §4 wait for Slice 8
- **Added:** S1 planning (Sept 30, 2026)
- **What:** Design-doc §4, "Before the first non-local deployment", lists work with no slice
  of its own: sign-in throttling (`login_attempt`), password re-entry for sensitive actions, the nightly expired-session cleanup, per-org session
  lengths, the reverse proxy forwarding `Host`, re-evaluating the `Origin` check against an
  allowed-origins setting, the admin audit-event screen, general API rate limiting (per IP at
  the reverse proxy, per user in the app for expensive endpoints; 429 `rate_limited` with
  `Retry-After`; added Oct 5, 2026), and a compliant deployment for export-controlled data
  (design-doc §3.1; added Oct 5, 2026). (The password minimum, local HTTPS, and the CSP's inline
  styles have their own entries, TD-12, TD-13, and TD-87.)
- **Why:** v1 runs locally for a few users; none of these matter until the app is deployed.
- **Fix by:** Slice 8 (before the first non-local deployment, and by the end of v1 at the
  latest; re-target if deployment moves later): build each item in Slice 8, pre-deployment
  hardening (DL-393).
- **Status:** open

### TD-17: The app connects as the owner of its tables
- **Added:** S1-C1 (security review of the append-only follow-up)
- **What:** The app and Alembic use the same database URL, so the running app is the owner of
  every table (in Compose, `POSTGRES_USER`, a superuser). The `audit_event` append-only trigger
  (and, from S2-C3, `activity_log`'s, DL-193) stops ordinary `UPDATE` and `DELETE`, but SQL on the app's own connection could disable or
  drop the trigger first (or `TRUNCATE` the table), so the guard doesn't hold against, say, an
  injection.
- **Why:** v1 runs locally for a few users; splitting roles needs deployment-time setup
  (role creation, grants, a second URL) that isn't worth building before there's a deployment.
- **Fix by:** Slice 8 (before the first non-local deployment, with TD-14; re-target if
  deployment moves later): migrations run as the owner, the app as a role with only data rights
  on the app's tables (no `ALTER`, `DROP`, or `TRUNCATE`), with a test that the app's role can't
  disable the triggers.
- **Status:** open

### TD-19: npm advisory GHSA-vfj7-8cjw-p6xm (braces) is allowlisted
- **Added:** workflow review (DL-13, Oct 8, 2026)
- **What:** `wl audit` ignores GHSA-vfj7-8cjw-p6xm (high: stack-exhaustion denial of service
  in `braces` through deeply nested patterns), through its entry in `audit-allowlist.toml`.
  `braces` 3.0.3 comes only through `@vue/eslint-config-typescript` → `fast-glob` →
  `micromatch`, a dev dependency of the linter.
- **Why:** No fixed release exists: the advisory covers every `braces` version up to 3.0.3, the
  latest. npm's only "fix" downgrades `@vue/eslint-config-typescript` from 14.9.0 to 14.0.1.
  The vulnerable code only expands glob patterns from the repository's own ESLint
  configuration, never untrusted input, and never ships in the app.
- **Fix by:** Slice 5 (its tech-debt review); was S4-C21: still no fixed `braces` (3.0.3 is the latest) (owner, S4-C21 tech-debt review, Dec 21, 2026)
- **Status:** open

### TD-28: A user's name is one field, so username suggestions guess first and last names
- **Added:** design change DL-66 (Oct 10, 2026)
- **What:** `user.name` is a single column, so the username suggestion (DL-66) takes the first and
  last word as first and last name. That guesses wrong for names like "Mary Ann van der Berg"
  (`mary-berg`), and gives nothing for a name with no Latin letters. Split the name into first-name
  and last-name fields (schema, API, forms, the suggestion rule, and existing rows).
- **Why:** the owner accepted the guess for now; the split touches the built `user` model and every
  form that edits a name.
- **Fix by:** Slice 8 (before the first non-local deployment, so no real accounts need their names
  split)
- **Status:** open

### TD-29: An account action's rank check reads the target's memberships without a lock
- **Added:** S1-C10
- **What:** `UserService.load` reads the target's memberships for the rank rule with no lock, so
  a role grant committing between the check and the action's commit can raise the target above
  the actor: an org admin's password reset could land on someone just made a workspace admin,
  handing the org admin a temporary password for a higher-ranked account (S1-C10 security
  review). The fix locks the target's user row before the memberships are read and makes every
  workspace and org role grant (the roster's add, create, role change, and handover) lock the
  same row, in one order with the owners' locks so a deactivation and a role change can't
  deadlock; with a race test.
- **Why:** the window is narrow and not attacker-controlled (the promotion is someone else's
  action), each reset ends the target's sessions and is audited, and the lock order needs its own
  design across the roster and the account actions.
- **Fix by:** Slice 8 (before the first non-local deployment, with "password re-entry for
  sensitive actions")
- **Status:** open

### TD-42: The own-row reset is hidden by a client-side check
- **Added:** S1-C15
- **What:** the server refuses an admin's reset of their own password (403, S1-C4 security
  review), but `allowed_actions` still carries `user.manage` on their own row, so
  `AccountActions` hides "Reset password" by comparing the row's id with the signed-in user's: a
  copy of a server rule in the client (frontend/CLAUDE.md).
- **Why:** removing it needs a separate authorization action for the reset, which `allowed_actions`
  leaves out on one's own row: a design change in `app/authz/` with spec tests, outside S1-C15
  (owner decision, S1-C15 review).
- **Fix by:** Slice 8 (the pre-deployment hardening; re-checked at S3-C33, still in place) (owner, S3-C33 tech-debt review, Dec 9, 2026); the split comes back only as a design change (DL-73)
- **Status:** open

### TD-63: Settings saves are last-save-wins, with no optimistic lock
- **Added:** S1-C17 (repo-auditor's question)
- **What:** project, org, and workspace settings have no version check, so when two admins change
  the same field, the later save wins without either seeing the conflict. (TD-56 covers fields
  the saver didn't change.)
- **Why:** the owner judged it not an issue at Slice 1's scale.
- **Fix by:** Slice 8 (before the first non-local deployment) (owner, S2-C22 tech-debt review, Nov 8, 2026): still no issue at v1's scale
- **Status:** open

### TD-64: One action registry for every area
- **Added:** DC-2026-10-22 (DL-151)
- **What:** every area's actions are registered in one file, `authz/actions.py` (263 lines with
  Slice 1's actions), rather than per-area policy files; it grows with every area.
- **Why:** the owner kept the one registry Slice 1 built (DL-151), and expects it will likely
  need splitting as the app grows.
- **Fix by:** Slice 5 (its slice-end tech-debt review, and each one after: split it into per-area files once it passes about 600 lines, 471 at S3-C33 and S4-C21, or a slice-end audit recommends it) (owner, S4-C21 tech-debt review, Dec 21, 2026)
- **Status:** open

### TD-70: The requirement tree stops at 2,000 rows
- **Added:** S2-C5
- **What:** `GET /api/projects/{key}/requirements` returns at most 2,000 requirements in
  `(rank, id)` order, with `truncated: true` above it (DL-159). The cut is by rank across every
  level, so a truncated tree can hold a child whose parent was left out, and a requirement moved
  to the bottom of its level can fall past the cut and leave the tree on the next load (DL-256).
- **Why:** the tree is a ranked view, returned whole for drag-and-drop (build plan, "API
  conventions"); the owner judged 2,000 more than enough for v1 (DL-159), and accepted the moved
  row's case (DL-256).
- **Fix by:** Slice 9 (the end of v1), or sooner when a project nears 2,000 requirements: then paged (DL-159); reviewed (owner, S2-C22 tech-debt review, Nov 8, 2026)
- **Status:** open

### TD-76: The revision feed has no `(requirement_id, id)` index
- **Added:** S2-C9
- **What:** the build plan's feeds have `(scope, id)` indexes ("API conventions"); the revision
  list (`GET …/requirements/{number}/revisions`) is served by `requirement_revision`'s
  `UNIQUE(requirement_id, revision_number)` index and sorts the requirement's revisions by `id`.
- **Why:** a requirement has tens of revisions, not thousands, so the sort is cheap; an index is
  a migration for no measured gain.
- **Fix by:** Slice 9 (the end of v1), or sooner if a requirement's revisions number in the thousands: the index (owner, S2-C22 tech-debt review, Nov 8, 2026)
- **Status:** open

### TD-79: Each approver costs about eight queries
- **Added:** S2-C10 (checkpoint-reviewer finding 5)
- **What:** creating an approval request checks each approver in turn: `hold_access` (four
  queries), the user, and their authorization context (three), so 50 approvers are about 400
  round trips, made while the requirement is locked.
- **Why:** bounded by the 50-approver cap (DL-226), and a request names a handful in practice; a
  batched version needs `hold_access` and `authz_context` for many users at once, which nothing
  else needs yet.
- **Fix by:** Slice 9 (the end of v1), or sooner if requests name many approvers: batch the holds and the contexts (owner, S2-C22 tech-debt review, Nov 8, 2026)
- **Status:** open

### TD-83: A request created while someone loses access can deadlock with the change
- **Added:** S2-C13 (owner decision, DL-235)
- **What:** a path that takes someone's access away locks the projects of their pending rows and
  requests first, makes the change, then looks again (`ApprovalService.replace_for`) and locks
  the project of any request created in between. A removal "with their projects" also locks,
  in `ProjectRepository.memberships_in`, the project of a membership added after it read their
  projects (the add committed while the removal waited on their org or staff row). Those are
  the two places a project is locked after a person's rows. A request naming them in such a
  project, holding it and waiting on their rows, can deadlock with the change. Postgres aborts
  one of the two, and nothing it did is kept: since S3-C0s a 503 with `Retry-After: 1`, which
  the client may retry, not yet retried by the server.
- **Why:** the window is a request created in the same moments as the person's removal,
  deactivation, or role change; the owner accepted it rather than a retry (DL-235).
- **Fix by:** Slice 8 (before the first non-local deployment): retry once on a deadlock, or confirm the window is still rare (owner, S2-C22 tech-debt review, Nov 8, 2026)
- **Status:** open

### TD-84: Finding a requester's pending requests has no index
- **Added:** S2-C13 (checkpoint-reviewer finding 4)
- **What:** `ApprovalRepository.projects_with_pending` filters `approval_request` on
  `requested_by` and `status`, and no index starts with `requested_by`, so each removal, role
  change, deactivation, or revocation scans the table twice (the lock and the look again). The
  table only grows: requests are cancelled, never deleted.
- **Why:** negligible at the expected volumes (one firm's requests); an index is a schema change,
  which goes through a design change (schema-doc).
- **Fix by:** Slice 9 (the end of v1), or sooner if `approval_request` grows large: an index on `(requested_by, status)`, through a design change (owner, S2-C22 tech-debt review, Nov 8, 2026)
- **Status:** open

### TD-86: An npm override pins `minimatch`
- **Added:** `658e50b` (`chore(deps):`, Oct 31, 2026; logged after the fact)
- **What:** `frontend/package.json` has an `overrides` entry pinning `minimatch` 11.0.31, past the
  versions its parent packages (ESLint, typescript-eslint, `@redocly/openapi-core`) ask for, to
  clear `wl audit` (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4). `glob`'s override went on Dec 31,
  2026: `js-beautify` 2.1.0 asks for a fixed one itself (GHSA-w4g8-mp59-hhc3)
- **Why:** the parents hadn't released versions that pull the fixed ones; an override silently
  outlives its need, so it's logged here.
- **Fix by:** Slice 5 (its tech-debt review), and at any dependency bump before it: remove the override, reinstall, and rerun `uv run wl audit`; was S4-C21: still needed (removing it brings back the `minimatch` advisories; retried Dec 31, 2026: 9 moderate) (owner, S4-C21 tech-debt review, Dec 21, 2026)
- **Status:** open

### TD-87: The CSP allows inline styles
- **Added:** DC-2026-11-02b (DL-246)
- **What:** the Content-Security-Policy has `style-src 'self' 'unsafe-inline'`, so an injected
  `<style>` or `style` attribute isn't blocked; scripts stay `'self'` only.
- **Why:** PrimeVue and the Vite dev server inject `<style>` tags, and a nonce needs a server
  that mints one per response; the Vite dev server is the only one today.
- **Fix by:** Slice 8 (before the first non-local deployment): its server sends the policy
  (`contentSecurityPolicy`, `frontend/vite.config.ts`, today sent only by the Vite dev server)
  with a per-response nonce (PrimeVue's `csp.nonce`, Vite's `html.cspNonce`) in place of
  `'unsafe-inline'`, if it can mint one
- **Status:** open

### TD-89: Opening branches near the 2,000-row cap pauses the page
- **Added:** DC-2026-11-02f (DL-253)
- **What:** PrimeVue TreeTable re-renders every visible row each frame, so a tree open near the
  cap pauses: "Expand all" took about 5.5 s to show 2,000 rows, with single pauses of up to about
  0.8 s. Since DL-271 and DL-272, "Expand requirement" opens no more than 500 rows under a
  requirement beyond its first level (TD-93), but opening branches by hand can still reach the
  cap, and so can a filtered tree, which shows every branch open at once (DL-441): a filter
  matching close to 2,000 requirements draws them all in one go.
- **Why:** v1 projects are far below the cap; a fix (virtual scrolling, or a widget that draws
  only the rows in view) is a widget change.
- **Fix by:** Slice 9 (the end of v1), or sooner if a project nears 1,000 requirements:
  measure again with the largest real project, and change the tree's rendering only if one
  nears the cap
- **Status:** open

### TD-98: The session list shows the 200 most recently active sessions only
- **Added:** S2-C21b
- **What:** Account settings' Sessions asks for one page of 200, the API's page limit, and never
  for the next, so a user with more live sessions doesn't see the rest, and "This session" may
  be among them. Sign out other sessions still ends all of them.
- **Why:** a user has a handful of live sessions (each ends after 7 idle days); paging a list
  nobody fills is code with no use yet.
- **Fix by:** Slice 9 (the operations screen), or sooner when someone has more than 200 live
  sessions: page the list (`Pagination`, `useListQuery`)
- **Status:** open

### TD-104: The documentation has no search of its own
- **Added:** DC-2026-11-09-s2-retro-and-ui-polish (DL-342)
- **What:** the reader's guide (from S3-C0g) has no docs-only search.
- **Why:** deferred by the owner: the guide is small enough to browse from its nav, and Slice
  7's site-wide search covers the docs.
- **Fix by:** Slice 7 (the site-wide search): revisit a docs-only search as the docs grow
- **Status:** open

### TD-115: The org add's projects step shows only the first 200 projects
- **Added:** S3-C0m
- **What:** the add-person dialog's **Add to projects** loads one page of
  `GET …/member-projects` at the list cap (200, `MAX_LIMIT`), by name; an org with more live
  projects can't pick the rest there, and nothing says so. They can still be added from each
  project's Members.
- **Why:** an org with 200 live projects is past v1's expected size (the cap matches the add's
  `projects` limit, `MEMBER_PROJECTS_MAX`).
- **Fix by:** Slice 7 (search): a filter on the step, or a "more" note, if an org nears it
- **Status:** open

### TD-116: npm advisory GHSA-fc5q-39xc-vjpf (picomatch) is allowlisted
- **Added:** `chore(deps)` after DC-2026-11-17b (Nov 17, 2026)
- **What:** `wl audit` ignores GHSA-fc5q-39xc-vjpf (high: a regular-expression denial of service
  in `picomatch`), through its entry in `audit-allowlist.toml`. `picomatch` comes only through
  dev tooling: `vite`, `vitest`, `vue-router`'s build plugin, `vue-tsc`, and
  `@vue/eslint-config-typescript` → `fast-glob` → `micromatch`.
- **Why:** No fixed release exists: the advisory covers every `picomatch` version up to 4.0.7, the
  latest. npm's only "fix" is a major `vitest` downgrade. The vulnerable code only matches glob
  patterns from the repository's own build, test and lint configuration, never untrusted input,
  and never ships in the app.
- **Fix by:** Slice 5 (its tech-debt review), or sooner when `wl audit` shows a fixed release; was S4-C21: still none (4.0.7 is the latest) (owner, S4-C21 tech-debt review, Dec 21, 2026)
- **Status:** open

### TD-139: The backlog's Home and End stop at the drawn rows
- **Added:** S3-C19 (ui-reviewer notes)
- **What:** PrimeVue DataTable's Home and End move focus to the first and last **drawn** row, so
  in a long virtual backlog End stops at the drawn window's edge, not the last task
- **Why:** not a guide rule: Home and End aren't required of a table (the Move menu is the way
  to move), and it needs a real browser with a long backlog to judge
- **Fix by:** S5-C16 (placed in S5-C0); was Slice 5's manual pass, on a backlog longer than the drawn window (the dev data's 7 tasks are all drawn, so End reached the last one); was S4-C21. Its drop line, the other half, was fixed with TD-157 in S4-C21 (owner, S4-C21 tech-debt review, Dec 21, 2026)
- **Status:** open

### TD-140: The backlog's Requirement filter offers only the requirements list's first 2,000
- **Added:** S3-C20a (ui-reviewer note)
- **What:** the Requirement filter's options are the requirements list (DL-428), complete only up
  to its cap (DL-159); past it a requirement can't be chosen and a link naming one reads
  "Requirement: Unknown", with nothing saying why (the list's `truncated` is not read)
- **Why:** no project is near 2,000 requirements in v1; server-side search (`q` on the list) was
  the option the owner didn't choose for now (DL-428)
- **Fix by:** Slice 7 (search), or earlier if a project nears the cap
- **Status:** open

### TD-142: The board's Done tasks count toward the task list's 2,000
- **Added:** S3-C21 (Impeccable critique)
- **What:** the board asks for every task but Cancelled (DL-430), so a project's Done tasks
  count toward the list's 2,000 (DL-159); past it the board shows the first 2,000 in rank order,
  which can leave open tasks off it (the note above it says to narrow it)
- **Why:** no v1 project is near 2,000 tasks; the owner kept every Done task until sprints (DL-430)
- **Fix by:** Slice 6 (its planning places the board opening on the active sprint, DL-487); was Slice 5 (owner, S5-C0, Dec 24, 2026)
- **Status:** open

### TD-148: Saved filters show the first 200 only
- **Added:** S3-C32
- **What:** Account settings' Saved filters asks for one page of 200, the API's page limit, and
  a list's Saved filters menu the first 200 of that list's; neither asks for the next page, so
  a user with more doesn't see the rest
- **Why:** a user saves a handful per list; paging a list nobody fills is code with no use yet
  (as TD-98)
- **Fix by:** Slice 9 (the operations screen), or sooner when someone has more than 200: page
  the Account table (`Pagination`, `useListQuery`) and give the menu a search
- **Status:** open

### TD-150: Raising a project's restriction updates its items one row at a time
- **Added:** S3-C33
- **What:** `lift_items` (`app/services/project.py`) sends one `UPDATE` per item stored below
  the new level, inside the request that raised the project
- **Why:** correct and locked; slow only on a project with thousands of items below the new
  level, which no project has yet (repo-auditor, S3-C33, minor)
- **Fix by:** Slice 8 (one set-based `UPDATE` per model, with one log entry per item kept)
- **Status:** open

### TD-162: The board cuts off its last column at 1100px without a hint
- **Added:** S4-C21
- **What:** at 1100px the board's Done column is cut off at the right edge, with nothing saying the board scrolls sideways (SVAR's board, UI-SVR)
- **Why:** found by S4-C21's Impeccable critique (part A) of the screens G4 changed; the owner logged it for Slice 5 rather than change a screen at the slice's end (Dec 21, 2026)
- **Fix by:** S5-C0l (placed in S5-C0)
- **Status:** open

### TD-163: Activity has no day headings
- **Added:** S4-C21
- **What:** Project settings › Activity is a flat list: a lead asking what changed this week reads each row's time, and a burst of edits to one item takes a row each; day headings over the feed (and History's) would fix the first (UI-TBL-9)
- **Why:** found by S4-C21's Impeccable critique (part A) of the screens G4 changed; the owner logged it for Slice 5 rather than change a screen at the slice's end (Dec 21, 2026)
- **Fix by:** S5-C0l (placed in S5-C0)
- **Status:** open

### TD-164: Trash filters with a native select, not the filter bar
- **Added:** S4-C21
- **What:** Project settings › Trash's Type filter is a native select from S2-C21, while its sibling tabs (Members, Activity) use the filter bar (UI-TBL-10); it also shows above an empty trash
- **Why:** found by S4-C21's Impeccable critique (part A) of the screens G4 changed; the owner logged it for Slice 5 rather than change a screen at the slice's end (Dec 21, 2026)
- **Fix by:** S5-C0l (placed in S5-C0)
- **Status:** open

### TD-165: My work's tiles fill a phone's first screen
- **Added:** S4-C21
- **What:** at 390px My work's four summary tiles stack about 420px tall, zeros included, before any work shows; a 2×2 grid at small widths, or quieter zero tiles, would fix it
- **Why:** found by S4-C21's Impeccable critique (part A) of the screens G4 changed; the owner logged it for Slice 5 rather than change a screen at the slice's end (Dec 21, 2026)
- **Fix by:** S5-C0l (placed in S5-C0)
- **Status:** open

### TD-167: The Timeline doesn't mark overlapping phases
- **Added:** S4-C21
- **What:** the Timeline is a table: a phase starting before the one above ends ("Test – Pre-Architecture" from Dec 15 under "Planning" to Dec 31) shows nothing; the Gantt chart is v2 (DL-199), so this is a hint only, if wanted
- **Why:** found by S4-C21's Impeccable critique (part A) of the screens G4 changed; the owner logged it for Slice 5 rather than change a screen at the slice's end (Dec 21, 2026)
- **Fix by:** S5-C10 (placed in S5-C0)
- **Status:** open

### TD-170: mutmut crashed in its clean run, before any mutant
- **Added:** S5-C0a
- **What:** in the first `wl check --closing S5-C0a`, `mutmut run` died with a segmentation fault (exit 139) in its clean run, reading an environment variable (`get_mutant_under_test`) inside `tests/unit/rules/test_rank_limits.py` › `test_10000_drops_just_after_one_rank_still_give_a_rank_between`. The stack's top is in `docs/reviews/s5/S5-C0a.md`. Again in S5-C0d's second and third gates, each time elsewhere: in Hypothesis's `choices_to_bytes` under `test_approval_policy.py` › `test_the_outcome_doesnt_depend_on_the_rows_order`, then in `get_mutant_under_test` under `test_rank.py` › `test_rank_between_neighbors_after_many_edge_inserts_sorts_strictly_between`
- **Why:** a native crash, as TD-151's, which asked for a new entry if it came back. Probably this workstation's CPU, not the tool (the owner's diagnosis, Dec 30, 2026; no crash in any run with its turbo off): in S5-C0d `alembic` crashed too, in the end-to-end stack's container, on another Python build (3.14.8, not 3.14.4), and TD-152's failure came back (`database disk image is malformed` while combining coverage, though every file on disk then passed SQLite's integrity check). The gate stops red, so it can't hide a surviving mutant, and a rerun is the workaround
- **Fix by:** S5-C16 (the slice's tech-debt review)
- **Status:** open

### TD-173: A password check that fails for want of memory says the password is wrong
- **Added:** S5-C0d
- **What:** `verify_password` (`app/core/security.py`) turns every Argon2 `VerificationError` into a non-match, so a correct password is refused as "The email or password is incorrect." when the hash can't allocate its memory (shown by capping a process's memory: `VerificationError: Memory allocation error`, not `VerifyMismatchError`). Found while looking into one failure of `test_the_manual_pass_prints_that_it_built_its_states` in S5-C0d's first gate; that failure's own cause isn't known, and may be the workstation's (TD-170)
- **Why:** older than the row, which moves item loading only, and authentication code gets its own review; it fails closed, so nobody gets in who shouldn't
- **Fix by:** S5-C16 (the slice's tech-debt review)
- **Status:** open

### TD-174: Some icon buttons' names still show on hover only
- **Added:** S5-C0e
- **What:** the filter bar's Remove (two), List settings, the breadcrumbs' "…", a password's Show and Hide, and a requirement's Show subtasks have a native `title`, which keyboard focus never shows; UI-FRM-17 asks for both. Each has its accessible name.
- **Why:** the row covers only the buttons that had PrimeVue's tooltip, and leaves every other `title` alone (UI review)
- **Fix by:** S5-C16 (the slice's tech-debt review): `v-tip` in place of each `title`, and UI-FRM-10's wording for the password's
- **Status:** open

### TD-175: Four pages keep a doubled gap under their header
- **Added:** S5-C0f
- **What:** an empty `SuccessStatus` sits in the page's `gap-6` column on Trash, My work, Timeline, and an organization's projects, so 48px show where the people pages have 24. Trash shows it most, a tab beside Members.
- **Why:** the row names the people pages and Organizations only (UI review)
- **Fix by:** S5-C16 (the slice's tech-debt review): the people pages' `not-empty:-mb-3 empty:-mb-6`
- **Status:** open

### TD-176: A long project menu's top edge is off a phone's screen
- **Added:** S5-C0g
- **What:** at 390 by 800 px with a long list, the project menu is 516px high and opens upward from the selector, its top 10px above the page (only its padding there; more on a shorter screen). `LinkPopover`'s list is capped at `max-h-80` whatever the screen's height.
- **Why:** older than the row, which leaves the height as it was; found while looking at the row's change
- **Fix by:** S5-C16 (the slice's tech-debt review): cap the list by the screen's height too
- **Status:** open

### TD-177: The two menus' other links can be current with no visible mark
- **Added:** S5-C0g
- **What:** `RouterLink` itself sets `aria-current="page"` on an exact match: on an organization's Members page, the menu's Members link is announced as the current page but looks like the others (UI-TOK-9). On an organization's project list with no project selected, "All projects" gets it, and `LinkPopover` then opens with focus there, not on the first project.
- **Why:** older than the row, whose text covers the current organization's and project's rows only (UI review)
- **Fix by:** S5-C16 (the slice's tech-debt review): the sidebar's mark on the current link, and focus by `a[aria-current="true"]`
- **Status:** open

### TD-178: Stepping down on a project with Show deactivated on may lose focus
- **Added:** S5-C0h
- **What:** a project admin who steps down with Show deactivated on starts a second list load once the project read turns the toggle off; if that read answers before the list, the focus check in `RosterPage`'s `roleChanged` runs before the second load takes away the row's menu, and focus falls to `<body>` (UI-FRM-14)
- **Why:** found by the UI review's second pass from the code, not reproduced; it needs that toggle and that order of answers, and the change itself is saved
- **Fix by:** S5-C16 (the slice's manual pass checks it: stepping down on a project, the toggle on)
- **Status:** open

### TD-179: A key held down on a menu's item opens the menu again
- **Added:** S5-C0i
- **What:** PrimeVue's `Menu` puts focus back on its button before it runs the item chosen with Enter or Space, so the
  key's repeats press the button and the menu opens again (Move, the ⋯ and Actions menus, the user menu). The choice
  itself runs once. The filter bar's own buttons ignore a key's repeats (`FilterBar.vue`, `onHeldKey`)
- **Why:** found by S5-C0i's UI review (pass 2), confirmed on Move in Chromium; older than the row, and Esc closes it
- **Fix by:** S5-C16
- **Status:** open

### TD-180: A backlog row is a pixel taller than the scroller assumes
- **Added:** S5-C0j
- **What:** a row in the backlog is 49px (its 48 and the line under it), and the virtual scroller's `itemSize` is 48, so over a long list the place it scrolls to drifts by a pixel a row
- **Why:** the same before the row, which changed the drag handle; found while measuring that the larger handle doesn't grow a row
- **Fix by:** S5-C16 (with TD-139, which needs the same long backlog in a real browser)
- **Status:** open

### TD-181: A description that outgrows its line by text spacing alone has no Show more
- **Added:** S5-C0j
- **What:** a subtask's one-line description is measured when its box changes size. A reader's own wider letter or word spacing, applied after the page loads, can push a text that just fitted onto a hidden second line without changing the box, so no "Show more" appears (WCAG 1.4.12) until the panel or window is resized
- **Why:** found by S5-C0j's UI review (pass 2), confirmed in Chromium; observing the text inside instead doesn't help, as the browser clamps its height too
- **Fix by:** S5-C16 (the slice's manual pass applies the spacing override)
- **Status:** open

### TD-182: A restriction saved from an out-of-date page removes a category added since
- **Added:** S5-C0k
- **What:** the restriction endpoints replace the level and every category, with no version check, and the screens send back the categories as last read. One added through the API after the page was read is removed by the next save of someone who may lower the restriction, `export_controlled` on a project included; someone who may only raise gets a 403 and a fresh read
- **Why:** older than the row (security-reviewer, S5-C0k, minor), which hid the categories, so the person saving can't see it happen. Only the API sets a category, and the change is logged. The fix changes the endpoints, which the row leaves out: `categories` optional in the three restriction requests, and, left out, the stored ones kept, read under the lock already taken
- **Fix by:** S5-C16 (the slice's tech-debt review)
- **Status:** open

## Resolved

### TD-1: pre-commit has no frontend or generated-file hooks
- **Added:** S0-C1
- **Status:** resolved in S0-C7 (Prettier and ESLint hooks on the frontend; `openapi-fresh` and
  `client-fresh` hooks fail when a generated file differs from what `wl gen-client` produces)

### TD-2: The 100% authz/rules coverage gate runs only through `wl`
- **Added:** S0-C1
- **Status:** resolved in S1-C3 (a `pytest_runtestloop` hook in `tests/conftest.py` fails the
  session below 100% for `app/authz/` and `app/rules/`; the CLI's separate `coverage report`
  step is gone, so `uv run pytest` and `wl backend test` give the same result)

### TD-3: A service cycle through `jobs/` isn't caught by import-linter
- **Added:** S0-C1
- **Status:** resolved in the Claude configuration change after S0-C2: the service layers
  contract checks import chains through any module, so a lower service reaching a higher one
  through `jobs/` breaks it (`lower-service-reaches-higher-through-jobs` in
  `tests/unit/test_import_contracts.py`).

### TD-4: The concurrency fixture can't yet support real race tests
- **Added:** S0-C2 (reopened at S0-C4)
- **Status:** resolved in S1-C2 (`run_in_parallel` with a start barrier and a time limit; a
  concurrency engine with a 25-connection pool and `lock_timeout`; `committing_factories`; an
  empty-tables check after every concurrency test, with a wiring test run in its own pytest
  process; the allocation race tests fail against a read-then-write allocator)

### TD-5: Factories generate random strings, not realistic fake values
- **Added:** S0-C2
- **Status:** resolved in S1-C1 (every model factory sets realistic Faker values: names,
  lowercase emails, slug-format usernames and slugs, project keys; tested in
  `tests/integration/test_factories.py`)

### TD-6: No gated check that `env.py` applies the autogenerate filter
- **Added:** S0-C4
- **Status:** resolved in S0-C5 (`test_models_and_migrations_have_not_drifted` runs
  `alembic check` through `env.py`; removing the filter fails it)

### TD-7: `direct_update` moves `updated_at` for rank writes
- **Added:** S0-C5
- **Status:** resolved in S0-C6 (`direct_update(..., touch_updated_at=...)`, a required
  keyword; tests for both rank and counter writes)

### TD-8: `session.get()` returns an object soft-deleted in the same session
- **Added:** S0-C5
- **Status:** resolved in S1-C1 (`get_by_id` in `app/repositories/base.py` always queries;
  tested against an object soft-deleted earlier in the same session)

### TD-9: Unhandled exceptions return a plain-text 500
- **Added:** S0-C6
- **Status:** resolved in S0-C7 (`UnhandledErrorMiddleware` in `app/core/errors.py`: 500
  `internal_error`, logged with its traceback; tests in `tests/api/test_errors.py`)

### TD-10: Pinia is installed but not yet proven wired
- **Added:** S0-C7
- **Status:** resolved in S1-C14 (`main.ts` mounts `createWaterlineApp()`, and
  `src/app/router.spec.ts` "resolves the current-user store through the Pinia instance it
  installs (TD-10)" signs in through that app and reads the store from its Pinia)

### TD-11: Dev containers run as root
- **Added:** S0-C7
- **Status:** resolved in S1-C17 (the tooling change DC-2026-10-21c, before its commit)

### TD-15: No branch protection on `main`
- **Added:** S0-C8
- **Status:** resolved in DC-2026-10-08b (the repository is public; GitHub rulesets require a
  pull request with a green `wl check` on `main`, and block force-pushes and deletion on every
  branch, DL-27)

### TD-16: The service-layer contract doesn't list `my_work`
- **Added:** journey decisions (Oct 7, 2026)
- **Status:** resolved in S1-C11 (`(my_work)` is in the layer-1 entry)

### TD-18: No property-based test for number allocation yet
- **Added:** S1-C2
- **Status:** resolved in S1-C3 (`test_any_interleaving_numbers_each_sequence_1_2_3`; an
  allocator that ignores the prefix fails it)

### TD-20: What the git guard can't see
- **Added:** DC-2026-10-08 (review passes 3, 6, and 7; narrowed by DC-2026-10-08b and DL-31)
- **Status:** resolved in DC-2026-11-18b, accepted by the guard's stated scope (DL-391): evasion
  (a script, a shell startup file, a redirect built at run time) is out of it, and GitHub's
  rulesets (DL-27), CI, and `wl check`'s repository-state step cover it

### TD-21: A user-level audit event's workspace is null when it's ambiguous
- **Added:** S1-C6
- **Status:** resolved in DL-48: left as it is until a second workspace is needed (the owner,
  after S1-C7), when the rules for several workspaces are decided (design-doc §4)

### TD-22: The spec tests check list scoping through their own copy of `scope_clause`
- **Added:** S1-C7
- **Status:** resolved in S1-C8 (the spec test uses `scope_clause`, and `scope_filter` is gone;
  owner-approved)

### TD-23: A race on the staff add reports its error on `user_id`
- **Added:** S1-C8
- **Status:** resolved in S1-C15 (the add race in S1-C12: `already_member` on the field the
  request used, `email` or `user_id`, through `Roster.add_user`'s `loc`, DL-80). The web forms
  read a field error by the end of its `loc`, so the nested create's race lands on the right field
  either way: the create-org dialog sends a bare `email` or `username` to the new owner's fields,
  with a test for each location

### TD-24: An intermittent Hypothesis error in an identifier property test
- **Added:** S1-C8
- **Status:** resolved in S1-C10 (it didn't recur in S1-C8a to S1-C10: closed with that note)

### TD-25: A rare deadlock between a staff change and an owner being added
- **Added:** S1-C8a
- **Status:** resolved in S1-C9 (staff and org members share one roster, `services/roster.py`;
  adding an owner takes the owners' lock first, proven by
  `test_adding_an_owner_queues_behind_a_change_holding_the_owners_lock`)

### TD-26: A no-op role change ignores `new_owner_id`, even an invalid one
- **Added:** S1-C8a
- **Status:** resolved in S1-C15: the role dialog sends nothing when the role is unchanged, so
  `new_owner_id` never travels with a no-op (`ChangeRoleDialog.spec.ts`, sabotage-checked)

### TD-27: Deactivation must wait behind a handover
- **Added:** S1-C8a
- **Status:** resolved in S1-C10 (a deactivation locks the owners of every workspace and org the
  user belongs to before its guard, proven by
  `test_a_deactivation_queues_behind_a_handover_to_the_same_person`)

### TD-30: Older race tests assert inside their task group
- **Added:** S1-C11
- **Status:** resolved in S1-C12 (`refusal()` and `refusal_types()` in
  `tests/support/concurrency.py` record a task's refusal as a value; the account, workspace, and
  auth race tests use them, and the versioning race test records its outcome with `suppress`; each
  asserts after its task group closes)

### TD-31: Other locked mutations check rights against the role loaded before the lock
- **Added:** S1-C13
- **Status:** resolved in DC-2026-11-19, accepted by the concurrency policy (`backend/CLAUDE.md`,
  DL-393): authorization uses the context loaded at the start of the request, and no lock or hold
  is added to close an authorization-freshness window

### TD-32: No page handles a 404 yet
- **Added:** S1-C14
- **Status:** resolved in S1-C14a: the project home shows the not-found page for an API 404, and
  an org page for an org slug the user doesn't see

### TD-33: A failed sign-out from the header says nothing
- **Added:** S1-C14
- **Status:** resolved in S1-C14a: the user menu's (and the no-access page's) sign-out reports a
  failure in an alert (`useSignOut`)

### TD-34: The new-password help can't show the minimum length
- **Added:** S1-C14
- **Status:** resolved in S1-C14a: `GET /api/auth/password-policy` and `PasswordRequirements`, on the
  forced change and account settings

### TD-35: The pending spinner's speed isn't a token
- **Added:** S1-C14
- **Status:** resolved in DL-92: a guide exception (UI-TOK-7); the spinner keeps `animate-spin`,
  to revisit if more animations need it

### TD-36: Route focus also moves on a query-only navigation
- **Added:** S1-C14
- **Status:** resolved in S1-C14a: a query-only navigation moves neither focus nor the title; the list
  announces its count instead

### TD-37: My work has no "see all" for its sections
- **Added:** S1-C14a
- **Status:** resolved in S3-C29 (Approvals, Assigned to you, and Waiting for your review show the rest in place, DL-447)

### TD-38: The project selector lists an org's first 200 projects
- **Added:** S1-C14a
- **Status:** resolved in S3-C17: the selector opens on the first 50 and its filter searches the
  org's projects on the server (`?q=`), saying "Showing 50 of 312" when more match (DL-422)

### TD-39: No `PageHeader` component yet
- **Added:** S1-C14a
- **Status:** resolved in S1-C15: `PageHeader`, on the admin pages and the earlier pages (My work,
  an org's projects, account settings, no access, sign in, change password). The project home
  keeps its project header (UI-SHL-6), and the status and not-found pages their own headings

### TD-40: An unavailable My work section fails the whole page
- **Added:** S1-C14a
- **Status:** resolved in S2-C14: each section's query runs in its own savepoint
  (`MyWorkService._section`), and the page gives the projects section its own error state, keyed
  on its failed loads in a row of either kind (the request or the section), so another section's
  failure leaves it showing

### TD-41: Pickers of people load the first 200
- **Added:** S1-C15
- **Status:** resolved in S3-C17: the replacement-owner, org-owner, and first-admin pickers are
  the shared searchable `PersonPicker` on their lists' `?q=` (DL-422)

### TD-43: The two settings forms repeat their save handling
- **Added:** S1-C15a
- **Status:** resolved in S1-C16a

### TD-44: The first-admin picker lists only the org's members
- **Added:** S1-C16 (DL-112)
- **Status:** resolved in S2-C0c

### TD-45: The project header doesn't mark a deactivated lead
- **Added:** S1-C16
- **Status:** resolved in S1-C16a

### TD-46: The other create dialogs don't reload `/me` after a 403
- **Added:** S1-C16
- **Status:** resolved in S1-C16b

### TD-47: The older dialogs' alerts drop focus when dismissed
- **Added:** S1-C16a
- **Status:** resolved in S1-C16b

### TD-48: A change to export control made elsewhere isn't picked up by an open add dialog
- **Added:** S1-C16b (checkpoint review question)
- **Status:** resolved in S1-C16c

### TD-49: A project page's actions aren't in its header
- **Added:** S1-C16b (ui-reviewer note, UI-SHL-8)
- **Status:** resolved in S2-C0g (`ProjectHeader`'s actions slot, beside the `h1`)

### TD-50: Two other dialogs' last step isn't read with Done
- **Added:** S1-C16c (DL-118)
- **Status:** resolved in S1-C16d

### TD-51: The password reset's last step doesn't say the reset happened
- **Added:** S1-C16d (ui-reviewer note)
- **Status:** resolved in S2-C0h ("Password reset for <name>." read with Done)

### TD-52: No length limit on names and descriptions
- **Added:** S1-C17 (repo-auditor)
- **Status:** resolved in S2-C0c

### TD-53: The routers' error-response map is written out four times
- **Added:** S1-C17 (repo-auditor)
- **Status:** resolved in S2-C0c

### TD-54: Re-wrapping a page of rows is repeated five times
- **Added:** S1-C17 (repo-auditor)
- **Status:** resolved in S2-C0c, as `PageResult.with_items(rows)`: the roster builds its rows
  with one `await` over the page, which a per-item function can't

### TD-55: `anyio` is used by the app but declared only for development
- **Added:** S1-C17 (repo-auditor)
- **Status:** resolved in S2-C0c

### TD-56: A settings save sends every field, undoing another admin's change
- **Added:** S1-C17 (repo-auditor A1)
- **Status:** resolved in S2-C0h (`NameSlugSettings`, `ProfileForm`, and project settings' details send only what changed)

### TD-57: An update's change check reads an unlocked row
- **Added:** S1-C17 (repo-auditor A2)
- **Status:** resolved in S2-C0c

### TD-58: Removing the last row of the last page leaves an empty page
- **Added:** S1-C17 (repo-auditor A3)
- **Status:** resolved in S2-C0g (`useListQuery`'s `returnWhenEmpty`, on every paged list)

### TD-59: The username suggestion is copied in two dialogs
- **Added:** S1-C17 (repo-auditor A4)
- **Status:** resolved in S2-C0h (`useUsernameSuggestion`, in `NewAccountFields`)

### TD-60: The docs name per-area policy files; Slice 1 built one registry
- **Added:** S1-C17 (docs-consistency)
- **Status:** resolved in S2-C0c

### TD-61: The token contrast check runs only by hand
- **Added:** S1-C17 (docs-consistency)
- **Status:** resolved in S2-C22 (a docs consistency test runs `check_contrast.py` on the app's `tokens.css` in `wl check`)

### TD-62: The completed screen inventory isn't checked against the docs and built screens
- **Added:** S1-C17 (docs-consistency)
- **Status:** resolved in DC-2026-10-31: step 6's Built rows match the router; the items with no
  slice (DL-197, DL-200, DL-201) placed by the owner (DL-238, DL-239); the web rows' own re-cuts
  stay at each row's start (DL-139)

### TD-65: A project update locks its row twice
- **Added:** S2-C0c (checkpoint-reviewer)
- **Status:** resolved in S2-C22: kept as is, accepted (owner, S2-C22 tech-debt review, Nov 8, 2026); no other caller needs a non-locking `apply_changes`

### TD-66: "None" for a missing role is written in two views
- **Added:** S2-C0g (ui-reviewer finding 3's siblings)
- **Status:** resolved in S2-C22 (`NO_ROLE` from `labels.ts` in the per-project access review)

### TD-67: A drop between two tied ranks has no rank to take
- **Added:** S2-C2 (spec-test-writer question)
- **Status:** resolved in S2-C7

### TD-68: mutmut segfaults on one shape of `rules/rank.py`
- **Added:** S2-C2
- **Status:** resolved in S3-C33: closed as accepted (owner, S3-C33 tech-debt review, Dec 9, 2026): no crash since S2-C12; reopened as a new entry at the next one

### TD-69: Ranks have no maximum length
- **Added:** S2-C2 (security-reviewer finding 1)
- **Status:** resolved in S2-C7

### TD-71: Creating a child doesn't hold its parent
- **Added:** S2-C5
- **Status:** resolved in S2-C8 (the parent held `FOR SHARE`; a delete locks a level of the
  subtree before reading the next, so a child created under a locked row is seen or waits)

### TD-72: The reporter and the restriction floor are checked without a lock
- **Added:** S2-C6
- **Status:** resolved in S2-C8 (the new reporter's user row and memberships held `FOR SHARE`;
  the project row held `FOR KEY SHARE`, not `FOR SHARE`, which would make every create wait on
  a move's tree lock, against DL-214; a raise's `FOR UPDATE` still conflicts with it; the
  export-control marking is TD-74)

### TD-73: The rank rewrite sends one UPDATE per sibling
- **Added:** S2-C7 (checkpoint-reviewer finding 4)
- **Status:** resolved in S3-C7: `write_ranks()` in `app/repositories/base.py`, one
  `UPDATE … FROM (VALUES …)` with `updated_at` held, for the tree's, phases', workstreams', and
  the task order's rewrites (DL-345)

### TD-74: A new reporter's inherited admin isn't held against marking the project export-controlled
- **Added:** S2-C8
- **Status:** resolved in S2-C12 (checkpoint-reviewer pass 2): the edit holds the project, then
  builds its target, so the reporter check sees the restriction a change committed meanwhile;
  race test `test_a_reporter_change_waiting_on_marking_export_controlled_refuses_an_inherited_admin`

### TD-75: `ListSpec.soft_deleted` and `?include_deleted` have no user
- **Added:** S2-C8 (checkpoint-reviewer finding 4)
- **Status:** resolved in S2-C22 (`soft_deleted` and `?include_deleted` removed with their tests; the trash keeps its own query)

### TD-77: The reporter and the trash's deleter carry no "deactivated" flag
- **Added:** S2-C9 (checkpoint-reviewer finding 1)
- **Status:** resolved in S2-C21 (`reporter_is_active` in S2-C18: `RequirementRead` carries it,
  and the requirement's page shows "Deactivated" after the reporter's name; `deleted_by_is_active`
  in S2-C21: `TrashItem` carries it, and the Trash page shows "Deactivated" after the deleter's
  name)

### TD-78: Each authorization spec test spells out every action a role holds
- **Added:** S2-C10 (owner, chat)
- **Status:** resolved in S2-C11 (`EXPECTED` and `project_actions` in `tests/support/authz.py`;
  the seven tests derive their lists from it, and `test_actions.py` checks each registered action
  against its row; owner-approved)

### TD-80: Deleting re-checks the rule against the project as first loaded
- **Added:** S2-C10 (security-reviewer finding 1's sibling)
- **Status:** resolved in S2-C22 (`lock_tree` reads the project row again, and create, edit, a restriction change, and move check their right again after the hold or the tree lock, as delete and restore do; a race test of each against marking the project export-controlled)

### TD-81: The replacement reads the requester's and approvers' access without holding it
- **Added:** S2-C12
- **Status:** resolved in S2-C13: every path that takes access away locks the projects of the
  person's pending rows and requests first (`ApprovalService.lock_projects`), so a replacement
  there waits for the change: `test_a_request_naming_someone_and_their_deactivation_never_deadlock`
  (the lock first) and `test_an_approvers_removal_waiting_on_the_requesters_org_removal_reads_them_gone`
  (the requester's projects in it)

### TD-82: A decision is checked against the approver's access as the request found it
- **Added:** S2-C12 (security-reviewer finding 2)
- **Status:** resolved in S2-C22 (`decide` loads the approver's whole authorization context again under its locks and refuses a deactivated account; race tests of a project removal, an org role change, a deactivation, and revoking system admin first)

### TD-85: A refused move can't tell the page to reload
- **Added:** S2-C15 (ui-reviewer finding 4)
- **Status:** resolved in S2-C17 (the tree emits `stale` on a 404 or 422 and `refused` on a
  403; the requirements page reloads the tree or the project, and the refusal stays, with focus
  on it if the move menu went)

### TD-88: The markdown components haven't been checked in a browser
- **Added:** S2-C16 (ui-reviewer findings 5 and the coverage gaps)
- **Status:** resolved in S2-C17a (the create dialog's end-to-end spec, both themes: axe on the
  form and on the rendered Preview, link-in-text-block and contrast included; the theme audit on
  the tabs and the rendered markdown; the selected tab's bar under forced colors; no sideways
  scroll at 320 px with a long address and a table. The task-list checkbox was replaced by a mark
  drawn in tokens, named "Done" or "Not done", rather than measured: the browser's disabled look
  isn't reachable by our tokens)

### TD-90: The members page's refused reload leaves focus on a first visit
- **Added:** S2-C17 (ui-reviewer pass 2, finding A's sibling)
- **Status:** resolved in S2-C22 (`replacedPage()` in `routeFocus.ts`, used by the members page, `RosterPage`'s refusal, `UsersView`'s refusal, and `RequirementDetail`'s `editGone`, with first-visit specs; UI-SHL-9 and `frontend/CLAUDE.md` say when)

### TD-91: A description's headings sit one level below the page's h1, not below its section
- **Added:** S2-C18 (ui-reviewer note)
- **Status:** resolved in S2-C20a (`MarkdownView`'s `level`; the requirement page passes
  `:level="2"`, so a description's `#` is an `h3` under "Description"); closed in S2-C22 by the
  owner

### TD-92: Closing the side panel drops an open edit
- **Added:** S2-C18b
- **Status:** resolved in S3-C0d: Close, Esc, Back, another item's ID, and Open full page ask
  **Discard your changes?** first (DL-323)

### TD-93: Expand all may not be the right action for the tree
- **Added:** DC-2026-11-04b (DL-270)
- **Status:** resolved in S2-C18c ("Expand requirement" in place of "Expand all", DL-271, DL-272)

### TD-94: "Expand requirement" announces nothing when it opens the whole branch
- **Added:** S2-C18c (ui-reviewer, minor)
- **Status:** resolved in S2-C22 (the owner: build it; the note says "Opened all 12 rows under
  PMT-RQ-1.", or "Opened 1 row under …")

### TD-95: Revisions' default From misses an approved revision past the first page
- **Added:** S2-C19a
- **Status:** resolved in S2-C20 (Revisions takes the approved revision's number from the
  requirement's read)

### TD-96: The approver picker can't name an inherited project admin
- **Added:** DC-2026-11-05 (DL-278)
- **Status:** resolved in S3-C17: approvers are added from the `PersonPicker` on
  `approver-candidates`, everyone §6.2 allows, inherited admins included (DL-422)

### TD-97: "Show deactivated" sits above the people lists, outside a filter bar
- **Added:** DC-2026-11-06 (DL-295)
- **Status:** resolved in S3-C16: the toggle is the last control of each people list's
  `FilterBar` (DL-419, UI-TBL-10)

### TD-99: A row action's network failure has no Retry
- **Added:** S2-C21c
- **Status:** resolved in DC-2026-11-09-s2-retro-and-ui-polish (UI-FRM-7: a row or inline
  action's control is its own retry, DL-319)

### TD-100: The approval-request list builds its page by hand
- **Added:** S2-C22 (repo-auditor finding 2)
- **Status:** resolved in S3-C33: `approval_requests` returns `page.with_items(...)`, as every other list does

### TD-101: The reporter and approver checks are near-copies
- **Added:** S2-C22 (repo-auditor finding 3)
- **Status:** resolved in S3-C0v: `RequirementService._check_person`, one helper taking the
  action, the field, and the refusal (a 404 for an approver, a 422 for a reporter), its hold
  kept; S3-C6's assignee and reviewer use it (DL-406)

### TD-102: A members list with no row actions still shows an Actions column
- **Added:** S2-C22 (user-guide-verifier finding 9)
- **Status:** resolved in S3-C16: the roster and users tables show the column only when a row on
  the page has an action

### TD-103: TextField's slot shadows its `describedBy` prop
- **Added:** S2-C22 (CI lint warning, Slice 2 retro)
- **Status:** resolved in S3-C0a (the slot's IDs are `ids`, as in `PasswordField.vue`)

### TD-105: A project key's API error messages describe a slug
- **Added:** S3-C0c
- **Status:** resolved in S3-C0l: a key's 422 has its own messages (`PROJECT_KEY_MESSAGES`: at
  least 3, at most 6, only letters and digits)

### TD-106: The requirement's header has no Parent row yet
- **Added:** S3-C0d
- **Status:** resolved in S3-C0e: Parent (its ID linked, then its title; None at the top level),
  from the read's `ancestors` (DL-357)

### TD-107: An icon button's tooltip is its `title`, which keyboard focus never shows
- **Added:** S3-C0d
- **Status:** resolved in S4-C16a (PrimeVue's `v-tooltip.focus` beside the `title`, the owner's pick; its limits in TD-156)

### TD-108: Just above 64rem, the split pane leaves the list little room
- **Added:** S3-C0d
- **Status:** resolved in S3-C0o: the pane starts at 80rem (DL-383), and with no stored width it
  opens narrower than 560px where the list would keep less than 30rem, never below 400px
  (DL-385). A stored 800px still leaves the list less, as the viewer chose.

### TD-109: A dialog opened from the panel may stop being modal when the window crosses 80rem
- **Added:** S3-C0d
- **Status:** resolved in S4-C21 (re-verified in Chromium: the Delete dialog stayed open but not modal after 1400 → 1200px, and one Esc closed it and the panel; now `ItemPanel` closes a dialog opened from it when the window crosses 80rem, as Cancel would; `ItemPanel.spec.ts` › "closes the dialog when the window narrows / widens, and the panel stays open"; UI-SHL-11)

### TD-110: Focus on the trail's "…" or a middle crumb drops when the window crosses 40rem
- **Added:** S3-C0e
- **Status:** resolved in S4-C21 (closed as accepted: re-verified in Chromium: focus on the "…" at 600 → 700px, and on a middle crumb at 700 → 600px, fell to the body; a fix adds a listener to every page for a rare case, and Tab goes on from the body) (owner, S4-C21 tech-debt review, Dec 21, 2026)

### TD-111: No test loads a bundled guide image under the CSP
- **Added:** S3-C0g
- **Status:** resolved in S3-C0h: `csp.spec.ts` opens a guide page's screenshot, in each theme
  and with the theme chosen against the system's, and asserts it loads with no CSP violation

### TD-112: SidebarLink's transparent bar draws on every link under forced colors
- **Added:** S3-C0g
- **Status:** resolved in S3-C0j: the bar only on the current link, the others padded by its
  width; `shell.spec.ts` checks under forced colors that only the current link has it

### TD-113: UI-SVR-3 doesn't say SVAR's stylesheet must be imported, or that Willow's icons go blank
- **Added:** S3-C0i
- **Status:** resolved in S3-C18 (UI-SVR-3 says both; the board's one Willow icon, the column
  toggle, hidden, and its card menu unused)

### TD-114: No e2e opens a popover past eight links from the keyboard
- **Added:** S3-C0j
- **Status:** resolved in S4-C13 (`shell.spec.ts` opens the org menu from the keyboard with nine
  organizations, the list answered by a route, filters it, and chooses one; S3-C33 covered the
  project selector's)

### TD-117: A shared `?open=` link leaves the open item's row hidden in a collapsed tree
- **Added:** S3-C0o (Impeccable's critique, P2)
- **Status:** resolved in S4-C15 (on the tree's first load, `RequirementsTree` opens the ancestors of
  the `openNumber` node; a reload, Clear included, reveals nothing)

### TD-118: The requirement's full page has no line-length cap at wide widths
- **Added:** S3-C0o (Impeccable's critique, P2)
- **Status:** resolved in S4-C16a (an item's full page caps its content at `max-w-(--content-prose)`)

### TD-119: The side panel's focused title shows a focus ring like a text field's
- **Added:** S3-C0o (Impeccable's critique, P3)
- **Status:** resolved in S4-C16a (the focused title shows an underline in place of the ring)

### TD-120: Three code comments still put GitHub in Slice 7
- **Added:** DC-2026-11-19 (DL-393 moved GitHub to Slice 8)
- **Status:** resolved in S3-C0r: the three say Slice 8, the spec test's comment with the
  owner's approval (DL-399)

### TD-121: The panel's two-column grids follow the window's width, not the panel's
- **Added:** S3-C0p (Impeccable critique, P2)
- **Status:** resolved in S3-C23: each detail (requirement, task) is a container, and its grids
  (the details, the Approval section's list, edit mode's) go to two columns at `@sm` of it, the
  pane's width or the page's; e2e at the narrowest pane

### TD-122: Heading sizes don't follow the type-scale tokens' roles
- **Added:** S3-C0p (Impeccable critique, P2)
- **Status:** resolved in S3-C23: the token comments (`tokens.css`, the guide's) name where each
  size is a section `h2` as built (`text-lg` in an item's detail, Account, and My work; `text-xl` on
  settings, overview, access review, and Documentation); raising an item's to `text-xl` would match
  the panel's own title

### TD-123: One conflict message says "approve it again" for every Approval action
- **Added:** S3-C0p (Impeccable critique, minor)
- **Status:** resolved in S3-C33: `ApprovalSection`'s `fail` takes the action's own redo ("approve it again", "cancel it again", "decide again"); a spec on Cancel request's 409

### TD-124: Approve by hand's confirmation names the bypassed approvers without their email
- **Added:** S3-C0p (ui-reviewer finding 4)
- **Status:** resolved in S3-C0r: `ApprovalRead` carries `approver_email`, and the confirmation
  names each approver still to decide as "Name (email)", a deactivated one "Name (email,
  deactivated)"

### TD-125: Tests that time out on the owner's machine, not on CI
- **Added:** S3-C0q
- **Status:** resolved in S4-C2: the e2e "a requirement's side panel and page" is split into "a
  requirement's side panel" and "a requirement's page", each signing in once, its 60 s limit
  dropped (6.4 s and 2.4 s on the owner's machine, against about 33 s before). Kept as accepted
  costs, with their limits (DL-398): `RequirementsTree.spec.ts`'s 500-row test (14.7 s on CI,
  120 s limit: jsdom drawing 502 rows, and no cheaper form proves the limit), and the two 15 s
  Vitest limits (`RequirementsView.spec.ts`'s tree with the move menu, 5.7 s, and
  `ProjectMembersView.spec.ts`'s member list, 5.2 s, in the full suite)

### TD-126: Request approval's note names left-out approvers without their email
- **Added:** S3-C0r (ui-reviewer note 3)
- **Status:** resolved in S3-C33: the dialog's `Earlier` carries `approver_email`, and the left-out note names each "Name (email)"

### TD-127: A spec test's docstring still says every module shows as a disabled checkbox
- **Added:** S3-C0t (checkpoint-reviewer finding 1)
- **Status:** resolved in S3-C33: the docstring says the UI offers no module choice (DL-402), with the owner's approval (owner, S3-C33 tech-debt review, Dec 9, 2026)

### TD-128: No gated browser check of the tree's stopped "Expand requirement" state
- **Added:** S3-C0u (checkpoint-reviewer finding 3, ui-reviewer note)
- **Status:** resolved in S3-C33: a gated e2e (`e2e/requirements.spec.ts`) expands a 600-row branch, finds the stopped note and 501 rows, focus on Expand requirement, axe in both themes

### TD-129: Three action surfaces still hand-roll their failure alert
- **Added:** S3-C0x (DL-406)
- **Status:** resolved in S3-C33: the tree's move menu, the Approval section's actions, and Sessions' sign-out use `useActionFailure`, each dismiss saying "Alert dismissed" (Sessions still moves focus to its alert, its button staying)

### TD-130: The phase move copies the requirement move's placement
- **Added:** S3-C3 (checkpoint-reviewer finding 3)
- **Status:** resolved in S3-C4: `place()` in `app/rules/rank.py` (test-first, `spec-test-writer`), used by the requirement, phase, and workstream moves

### TD-131: The phase and workstream moves resolve their anchors in two copies
- **Added:** S3-C4 (checkpoint-reviewer finding 6)
- **Status:** resolved in S3-C7: `anchor_position()` in `app/services/ordering.py` and the
  `ItemMove` schema, used by the phase, workstream, and task moves

### TD-132: History names a requirement's workstream change only as "made a change"
- **Added:** S3-C4 (ui-reviewer note; checkpoint-reviewer question)
- **Status:** resolved in S3-C12: the activity service names `workstream_id` (and `phase_id`,
  `requirement_id`) values; History says "changed the workstream from … to …"

### TD-133: The Trash page shows a task row as a requirement
- **Added:** S3-C9 (owner, Nov 25, 2026: backend only)
- **Status:** resolved in S3-C20: each row's ID, Restore (`task.restore`, the task's endpoint),
  and success link by its type (a task's opens in the backlog's panel until S3-C23's page); the
  page's text and trail name tasks too

### TD-134: History shows a requirement's or task's unlink as "made a change"
- **Added:** S3-C9a (checkpoint-reviewer finding 4)
- **Status:** resolved in S3-C12: a `linked`/`unlinked` entry's other item is named by its
  display ID; the requirement's History says "unlinked task ERP-TA-5" (the task's History
  page is S3-C24)

### TD-135: The requirement delete dialog doesn't offer the linked-tasks choice
- **Added:** S3-C9a (ui-reviewer note)
- **Status:** resolved in S3-C25: the dialog asks about the tasks a delete touches, with their
  count (the read's `linked_task_count` and `subtree_linked_task_count`, DL-440), on
  `can_delete_tasks`, with the note when deleting them isn't offered

### TD-136: My work's spec fixture isn't typed by the API's, and the page sends no `today`
- **Added:** S3-C11 (ui-reviewer notes)
- **Status:** resolved in S3-C29: the fixture `satisfies Schemas['MyWork']`, and the page sends
  `?today=` as the browser's local date (`localDay`)

### TD-137: No end-to-end test of the project selector's search or the replacement-owner picker
- **Added:** S3-C17 (ui-reviewer gaps)
- **Status:** resolved in S3-C33: e2e for the selector's server search past eight projects ("Showing 50 of 312", Filter by keyboard, Esc, cleared on reopening) and the replacement-owner picker after a real last-owner refusal; the picker's e2e found that Esc in its field never closed its dialog (PrimeVue cancels every Esc), fixed in `PersonPicker`

### TD-138: The backlog's scroll to an undrawn row has no automated check
- **Added:** S3-C19 (checkpoint-reviewer finding 4, ui-reviewer gaps)
- **Status:** resolved in S3-C20: `e2e/backlog.spec.ts` moves a task to the bottom of a
  40-task backlog and finds it focused, its `aria-rowindex` the whole list's, clear of the
  sticky header after ArrowUp (`expectFocusNotObscured`), axe in both themes

### TD-141: A review copy of a review copy shares its test database
- **Added:** S3-C20a (checkpoint-reviewer note)
- **Status:** resolved in S3-C33 (a `chore:` commit): `wl review-copy --with-env` drops the
  source's `WATERLINE_TEST_DATABASE` line before naming the copy's own

### TD-143: A requirement is chosen from a native select of up to 2,000
- **Added:** S3-C22 (Impeccable critique)
- **Status:** resolved in S4-C14a: the task forms' Requirement and the create-requirement form's
  Parent are `RequirementPicker`, searched by key, number, or title

### TD-144: No screen reassigns a requirement's or a task's reporter
- **Added:** DL-438 (S3-C23a's re-cut)
- **Status:** resolved in S4-C16a (a Reporter picker in Edit for `task.reassign_reporter` and `requirement.reassign_reporter`)

### TD-145: No screen shows or edits a subtask's description
- **Added:** DL-439 (S3-C24's re-cut)
- **Status:** resolved in S4-C17 (WTL-106: each subtask row's Description button opens it, read or edited in place)

### TD-146: The tasks and requirements lists check a link's filter values with `in`
- **Added:** S3-C28
- **Status:** resolved in S3-C33: own-key checks (`Object.prototype.hasOwnProperty.call`), and an ESLint rule (`app/own-keys-of-label-maps`) refusing `in` on a CONSTANT_CASE map

### TD-147: A refused day typed just before Esc may go unsaid
- **Added:** S3-C28
- **Status:** resolved in S4-C15: the e2e found it unsaid (Esc closes the popover before the field
  takes the text, and the close cancelled a pending announcement); the bar now says "<Filter>
  filter unchanged: enter a date as YYYY-MM-DD." when a refused day is in a field as it closes
  (the owner's choice), in `activity.spec.ts` and `FilterBar.spec.ts`

### TD-149: The `trash` saved-filter list has no screen
- **Added:** S3-C32
- **Status:** resolved in S4-C15 (the value dropped, S4 plan Q17: a migration deletes any saved
  filter on it and removes it from `ck_saved_filter_list`; the enum, label and schema doc lose it)

### TD-151: mutmut crashed once with a native stack dump
- **Added:** S4-C2
- **Status:** resolved in S4-C21 (closed as accepted: no crash since S4-C18's, which came before any mutant; a native crash on this workstation, as TD-152's; a new one gets a new entry with its mutant or file kept) (owner, S4-C21 tech-debt review, Dec 21, 2026)

### TD-152: The xdist coverage gate's test failed once on a corrupted coverage file
- **Added:** S4-C9
- **Status:** resolved in S4-C21 (closed as accepted: not recurred since S4-C9; at a new failure, a new entry with the `.coverage` file copied out first) (owner, S4-C21 tech-debt review, Dec 21, 2026)

### TD-153: An item number too large for its column is a 500
- **Added:** S4-C10
- **Status:** resolved in S4-C21 (`ItemNumber`, a path type bounded at 1 and 2³¹ − 1 in `routers/deps.py`, for a requirement's and task's `number`, a subtask's `n` and a revision's `revision_number`: outside it a 422; `tests/api/test_item_numbers.py`; `wl gen-client`)

### TD-154: A completed or cancelled project can't be starred
- **Added:** S4-C14
- **Status:** resolved in S4-C15 (the owner's choice: a star on the org's project list rows, whose
  `GET /api/orgs/{org_id}/projects` now carries `is_favorite` and `allowed_actions`)

### TD-155: An error e2e finds the create-task dialog's focus covered, now and then
- **Added:** S4-C15
- **Status:** resolved in S4-C18 (S4-C18's full run logged the cause: the requirement list, opened
  upward in the short window, still covered a Priority radio while it faded out as focus left;
  the backlog's Move menu did the same to a header. `expectFocusNotObscured` now waits for running
  transitions to end before it judges each focus)

### TD-156: An icon button's focus tooltip is hidden in the narrow panel, and its Esc closes the panel
- **Added:** S4-C16a
- **Status:** resolved in S5-C0e: a tooltip of our own (`v-tip`, `app/tip.ts`) in the browser's top
  layer, inside the open dialog, and its Esc goes no further

### TD-157: A row drag's drop line vanishes in forced-colors mode
- **Added:** S4-C19
- **Status:** resolved in S4-C21 (an unlayered `forced-colors` rule in `base.css` draws the drop point as a `CanvasText` border, as thick as the focus ring; `e2e/timeline.spec.ts` drags in forced colors and checks the border; it also resolves TD-139's drop line)

### TD-158: The requirements toolbar stacks onto three lines in the split pane
- **Added:** S4-C21
- **Status:** resolved in S5-C0i: Expand requirement and Move show once a requirement is selected, and the hint is gone; one
  with nothing under it still says so beside Expand, on a third line (asked of the owner in S5-C0i)

### TD-159: The split pane leaves the tree's Title column too narrow
- **Added:** S4-C21
- **Status:** resolved in S5-C0i: Title takes the spare width; ID, Status, and Tasks take only what they hold

### TD-160: A subtask row is noisy to scan
- **Added:** S4-C21
- **Status:** resolved in S5-C0j: a row is its box, title, ID, and ⋯, which adds or edits a description; a description
  shows one line under the title, and "Show more" the rest (the owner's pick of two versions); on the full page the ID stays at the row's right end

### TD-161: The tree's match count counts rows the collapsed tree doesn't show
- **Added:** S4-C21
- **Status:** resolved in S5-C0i: the count says how many show ("11 requirements, 6 shown")

### TD-166: No keyboard shortcuts on the lists, and reordering takes three steps
- **Added:** S4-C21
- **Status:** resolved in S5-C0 (closed as accepted: bulk edit is v2, screen inventory; shortcuts are looked at with Slice 7's search) (owner, Dec 24, 2026)

### TD-168: A workspace admin's Add member offers Owner, then refuses it
- **Added:** S4-C21
- **Status:** resolved in S5-C0h: Add member and Change role, on the staff and in an organization, offer only the
  roles the user may give

### TD-169: A suggested username may count as empty on a quick submit
- **Added:** S4-C21
- **Status:** resolved in S5-C0h: reproduced (Create account within 300 ms of typing the name; the suggestion then
  filled the field, and the error stayed); a suggestion now clears the username's error

### TD-171: PrimeVue's fields have smaller text than our own
- **Added:** S5-C0b
- **Status:** resolved in S5-C0f: `preset.ts` maps `formField.fontSize` to `--text-base`, and its padding so the
  fields stay as high as ours; each place that has one looked at, the filter bar included

### TD-172: Project settings' Lead doesn't say how to have no lead
- **Added:** S5-C0b
- **Status:** resolved in S5-C0f: the help adds "Empty for no lead.", and stays the saved lead's while a name is
  typed
