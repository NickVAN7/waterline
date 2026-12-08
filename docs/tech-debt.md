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
- **Fix by:** Slice 7 (before the first non-local deployment, and by the end of v1 at the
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
- **Fix by:** Slice 7 (before the first non-local deployment, and by the end of v1 at the
  latest; re-target if deployment moves later): local HTTPS for the dev server (e.g.
  mkcert with Vite's `https` option) and end-to-end runs on Firefox and WebKit.
- **Status:** open

### TD-14: The pre-deployment items in design-doc §4 wait for Slice 7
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
- **Fix by:** Slice 7 (before the first non-local deployment, and by the end of v1 at the
  latest; re-target if deployment moves later): build each item in Slice 7, pre-deployment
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
- **Fix by:** Slice 7 (before the first non-local deployment, with TD-14; re-target if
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
- **Fix by:** Slice 3 (its tech-debt review): still no fixed `braces` (3.0.3 is the latest) (owner, S2-C22 tech-debt review, Nov 8, 2026)
- **Status:** open

### TD-28: A user's name is one field, so username suggestions guess first and last names
- **Added:** design change DL-66 (Oct 10, 2026)
- **What:** `user.name` is a single column, so the username suggestion (DL-66) takes the first and
  last word as first and last name. That guesses wrong for names like "Mary Ann van der Berg"
  (`mary-berg`), and gives nothing for a name with no Latin letters. Split the name into first-name
  and last-name fields (schema, API, forms, the suggestion rule, and existing rows).
- **Why:** the owner accepted the guess for now; the split touches the built `user` model and every
  form that edits a name.
- **Fix by:** Slice 7 (before the first non-local deployment, so no real accounts need their names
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
- **Fix by:** Slice 7 (before the first non-local deployment, with "password re-entry for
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
- **Fix by:** Slice 3 (its tech-debt review re-checks it) (owner, S2-C22 tech-debt review, Nov 8, 2026); the split comes back only as a design change (DL-73)
- **Status:** open

### TD-63: Settings saves are last-save-wins, with no optimistic lock
- **Added:** S1-C17 (repo-auditor's question)
- **What:** project, org, and workspace settings have no version check, so when two admins change
  the same field, the later save wins without either seeing the conflict. (TD-56 covers fields
  the saver didn't change.)
- **Why:** the owner judged it not an issue at Slice 1's scale.
- **Fix by:** Slice 7 (before the first non-local deployment) (owner, S2-C22 tech-debt review, Nov 8, 2026): still no issue at v1's scale
- **Status:** open

### TD-64: One action registry for every area
- **Added:** DC-2026-10-22 (DL-151)
- **What:** every area's actions are registered in one file, `authz/actions.py` (263 lines with
  Slice 1's actions), rather than per-area policy files; it grows with every area.
- **Why:** the owner kept the one registry Slice 1 built (DL-151), and expects it will likely
  need splitting as the app grows.
- **Fix by:** Slice 3 (its slice-end tech-debt review, and each one after: split it into per-area files once it passes about 600 lines, 387 at S2-C22, or a slice-end audit recommends it)
- **Status:** open

### TD-68: mutmut segfaults on one shape of `rules/rank.py`
- **Added:** S2-C2
- **What:** with mutmut 3.8.0 on Python 3.14.4, `wl backend mutate` crashed with a segmentation
  fault (exit 139, inside mutmut's trampoline reading `os.environ`, with `setproctitle` loaded)
  every time `rank_between` unpacked `_split(after)` into two names; calling `_split(after)`
  twice, as the module does now, passes. The crash is in the tool, not the code under test.
  From S2-C12 it is intermittent, the same code crashing on some runs (in mutmut's stats run)
  and passing on others: about half of six runs crashed, whatever the shape of
  `rules/approval_policy.py`'s new functions.
  After S2-C12 (on a new machine): the first `wl check` crashed in `mutmut run` (a fatal Python
  error, with `setproctitle`, `greenlet`, and SQLAlchemy's compiled extensions loaded), and the
  next, on the same tree, passed. Then, in a scratch copy, the gate's mutation sequence (clean,
  `mutmut run`, `export-cicd-stats`, `mutation_gate check`) passed 30 times out of 30: 10 as
  configured, 10 with `use_setproctitle = false`, and 10 with `process_isolation =
  "forkserver"`. Since the setup as configured didn't crash there either, the runs don't show
  whether either setting helps. What the copy lacked: mutmut running inside a full `wl check`,
  after about 8,000 tests with the Docker stack up, and the repository's long-used `.venv`.
  Ruled out: capping pytest-xdist (mutmut's pytest already runs with `-n 0`) and running the
  gate's steps one at a time (they already do). Capping `--max-children` (default: one per
  CPU) is unlikely to help, since the recorded crashes were in the single-process stats run,
  before any child is forked.
- **Why:** not worth chasing inside a checkpoint; the gate passes on the committed code. The
  owner chose to leave mutmut as configured until it crashes again (after S2-C12).
- **Fix by:** Slice 3 (its tech-debt review), or sooner at the next crash: then the reproduction plan below (owner, S2-C22 tech-debt review, Nov 8, 2026); no crash recorded since S2-C12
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
- **Fix by:** Slice 8 (the end of v1), or sooner when a project nears 2,000 requirements: then paged (DL-159); reviewed (owner, S2-C22 tech-debt review, Nov 8, 2026)
- **Status:** open

### TD-76: The revision feed has no `(requirement_id, id)` index
- **Added:** S2-C9
- **What:** the build plan's feeds have `(scope, id)` indexes ("API conventions"); the revision
  list (`GET …/requirements/{number}/revisions`) is served by `requirement_revision`'s
  `UNIQUE(requirement_id, revision_number)` index and sorts the requirement's revisions by `id`.
- **Why:** a requirement has tens of revisions, not thousands, so the sort is cheap; an index is
  a migration for no measured gain.
- **Fix by:** Slice 8 (the end of v1), or sooner if a requirement's revisions number in the thousands: the index (owner, S2-C22 tech-debt review, Nov 8, 2026)
- **Status:** open

### TD-79: Each approver costs about eight queries
- **Added:** S2-C10 (checkpoint-reviewer finding 5)
- **What:** creating an approval request checks each approver in turn: `hold_access` (four
  queries), the user, and their authorization context (three), so 50 approvers are about 400
  round trips, made while the requirement is locked.
- **Why:** bounded by the 50-approver cap (DL-226), and a request names a handful in practice; a
  batched version needs `hold_access` and `authz_context` for many users at once, which nothing
  else needs yet.
- **Fix by:** Slice 8 (the end of v1), or sooner if requests name many approvers: batch the holds and the contexts (owner, S2-C22 tech-debt review, Nov 8, 2026)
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
- **Fix by:** Slice 7 (before the first non-local deployment): retry once on a deadlock, or confirm the window is still rare (owner, S2-C22 tech-debt review, Nov 8, 2026)
- **Status:** open

### TD-84: Finding a requester's pending requests has no index
- **Added:** S2-C13 (checkpoint-reviewer finding 4)
- **What:** `ApprovalRepository.projects_with_pending` filters `approval_request` on
  `requested_by` and `status`, and no index starts with `requested_by`, so each removal, role
  change, deactivation, or revocation scans the table twice (the lock and the look again). The
  table only grows: requests are cancelled, never deleted.
- **Why:** negligible at the expected volumes (one firm's requests); an index is a schema change,
  which goes through a design change (schema-doc).
- **Fix by:** Slice 8 (the end of v1), or sooner if `approval_request` grows large: an index on `(requested_by, status)`, through a design change (owner, S2-C22 tech-debt review, Nov 8, 2026)
- **Status:** open

### TD-86: npm overrides pin `minimatch` and `glob`
- **Added:** `658e50b` (`chore(deps):`, Oct 31, 2026; logged after the fact)
- **What:** `frontend/package.json` has `overrides` pinning `minimatch` 11.0.10 and `glob`
  14.0.6 (raised from 11.0.3 and 14.0.3 on Dec 1, 2026, for GHSA-qxr8-q827-836c; `minimatch`
  to 11.0.10 on Dec 5, 2026, for GHSA-3924-r96c-gp9w), past the
  versions their parent packages ask for, to clear `wl audit` (GHSA-g3hv-75wg-m249,
  GHSA-3g3m-2fjr-6pw4).
- **Why:** the parents hadn't released versions that pull the fixed ones; an override silently
  outlives its need, so it's logged here.
- **Fix by:** Slice 3 (its tech-debt review), and at any dependency bump before it: remove the `overrides`, reinstall, and rerun `uv run wl audit`; still needed at S2-C22 (removing them brings back the `minimatch` advisories) (owner, S2-C22 tech-debt review, Nov 8, 2026), and on Dec 1 and Dec 5, 2026 (the same)
- **Status:** open

### TD-87: The CSP allows inline styles
- **Added:** DC-2026-11-02b (DL-246)
- **What:** the Content-Security-Policy has `style-src 'self' 'unsafe-inline'`, so an injected
  `<style>` or `style` attribute isn't blocked; scripts stay `'self'` only.
- **Why:** PrimeVue and the Vite dev server inject `<style>` tags, and a nonce needs a server
  that mints one per response; the Vite dev server is the only one today.
- **Fix by:** Slice 7 (before the first non-local deployment): its server sends the policy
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
- **Fix by:** Slice 8 (the end of v1), or sooner if a project nears 1,000 requirements:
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
- **Fix by:** Slice 8 (the operations screen), or sooner when someone has more than 200 live
  sessions: page the list (`Pagination`, `useListQuery`)
- **Status:** open

### TD-100: The approval-request list builds its page by hand
- **Added:** S2-C22 (repo-auditor finding 2)
- **What:** `RequirementApprovalService.approval_requests` (`app/services/requirement_approvals.py`)
  builds `Page[ApprovalRequestItem](items=…, total=…, limit=…, offset=…)` itself rather than `page.with_items(rows)`, the helper TD-54
  added for every list.
- **Why:** S2-C20 code, fixed only when needed (DL-106); it behaves the same.
- **Fix by:** Slice 3 (its tech-debt review, S3-C33: no Slice 3 row touches approval reads)
- **Status:** open

### TD-104: The documentation has no search of its own
- **Added:** DC-2026-11-09-s2-retro-and-ui-polish (DL-342)
- **What:** the reader's guide (from S3-C0g) has no docs-only search.
- **Why:** deferred by the owner: the guide is small enough to browse from its nav, and Slice
  6's site-wide search covers the docs.
- **Fix by:** Slice 6 (the site-wide search): revisit a docs-only search as the docs grow
- **Status:** open

### TD-107: An icon button's tooltip is its `title`, which keyboard focus never shows
- **Added:** S3-C0d
- **What:** the side panel's Open full page, Copy link, and Close, ⋯ More actions, and
  `RowActions` before them, show their name on hover through the native `title` only: it doesn't
  appear on keyboard focus and can't be dismissed with Esc (WCAG 1.4.13), so a sighted keyboard
  user sees bare icons. Their accessible names are right.
- **Why:** the repo's one pattern for a tooltip; a focus-showing hint (the guide's `FieldHint`)
  isn't built yet, and building one is its own component (ui-reviewer, S3-C0d, finding 5).
- **Fix by:** S3-C33 (the tech-debt review: build the hint then, or before the first new icon button)
- **Status:** open

### TD-109: A dialog opened from the panel may stop being modal when the window crosses 80rem
- **Added:** S3-C0d
- **What:** Change restriction…, Delete…, and Request approval are `<dialog>`s inside the side
  panel's teleported content. If one is open when the window crosses 80rem (64rem until
  S3-C0o, DL-383), the move takes it
  out of the top layer: by the HTML spec it stays open but isn't modal any more, so the page
  behind isn't inert and its Esc may reach the panel instead (ui-reviewer, S3-C0d pass 2).
- **Why:** unconfirmed: it needs a real browser to see what happens, and crossing the width with
  a dialog open (a tablet turned, a zoom) is rare; the fix, if needed, is to close or reopen the
  nested dialog on the breakpoint change.
- **Fix by:** S3-C33 (the manual pass checks it at 1280px; fixed in the slice if it shows)
- **Status:** open

### TD-110: Focus on the trail's "…" or a middle crumb drops when the window crosses 40rem
- **Added:** S3-C0e
- **What:** the fold and the middle crumbs switch with CSS at 40rem (UI-SHL-14), so a resize or
  zoom across it while one of them has focus hides that control and focus falls to `<body>`.
- **Why:** it needs a resize while focus is on that one control; a fix (focus the nearest shown
  crumb when the media query flips) adds a listener to every page for a rare case (ui-reviewer,
  S3-C0e, note).
- **Fix by:** S3-C33 (the manual pass zooms across 40rem with focus on the trail; fixed if it
  shows)
- **Status:** open

### TD-114: No e2e opens a popover past eight links from the keyboard
- **Added:** S3-C0j
- **What:** the project selector and org menu show a **Filter** button past eight links
  (UI-SHL-6). Its spec opens one, runs axe, and checks focus; no e2e opens one from the keyboard,
  as the overlay trap (`.claude/skills/vue-screen/traps.md`) asks, because the e2e stack's demo data has no org with
  more than eight projects (`--manual-pass`'s `acme` has eleven).
- **Why:** the e2e stack counts what `--demo` builds; growing it means reworking its counts
  (ui-reviewer, S3-C0j, a coverage gap).
- **Fix by:** S3-C33 (slice verification's manual pass on `--manual-pass`), or the first e2e
  that needs a bigger org
- **Status:** open

### TD-115: The org add's projects step shows only the first 200 projects
- **Added:** S3-C0m
- **What:** the add-person dialog's **Also add to projects** loads one page of
  `GET …/member-projects` at the list cap (200, `MAX_LIMIT`), by name; an org with more live
  projects can't pick the rest there, and nothing says so. They can still be added from each
  project's Members.
- **Why:** an org with 200 live projects is past v1's expected size (the cap matches the add's
  `projects` limit, `MEMBER_PROJECTS_MAX`).
- **Fix by:** Slice 6 (search): a filter on the step, or a "more" note, if an org nears it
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
- **Fix by:** Slice 3 (its tech-debt review), or sooner when `wl audit` shows a fixed release
- **Status:** open

### TD-117: A shared `?open=` link leaves the open item's row hidden in a collapsed tree
- **Added:** S3-C0o (Impeccable's critique, P2)
- **What:** the tree loads with only the top level open, so a requirement under collapsed parents,
  opened by its `?open=RQ-<n>` link, has no visible row: none of its marks (Open, bold, the bar)
  show, and nothing places it in the tree.
- **Why:** expanding the item's ancestors on load (the read's `ancestors` has them) is new tree
  behavior, outside S3-C0o's scope (owner, Nov 18).
- **Fix by:** S3-C33 (the slice's tech-debt review: the owner picks the row)
- **Status:** open

### TD-118: The requirement's full page has no line-length cap at wide widths
- **Added:** S3-C0o (Impeccable's critique, P2)
- **What:** `main` has no width cap (DL-360), so at 1920px the details list's two columns sit
  about 830px apart and the description runs about 1630px wide.
- **Why:** a cap (`--content-prose`, now only for guide articles, DL-373) on a content page is a
  design change (owner, Nov 18).
- **Fix by:** S3-C33 (the slice's tech-debt review: the owner picks the row)
- **Status:** open

### TD-119: The side panel's focused title shows a focus ring like a text field's
- **Added:** S3-C0o (Impeccable's critique, P3)
- **What:** opening the panel focuses its title (DL-324), and the base `:focus-visible` ring
  (ui-design-guide 3.3) draws round the `h2`, so beside Edit it reads as an editable field.
- **Why:** changing the ring on programmatically focused headings changes the guide's base rule and
  UI-TOK-5's reach, a design change (owner, Nov 18).
- **Fix by:** S3-C33 (the slice's tech-debt review: the owner picks the row)
- **Status:** open

### TD-123: One conflict message says "approve it again" for every Approval action
- **Added:** S3-C0p (Impeccable critique, minor)
- **What:** `ApprovalSection`'s `fail()` gives every 409 the same text, "approve it again if you
  still need to"; only Approve by hand can get a 409 today, but the copy would be wrong for any
  other action that could.
- **Why:** built before S3-C0p and not one of its findings; no action shows the wrong text today.
- **Fix by:** S3-C33 (the slice's tech-debt review): pass the action's verb in
- **Status:** open

### TD-125: Tests that time out on the owner's machine, not on CI
- **Added:** S3-C0q
- **What:** on the owner's WSL machine (4 cores, 5.7 GiB):
  - `RequirementsTree.spec.ts`'s "opens the first level even when it is over 500 rows" takes
    14.7 s on CI's runner but 36.6 s alone and about 65 s in the full suite, past its 60 s
    limit, so the local frontend gate is red on it every full run.
  - The e2e "a requirement's side panel and page" (`e2e/requirements.spec.ts`) takes about 33 s
    alone, past Playwright's 30 s default, with or without S3-C0q's added status-menu checks.
  - In the full suite only (they pass alone, the two files' 76 tests in about 30 s), past
    Vitest's 5 s default: `RequirementsView.spec.ts`'s "shows the project's requirement tree,
    with the move menu for those who may move" (5.7 s) and `ProjectMembersView.spec.ts`'s "lists
    the members with their roles, a deactivated one marked, under the project header" (5.2 s).

  S3-C0q's frontend and e2e were verified by CI's `wl check --full`, not locally. On an
  8-core, 15 GiB machine all four pass well within their limits, so the cause is the machine
  (DL-398).
- **Why:** the tests and their limits are outside S3-C0q's scope; the owner chose to log them
  (the two 5 s ones added on Nov 22, after the gate's run at close).
- **Fix by:** S3-C33 (the slice's tech-debt review: the owner picks when): make them cheaper on
  that machine (fewer rows drawn in jsdom; the e2e split in two). S3-C0r gave the four explicit,
  longer limits, each with its reason (DL-398): 120 s for the tree's, 15 s for the two 5 s ones,
  60 s for the e2e
- **Status:** open

### TD-126: Request approval's note names left-out approvers without their email
- **Added:** S3-C0r (ui-reviewer note 3)
- **What:** `RequestApprovalDialog.vue`'s "Left out, as they can no longer be named" lists the
  earlier request's approvers by name alone, and names aren't unique (traps). `ApprovalRead`
  carries `approver_email` since S3-C0r, so its `Earlier` type could carry it.
- **Why:** existing code outside S3-C0r's row, and a note rather than a confirmation; the owner
  chose to log it (Nov 23).
- **Fix by:** S3-C33 (the slice's tech-debt review: the owner picks the row)
- **Status:** open

### TD-127: A spec test's docstring still says every module shows as a disabled checkbox
- **Added:** S3-C0t (checkpoint-reviewer finding 1)
- **What:** `backend/tests/unit/rules/test_modules.py`, `test_no_module_is_available_yet`: its
  docstring says the UI shows every module as a disabled checkbox with "Not available yet";
  since DL-402 the UI offers no module choice until one has shipped.
- **Why:** a comment in a spec test, which changes only with the owner's approval; behavior is
  unaffected.
- **Fix by:** S3-C33 (the slice's tech-debt review), or earlier with the owner's approval of the
  one-line comment change
- **Status:** open

### TD-128: No gated browser check of the tree's stopped "Expand requirement" state
- **Added:** S3-C0u (checkpoint-reviewer finding 3, ui-reviewer note)
- **What:** the `@timing` test was the only end-to-end test that reaches the stopped state (its
  note, "Deeper rows under … stay closed") and runs axe on it in both themes; since DL-403 it runs
  only in CI's non-gating job. The stop itself is still gated (`RequirementsTree.spec.ts`), but
  jsdom checks no rendered contrast.
- **Why:** the handoff moved the timing test whole; a gated test of the stopped state (a tree
  just over 500 rows, Expand requirement, the note, axe) is new scope, for the owner.
- **Fix by:** S3-C33 (the slice's tech-debt review), or a later row the owner picks
- **Status:** open

### TD-129: Three action surfaces still hand-roll their failure alert
- **Added:** S3-C0x (DL-406)
- **What:** `components/RequirementsTree.vue` (the move menu), `views/requirement/ApprovalSection.vue`
  (the request, cancel, and approve-by-hand actions), and `views/user/SessionsSection.vue` (sign
  out other sessions) keep their own failure message, count, alert ref, and focus-if-lost, the
  pattern `composables/useActionFailure.ts` now holds, with its `dismiss(returnTo)` (S3-C32a,
  DL-451); the other row and menu actions use it. The tree's and the Approval section's dismiss
  also say nothing: UI-FBK-13's "Alert dismissed" comes with the move.
- **Why:** DL-406 converts only the two reference views; each other surface changes with the
  row that next touches it.
- **Fix by:** S3-C33 (the slice's tech-debt review), or earlier, the row that next touches each
  surface
- **Status:** open

---

### TD-137: No end-to-end test of the project selector's search or the replacement-owner picker
- **Added:** S3-C17 (ui-reviewer gaps)
- **What:** the selector's server search ("Showing 50 of 312", typing, focus) and the
  replacement-owner picker after a last-owner refusal are covered by component specs only; no
  Playwright run opens either list in a real browser, so axe never checks a picker list open
  there, and Esc in the open list is checked end to end only in Create project
- **Why:** the specs cover each behavior; the e2e flows for these screens are the slice's
  verification, and the same Esc handling is PrimeVue's in every dialog
- **Fix by:** S3-C33 (the slice verification's e2e pass)
- **Status:** open

### TD-139: The backlog's Home and End stop at the drawn rows; its drop line is a shadow
- **Added:** S3-C19 (ui-reviewer notes)
- **What:** PrimeVue DataTable's Home and End move focus to the first and last **drawn** row, so
  in a long virtual backlog End stops at the drawn window's edge, not the last task; and Aura's
  drop indicator during a drag is an inset `box-shadow`, which forced colors removes
- **Why:** neither is a guide rule: Home and End aren't required of a table (the Move menu is
  the way to move), and the drag is a pointer convenience with the menu beside it (UI-SVR-6);
  both need a real browser to judge
- **Fix by:** S3-C33 (the slice verification's manual keyboard pass decides: fix or accept)
- **Status:** open

### TD-140: The backlog's Requirement filter offers only the requirements list's first 2,000
- **Added:** S3-C20a (ui-reviewer note)
- **What:** the Requirement filter's options are the requirements list (DL-428), complete only up
  to its cap (DL-159); past it a requirement can't be chosen and a link naming one reads
  "Requirement: Unknown", with nothing saying why (the list's `truncated` is not read)
- **Why:** no project is near 2,000 requirements in v1; server-side search (`q` on the list) was
  the option the owner didn't choose for now (DL-428)
- **Fix by:** Slice 6 (search), or earlier if a project nears the cap
- **Status:** open

### TD-141: A review copy of a review copy shares its test database
- **Added:** S3-C20a (checkpoint-reviewer note)
- **What:** `wl review-copy` copies the source's `.env` as it is, so a copy taken from a review copy
  keeps its `WATERLINE_TEST_DATABASE`; `wl discard-copy` on the second then drops the first's
  databases while its tests run (DL-392)
- **Why:** a tooling gap found by a reviewer's sabotage copy; it cost one rerun, not the review
- **Fix by:** S3-C33 (tooling, with the slice's retro)
- **Status:** open

### TD-142: The board's Done tasks count toward the task list's 2,000
- **Added:** S3-C21 (Impeccable critique)
- **What:** the board asks for every task but Cancelled (DL-430), so a project's Done tasks
  count toward the list's 2,000 (DL-159); past it the board shows the first 2,000 in rank order,
  which can leave open tasks off it (the note above it says to narrow it)
- **Why:** no v1 project is near 2,000 tasks; the owner kept every Done task until sprints (DL-430)
- **Fix by:** Slice 4 (sprints give the board its cut-off)
- **Status:** open

### TD-143: A requirement is chosen from a native select of up to 2,000
- **Added:** S3-C22 (Impeccable critique)
- **What:** the create-task form's Requirement and the create-requirement form's Parent are native
  selects over the whole requirements list, each label "KEY-RQ-n Title", so the browser's
  type-ahead finds a requirement only by its key and number, not its title
- **Why:** the requirement forms' pattern, kept for both; a searchable picker is a new control for
  these fields (PersonPicker's pattern, DL-422), so the owner's
- **Fix by:** S3-C33 (the owner's UI review decides: a picker, or titles first in the labels)
- **Status:** open

### TD-144: No screen reassigns a requirement's or a task's reporter
- **Added:** DL-438 (S3-C23a's re-cut)
- **What:** the API lets a project admin reassign the reporter (`requirement.reassign_reporter`,
  `task.reassign_reporter`, DL-211), but both details show the reporter as a read-only fact
- **Why:** the owner kept it out of S3-C23a so the two items get it together
- **Fix by:** S3-C33 (the slice's tech-debt review: the owner picks the row)
- **Status:** open

### TD-145: No screen shows or edits a subtask's description
- **Added:** DL-439 (S3-C24's re-cut)
- **What:** a subtask has a plain-text description (design-doc §6, "Subtask"), which the API
  reads and writes, but the task's checklist shows and edits titles only
- **Why:** nothing in the app or the seed writes one yet; the owner kept the checklist to titles
- **Fix by:** S3-C33 (the slice's tech-debt review: the owner picks the row)
- **Status:** open

### TD-146: The tasks and requirements lists check a link's filter values with `in`
- **Added:** S3-C28
- **What:** `TasksView.vue` (status, priority) and `RequirementsView.vue` (status, priority,
  approval) keep a URL value when `v in LABELS`, which also matches an object's own built-ins: a
  link with `?priority=constructor` is sent, the API answers 422, and the list shows its error
  instead of the unfiltered list. Activity checks own keys (S3-C28's review, finding 2)
- **Why:** found as a sibling of S3-C28's finding, in earlier checkpoints' code; only a
  hand-edited link reaches it
- **Fix by:** S3-C33 (the slice's tech-debt review)
- **Status:** open

### TD-147: A refused day typed just before Esc may go unsaid
- **Added:** S3-C28
- **What:** the filter bar says a refused day (not a day, or To before From) in its polite
  region; typed and then closed with Esc, without Tab, the popover's close may cancel that
  announcement (`onHide` clears a pending `say`), or it may be said after the fields have gone.
  The chip keeps the range in use either way; which happens is unverified
- **Why:** ui-reviewer's second-pass note on S3-C28; low impact, and settling it needs an e2e and
  a choice of wording ("Date unchanged.")
- **Fix by:** S3-C33 (the slice's tech-debt review)
- **Status:** open

### TD-148: Saved filters show the first 200 only
- **Added:** S3-C32
- **What:** Account settings' Saved filters asks for one page of 200, the API's page limit, and
  a list's Saved filters menu the first 200 of that list's; neither asks for the next page, so
  a user with more doesn't see the rest
- **Why:** a user saves a handful per list; paging a list nobody fills is code with no use yet
  (as TD-98)
- **Fix by:** Slice 8 (the operations screen), or sooner when someone has more than 200: page
  the Account table (`Pagination`, `useListQuery`) and give the menu a search
- **Status:** open

### TD-149: The `trash` saved-filter list has no screen
- **Added:** S3-C32
- **What:** `saved_filter.list` takes `trash` (schema doc, enum, label), but Trash has no filter
  bar, so no screen saves or applies a Trash filter; the API accepts one
- **Why:** kept for when Trash gets the filter bar, so that needs no migration (owner, S3-C32
  review, DL-450)
- **Fix by:** S3-C33 (the slice's tech-debt review: re-targeted to the checkpoint that gives
  Trash the filter bar, or the value dropped)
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

### TD-108: Just above 64rem, the split pane leaves the list little room
- **Added:** S3-C0d
- **Status:** resolved in S3-C0o: the pane starts at 80rem (DL-383), and with no stored width it
  opens narrower than 560px where the list would keep less than 30rem, never below 400px
  (DL-385). A stored 800px still leaves the list less, as the viewer chose.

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

### TD-124: Approve by hand's confirmation names the bypassed approvers without their email
- **Added:** S3-C0p (ui-reviewer finding 4)
- **Status:** resolved in S3-C0r: `ApprovalRead` carries `approver_email`, and the confirmation
  names each approver still to decide as "Name (email)", a deactivated one "Name (email,
  deactivated)"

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

### TD-138: The backlog's scroll to an undrawn row has no automated check
- **Added:** S3-C19 (checkpoint-reviewer finding 4, ui-reviewer gaps)
- **Status:** resolved in S3-C20: `e2e/backlog.spec.ts` moves a task to the bottom of a
  40-task backlog and finds it focused, its `aria-rowindex` the whole list's, clear of the
  sticky header after ArrowUp (`expectFocusNotObscured`), axe in both themes
