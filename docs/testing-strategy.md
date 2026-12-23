# Waterline — Testing Strategy

Companion to `design-doc.md`, `schema-doc.md`, and `build-plan.md`. How the application is
tested, what each kind of test is for, and the gates every change passes.

## Principles

- **Test against the real thing.** Integration and API tests run against a real Postgres, not
  mocks or SQLite. The database enforces much of the design (constraints, partial indexes,
  CHECKs, transactions), so tests must exercise it.
- **Every checkpoint ships its tests.** No code lands without the tests that prove it; no step
  starts while anything is red.
- **Every test must be able to fail.** A test exists to catch a specific bug. Test-first (for
  `rules/` and `authz/` by `spec-test-writer`; for every row's other tests by `row-test-writer`,
  DL-479) and the sabotage check (review fixes, tooling) prove each test can fail; mutation
  testing measures it. A test no plausible bug would break is fixed or
  removed.
- **Deterministic.** Fake data uses a fixed seed; tests never depend on each other or on run
  order; a failure reproduces the same way every time.
- **Strictest where mistakes are most expensive.** Authorization and business rules are held to
  100% coverage and written test-first.

## Test layers

| Layer | What it tests | Database | Tools | Location |
|---|---|---|---|---|
| Unit | `rules/`, `authz/`, pure helpers (key validation, rank math, serialization) | No: CI runs the tier first with no database reachable, so any use fails there (S4-C2) | pytest, Hypothesis | `backend/tests/unit/` |
| Integration | Repositories and services: queries, access scoping, soft delete, locking, numbering, `log_change()`, cross-area calls | Real Postgres | pytest (anyio), polyfactory | `backend/tests/integration/` |
| API | Endpoints over HTTP: status codes, request/response shapes, auth and cookies, error format, 404-not-403 | Real Postgres | httpx `AsyncClient` against the app, polyfactory | `backend/tests/api/` |
| Frontend unit/component | Composables, stores, components, route guards | No (API mocked at the client boundary) | Vitest, Vue Test Utils | `frontend/src/**/*.spec.ts` |
| End-to-end | Critical user flows through the browser against the full stack | Real Postgres (seeded) | Playwright (Chromium only in v1) | `frontend/e2e/` |

- **End-to-end tests start in Slice 1** (sign-in and project creation) and cover each slice's
  critical flows, not every screen. Most behavior is proven at the cheaper layers. `wl e2e`
  seeds the stack with the demo dataset (`wl seed --demo`, DL-83) before running them.
- Frontend component tests mock only the API client, using the generated types, so mocks can't
  drift from the real API shapes.

## Test data: polyfactory + Faker

- **Factories create real rows** in the test database with realistic fake values. They are not
  mocks.
- **polyfactory** with async SQLAlchemy persistence (`create_async`, `create_batch_async`);
  Faker underneath. One factory per model, in `backend/tests/factories/`, named after the model
  (`TaskFactory`, `ProjectFactory`).
- The same library generates **API request bodies** from the Pydantic schemas for API tests.
- **Fixed seed:** Faker and polyfactory are reseeded from a fixed constant before every test,
  so each test's generated data is the same whether it runs alone, in the full suite, or in any
  order, and a failure reproduces exactly when the test is rerun on its own.
- **Explicit over implicit:** a test sets any value it depends on (`TaskFactory(status=...)`);
  everything else is generated. Factories build valid defaults, including required parents
  (a task factory creates its project and org unless given one).
- Factories go through the model layer directly, not services, so tests can set up states the
  services would refuse (e.g. data from before a rule existed).

## Database isolation

- Each test runs inside an outer transaction on a single connection; the app's session joins it
  with `join_transaction_mode="create_savepoint"`. Everything rolls back at the end, so tests
  never see each other's data.
- Each test database (one per worker, below) is migrated once per session with Alembic (not
  `create_all`), so tests run against the real migrated schema.
- **The API tests share one app** per test process (S4-C9): FastAPI prepares every route at an app's
  first request, which took most of each test's time. The `client` fixture gives it the test's own
  sessions and takes them away after; between tests it has no database. A test that changes the app
  itself (its routes, settings, or state) makes its own with `create_app`.
- **In parallel** (DL-100): the backend suite runs under pytest-xdist (`-n auto`, at most 8
  workers), each worker on its own database, `waterline_test_gw<n>`, dropped, recreated, and
  migrated at its start. A run with `-n 0` (a filtered `wl backend test`, mutmut) uses
  `waterline_test` itself. No test depends on another's order or state.
- **A review copy's own** (DL-392): `WATERLINE_TEST_DATABASE` (in the env or `.env`; `wl
  review-copy --with-env` writes `waterline_test_<8 hex>`) names the test database instead, its
  workers' copies `<name>_gw<n>`; the conftest refuses any name but `waterline_test` or
  `waterline_test_<suffix>`. Two copies' runs never touch each other's databases.
- **A test that hangs fails** after 120 seconds (`pytest-timeout`, `timeout` in
  `backend/pyproject.toml`): a planted bug once made a test run 20 minutes.
- **Exception — concurrency tests** need separate connections and real commits (parallel
  transactions, or a background worker processing a job); they use the `concurrency` fixture,
  whose sessions really commit, and are marked `@pytest.mark.concurrency("<table>", ...)`;
  the named tables are truncated afterwards, pass or fail.

## Specialized tests

- **Property-based (Hypothesis):** for logic with a large input space.
  - Rank (fractional indexing): any sequence of inserts and moves preserves the intended order;
    generated keys always sort between their neighbors.
  - Numbering: any interleaving of allocations yields unique, increasing numbers.
  - Task transition rules: every (from, to, role, relationship) combination matches the table
    in design-doc §5.
  - Project key, slug (including the reserved list), username, and password policy
    validation.
  - Hypothesis uses a fixed database of examples in CI (`derandomize` in CI profile) so runs are
    reproducible.
- **Fuzzing** (S4-C10; `backend/tests/api/fuzz/`, marked `fuzz`): for every route with a JSON body
  in the API's schema (a new one is included by itself; `/api/auth/` is left out), 50 generated
  bodies, some fitting the schema and some not, sent by someone allowed to call it. Any 5xx fails,
  and so does a route that refuses a plain valid body (its success path would go untested).
  `wl backend fuzz` runs it, in `wl check --full` and CI, not in `wl check`.
- **Query counts** (S4-C10; `backend/tests/api/test_list_query_counts.py`): a list endpoint runs as
  many queries for 20 rows as for 2. A new list endpoint adds its case there, or a test fails; each
  row gets its own people, project and links, since rows sharing one hide a query per row.
- **Concurrency:** truly parallel transactions for number allocation, optimistic locking
  (second save gets 409), the one-active-sprint rule, one pending approval request per
  requirement (the second create gets 422 `pending_exists`, DL-229), and approval completion.
- **Approvals** (Slice 2 for requirements, Slices 5–6 for gates and test runs):
  - completion moves a requirement to `approved`, a gate to `approved`, and a test run to
    `completed`; a rejection changes nothing on the entity, except a rejected re-open round,
    which moves an approved requirement back to `draft` (a gate's milestone back to
    `in_progress`), while a rejected re-approval of an "Approved · modified" requirement
    changes nothing (DL-195);
  - requests log `created` and every status change, including a cancellation caused by
    deleting a requirement, by a project admin approving the requirement by hand, by archiving
    the project (every pending request, DL-194), or by cancelling a test run;
  - manual requirement approval (design-doc §5): a project admin (including inherited) moving
    a requirement into `approved` sets `approved_revision_id` to the current revision,
    `approved_by` to that admin, and `approved_at`, and cancels a pending request; members get
    403; moving out of `approved` keeps `approved_revision_id`; `status` and
    `approved_revision_id` are logged;
  - eligibility (design-doc §6.2): a viewer can be named; someone without project access is
    rejected with 404 (on an export-controlled project, an inherited admin without an explicit
    membership too); a deactivated one, a repeated one, none, or more than 50 with 422 (DL-226);
  - replacement of an approver who loses the access needed to decide, once for each path
    (project membership removed directly, with an org removal, and with a workspace removal;
    the org or workspace membership or role that gave inherited admin removed or changed;
    `revoke-system-admin`; the project marked export-controlled while the approver has no
    explicit membership, and an explicit membership removed on an export-controlled project;
    deactivation): the row becomes `replaced` and the requester gets a new pending row; no new
    row when the requester is already named; the row stays pending and the request is flagged
    when the requester no longer holds project admin; decided rows are never replaced;
    `replaced` rows don't count toward the policy; the change is logged (`approver_id`, old and
    new user IDs, `changed_by` the actor, null from the CLI);
  - archiving a project cancels its pending requests (DL-194), and unarchiving doesn't
    reopen them; removing a project member directly is still denied in an archived project;
  - a replacement that leaves every counted row approved completes the request (`approved_by`
    the counted approver with the latest `decided_at`; the `status` change logged; the
    entity's `on_approved` effect applied);
  - a gate with any approval request can't be deleted; `approved` is refused on non-gate
    milestones.
- **Docs consistency** (`backend/tests/unit/docs/`, no database): the docs agree with the code and
  each other. Models vs. schema doc (tables, columns, enum values); exactly one feature-map owner
  per table; the tech-debt log's format, references, and deadlines; the decision log's format and
  references; every `audit-allowlist.toml` entry names an open tech-debt entry; design-doc §
  references; token contrast (UI-TOK-3, TD-61); the agents and skills the developer guide lists
  vs. those in `.claude/`; from Slice 2 on, the review records (the latest checkpoint's record exists, a C0
  or C0a record before C1, and a `## simplicity-auditor` heading in the slice's last record;
  DL-138, DL-165). Parsers are strict: a doc that loses the structure they expect fails the test
  instead of passing by finding nothing. The column check runs per column: a documented column whose
  Notes cell starts with `Added in Slice <n>.` (schema-doc conventions) is reported as **skipped**
  (`added in Slice <n> (schema-doc)`) until slice `<n>` is finished (its last checkpoint, or any
  later slice's, has a `checkpoint(<ID>):` commit), and required like any other column from then on;
  a malformed marker is a `DocsStructureError`. Judgment calls (contradictions in prose, superseded
  rules) are the `docs-consistency` agent's job.
- **Accessibility** (WCAG 2.2 AA, design-doc §1; from Slice 1, Checkpoint 14):
  - automated checks with axe-core in component tests (`vitest-axe`) and end-to-end tests
    (`@axe-core/playwright`), failing on any violation, through one shared helper each, each
    proven able to fail by a deliberately violating fixture (ui-design-guide §9);
  - every end-to-end flow runs its axe checks in both themes, light and dark (`colorScheme`
    emulation), since jsdom has no layout and contrast and target size are checked only there;
    a flow that creates data uses keys and users unique to the run (DL-87);
  - `expectFocusNotObscured()`, an end-to-end helper: Tab through the shell pages, a page with
    a toast showing, and a table with rows selected, and the focused element is never covered
    (WCAG 2.4.11); proven able to fail on a sticky-header fixture (S1-C14, DL-89);
  - end-to-end tests run inside `wl check --full` (`wl e2e`, on an isolated seeded stack; DL-65,
    DL-99), which CI runs;
  - for each SVAR widget wrapper (from the first checkpoint that ships a board or an editable
    grid; DL-64) and for `RequirementsTree`, the TreeTable wrapper (DL-174): a theme audit in both themes and in the interactive states that fails on any
    color that is not one of our tokens, and keyboard and move/cancel specs that drive the
    non-drag alternative with the server mocked to allow and to deny (ui-design-guide §7.1, §9;
    `RequirementsTree`'s keyboard and move specs are component specs, and its theme audit runs
    end to end with the requirements page from S2-C17, DL-243);
  - a manual keyboard and screen-reader pass on each slice's new screens at slice
    verification, since automated checks find only part of the problems; from Slice 3 its
    sheet is set up by one command and written as concrete actions in plain language
    (ui-design-guide Appendix A, DL-320).
- **Migrations** (`tests/integration/test_migrations.py`, each on a scratch database):
  - Every migration upgrades from an empty database to head.
  - Every migration downgrades one step and upgrades again (round-trip).
  - Autogenerate against the migrated database reports no drift between models and migrations.
- **Security (a named category, `@pytest.mark.security`):**
  - The full `authorize()` matrix: every action × role, plus fail-closed for unknown actions.
    Roles span three levels (design-doc §5): project viewer, member, and admin; org member,
    admin, and owner; workspace member, admin, and owner; plus system admin and users with no
    access. Inherited project admin (org and workspace owners/admins, system admins) is tested
    on its own rows, and so is its absence for org and workspace members.
  - Project creation (design-doc §5, "Org roles"): allowed to org members, admins, and owners (and
    so to workspace owners/admins and system admins); denied to users whose only link to the org is
    a project membership (staff or client), to workspace members with no role in the org, and (404)
    to users of another org. The first admin (the creator, or someone an org owner/admin names) gets
    a `project_membership` with role admin and becomes the lead; naming another first admin
    (`project.assign_first_admin`) is allowed to org owners/admins, including inherited, and denied
    (403) to a plain org member. The org entries in `/me` list `project.create` and
    `project.assign_first_admin` exactly where this matrix allows them. Editing the project's
    description, status, and lead is a project-admin action.
  - Personal actions (design-doc §5): rows for each, with every admin level (system admin
    included) and every project role denied, the relationship rule allowing it only for a user
    with content access to the project, and the relationship without that access denied; for
    `approval.decide`, a named approver whose own row is decided or `replaced` denied too
    (DL-234).
  - Restriction (design-doc §3.1, Slice 1; "classification" until S2-C0d, DL-134):
    removing `export_controlled`, and on an
    export-controlled project lowering the level or removing any category, is refused for an
    inherited admin and allowed for an explicit project admin; every member-add path (picker,
    email-first add, creating a user for the project), marking a project export-controlled,
    and creating one export-controlled require the confirmation (422 without it);
    restriction changes record their audit event.
  - The export-control gate (design-doc §5, Slice 2 onward): on an export-controlled project,
    inherited admins without an explicit membership get 404 for every content action, read or
    mutation, and are allowed management actions; explicit members are allowed.
  - Effective restriction (Hypothesis property): never lower than the project's level, and
    its categories are always a superset of the project's.
  - Access to a project, org, or workspace the user can't see returns 404, never 403 or data;
    list endpoints return only the user's accessible projects and orgs.
  - Account actions (deactivate, reactivate, reset password, sign out everywhere, and an admin
    changing another user's email, name, or username; the email change and the admin password reset
    refuse the actor's own account, and the email change ends the target's sessions) follow the rank
    rule (design-doc §4), tested on both sides of each boundary: same rank allowed, higher rank or a
    membership outside the actor's scope denied, and a user with no memberships denied to org
    admins.
  - Project membership: adding by user ID someone outside the project org's members and the
    workspace's staff returns 404 (the email path follows design-doc §4); removing a membership ends access on the user's next request.
  - Workspace pages return 404 to everyone but workspace owners/admins and system admins.
  - Access review (design-doc §5): the per-project view only for project admins (including
    inherited); the per-person view for workspace owners/admins and system admins, for org
    owners/admins only within their rank scope (the full rank rule: an org admin is denied a
    person who also belongs to another org or to a project outside it), and for the user
    themselves; everyone else 404.
  - My work (design-doc §11) shows only the user's accessible projects, never an archived
    one, and leaves out export-controlled content without an explicit membership; a section
    whose query fails is returned as unavailable while the others still return.
  - Adding by email reveals at most whether an account exists, never its org or workspace;
    an existing account from another org is added to the project's org and the project only
    after confirmation.
  - Only a project admin moves a gate into or out of `approved`, or a requirement into
    `approved`, by hand; members are denied.
  - An org-slug redirect happens only for a project the user can see.
  - Cookie attributes, token replacement at sign-in and password change, non-JSON bodies
    rejected (415 `unsupported_media_type`; `application/json; charset=utf-8` and a bodyless
    mutation are allowed).
  - No API `GET` changes state (session bookkeeping aside).
  - The `Origin` check (design-doc §4) on each mutating method: allowed when host and port
    match (`Host: x` with `https://x` and with `http://x`; `Host: x:443` with `https://x`;
    `Host: x:8000` with `http://x:8000`; `Host: X` with `https://x`, since case is ignored);
    403 `origin_rejected` for a different host, a different port (`Host: x:8000` with
    `https://x`), a missing `Origin`, `Origin: null`, a non-`http(s)` `Origin` (e.g.
    `file://x`), an unparseable `Origin`, and a missing `Host`, including for a request with
    no session or with `must_change_password` set (the check runs first). Each exempt
    endpoint (from Slice 9) is reachable without `Origin` and still rejects a request that
    fails its own authentication. A mutating request with exactly one `Authorization: Bearer` header and no
    `Cookie` skips the check, on any route (DL-471); with a cookie too it isn't exempt, and
    authentication refuses it (401 `ambiguous_credentials`).
  - Disabled-module endpoints return 404.
  - The API test client uses an `https://` base URL (a shared fixture): httpx won't send the
    `Secure` session cookie over `http://`, which would make a signed-in test silently
    unauthenticated.
  - Sign-in with an unknown email runs the dummy-hash verification (asserted by call, not by
    measuring time, which would be flaky).
  - Every Slice 1 admin action records its audit event.

## Coverage gates

| Scope | Minimum |
|---|---|
| Backend overall | 90% line + branch |
| `backend/app/authz/`, `backend/app/rules/` | 100% line + branch, and no surviving mutants |
| Frontend | 95% statements, 92% branches, 93% functions, 97% lines: the totals measured at S4-C2 less 1, raised, never lowered, without the owner (composables, stores, and guards held to 90% line) |
| Developer CLI (`tools/cli/`) | 100% line + branch |

Coverage gates fail CI, and plain `pytest` (the backend's 100% gate is a hook in
`tests/conftest.py`, not a separate step). Under xdist, pytest-cov combines the workers' data on
the controller, which checks both gates against the total (DL-100). Excluding code from coverage requires a comment
saying why.

## Test-first and proving tests can fail

- **Test-first** for `rules/` and `authz/`, by the `spec-test-writer` agent (DL-11): the session
  implementing the checkpoint first writes interface stubs (signatures and types, returning one
  fixed wrong answer), then the agent writes the tests from the design doc's tables and rules
  without reading the implementation, and proves each fails against the stub's answer or its
  opposite. For `authz/` that includes the integration and API tests (404 for unseen entities,
  access scoping, module gating, endpoints denying the forbidden case) and their test-only routers
  (DL-16); under `backend/app/` the agent reads only the stubs and the built modules it's given. A
  real endpoint is tested by the agent only once the docs specify it (method, path, error responses)
  and the session has stubbed its route; otherwise the session writes the endpoint's denial test
  once it's built, under the sabotage check (DL-32). It runs for every checkpoint that adds or
  changes a rule or a policy (DL-15). The session then implements until they pass. **Spec tests are
  protected:** the agent's file list, with each file's `git hash-object`, goes in the review record
  ("Spec tests"); if the implementation can't pass one, the owner decides whether the doc or the
  test is wrong, and any change they approve is listed there. `checkpoint-reviewer` compares the
  committed files with the recorded hashes, and an unlisted change is a blocker.
- **Test-first for every row, by the `row-test-writer` agent** (Opus, DL-479): before any of a
  row's code, it writes the row's tests (backend, component and end-to-end) from the row's file
  and the docs, reading the repository as it stands but none of the row's code, which doesn't
  exist yet. It asks instead of guessing where the row leaves a value open (a label, a role, a
  status code), most of all for an end-to-end test of a screen not yet built, and proves each test
  fails before the row, on its assertion or the missing code. Its files and their `git
  hash-object` go in the review record ("Row tests"); only it changes them afterwards (a change
  and its new hash recorded there), and `checkpoint-reviewer` compares the committed files with the
  hashes: an unlisted change is a blocker. The implementer adds a test only when a gate needs one
  (coverage, a surviving mutant), listed in the record. Review fixes' tests stay with the session
  that fixes, with their fail-first proof. Every row that changes code also runs `wl e2e` locally
  before its commit (the `checkpoint` skill, step 2).
- **Sabotage check** everywhere else, where a test might not catch its bug: make the smallest
  change that breaks the behavior (invert a condition, remove a `log_change()` call, drop an org
  filter), confirm a test fails, and restore the code. It isn't recorded: outside `rules/` and
  `authz/`, the reviewer's sabotage spot-check covers it (DL-393).
- **Independent sabotage spot-check:** `checkpoint-reviewer` picks two or three of the
  checkpoint's behaviors by risk, from the docs (not from the author's list), breaks each in a
  temporary copy of the repository, and records which test caught it. None failing is a major
  finding (a blocker in `rules/` or `authz/`). The author's own checks are evidence, not
  verification: nothing counts as verified because the session that did the work says so.
- A row's tests are written first, by `row-test-writer`, and land with the code in the same
  checkpoint and commit (DL-479).
- The `test-writer` skill (`.claude/skills/test-writer/`) is the working procedure: a behavior
  table with a source, layer, and the bug each test catches, plus the proof it fails for
  `rules/` and `authz/` (DL-393) and for every `row-test-writer` test (DL-479); rules for assertions; banned patterns.

## Mutation testing

- **Tool:** mutmut (backend dev dependency). It makes small deliberate changes to the code
  (flipped comparisons, removed conditions, swapped operators) and checks that some test fails
  for each one.
- **Scope:** `backend/app/rules/` and `backend/app/authz/`, which are pure, fast to test, and
  where a missed bug is a security or business-rule defect.
- **Gate:** no surviving mutants. A survivor is killed with a new or sharper test. Only a mutant
  that cannot change behavior (an equivalent mutant) may be excluded, with `# pragma: no mutate`
  and a comment explaining why.
- **When:** from Slice 1, when those folders first contain code. Run by
  `wl backend mutate`, and by `wl check` when anything it depends on (the backend's `app/`,
  `tests/`, configuration, or lockfile) changed since its last green run; always
  by `wl check --full` and so CI (DL-99). mutmut exits 0 whatever survives, so the
  command finishes with a gate (`tests/support/mutation_gate.py`) that fails on any mutant not
  killed (survived, untested, timed out, or otherwise), and starts from a clean slate so a
  cached result can't hide a survivor.

## Workflow and gates

- **Pre-commit hooks** (local, fast): ruff format and lint, Prettier and ESLint, a check
  that no generated file is hand-edited, and gitleaks on the staged changes.
- **`wl check`** (the developer CLI; `waterline check` in full) is the gate before every commit:
  everything CI runs except the fuzz tests, the supply-chain audit and the end-to-end tests, and
  mutation testing
  only when something it depends on changed (DL-99). **`wl check --full`** runs everything; CI
  runs its parts as parallel jobs through the CLI, which a CLI test keeps equal to it (DL-392), so
  local and CI can't diverge. A new gate joins `wl check` unless it needs the
  network or a running stack, which put it in `--full` only (DL-101); the fuzz tests are there too
  (S4 plan Q10).
  A distributed backend run with Postgres out of reach stops at once with the test database's
  message, before xdist starts its workers (DL-107).
- **CI (GitHub Actions)** is the full gate: lint, type checks (pyright, vue-tsc), all backend
  tests with coverage, the fuzz tests, mutation testing on `rules/` and `authz/` (from Slice 1, S1-C3),
  import-linter contracts, migration checks, frontend tests with coverage, generated-client
  freshness, end-to-end tests (from Slice 1), and the supply-chain audit (`wl audit`).
- **Supply-chain audit** (`wl audit`, part of `wl check --full`; DL-13, DL-99): known
  vulnerabilities in both
  Python lockfiles and the npm lockfile, dev dependencies included, and secrets anywhere in the
  git history. Any known vulnerability fails; an advisory is ignored only through an
  `audit-allowlist.toml` entry with a reason and an open tech-debt entry whose Fix by is the
  deadline. A red audit is fixed before any checkpoint starts (`chore(deps):` commit).
- **Slice verification, from Slice 3:** `wl docs-screenshots` regenerates the guide's
  screenshots, in light and dark, from the manual pass's data (DL-361) (also whenever a UI change affects one; DL-343), and
  `user-guide-verifier` checks in two parts: the behavior reference followed literally in a
  browser, and the reader's guide checked against it (DL-336).
- **When each gate runs in the workflow** (and how findings are fixed): the `checkpoint` skill;
  the branch and PR rules: build plan, "Pull requests". GitHub requires the `wl check` status
  check on `main` (DL-27).
- **Flaky tests are bugs:** a test that fails intermittently is fixed or quarantined with a
  tech-debt entry the same day, never retried until green. The one deliberate timing test,
  "Expand requirement" on a 2,000-row tree under one top-level requirement, which stops on exactly
  500 rows, asserted (`e2e/requirements.spec.ts`, DL-271, DL-272), fails on a task over 1 s on
  the workstation and over 3 s in CI (DL-253, DL-254), and is outside the gate: tagged `@timing`,
  `wl e2e` leaves it out and CI runs it in its own job that never fails the run (DL-403). A run
  over its limit is read from that job's log, not fixed to get a green run.

## Test naming and structure

- Files mirror the code: `tests/integration/services/test_task.py` tests `services/task.py`.
- Test names state the behavior: `test_member_cannot_delete_approved_requirement`.
- Arrange / act / assert, one behavior per test; parametrize tables (roles, transitions) instead
  of copying tests.
