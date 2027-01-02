# Waterline — Build Plan

Companion to `design-doc.md`, `schema-doc.md`, and `testing-strategy.md` (section references
like §3 point to the design doc). This document covers **Slice 0 (skeleton)**, **Slice 1 (auth,
tenancy, projects)**, **Slice 2 (requirements and approvals)**, **Slice 3 (tasks)**, **Slice 4
(workflow and readiness)**, and **Slice 5 (sprints, milestones, and gates)**, plus placements for later slices. Later slices get the same treatment
when they're next up.

## How slices work

Each slice is a thin vertical cut through the stack, in the same order every time:

**migration → service layer + `authorize()` rules → endpoints + tests → a minimal Vue screen**

A slice is done when its "Done when" list passes, CI is green, and the design docs still match
what was built (any drift is fixed in the docs in the same change).

Every schema-doc column marked `Added in Slice <n>.` is built during slice `<n>`, in any of
its checkpoints (usually with the table it references): once the slice's last checkpoint is
committed, the docs consistency tests require it (schema-doc conventions). The tests can't see
a miss before that commit, so the slice's last checkpoint confirms by hand that every column
marked for the slice is in the model (the `slice-end` skill, "With step 2").

### Slice overview

| Slice | Scope |
|---|---|
| **0** | Skeleton: stack, shared conventions, CI, app shell. No features. |
| **1** | Auth, tenancy (workspace, organizations, workspace/org/project memberships), projects (types, modules, keys, status, lead), number allocation, `authorize()`, admin audit events, the API conventions (lists, errors, allowed actions, identifiers), access review, and My work as the home page (its projects section). |
| **2** | Requirements & approvals: Slice 1's leftovers and the owner's UI feedback first (S2-C0a to S2-C0j); requirements (tree, `RQ` numbering, rank, revisions compared, item history, delete and trash), approvals with named approvers and their replacement (My work's approvals section), `log_change()` and the activity log, the export-control gate, rendered markdown and the CSP; then "Show deactivated" on the built lists, the session list, favorite projects, and the Documentation page (DL-238). |
| 3 | Tasks and subtasks, phases, workstreams, transition rules, rank for tasks; backlog and board (the board is SVAR Kanban through a wrapper, ui-design-guide §7.1; DL-64); copy branch name; My work's task sections (assigned, awaiting review) and summary; the project activity feed, the filter bar, CSV export, saved filters, and the project home's Get started checklist. Its first group, S3-C0a to S3-C0q and the outside review's Package 4 and 5 rows, polishes Slice 2's screens, applies the Slice 2 retro's code changes and the rest of the owner's Slice 2 feedback, and spikes the backlog's widget. |
| 4 | Workflow and readiness: the Slice 3 retro's actions, the orchestrator-and-subagent workflow and its trial (with the auto-continue trial), what Waterline needs to track its own build, the owner's Slice 3 UI feedback, the outside chat handoff, and Slice 3's carried-over findings. Planned in S4-C0 from `docs/reviews/s4/S4-plan-draft.md` (DL-455). |
| 5 | Slice 4's findings and the owner's UI feedback first (S5-C0a to S5-C0m); sprints (module), including completing a sprint with unfinished tasks; milestones, gates, and releases, with gate approvals; the visual timeline. |
| 6 | Test cases, runs, results (with assignees), ad-hoc runs, re-running failed cases; My work's test-case section. |
| 7 | Comments, tags (with the built-in per-type defaults, copied into new orgs and backfilled into existing ones), dependencies, links, search; the comment prompt when a task is sent back from review. |
| 8 | Pre-deployment hardening: TD-12, the items of TD-14, TD-17, TD-83, and the nightly session cleanup as the job queue's first real job (with the worker back in the default stack, DL-404), with the other entries due before the first non-local deployment (TD-13, TD-28, TD-29, TD-63, TD-87) and the workspace audit log page (DL-393). Its checkpoints aren't defined yet. |
| 9 | GitHub (module): App, repo mapping, webhooks, auto-linking; the system-admin operations screen (failed jobs and webhook deliveries). |
| 10+ | v2, ERP implementations (design-doc §16): RAID & change requests → status reports → budget → data migration → cutover; PMO dashboard, steering committee page, resourcing, workstream members. |

After Slice 4 the tool is ready to track its own build (DL-455). Slices 0–9 are v1, built for
software projects (design-doc §1).

---

## Development process

Slices are built in **checkpoints**. A checkpoint is one independently verifiable concern: it
includes its own tests, can't be left half-working, and is small enough to review in one
sitting. It is one commit with its tests, docs, tech-debt entries, and review record
(`docs/reviews/s<n>/<ID>.md`), and it stops for the owner's approval, unless its row is marked
**auto-continue** (DL-393; a trial carried into Slice 4's workflow trial, DL-454; a group's
last row always stops). The steps are the `checkpoint` skill's, and `slice-end`'s at a
slice's last checkpoint.

### Pull requests
Each slice works on **one branch and one draft pull request** (DL-9). Slice 0's checkpoints
were committed directly to `main`; Slice 1's group 1 (S1-C1 to S1-C4) landed through its own
PR (`s1-foundations`); the `s1` branch carries the rest of the slice, from S1-C5 (it starts
with the workflow changes of DL-7 to DL-14).
- **One branch per slice**, named `s<n>` (e.g. `s1`), from `main`. Each checkpoint is still one
  commit.
- **One draft PR per slice**, opened right after the branch's first push, so CI runs on every
  push. The branch is pushed after every checkpoint commit, and CI must be green before the
  checkpoint goes to the owner. Only finished commits are pushed, never work in progress.
- **Groups** (each slice's section lists them) are review points and the boundaries where
  design changes apply (the `design-change` skill). They don't get their own
  branch or PR.
- **Design changes** from chat are `docs:` commits on the slice branch, in the slice's PR (the
  `design-change` skill); tooling code in them is in `chore:` or `ci:` commits (DL-18).
- **Pushed history is never rewritten:** no amend, rebase, or force-push of a pushed commit. A
  checkpoint whose pushed commit turns CI red is fixed with a follow-up commit,
  `fix(<ID>): <what>`, before it goes to the owner; it is the only exception to one commit per
  checkpoint.
- **Merge at the end of the slice only:** after the owner approves the slice's last checkpoint and
  the slice retro's changes are applied on the branch with green CI (DL-19), and only on their
  say-so, the PR is marked ready and merged with a **merge commit** (`gh pr merge --merge`; the
  branch stays, since no branch can be deleted), never squash or rebase. Before asking, the session
  checks the merge state and that every commit is linked to a GitHub account, since the ruleset
  requires an extra approval otherwise (DL-33). A merge commit keeps every commit's hash, so the
  base commits in the review records stay valid, and `main` keeps one `checkpoint(<ID>):` commit per
  checkpoint in its history (the docs consistency tests read them).
- **GitHub enforces it** (DL-27), with two rulesets and no bypass: on every branch, no
  force-push or deletion; on `main`, changes only through a pull request with the `wl check`
  status check green, merged with a merge commit. The git guard hook stops the direct form of
  Claude's own mistakes before they reach GitHub, and `wl check`'s repository-state step checks
  the hooks and the branch (DL-391; developer guide section 11).

### Verification (three layers)
**Nothing counts as verified because the session that did the work says so** (DL-11): only a
gate (`wl check`, CI), an independent agent, or the owner verifies a claim. The three layers are
the automated gates, independent review by agents with fresh context, and the owner's approval;
design changes go through the `design-change` skill (DL-8). The steps, and which reviewer runs
when, are in the `checkpoint`, `slice-end`, and `design-change` skills.

**Docs consistency tests** (`backend/tests/unit/docs/`, part of `wl check`) check the mechanical
part on every run: models vs. schema doc (tables, columns, enum values), one feature-map owner
per table, the tech-debt log's format, references, and deadlines, the decision log's format and
references, design-doc § references, token contrast (UI-TOK-3), the developer guide's list of
agents and skills, and the review records' slice rules (DL-138, DL-165).

### Claude configuration (in the repo)
Everything lives in the repository, version-controlled and present on every workstation. The one
list of agents, skills, and hooks, with what each does, is developer guide section 11 (DL-317);
each agent's and skill's own file in `.claude/` holds its procedure. The `CLAUDE.md` files (root,
`backend/`, `frontend/`) are short and rule-focused, pointing to the docs rather than copying
them; the root one also holds the project's one-line Status (DL-315). When a review catches a
mistake a rule would have prevented, the fix adds a lint rule or a test if one can enforce it,
and prose only if not; a prose rule goes once a check enforces it (DL-393).

### Workflow items scheduled
Workflow items decided but not built yet, each built through the `design-change` skill or the
named checkpoint when its trigger arrives.

| Trigger | Item |
|---|---|
| Later (no slice yet) | A CI smoke step that builds the images, starts the stack, and checks `/api/health` |

### Planning a slice
Each slice is planned in its own first checkpoint, `S<n>-C0`, on the slice's branch (DL-139,
DL-457): its commit holds only docs, every docs change the plan needs (the plan record, the
slice's section and rows here, the decision-log entries, and the other docs they change), so no
code shares it (DL-8). The owner's answers given after it stops go in the slice's next
checkpoint's commit (DL-362, DL-458). It is closed with the `checkpoint` skill and
stops for the owner's approval like any checkpoint.
- **The plan record:** `docs/reviews/s<n>/S<n>-plan.md`, in `S1-plan.md`'s format (fixes,
  decisions, conventions), plus a short threat-model pass (each threat, its control, and the row
  that builds it) and the open questions the owner answers before the slice's next checkpoint starts (DL-457,
  DL-458).
- **C0 rows first:** the previous slice boundary's accepted `repo-auditor` and
  `simplicity-auditor` findings, the retro's code changes, and any owner feedback, ahead of the
  features, as rows `S<n>-C0a`, `S<n>-C0b`, … after the planning row 0 (DL-156, DL-457). A
  slice with no feature rows (Slice 4) numbers its rows from `S<n>-C1` (DL-458).
- **Sizing** (Slice 1's four splits were all web rows written before their screens were
  specified; its backend rows held):
  1. **One unit per checkpoint:** in the backend, one aggregate's endpoints or one cross-cutting
     piece; in the web app, one page with its dialogs, or about eight small edits to existing
     screens. Rough target: about 2,000 lines added, tests included (S1-C16's three rows were
     1.5k–2.1k).
  2. **Specified before sized:** every row lists its endpoints and actions in the plan, not just
     before the checkpoint. Web rows stay **provisional** until the screen inventory covers their
     screens, and are re-cut before they start; a re-cut before a row starts isn't a split.
  3. **A shared piece is built in the row of its first real consumer** (a widget wrapper, the
     markdown view and editor), not a row of its own ahead of it (DL-393, DL-410).
- The plan's readiness review checks every row against these rules: an independent read-only
  agent, on the same snapshot as the planning checkpoint's `docs-consistency` pass, returns a
  finding per row and rule; the findings and their fixes are recorded in `S<n>-C0.md` (DL-353,
  DL-457).

### Where the work happens
Code is written and run on the owner's workstation(s) in the `waterline` repository (the working
name is decided, design-doc §1), which is pushed to GitHub. Workstations need Git, Docker, uv 0.12
or later, and Node 22 (verified by `wl doctor`), and the GitHub CLI (`gh`, signed in) for the
pull-request workflow (not checked by `wl doctor`).

Each row's requirements and tasks are written in its file, `docs/reviews/s<n>/rows/<row>.md`,
their only copy (a builder row's task as its eight-point block); the own instance's `WTL` project
holds each one's key and status, a done row's tasks as Done (DL-478). A builder's questions and
their answers go in the row's review record, not a separate log (DL-478).

---

## Implementation decisions

Choices the design docs left open.

| # | Decision | Status |
|---|---|---|
| 1 | **Plain SQLAlchemy 2.x (2.0-style typed ORM), not SQLModel.** The conventions lean on SQLAlchemy-native features (`version_id_col`, `with_loader_criteria`, `Enum(native_enum=False)`, direct `UPDATE`s that bypass versioning); SQLModel adds a layer over exactly those. API shapes are separate Pydantic models. | Confirmed |
| 2 | **Async throughout:** SQLAlchemy 2.x asyncio (`AsyncSession`) with the psycopg 3 async driver, `async def` endpoints, services, and repositories. Chosen over sync because the team is comfortable with async and it avoids a later migration if streaming (v2 AI) or live updates arrive. Rules in "Async rules" below. | Confirmed |
| 3 | **Typed API client generated from the backend's OpenAPI schema:** `openapi-typescript` (generates TypeScript types) + `openapi-fetch` (typed fetch client). CI fails if the generated client is stale. | Confirmed |
| 4 | **Organizations are created by system admins and workspace owners/admins** (design-doc §5, "Workspace roles"); the creator assigns the org's first owner. Workspaces are created only by the seed CLI in v1. | Confirmed (DL-2) |
| 5 | **Monorepo** with `backend/`, `frontend/`, and `docs/` at the root, laid out as in "Repository layout" below. | Confirmed |
| 6 | **Python 3.14** (built-in `uuid.uuid7()`); fallback to 3.13, then 3.12, with the `uuid-utils` package for UUIDv7 if a dependency lags. | Confirmed |
| 7 | **Layered backend** (routers → services → repositories → models), organized layer-first, as in "Backend architecture" below. Includes a repository layer (the app is database-operation-heavy); SQLAlchemy models serve as the domain entities (no separate domain layer). | Confirmed |
| 8 | **Feature map:** one file name per aggregate across every layer, with ownership and cross-area rules, as in "Feature map" below. | Confirmed |
| 9 | **Production cookie settings in every environment.** `__Host-session` with `Secure` in dev and test too; no switch that loosens it. Browsers treat `localhost` as secure, so the dev server is reached at `localhost`; API tests use an `https://` base URL (httpx won't send a Secure cookie over `http://`); Playwright runs Chromium only in v1. Local HTTPS and Safari/WebKit coverage are tech debt (TD-13). | Confirmed |
| 10 | **API conventions are set in Slice 1** ("API conventions" below) and followed by every later slice. | Confirmed |

**v1 operating assumption:** users are few and a workspace admin or system admin is always
available. Anything that needs one (creating orgs, resetting the password of or deactivating a
user who also belongs to the workspace or another org) has no self-service path in v1.

---

## Slice 0 — Skeleton

**Goal:** a running stack with every cross-cutting convention in place and tested, so feature
slices only add features.

### Checkpoints

| # | Checkpoint | Includes |
|---|---|---|
| 1 | Foundation & guardrails | Repo root, `docs/` (design, schema, build plan, testing strategy, empty developer/user guides, tech-debt log), `CLAUDE.md` files (root, backend, frontend), `checkpoint-reviewer` agent and `checkpoint` skill in `.claude/`, uv project and Python version check, ruff/pyright, pre-commit hooks, FastAPI skeleton with `/api/health`, layer folders, import-linter contracts (enforced from the start), developer CLI (`waterline` / `wl`) with its first commands and `doctor`, workstation toolchain check |
| 2 | Database core & test harness | `docker-compose.yml` with the `postgres` service only (dev and test databases, named volume, `.env.example`), `wl up`/`wl down`, Async engine and session, per-request transaction dependency, base model (UUIDv7, timestamps), constraint naming convention, Alembic (async), pytest + anyio harness with savepoint rollback, polyfactory with fixed seed, `/api/health` checks the database, API docs setting (on in dev/test, off in production) |
| 3 | procrastinate spike | Decision point: can jobs be queued inside the request's `AsyncSession` transaction? Result and consequences written into the design doc |
| 4 | Background jobs | procrastinate app and schema, `jobs/enqueue.py`, worker entry point, a test job processed end to end; shaped by Checkpoint 3 (design-doc §13, "Transactional enqueue": enqueue on the caller's session, by task name) |
| 5 | Model conventions | Enum helper, soft delete, optimistic locking (409), direct-update helper, explicit loading (`lazy="raise"`), each with its tests; migration round-trip and drift checks |
| 6 | API conventions & security helpers | Error format and handlers (404/403/409/422; the health check's 503 switches to this format too; 409 only for version conflicts, while a save to a row that's gone, e.g. hard-deleted meanwhile, is 404: always for a non-versioned entity, and, after a check, for a versioned one deleted or soft-deleted since it was loaded), `direct_update` leaves `updated_at` alone for rank writes (TD-7), password hashing off the event loop, token generation and hashing helpers |
| 7 | Compose & frontend shell | Rest of Docker Compose (migrate, api, worker, web; postgres exists since Checkpoint 2), Vite proxy, Vue shell (router, layout, Pinia, 404), OpenAPI export and generated `openapi-fetch` client, health page, Vitest set up |
| 8 | CI & slice verification | GitHub Actions workflow (all gates, coverage thresholds, client freshness; checkout with full history, `fetch-depth: 0`, for the docs consistency tests); the pull-request workflow ("Pull requests" above; branch protection deferred at the time, TD-15, and since enforced by GitHub rulesets, DL-27), fresh-clone setup by following the developer guide, slice wrap-up |

The sections below describe the content; the table above is the order of work.

### Repository layout

```
/
├── backend/                      Python backend (FastAPI)
│   ├── pyproject.toml            dependencies (uv), ruff, pyright, pytest config
│   ├── Dockerfile                one image for the api, worker, and migrate services
│   ├── app/
│   │   ├── main.py               FastAPI app, router registration, error handlers
│   │   ├── openapi_export.py     writes openapi.json from the code (`wl gen-client`)
│   │   ├── cli.py                app admin commands, run inside the app (e.g. seed the first
│   │   │                         system admin, grant-system-admin, revoke-system-admin);
│   │   │                         invoked by `wl seed` and `wl admin <command>`
│   │   ├── core/                 settings, db session & transaction dependency, base model &
│   │   │                         mixins, enum helper, errors, security (hashing, tokens),
│   │   │                         list helpers (paging, sort, filter specs), constraint error
│   │   │                         registry
│   │   ├── enums.py              domain StrEnums (no SQLAlchemy, so rules/ can use them)
│   │   ├── models/               SQLAlchemy models: user.py, org.py, project.py, …
│   │   ├── schemas/              Pydantic request/response shapes, same file names
│   │   ├── repositories/         base.py + one per model file, same file names
│   │   ├── services/             business logic, same file names, plus numbering.py
│   │   ├── routers/              thin HTTP endpoints, same file names
│   │   ├── rules/                pure business rules, no database: identifiers.py,
│   │   │                         password_policy.py, account_rank.py, task_transitions.py,
│   │   │                         approval_policy.py, …
│   │   ├── authz/                authorize(), action registry, targets, list scoping, module check
│   │   │                         (pure; the FastAPI dependencies are in routers/deps.py)
│   │   ├── audit/                log_change(), log_admin_event()
│   │   └── jobs/                 procrastinate app, enqueue.py (only entry point), job functions
│   ├── migrations/               Alembic
│   ├── tests/
│   │   ├── unit/                 rules, authz matrix (no database); unit/docs/: docs
│   │   │                         consistency tests
│   │   ├── integration/          repositories and services against real Postgres
│   │   ├── api/                  endpoints over HTTP against real Postgres
│   │   ├── factories/            polyfactory factories, one per model
│   │   └── support/              test-only helpers (e.g. tables for base-model tests)
│   └── openapi.json              generated; input to the frontend client
│
├── frontend/                     Vue 3 + TypeScript (Vite)
│   ├── package.json
│   ├── Dockerfile                the Vite dev server (the web service)
│   └── src/
│       ├── api/                  generated types (schema.d.ts) + configured openapi-fetch client
│       ├── app/                  layout, router, route guards; styles/ (tokens.css, base.css)
│       │                         and theme/ (PrimeVue preset, later svar-theme.css) from S1-C14
│       ├── components/           shared UI components
│       ├── composables/          shared logic (auth state, permissions, forms)
│       ├── stores/               Pinia stores (current user, current org)
│       └── views/                screens, grouped by area (singular, as in the backend): auth/,
│                                 org/, project/, my_work/, …; plus status/ and errors/
│       └── test/                 shared test helpers (axe, API responses, router)
│   └── e2e/                      Playwright end-to-end tests (from S1-C14; support/ holds
│                                 their helpers)
│
├── CLAUDE.md                     project rules for Claude sessions (backend/ and frontend/
│                                 each have their own CLAUDE.md too)
├── .claude/
│   ├── settings.json                   hooks configuration
│   ├── hooks/                          protect_files.py, format_file.py, guard_git.py,
│   │                                   hook_paths.py (shared helpers)
│   ├── agents/                         checkpoint-reviewer.md, security-reviewer.md,
│   │                                   fresh-clone-verifier.md, docs-consistency.md,
│   │                                   spec-test-writer.md, repo-auditor.md, ui-reviewer.md,
│   │                                   simplicity-auditor.md, user-guide-verifier.md, builder.md,
│   │                                   row-test-writer.md
│   └── skills/                         checkpoint/, slice-end/, test-writer/, migration/,
│                                       new-area/, design-change/, vue-screen/ (with traps.md)
├── docs/                         design-doc.md, schema-doc.md, build-plan.md,
│                                 testing-strategy.md, developer-guide.md, user-guide/,
│                                 behavior-reference.md,
│                                 tech-debt.md, decision-log.md, screen-inventory.md,
│                                 ui-design-guide.md, ui/ (reference copies of the token file,
│                                 its contrast check, and the SVAR theme mapping), reviews/
│                                 (s<n>/: one record per checkpoint; design-changes/: one
│                                 per tooling design change, DL-126, DL-393), spikes/ (spike code kept as evidence);
│                                 the source of truth (DL-14)
├── .github/workflows/            CI: lint, type check, tests, migration check, client freshness
├── docker-compose.yml            postgres, migrate, api, worker, web
├── docker-compose.e2e.yml        the `wl e2e` stack's overrides
├── docker-compose.own.yml        the own instance's overrides (DL-454)
├── docker/postgres/initdb/       first-start scripts for postgres (creates the test database)
├── tools/cli/                    developer CLI (`waterline`, alias `wl`); own pyproject, Typer
├── pyproject.toml                root uv workspace; makes `wl` runnable from the repo root
├── .env.example
└── README.md
```

Files are named by area and the name repeats across layers: tasks live in `models/task.py`,
`schemas/task.py`, `repositories/task.py`, `services/task.py`, and `routers/task.py`. Files for
later slices are created when their slice starts, not up front. ERP modules follow the same
pattern (e.g. `services/raid.py`).

The backend writes its OpenAPI schema to `backend/openapi.json`; `wl gen-client` turns it into
`frontend/src/api/schema.d.ts`. That file is the only thing shared between the two halves.

### Developer CLI (`waterline`, alias `wl`)

A small Python CLI (Typer) that gives every routine development task one command, across both
halves of the repo. It replaces a `justfile`/Makefile and needs nothing beyond uv to install.

- **Location:** `tools/cli/`, its own uv project, separate from `backend/` so it never ships in
  the app image and its dependencies never mix with the app's. A root `pyproject.toml` (uv
  workspace) makes it runnable from the repo root.
- **Entry points:** both names point to the same Typer app:
  ```toml
  [project.scripts]
  waterline = "waterline_cli.main:app"
  wl = "waterline_cli.main:app"
  ```
  Run as `uv run wl <command>` (or `wl <command>` once the environment is active).
- **Commands:**

  | Group | Commands | Runs |
  |---|---|---|
  | Whole repo | `wl check`, `wl test`, `wl lint`, `wl fmt` | both halves in sequence; stops at the first failure |
  | Scoped | `wl backend <cmd>`, `wl frontend <cmd>`, `wl cli check` (DL-392) (e.g. `wl backend test -k approval`, `wl backend migration "add phase"`, `wl backend mutate`) | one half; extra arguments pass straight through |
  | Stack | `wl up`, `wl down`, `wl logs [service]`, `wl migrate`, `wl seed`, `wl seed --demo` (from S1-C13a, DL-83), `wl admin <command>` (from Slice 1; e.g. `wl admin grant-system-admin <email>`), `wl own up\|down\|backup\|restore\|admin\|seed` and `wl manual-pass [--down]` (from S4-C3, DL-454) | `docker compose`, including commands in the backend image's containers (`wl migrate` runs the migrate service) |
  | Cross-cutting | `wl gen-client`, `wl doctor`, `wl audit`, `wl review-copy <dir>`, `wl discard-copy <dir>` (DL-392), `wl e2e` (from S1-C14, DL-65), `wl docs-screenshots` (from S3-C0h, DL-343), `wl fast` (from S4-C2), `wl tokens <since>` (from S4-C5) | OpenAPI export → frontend types; toolchain check (Git, Docker, uv, Node 22, Python version); supply-chain gates (`uv audit` on both lockfiles, `npm audit`, gitleaks over the git history); the reviewers' throwaway copy of the repository as about to be committed (DL-29), and its test databases dropped with it; Playwright against an isolated, seeded stack it starts and always tears down; the guide's screenshots, on that stack; the inner loop (not a gate); the tokens Claude Code's sessions used, per agent |

  `wl backend mutate` (added in Slice 1) runs mutmut over `app/rules/` and `app/authz/` and fails
  on any surviving mutant; `wl check --full` always includes it, and `wl check` when anything it
  depends on changed since its last green run (DL-99). `wl audit` (DL-13) fails on any known
  vulnerability in either Python lockfile or the npm lockfile (dev dependencies included), and
  on any secret in the git history; it needs the network, and `wl check --full` includes it.
  `wl e2e`
  (DL-65) starts a separate Compose project (`docker compose -p waterline-e2e`, its own database
  volume and ports, never the dev stack) reached at `localhost`, waits for it to be healthy, seeds
  it with `wl seed --demo` (DL-83; with `demo_seed_enabled` on, DL-90) as CI does, runs Playwright, and tears the stack and its
  volume down, pass or fail. `wl check --full` runs it last, after the other gates. `wl check`,
  the gate before every commit, leaves out the fuzz tests (S4-C10), the audit and the end-to-end tests; `wl check --full`
  is what CI runs (DL-99).

- **Rules:**
  1. **Thin orchestrator only:** each command runs existing tools (docker compose, uv, npm,
     alembic) as subprocesses in the right folder. No application logic.
  2. `package.json` scripts and the backend's tool configuration remain the real definitions;
     running `npm run test` or `uv run pytest` directly gives the same result.
  3. **CI calls the CLI**: `wl check --full`'s parts as parallel jobs, which a CLI test keeps
     equal to it (DL-392), so local runs and CI can't diverge.
  4. **`--dry-run`** on every command prints the underlying commands instead of running them.
  5. **Light tests:** every command's `--help` works, and dry-run output matches the expected
     commands.
- **Not the same as the app's admin CLI:** `backend/app/cli.py` holds administration commands
  that run inside the app against the database (e.g. seeding the first system admin). The
  developer CLI calls it (`wl seed`, `wl admin <command>`) but is never deployed.

### Backend architecture

Calls flow one way: **routers → services → repositories → models**. Services also call
`authorize()`, `log_change()`, `log_admin_event()`, `rules/`, and `jobs/enqueue.py`.

| Layer | Responsibility | Never |
|---|---|---|
| Routers | HTTP only: validate input (schemas), resolve the current user and session, call one service method, return a response schema. | Business rules; database access. |
| Services | All business logic: `authorize()`, the design's rules (transitions, delete dialog, approval completion, numbering), `log_change()` and `log_admin_event()`, coordinating across entities. | Commit; build queries. |
| Repositories | All queries: access scoping (the user's accessible orgs and projects), soft-delete opt-in, explicit loading of related rows. A generic base (get by ID, add, filtered list); entity-specific methods only for non-trivial queries. Get by ID uses a query, never `session.get()`, so soft-deleted rows stay hidden even within the session that deleted them (TD-8). | Business rules; commit. |
| Models | SQLAlchemy tables; they are the domain entities. | Business logic. |

- **Schemas** (Pydantic) are separate from models, so the API and the tables can change
  independently.
- **Rules** that are pure logic (the task transition table, the approval policy) live in
  `rules/` with no database access, so they are unit-tested quickly.
- **Transactions** belong to neither services nor repositories: the per-request dependency
  commits once at the end (or rolls back on any error), which is what guarantees a change and
  its audit entry are saved together. Services may `flush()` when they need generated values.
  The one sanctioned savepoint-and-continue is the `my_work` service's per-section read
  (design-doc §11): it runs each section's query in `begin_nested()`, catches only database
  errors (`SQLAlchemyError`), logs them, and returns that section as unavailable (the response
  shape is set in Checkpoint 11). Authorization and programming errors still fail the request,
  and the read writes nothing, so nothing is lost.
- **Direction is enforced in CI** with an import-linter contract (routers may not import
  repositories or models directly; repositories may not import services).

### Async rules
- **Explicit loading only:** relationships default to `lazy="raise"`, so touching an unloaded
  relationship fails loudly in tests instead of erroring in production. Repositories load what
  each use needs (`selectinload` / `joinedload`); response schemas only read what was loaded.
- **`expire_on_commit=False`** on the session, so objects stay readable after the request's
  commit while the response is serialized.
- **Nothing blocks the event loop:**
  - CPU-heavy work (Argon2id hashing and verification) runs in a worker thread
    (`anyio.to_thread.run_sync`).
  - Outbound HTTP uses `httpx.AsyncClient`; no sync client libraries in the request path.
  - A sync library with no async version is wrapped the same way as hashing.
- **Migrations** run through Alembic's async template (or a sync psycopg engine; same driver
  either way).
- **Tests** use the `anyio` pytest plugin; each test runs in an outer transaction on one
  connection and the app's session joins it with `join_transaction_mode="create_savepoint"`,
  so everything rolls back at the end.
- **Background jobs** are `async` procrastinate tasks that reuse the same services.

### Feature map

The organizing unit is the **aggregate**: one main entity plus the child rows that exist only
through it. Each aggregate has one file name, repeated in every layer (`models/`, `schemas/`,
`repositories/`, `services/`, and `routers/`; its actions go in the one registry,
`authz/actions.py`, DL-151). That area **owns** its tables:
it is the only place that writes them, apart from the roster, which writes the membership rows
when the owning service calls it (DL-70).

| File name | Owns (tables) | Slice | Calls into (services) |
|---|---|---|---|
| `user` | user | 1 | auth (only through its registered `on_email_changed` handler) |
| `auth` | session; api_token (added in Slice 4, DL-460); user_identity (added in Slice 9) | 1 | user (registers `on_email_changed` with it); approval (approver replacement, from Slice 2) |
| `workspace` | workspace, workspace_membership | 1 | user; roster (its staff rules); project (only through its registered `on_member_removed` handler); approval (approver replacement, from Slice 2) |
| `org` | organization, membership | 1 | user; roster (its member rules); tag (copies the default tags into a new org, from Slice 7); project (only through its registered `on_member_removed` handler); approval (approver replacement, from Slice 2) |
| `project` | project (incl. modules and module guidance), project_membership, project_favorite (from S2-C21c, DL-307) | 1 | org, workspace; roster (its member rules: the email-first add and create, the lock order, and registering `on_member_removed`, DL-71); user (creating a user for the project goes through the org service); approval (approver replacement, from Slice 2); requirement (only through its registered `on_restriction_changed` handler, from S2-C6, DL-208) |
| `roster` *(service only; no tables)* | none (writes the workspace, org, and (from S1-C12) project areas' membership rows only when their services call it: the membership rules they share, DL-70, DL-71) | 1 | user |
| `item` *(service only; no tables)* | none (the base of the requirement and task services: loading an item by its key and number, and locking its row; S5-C0d) | 5 | — |
| `numbering` *(service + repository only)* | project_counter; `task.next_subtask_number` | 1 | — |
| `requirement` | requirement, requirement_revision | 2 | item, numbering, approval, task, testcase; project (registers `on_restriction_changed` with it, from S2-C6) |
| `approval` | approval_request, approval | 2 | approvable areas via registered handlers only |
| `audit` *(`log_change()` in `app/audit/`; not a service)* | activity_log | 2 | — |
| `audit_event` *(`log_admin_event()` in `app/audit/`; not a service)* | audit_event | 1 | — |
| `activity` *(read side)* | none (reads activity_log) | 2 | — |
| `phase` | phase | 3 | — |
| `workstream` | workstream | 3 | — |
| `task` | task, subtask, task_dependency (from Slice 7) | 3 | item, numbering |
| `milestone` | milestone | 5 | approval (registers `on_approved`) |
| `sprint` | sprint | 5 | task |
| `testcase` | testcase, requirement_testcase | 6 | numbering |
| `test_run` | test_run, test_result | 6 | task (bug creation), approval (registers `on_approved`; cancels a pending request when the run is cancelled) |
| `comment` | comment | 7 | — |
| `tag` | tag, entity_tag | 7 | — |
| `link` | link_attachment | 7 | — |
| `search` *(no tables)* | none (reads requirements, tasks, test cases) | 7 | — |
| `saved_filter` | saved_filter | 3 | — |
| `my_work` *(read side; no tables)* | none (reads projects, approvals, tasks, test results) | 1 | — |
| `github` | github_installation, project_repository, task_github_link | 9 | task |
| `webhook` | github_webhook_delivery (and its processing job) | 9 | github |

The **Owns** cell lists table names (and column references such as
`task.next_subtask_number`), with notes in parentheses; the docs consistency tests
check that every table in `schema-doc.md` has exactly one owner here.

`auth` runs every action that ends sessions: sign-out, change password, sign out other sessions
(`POST /api/me/sessions/sign-out-others`, S2-C21b), and the admin actions
deactivate, reset password, and sign out everywhere (it updates the user through the user service).
The one exception is a profile edit: name, username, and email edits (the user's own, and an admin's
under the rank rule) run in the `user` service, and an email change ends the user's sessions through
the `on_email_changed` handler `auth` registers with it, in the same transaction (owner decision,
Oct 7, 2026). `auth` also runs granting and revoking the system-admin flag (the app CLI commands
call it), so Slice 2 can add approver replacement to a revoke from layer 2 (owner decision, Oct 6,
2026).

ERP modules (Slices 10+) get their own entries when they're designed.

**Cross-area rules**
- **Reads:** any service may read through any repository.
- **Writes:** writing another area's tables always goes through that area's service, because the
  owning service is where authorization, rules, and logging happen. Example: a requirement's
  delete detaches or soft-deletes its linked tasks through the task service
  (`leave_requirements`), which checks each task's own delete permission (design-doc §9: no
  indirect deletes).
- **Callbacks instead of upward calls:** the approval service (in the lowest service layer) never imports the areas it approves.
  Each approvable area (requirement now; milestone gates and test runs later) registers a
  handler (`on_approved`) with it, and one for a rejection (`on_rejected`), for a rejected
  re-open round (DL-195; any other rejection changes nothing, design-doc §6.2); the approval
  service calls the handler for the request's entity type. The requirement area calls the
  approval service directly (e.g. to cancel pending requests on delete).
- **Email change handler:** the user service never imports `auth`. When an admin changes a
  user's email, the user service calls the `on_email_changed` handler `auth` registered, which
  deletes the user's sessions (design-doc §4).
- **Membership removal handlers:** the org and workspace services never import the project
  area. When an org member or staff member is removed "with their project memberships", the
  roster (`services/roster.py`, the membership rules both services share, DL-70) calls the
  `on_member_removed` handler the project area registered, which removes the project memberships
  (design-doc §4, "Removing a member with their projects").
- **Requirement ↔ test case links** are owned by `testcase`. The requirement screens show and
  edit links through the testcase service. This keeps dependencies one-way (requirement →
  testcase), lets the link table ship with test cases in Slice 6, and keeps coverage queries
  next to test results.
- **Service layer order:** services call services in **lower layers only**, never a service in
  the same layer or a higher one, directly or through any other module. Anything that needs to
  reach upward uses a registered handler, as the approval service does. CI's import-linter
  layers contract enforces this order (`backend/pyproject.toml`); a new area goes in the lowest
  layer that is above everything it calls, and its service module is added to the contract.

  | Layer | Services | May call |
  |---|---|---|
  | 1 | item (the base class of the requirement and task services, S5-C0d), user, numbering, approval, activity, saved_filter, comment, tag, link, search, my_work, health | no other service (approval and user reach areas only through registered handlers) |
  | 1b | roster (the membership rules workspace staff, org members, and from S1-C12 project members share, DL-70, DL-71) | layer 1 |
  | 2 | auth, workspace, org | layers 1–1b |
  | 3 | project, phase, workstream, milestone | layers 1–2 |
  | 4 | task, project_members (project membership, a subclass of the project service; S3-C0w) | layers 1–3 |
  | 4b | subtask (a task's subtasks, above the task service it reads tasks through; S3-C8) | layers 1–4 |
  | 5 | sprint, testcase, test_run, github | layers 1–4 |
  | 6 | requirement, webhook | layers 1–5 |
  | 6b | requirement_approvals (a requirement's approval requests, a subclass of the requirement service; S3-C0w) | layers 1–6 |
  | 7 | wiring (imports every service module, so each registers its handlers; imported by the app, the CLI, and the worker, by no service) | all |

**Naming**
- Schemas: `TaskCreate`, `TaskUpdate`, `TaskRead`, `TaskListItem`.
- Classes: `TaskService`, `TaskRepository`; the area's actions are registered in
  `authz/actions.py`, the one action registry (DL-151).
- Project items' URLs are nested under the project and use the human-readable key and number:
  `/api/projects/{key}/tasks/{number}`, subtasks at
  `/api/projects/{key}/tasks/{number}/subtasks/{n}`. This is safe because project keys are immutable
  and unique in the workspace, and items never move (design-doc §3). Everything else (orgs, users,
  workspaces, memberships, and entity references in bodies) uses UUIDs ("API conventions",
  "Identifiers"). Browser routes add the org slug for readability
  (`/{org_slug}/projects/{key}/tasks/{number}`); the frontend resolves the project by key and, once
  it is authorized, redirects a stale or wrong slug to the current one. A project the user can't see
  is a 404, never a redirect that would reveal its org.

### Tooling
- Python: `uv` (dependencies, lockfile, Python version), `ruff` (lint + format), `pyright`,
  `pytest` with `anyio`, `pytest-cov`, `polyfactory` + Faker (fixed seed), Hypothesis,
  import-linter.
- Frontend: Vite, Vue Router, Pinia, ESLint + Prettier, `vue-tsc`, Vitest + Vue Test Utils;
  PrimeVue and Tailwind v4 from S1-C14 (DL-61; PrimeVue 5 is under the PrimeUI License, with the
  owner's Community License key as a build-time setting in `.env` and a CI secret, never
  committed, from S2-C0e, DL-135); SVAR Vue widgets from the first checkpoint that
  ships a board or an editable grid (DL-64);
  Playwright from Slice 1 (Chromium only in v1; implementation decision 9).
- `pre-commit` for local hooks; `wl check --full` runs everything CI runs, and `wl check` the
  gate before every commit (DL-99).
- Testing approach, layers, and gates: see `testing-strategy.md`.
- Settings via `pydantic-settings` (environment variables, `.env` for local dev).

### Docker Compose
- `postgres` (current major version, with a named volume), added in Checkpoint 2 because the
  test harness needs a real database; it allows 300 connections (the default is 100), room for
  reviewers' full test runs at once (DL-392). Nothing is installed on the workstation:
  - the official image creates the dev database and user on first start from `.env`
    (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`; `.env.example` is committed, `.env` is
    not);
  - an init script creates a separate test database (`waterline_test`) so tests never touch
    dev data; each pytest-xdist worker makes its own copy from it (DL-100);
  - tables are created by Alembic (the `migrate` service, or `wl migrate`), never by hand;
  - the host port is configurable in `.env` (default 5432) in case another Postgres is already
    running on the workstation.
- `migrate` — same image as `api`; runs `alembic upgrade head` and exits. `api` and `worker`
  start only after it succeeds, because the worker can't run against a database without
  procrastinate's schema. So `wl up` always leaves a migrated stack; `wl migrate` runs it again
  to apply a new migration while the stack is up (owner decision, S0-C7).
- `api` — built from `backend/`; uvicorn with reload, mounted source.
- `worker` — same image as `api`, runs the procrastinate worker; behind the `jobs` Compose
  profile, so `wl up` doesn't start it, until the job queue's first real job (Slice 8; the
  outside review's Package 4 item 6, S3-C0u): `COMPOSE_PROFILES=jobs uv run wl up` starts it.
- `web` — built from `frontend/`; Vite dev server (in Compose or run locally); from S2-C21d it also
  mounts `docs/user-guide/` read-only for the Documentation pages (DL-308, DL-335).
- **Vite proxies `/api` to the API**, so the browser sees one origin. This matters for Slice 1:
  the session cookie (`SameSite=Lax`, `__Host-` prefix) and the `Origin` check both assume the
  app and API share an origin.

### Database conventions (§3)
- **Base model:** UUIDv7 primary key generated in Python (known before flush);
  `created_at`/`updated_at` as `timestamptz`, `updated_at` maintained by the ORM.
- **Naming convention** on `MetaData` for indexes, unique, check, FK, and PK constraints, so
  Alembic produces stable, predictable names.
- **Enums:** a helper around `StrEnum` + `Enum(native_enum=False, create_constraint=True)`.
  (`create_constraint` defaults to false in SQLAlchemy 2.x; without it there is no CHECK.)
- **Soft delete:** a mixin with `deleted_at`, plus a global `do_orm_execute` hook applying
  `with_loader_criteria`. Queries opt in with an execution option (e.g.
  `include_deleted=True`).
- **Optimistic locking:** a mixin with `version_id_col`; a stale save is **409**, or **404** when
  the row is gone (deleted, or soft-deleted since it was loaded; design-doc §3).
- **Direct-update helper** for writes that must not bump `version` (rank, subtask counter, an
  item's restriction, DL-168; a requirement's parent change, by a move, a delete's promote, or a
  restore at the top level, DL-214, DL-215; and a new item's first revision pointer, DL-207);
  each call says whether `updated_at` moves (rank writes: no; counters: yes; an item's own
  restriction change and a parent change: yes; a project raise lifting its items, and the first
  revision pointer at creation: no, DL-210).
- **One transaction per request:** a FastAPI dependency that opens a session, commits on
  success, rolls back on any exception.

### API foundations
- Consistent error body (`{code, message, details, request_id}`; `request_id` from S4-C6) and handlers for 404 / 403 / 409 / 422, and
  a 503 with `Retry-After: 1` for a deadlock Postgres broke (S3-C0s; interim for TD-83), and a 422
  for text the database can't store (S4-C10).
- `GET /api/health` (checks database connectivity): 200 with `{status, database}` when healthy;
  when the database is unavailable, 503 with the standard error body (`service_unavailable`).
- OpenAPI schema exported to a file; the web client is generated from it.
- `/api/docs` and `/api/openapi.json` are behind a setting (on in dev and test, off in
  production), added with settings in Checkpoint 2. `wl gen-client` exports the schema from
  code, so nothing depends on the live URL.

### API conventions (set in Slice 1)

Every endpoint follows these; the `new-area` skill carries them into later slices.

**Lists**
- **Limits:** text filters and `?q=` take at most 200 characters, a repeated filter at most 50
  values, and `offset` at most a bigint; beyond any of these → 422.
- **Offset paging by default:** `?limit=50&offset=0` (maximum 200; above it → 422), returning
  `{items, total, limit, offset}`.
- **Append-only feeds** (activity log, audit events) use a cursor: `?before=<id>`, returning
  `{items, next_cursor}`. UUIDv7 IDs sort by creation time, so the ID is the cursor, and they
  also order the entries one request writes (which share one timestamp, the transaction's
  start). Feed indexes are `(scope, id)` (schema-doc, `audit_event` and `activity_log`).
- **Ranked views** (backlog, board, requirement tree) return complete lists with a hard cap,
  because drag-and-drop needs the whole list: 2,000 items per view (the requirement tree: per
  project; DL-159); above it the response carries `truncated: true` and the page says so, with a
  tech-debt entry to page the view if a project nears it. A ranked view may take declared filters
  (from Slice 3, DL-351): it returns the matches, complete up to the cap, and a tree returns each
  match's ancestors too, marked as context; while the tree is filtered, its move menu is off and
  the page says so, while a filtered task view keeps drag and its move menu (a task's rank is one
  order for the project).
- **CSV export** (from Slice 3; `docs/reviews/s3/S3-plan.md`, C2) is a sibling endpoint,
  `…/export.csv`, taking the list's own query parameters plus `columns=`, with the list's
  scoping and cap; every cell is formula-escaped. The strictest restriction among the project and
  the exported rows marks the file name and the `Waterline-Restriction` header (DL-488, S5-C0k).
- **Pickers search on the server** (from Slice 3; S3-plan C3): `?q=` on the candidates endpoint,
  offset-paged, never a client-filtered first page.
- **Sorting:** `?sort=name,-created_at`, from a per-endpoint allowlist; `id` is always the last
  tiebreaker, so order is deterministic and offsets never skip or repeat rows. Each endpoint
  documents its default sort; one with a single fixed order (the requirement tree's rank) takes
  no `sort` (S3-C10).
- **Filters are declared,** once per list, as a filter spec (field, type, operators). The spec
  generates the endpoint's query-parameter model (so the filters are in the OpenAPI schema and the
  generated client) and drives one shared translator to SQL; endpoints never hand-write filter
  logic. Only declared fields are filterable, never arbitrary columns; a declared field can require
  an action (`restricted=True`, applied only when the endpoint passes it in `permitted`, decided
  through `authorize()`; otherwise a 422 `not_permitted`), and `include_deactivated` (DL-294)
  always does. A restricted field is never sortable or searchable (that would reveal what the restriction hides);
  `ListSpec` refuses it. Filters that need another table (e.g. tasks by tag) are declared as
  custom filters backed by a function, which filters with `EXISTS`, never a join: a join returns
  an item once per matching row, so it would repeat in `items` and inflate `total` (DL-35). Each
  such filter has a test with an item that matches two values.
- **Operators by type:** enum and references: any of (repeat the parameter), none of (`__not`; it
  keeps empty values), is empty (`__is_null`), and `me` for user references; dates: `__lt`, `__gt`,
  `__is_null`; text: `__contains` (case-insensitive, `%` and `_` escaped); booleans: equals;
  numbers: `__gte`, `__lte`.
- **Combining:** different fields AND together; repeated values of one field OR together. No
  OR across fields in v1.
- **Free-text search:** `?q=`, a simple name/title match until Slice 7 swaps in full-text
  search behind the same parameter.
- **Hidden rows:** `?include_archived=true` (projects, workstreams) and `?include_deactivated=true` (deactivated people on the people lists,
  from S2-C21a, for that list's admins only, DL-293, DL-294); `?archived_only=true` returns only the archived rows (from S2-C0g,
  DL-181), for a page's own archived section, on any list whose `ListSpec` has an
  `archived_column`; sending it with `include_archived=true` is a 422 of type `conflict` on
  `archived_only` (DL-182).
- **Unknown query parameters → 422** (query-parameter models with `extra="forbid"`), so a typo
  never silently returns an unfiltered list.
- **Scoping before paging:** access scoping applies first, so `total` counts only rows the user
  can see.
- **Frontend:** `useListQuery` keeps paging, sort, and filters in the URL's query string; one
  filter bar per list (built in Slice 3) adds any number of declared filters as chips, and takes
  in the people lists' "Show deactivated" checkbox (TD-97).

**Errors from constraints**
- A uniqueness, CHECK, or user-triggerable foreign-key violation returns **422** in the
  standard error body, in the same shape as request validation (built in S0-C6): code
  `validation_error`, with `details.fields` entries `{loc, message, type}` (e.g.
  `loc: ["body", "key"]`, `type: "taken"`), so the frontend has one field-error parser. 409
  stays reserved for version conflicts.
- A mapped foreign-key error never replaces the service's scoped lookup: a referenced entity the
  user can't see is a 404 from the service before anything is written.
- The service checks first (clear message, live availability checks); the database constraint
  is the source of truth. An `IntegrityError` is translated through a registry that maps
  constraint names (from the naming convention) to a field and code, built from each
  constraint's own declaration (`info=user_error(...)`, or `internal_only()` for one no request
  can trigger). A test fails if any unique constraint declares neither. An unmapped
  `IntegrityError` stays a **500**.
- Availability checks (project key, org and workspace slug, username, email) reveal only whether a
  value is taken, never where. Org slugs and project keys are unique across the workspace, so a
  client's org owner can learn that another org or project uses one; accepted for v1's scale
  (DL-57).

**Allowed actions**
- Single-entity reads return `allowed_actions`, evaluated through `authorize()`; each workspace
  entry in `/me` carries that workspace's actions (DL-45), and each of its orgs that org's actions
  (e.g. `project.create`, `project.assign_first_admin`; owner decision, Oct 7, 2026). Lists include
  per-row actions only where the screen needs per-row buttons (member lists).
- Action names (`project.update`, `org_member.manage`, …) come from the action registry and are
  exported as an OpenAPI enum, so the generated client types them.
- `allowed_actions` also leaves out an action the entity's state rules out for good (a decided
  or cancelled request's Cancel, a restore that would fail; DL-222, DL-231, DL-232). Rules with
  choices or a reason to show get their own field next to it (e.g. Slice 3's
  `allowed_transitions` on tasks, `can_delete_children`).
- The UI hides actions not allowed. `allowed_actions` is a hint: the server re-checks every
  request, and a failed action shows the error and refetches the entity.

**Identifiers**
- Project items are addressed by project key and number (`/api/projects/{key}/tasks/{number}`).
- Entities with no permanent human-readable identifier are addressed by UUID:
  `/api/orgs/{org_id}`, `/api/users/{user_id}`, `/api/workspaces/{workspace_id}`.
- Memberships are addressed by scope plus user: `/api/workspaces/{workspace_id}/staff/{user_id}`,
  `/api/orgs/{org_id}/members/{user_id}`, `/api/projects/{key}/members/{user_id}`.
- Request and response bodies reference other entities by UUID; every response includes the
  entity's `id`. The one exception is the email-first add-person form, where the email is the
  input.
- A malformed UUID in a path is FastAPI's 422; a well-formed ID the user can't see is 404.
- Browser URLs keep the org slug (`/{org_slug}/projects/{key}/…`) and resolve it from the
  user's org list; workspace pages are `/workspace/…` in v1.

### Background jobs (§13)
- procrastinate app and worker entry point; its schema applied as part of the migration flow.
- `app/jobs/enqueue.py` as the only enqueue entry point, with one trivial test job.
- **Spike (verify, don't assume):** confirm a job can be enqueued (`defer_async`) inside the
  request's own `AsyncSession` transaction, so it commits or rolls back with the data. If
  procrastinate can't share the SQLAlchemy transaction, the design's outbox rule (§13, convention 4) already covers the
  critical case (webhook deliveries); record the finding in the design doc.
  **Result (S0-C3):** it can, when the job is deferred on the request's own connection;
  procrastinate's default `defer_async()` uses a separate pool and does not. Details, evidence,
  and the consequences for Checkpoint 4 are in design-doc §13, "Transactional enqueue".

### Tests & CI
- pytest (anyio plugin) against a real Postgres (Compose service in dev, service container in
  CI); each test runs in a transaction rolled back at the end (see "Async rules").
- **Async convention tests:** touching an unloaded relationship raises; a password hash runs
  off the event loop.
- **Convention tests:** soft-deleted rows are hidden unless opted in; a stale `version` save
  returns 409; the direct-update helper does not bump `version`; an invalid enum value is
  rejected by the database CHECK; UUIDv7 IDs sort by creation time.
- **Migration checks:** `alembic upgrade head` on an empty database, then autogenerate reports
  no drift.
- GitHub Actions: lint, type check, API tests, web tests, migration checks, generated-client
  freshness, and the supply-chain audit (`wl audit`: dependency advisories and secrets), as
  parallel jobs (DL-392): `wl backend check` (mutation testing whatever changed) with `wl
  backend fuzz` (S4-C10), `wl frontend check`, `wl cli check`, `wl audit`, and `wl e2e`, with a last job named `wl check` that passes
  only when they all did (the ruleset's required check, DL-27). Together they are `wl check
  --full`, which a CLI test keeps true (DL-99).
- **Supply-chain policy** (DL-13): any known vulnerability fails. An advisory is ignored only
  through an entry in `audit-allowlist.toml` naming it and the reason, with a matching open
  tech-debt entry whose Fix by is the deadline (the docs consistency tests check both). A red
  audit is fixed before any checkpoint starts, with a `chore(deps):` commit on the slice
  branch. Secrets are scanned by gitleaks: staged changes in a pre-commit hook, the whole
  history in `wl audit`; the version is pinned in `.pre-commit-config.yaml`.

### Web shell
- App layout (header, nav area, content), router with a 404 page, API client wrapper
  (`credentials: 'include'`, JSON only, error-body parsing), a placeholder home page that calls
  `/api/health`. (S1-C14a replaces the layout with the ui-design-guide §4 shell.)

### Done when
- [x] `docker compose up` starts postgres, api, worker (and web); the web shell loads and shows
      the health check through the Vite proxy.
- [x] A test job enqueued through `enqueue.py` is processed by the worker.
- [x] The same-transaction enqueue spike has a written result.
- [x] All convention tests pass.
- [x] Migrations apply cleanly on an empty database with no autogenerate drift.
- [x] CI is green on a pull request, with coverage thresholds met (trial PR #1).
- [x] Developer guide covers setup, commands, architecture, conventions, and testing; a fresh
      clone set up by following it works (`fresh-clone-verifier`, S0-C8).
- [x] Every checkpoint passed independent review and owner approval (S0-C8's approval follows
      this commit); the tech-debt log is empty or every entry has a target.

---

## Slice 1 — Auth, tenancy & projects

**Goal:** people can sign in; the workspace, orgs, and workspace, org, and project memberships
exist; projects can be created with a type, modules, and a key; every request goes through
`authorize()`; admin and security events are recorded; and the API conventions every later
slice copies (lists, uniqueness errors, allowed actions, identifiers) are in place.

**Before starting:** met. TD-1 and TD-7 (due in Slice 0) were resolved in S0-C7 and S0-C6;
the `security-reviewer` agent and the drafted `new-area` skill exist in `.claude/`.

**Carry-in tech debt** (Fix by: Slice 1, `tech-debt.md`): TD-2 (Checkpoint 3), TD-4
(Checkpoint 2), TD-5 (Checkpoint 1), TD-8 (Checkpoint 1), TD-10 (Checkpoint 14, with the
current-user store), TD-11 (Checkpoint 17: the owner decides on a non-root dev user).

### Checkpoints

| # | Checkpoint | Includes |
|---|---|---|
| 1 | Tenancy models & migration | Models and one migration for `user`, `session`, `workspace`, `workspace_membership`, `organization`, `membership`, `project`, `project_membership`, `project_counter`, `audit_event` (schema-doc), with `project`'s `description`, `status`, and `lead_id`; constraint tests (uniques, lowercase email CHECK, project composite FK, `enabled_modules` CHECK, the `classification_categories` CHECK, the `status` CHECK); `project`'s two classification columns (`ClassificationMixin`, schema-doc conventions); a factory per model with realistic Faker values (TD-5); base repository with get-by-ID through a query (TD-8) |
| 2 | Number allocation & race harness | `allocate_number(project, prefix)` (numbering service and repository); the concurrency harness finished (TD-4): `run_in_parallel(n, fn)` with a start barrier, a test pool sized for 20 parallel transactions (plus spare connections for setup and checks), factories usable in concurrency tests, an automatic empty-tables check after each test, a time limit plus `lock_timeout`; the allocation tests, sabotage-checked against a non-atomic allocator |
| 3 | Pure rules & mutation testing | `rules/identifiers.py` (project key, slug with the reserved list, username), `rules/password_policy.py`, `rules/account_rank.py`, all test-first, with Hypothesis where the input space is large; `wl backend mutate` (mutmut over `app/rules/` and `app/authz/`) in `wl check` and CI; TD-2 resolved |
| 4 | API conventions | List helpers (offset paging, cursor paging for feeds, sort allowlist, declared filter specs and their translator, unknown query parameters → 422); the constraint-name error registry and its completeness test; `log_admin_event()`; all exercised through test-only tables and routers in `tests/support/` |
| 5 | Sessions & sign-in | Session service and `session` table use; `POST /api/auth/sign-in`, `POST /api/auth/sign-out`, `GET /api/auth/me`; every item on the §4 security checklist (token; cookie attributes, each with its own test: `__Host-session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`; fresh token at sign-in, expiry, `last_seen_at` throttle); the `Origin` check (against the request's `Host`; missing `Origin` rejected; design-doc §4) and the JSON-only check; sign-in responses (§4, "Sign-in"); API test client on an `https://` base URL; one migration adding the indexes on `session.user_id`, `membership.organization_id`, and `project.organization_id` (schema-doc; DL-34); the `CustomFilter` docstring (`app/core/lists.py`) brought in line with DL-35 |
| 6 | Passwords, seed & system-admin CLI | Change password; the `must_change_password` gate (F1); `wl seed`, interactive and non-interactive (F6); `grant-system-admin` / `revoke-system-admin` app CLI commands (run as `wl admin <command>`), implemented in the `auth` service with the last-active-system-admin guard; audit events for all of these (the seed records `workspace_created`, `user_created`, `system_admin_granted`, and `workspace_member_added`) |
| 7 | Authorization core | Tests for `app/authz/` from `spec-test-writer`, written against stubs before the implementation; action registry (exported as an OpenAPI enum) with the workspace-level actions (DL-45), the core's rules proven with test-only actions at org and project level (DL-44); per-request authorization context; `authorize()` in design-doc §5 order (archive check first, with the unarchive and member-removal exceptions; then the personal-action step, tested through a test-only personal action that every admin level, system admin included, is denied, that its relationship rule allows only for a user with project access, and that a user with the relationship but no project access is denied; the export-control gate comes in Slice 2); load-and-authorize dependency (404 for unseen entities); access-scoping helper for lists; module gating (the `module` option of the load-and-authorize dependency, DL-47), tested through a test-only gated router (F7); `allowed_actions` helper; each workspace entry in `/me` gains its workspace-level `allowed_actions` (DL-45), and `/me` lists every workspace for a system admin, with a null role where they hold no membership (DL-46); per-org actions come in Checkpoint 11; the full matrix (including personal actions) and fail-closed tests |
| 7a | Sign-in password cap | Sign-in refuses a password longer than the policy's 256 characters with a 422 (`validation_error` on `password`) before any verification, so an oversized one costs no hash and reveals nothing about the account (DL-49; design-doc §4, "Sign-in responses") |
| 7b | Change-password cap & old session at sign-in | Change password refuses a `current_password` longer than 256 characters with a 422 before any verification (DL-52); a successful sign-in deletes the session the request carried, if any, whoever it belongs to (a failed one leaves it; DL-53; one session by its token, not a sweep of the user's sessions, so no row lock is needed); the developer guide documents the middleware's 403 `origin_rejected` and 415 `unsupported_media_type` on every mutating route (DL-54) |
| 8 | Workspace & organizations | The endpoints in "The workspace and org API" (DL-55) and their actions (DL-56), with their spec tests; workspace staff (list, add, create, change role, remove; the project-membership option calls the `on_member_removed` handler, tested here with a stub until Checkpoint 12 registers the real one); create an org with its first owner; list the workspace's orgs; org rename and slug change (with slug availability); workspace rename and slug change (workspace owners and system admins, DL-45; live slug availability); grants of owner/admin roles only by owners (and system admins, DL-45); last-owner guard for the workspace; audit events; `RESERVED_SLUGS` (`rules/identifiers.py`) exported through the OpenAPI schema as an enum, for the S1-C14a router test (owner decision, Oct 7, 2026) |
| 8a | Owner handover & stepping down | A workspace admin may demote or remove themselves without `workspace_staff.manage_admins`, and their own staff row carries the action; the workspace's last owner may step down or leave when whoever acts (`manage_admins`) names a replacement owner (`new_owner_id`, current staff; its four 422 types) in the same request, which promotes them in the same transaction (DL-59; "The workspace and org API") |
| 9 | Org members & user creation | The endpoints in "The org members API" (DL-67) and their actions (DL-68), with their spec tests; org members (list with per-row `allowed_actions`, email-first add (an existing member found by email is a 422 on `email`, `already_member`; no account, `no_account`; a deactivated account, `account_inactive`, as for staff (DL-55): owner decision, Oct 7, 2026), create user and membership in one step, change role, remove with the project-membership option through the same handler, D2); the user check (email, username, and a username suggested from a name; DL-66), with `rules/identifiers.py`'s suggestion rule test-first; last-owner guard for orgs, with the replacement-owner handover and org admins stepping down on their own (DL-59); audit events |
| 10 | Account actions & profile | The endpoints in "The account API" (DL-72) and their actions (DL-73), with their spec tests; every last-owner guard counting active owners only, the roster's included (DL-74); deactivate, reactivate, reset password, sign out everywhere (in the `auth` service, under the rank rule); admin changes to a user's email, name, and username (in the `user` service, under the rank rule; an email change signs the user out through `auth`'s registered `on_email_changed` handler; one `user_updated` event per profile edit, or per covering org, DL-75); users list for workspace pages (showing who holds system admin); own profile update (name, username); the per-person access review (design-doc §5); boundary tests both ways at each rank; audit events |
| 11 | Projects | The endpoints in "The projects API" (DL-76) and their actions (DL-77), with their spec tests; `(my_work)` in the service-layers contract (TD-16); create (any org member; key, type, module seeding; the creator becomes first admin and lead by default, or an org owner/admin names another first admin, a separate action `project.assign_first_admin` in the org's `allowed_actions`, carried on each org entry in `/me`; unclassified until Checkpoint 13 adds classification at creation), list, view, update (name, description, type, status, lead, modules), archive and unarchive; key availability; the `my_work` read area with its projects section (`GET /api/me/work`, `GET /api/me/work/{section}`; design-doc §11); module guidance (recommended modules, notes, `available` flag, has-data hook, F8); audit events |
| 12 | Project members | The endpoints in "The project members API" (DL-78) and their actions (DL-79), with their spec tests; list (per-row `allowed_actions`; any project member reads it); add from the org's members and workspace staff (picker scope; 404 for anyone else by user ID); email-first add with its four cases (design-doc §4, DL-78; an existing member found by email is a 422 on `email`, `already_member`; no account, `no_account`; a deactivated account, `account_inactive`, as for staff (DL-55); an account outside the org and the staff, `outside_org`, unless confirmed with `join_org: true`, which adds them to the org as a member too; a deactivated account refused before `outside_org`, on either path, `account_inactive`); the add race's `already_member` on the field the request used, in the shared roster (DL-80, TD-23); change role; remove (removing the lead's membership clears `lead_id`, recorded in the `project_member_removed` details, also in archived projects through removal with their projects); the per-project access review (design-doc §5); the email-first add, the create (the user and their org membership through the org service, the project membership through the roster), and the lock order go through the roster (`services/roster.py`; projects have no last-admin guard or stepping down, DL-71), with which the project area registers its `on_member_removed` handler, with API tests across the org, workspace, and project areas of removing a member with their projects; audit events |
| 13 | Classification & export control | The endpoints and fields in "The classification API" (DL-81) and their actions (DL-82), with their spec tests; `rules/classification.py` (effective classification; the raise and lower rules), test-first (`spec-test-writer`, against stubs) and mutation-tested, with the `authz/` changes' tests from `spec-test-writer` too; setting a project's classification at creation (by its creator, any org member allowed to create it, `export_controlled` included) and in settings (project admins, including inherited, set and raise; lowering or removing a category is project-admin only; removing `export_controlled`, and on an export-controlled project any lowering or removal, needs an explicit project admin); every action in the registry marked content or management (the export-control gate that uses the marking comes in Slice 2); the export-control confirmation on every member-add path (picker, email-first add, creating a user for the project; 422 without it), when marking a project export-controlled, and when creating one; `allowed_actions` reflecting all of it; the audit events (`project_classification_changed`, the classification and confirmation in `project_created`, confirmations in the member-added details); a convention test that every classifiable model uses `ClassificationMixin`; the management/content split in both access reviews, per person and per project (design-doc §5, §3.1; DL-72) |
| 13a | Demo seed data | `wl seed --demo` (DL-83): only when the `demo_seed_enabled` setting is on (off by default; on in `.env.example`, the local-dev default, and on the `wl e2e` stack, DL-90) and in an empty database (refused once a workspace exists), through the services so every audit event is recorded, its users created as `wl seed` creates the first admin (no `must_change_password`, no actor), except the two forced-change users (DL-87), whom the `ERP` lead creates through the project's create-member path, and their memberships through the org, roster, and project services (DL-88), each step acting as the person who would take it (the system admin creates the orgs, each org's owner adds its members, creates its projects naming their leads, and archives the fifth, each lead adds the project's members, every step under the action its endpoint checks; owner decision, Oct 13, 2026): the workspace and its system admin (its owner), a workspace admin, and two orgs, each with one org admin (its owner) and two projects of different types; each project has a lead (its first admin) and five users (one admin, three members, one viewer), distinct people except one member of each org who is on both its projects; one user in both orgs, on a project in each (the org switcher); two users who must change their password, on one project, one for each theme's run of the forced-change flow (DL-87); one user with no memberships (the no-access page); a fifth project, archived, with a lead and two members (My work leaves it out); one project classified Confidential with the `financial` category (the banner; no export-controlled project and no deactivated user yet); every demo user with one shared known password, which the command prints and the developer guide lists with each user's role; the data `wl e2e` seeds its stack with |
| 14 | Web: foundations & sign-in | The styling foundation (`docs/ui-design-guide.md`, DL-61): `primevue`, `@primeuix/themes`, `tailwindcss` with `@tailwindcss/vite`, and `tailwindcss-primeui`; the token file (`src/app/styles/tokens.css`) and base rules, the PrimeVue preset (`src/app/theme/preset.ts`), and the token contrast check (`docs/ui/check_contrast.py`, until ported to a Vitest test); first, before any screen, the accessibility tooling (DL-65): one shared helper each for `vitest-axe` and `@axe-core/playwright` (tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) with a deliberately violating fixture each helper rejects, an undersized-target fixture proving `target-size` runs, and `expectFocusNotObscured()`, proven able to fail on a test fixture with a sticky header (DL-89); current-user store (TD-10); route guards (unauthenticated → sign-in; `must_change_password` → change password); error handling (401, 403, 404, 409, 422 with field errors); sign-in; forced password change; My work as the home page, a real `/` route from the first commit (its `h1` and an empty state until S1-C14a's projects section replaces it, DL-65); the system-status page moved from `/` to `/status` (on the reserved list; the `home/` view folder becomes `status/`, My work's is `my_work/`, matching its backend area; `frontend/CLAUDE.md`, developer and user guides updated); automated accessibility checks with axe-core in component tests (`vitest-axe`) and end-to-end tests (`@axe-core/playwright`), failing on any violation, each end-to-end flow run in light and dark (a flow that creates data uses keys and users unique to the run, DL-87); Playwright (Chromium) with end-to-end sign-in (landing on My work) and forced-change flows; `wl e2e`, run by `wl check --full` (and so by CI; DL-99) on its own stack seeded with `wl seed --demo` (DL-65, DL-83, DL-84) |
| 14a | Web: app shell | The app shell (ui-design-guide §4): sidebar with project selector, the org switcher, and the user menu with the System / Light / Dark theme choice (UI-TOK-2, DL-85); My work's projects section (design-doc §11); account settings (profile, change password); the password requirements list (`GET /api/auth/password-policy`, a backend endpoint in the `auth` area, with its API tests and `wl gen-client`, and `PasswordRequirements`, on the forced change and account settings' change password; UI-FRM-10, DL-91); no-access page; a minimal project home (`/{org_slug}/projects/{key}`: the project header with name, key, status, and a "No lead" badge; the project pages nav lists only Home) and org project list (`/{org_slug}/projects`, a plain list over `useListQuery`), so the selector and switcher never link to a missing screen (no "New project" until S1-C16), with the 404 handling for an unknown org or a project the user can't see (TD-32) and the redirect of a stale or wrong org slug or a lowercase key (DL-97); reserved top-level routes (a test checks every top-level route in the router against the reserved list exported in the OpenAPI schema); `useListQuery` (list state in the URL); the `allowed_actions` pattern; skeleton loaders for loading states (`frontend/CLAUDE.md`), the first ones; axe-core checks in component and end-to-end tests for each new screen, in light and dark; `expectFocusNotObscured()` on the shell pages (DL-84, DL-89) |
| 15 | Web: workspace admin | The admin pages' layout (UI-SHL-10, DL-104): the "Administration" entry in the user menu, the section nav, and `PageHeader` (TD-39); the shared pieces S1-C15a reuses: a dialog and confirm dialog (UI-FRM-14), the role select, the temporary-password field (UI-FRM-11), the row actions menu (UI-TBL-4), the email-first add-person flow (UI-FRM-13), the account-action dialogs (deactivate, reactivate, reset password, sign out everywhere, edit email, name, and username), the replacement-owner picker (DL-59), and the D2 removal dialog; workspace pages (staff: add, create, change role (stepping down from one's own row; the last owner's replacement), account actions, remove; orgs: list and create with its first owner; users: account actions, editing a user's email, name, and username, and a read-only system-admin column; workspace settings for owners and system admins); the per-person access review; staff and org member rows gain `is_active` and the `user`-level actions in their `allowed_actions` (backend, with API tests and `wl gen-client`; DL-102), so each row's menu offers only the account actions allowed and a deactivated member shows as such |
| 15a | Web: org admin | Org settings (rename, change slug, live availability; a slug change moves to the new URL); org members page (the email-first add-person form with a generated temporary password shown once, role changes (stepping down from one's own row; the last owner's replacement-owner picker, DL-59), account actions, the D2 removal dialog with the project-membership option), on S1-C15's shared pieces (DL-103) |
| 16 | Web: projects | Project list (fixed filters over `useListQuery`, on S1-C14a's org project list, DL-97); the project header's lead name and "New project" in the project selector; create-project dialog (live key validation, type, description, module selection with guidance, and a first-admin picker of the org's members, DL-112, shown only when the org's entry in `/me` includes `project.assign_first_admin`); `lead_name` on the project read (backend, with API tests and `wl gen-client`; DL-111); classification on the create dialog (level descriptions, categories, the export-control confirmation, inline until S1-C16a gives it its own dialog, DL-114) and the project banner; unshipped modules greyed out in the project pages nav; the end-to-end project creation flow (keys unique to the run, DL-87). Members and Settings join the nav with their pages (S1-C16a, S1-C16b; DL-109) |
| 16a | Web: project settings | Project settings (name, description, type, status, lead, module toggles and warnings, archive/unarchive; a project with no lead flagged), with Settings in the project pages nav; classification in project settings (raising, lowering, and removing categories, with the export-control confirmation dialogs); the create dialog's export-control confirmation moved into its own dialog, the one settings uses (DL-114); `lead_is_active` on the project read and `is_active` on project member rows (backend, with API tests and `wl gen-client`; DL-113), so the header and settings mark a deactivated lead (TD-45) and the lead picker marks deactivated members; the settings forms' shared save handling (TD-43), on S1-C16's pieces (DL-109) |
| 16b | Web: project members | Project members page (the picker and the email-first add-person form, with the `join_org` confirmation for an account from outside the org, DL-78, and the export-control confirmation on add), with Members in the project pages nav; the per-project access review; the end-to-end membership flow (users unique to the run, DL-87), on S1-C15's roster pieces (DL-109) |
| 16c | Review follow-ups | From the S1-C16b review (DL-116 to DL-118): an add on the members page, or project settings' classification save, refused with `confirmation_required` or `confirmation_not_needed` on `export_control_confirmed` reloads the project, as a 403 does, so the confirmation appears or goes (TD-48); the add-person dialog's "account exists" and "join the organization" steps start on Back (DL-117), each step's text in the focused control's `aria-describedby` (DL-118) |
| 16d | Review follow-ups (2) | From the S1-C16c review (DL-120, DL-122): project settings' classification save refused with `members_changed` on `confirmed_member_ids` reloads the project, as DL-116's refusals do; the create-organization dialog's "created" step and the password reset's "shown once" step put their text and the temporary password's warning in Done's `aria-describedby` (DL-118, TD-50) |
| 17 | Slice verification | "Done when" walked through (as end-to-end tests where practical); a manual keyboard and screen-reader pass on the slice's new screens (`testing-strategy.md`, "Accessibility"); user guide complete for Slice 1; `fresh-clone-verifier`; `docs-consistency`; `repo-auditor` (DL-41); tech-debt review (including the owner's TD-11 decision); the slice retro ("Verification"), including the verdict of the review-tier trial |

**Groups** ("Pull requests"): five review points. Group 1 landed as its own PR
(`s1-foundations`); from Checkpoint 5 the slice works on the `s1` branch, with one PR for the
rest of the slice.

| Group | Name | Checkpoints |
|---|---|---|
| 1 | `s1-foundations` | 1–4 (models, numbering, pure rules, API conventions) |
| 2 | `s1-auth` | 5–7 (sessions, passwords and CLI, authorization core) |
| 3 | `s1-workspace` | 7a–10 (the sign-in password cap, the change-password cap and old session, the owner handover, workspace and orgs, org members, account actions; the review-tier trial, "Verification") |
| 4 | `s1-projects` | 11–13 (projects, project members, classification) |
| 5 | `s1-web` | 13a–17 (demo seed data, web screens, and slice verification) |

Checkpoints 7 to 13 add or change `app/authz/` code (the authorization core, then each area's
policy) or `app/rules/` code, so each starts with `spec-test-writer` (DL-15).

Checkpoints touching authentication, sessions, authorization, or routers get the
`security-reviewer` as well: every checkpoint from 1 to 16b (the follow-ups inserted after it,
S1-C16c and S1-C16d, only when their diff calls for it, DL-121). The `checkpoint` skill runs it for
every checkpoint this paragraph names, and also whenever a diff touches security-relevant code.
The `ui-reviewer` runs whenever a diff touches `frontend/src/` or `frontend/e2e/` (from S1-C14
on; DL-62).
The sections below describe the content; the table above is the order of work. The decisions
behind this plan (F1–F10, D1–D7, C1–C5) are recorded in `docs/reviews/s1/S1-plan.md`; its
Checkpoint 13 is this table's 14 and 14a, and its 14–16 are 15–17 (DL-3, DL-84). Admins change a user's email in Checkpoint 10
(design-doc §4; DL-6 supersedes the record's D4).

### Migration (Checkpoint 1)
Tables: `user`, `session`, `workspace`, `workspace_membership`, `organization`, `membership`,
`project`, `project_membership`, `project_counter`, `audit_event` (schema-doc, "Users, Tenancy
& Auth", `project_counter`, and "Audit"). `project` includes its classification columns
(`ClassificationMixin`, schema-doc conventions; design-doc §3.1) and its `description`,
`status`, and `lead_id` (design-doc §1.1).

### Authentication (§4)
- Argon2id password hashing, run in a worker thread so it doesn't block the event loop.
- `POST /api/auth/sign-in`, `POST /api/auth/sign-out`, `GET /api/auth/me`.
- Every item on the **Slice 1 security checklist** (§4): token generation and hashing, cookie
  attributes, fresh token at sign-in, `Origin` check on mutating requests (host and port
  against the request's `Host`, a missing port being the default for the `Origin`'s scheme;
  missing or `null` rejected, as are a non-`http(s)` or unparseable `Origin` and a missing
  `Host`; hostnames compared ignoring case; an exemption list, empty until the Slice 9
  webhook; the API test client sends a matching `Origin` by default; checked first, before
  authentication; 403 `origin_rejected`), JSON-only bodies (checked next, only when there
  is a body; 415 `unsupported_media_type`), configurable idle/absolute expiry, throttled
  `last_seen_at`.
- **Sign-in responses** (§4, "Sign-in"): unknown email and wrong password both return
  `invalid_credentials`, and an unknown email still runs a password verification against a
  dummy hash, so timing doesn't reveal which emails have accounts; a deactivated account returns
  `account_inactive` only after the password is verified; emails are lowercased before lookup;
  a hash made with older Argon2 parameters is upgraded after a successful sign-in; a password over
  256 characters is a 422 before any verification (DL-49, Checkpoint 7a). The sign-in response
  has the same shape as `/me`.
- **`/me`**: the user, `is_system_admin`, their workspaces and roles (for a system admin, every
  workspace, with a null role where they hold no membership; DL-46), their orgs (for the switcher),
  and `must_change_password`; each workspace entry carries that workspace's `allowed_actions` (from
  Checkpoint 7, DL-45), and each org entry carries that org's `allowed_actions` (from Checkpoint 11,
  for the create-project dialog).
- **Password policy** (`rules/password_policy.py`, §4): 8–256 characters, no composition rules,
  not equal to the email or username (ignoring case); when users change their own, the new
  password differs from the current one (`same_as_current`; admin resets and new accounts pass
  False). Used by change password, admin reset, and account creation.
- `GET /api/auth/password-policy` (from S1-C14a, DL-91): open to anyone, signed in or not, and
  during a forced change. Returns `requirements`, in order, each with a `code`, a `label` written
  for users, and the number it needs where it has one. Each `code` is the 422 field error `type`
  that requirement prevents (DL-94): `too_short` ("At least 8 characters", `value` 8),
  `same_as_email`, `same_as_username`, `same_as_current` (for a user choosing their own). The
  labels live in the `auth` area; the number is `rules/password_policy.py`'s `MIN_LENGTH`, read,
  not changed (no `rules/` change, so no spec tests), so raising the minimum (TD-12) changes the
  list with no frontend change. The 256-character cap is not listed; the server refuses it.
- `must_change_password`: while set, every endpoint except `GET /api/auth/me`, change-password,
  sign-out, and the password policy returns 403 with the error code `password_change_required`;
  the web app redirects to the change-password screen.
- `POST /api/auth/change-password` (requires the current password, a 422 over 256 characters
  before any verification, DL-52; replaces the current session's token and deletes the user's
  other sessions).
- **Seed command:** an app admin command (`app/cli.py`, run as `wl seed`) that creates the
  workspace (name and slug) and the first system admin (email, username, name, password), and
  makes that admin the workspace's owner (`workspace_membership`, role owner). It prompts by
  default; with flags or environment variables it runs non-interactively
  (`fresh-clone-verifier`). It refuses to run when a workspace already exists. There is no UI or
  endpoint for creating workspaces. With `--demo` (S1-C13a, DL-83; only where the
  `demo_seed_enabled` setting is on, DL-90) it instead builds the fixed
  demo dataset (the S1-C13a row), workspace and system admin included, with one shared known
  password; `wl e2e` seeds its stack with it.
- **System-admin commands:** `grant-system-admin` and `revoke-system-admin` (`app/cli.py`, by
  email), run as `wl admin <command>`: a pass-through to the app CLI in the backend image,
  covered by the CLI's dry-run tests. Revoking refuses when it would leave no active system
  admin. Both are recorded as audit events with no actor. The commands call the `auth` service
  (layer 2), not `user` (layer 1), so Slice 2 can add approver replacement to a revoke.

### Authorization (§5)
- `authorize(user, action, entity)`: an explicit action registry; unknown action → deny; checks
  in order (§5): archived project (deny every mutation on it or inside it, except unarchive and
  removing a member with their projects) → export-control gate (a content action on an
  export-controlled project needs an explicit project membership, §3.1; built in Slice 2 with
  the first content) → personal actions (the relationship rule decides, for a user with project
  access; no admin level or project role grants them) → visible actions (anyone who sees the
  target; never a project content action, DL-58) → system admin → workspace owner/admin →
  org role (owner/admin of the project's org; an org member only for `project.create`) →
  project role → targeted rules. The admin levels grant inherited project admin.
- **Action registry:** every action is marked content or management (§3.1; from Checkpoint
  13), and personal actions are marked as such (from Checkpoint 7). Slice 1 has no real
  personal action yet (`approval.decide` comes in Slice 2), so Checkpoint 7 tests the step
  through a test-only personal action: denied to every admin level, system admin included,
  allowed only through its relationship rule, and denied to a user with the relationship but
  no project access.
- **Which actions, when** (DL-44): Checkpoint 7 registers only the workspace-level actions
  below; the core's rules (the archived check, personal actions, inherited project admin, an
  org member's `project.create`, project roles) are proven with test-only actions at org and
  project level. Each later checkpoint (8 to 13) registers its own area's actions, with their
  spec tests.
- **Workspace-level actions** (DL-45), the ones `/me` carries:

  | Action | Allows | Allowed to |
  |---|---|---|
  | `workspace.view` | the workspace pages, and reading them: staff, orgs, users | workspace owners/admins, system admins |
  | `workspace.update` | renaming the workspace, changing its slug | workspace owners, system admins |
  | `workspace_staff.manage` | adding and creating staff; changing their roles; removing them | workspace owners/admins, system admins (granting, changing, or removing the owner and admin roles also needs `workspace_staff.manage_admins`, DL-56, except an admin demoting or removing themselves, DL-59) |
  | `org.create` | creating an org and assigning its first owner | workspace owners/admins, system admins |

  Checkpoint 8 adds (DL-56): `workspace_staff.manage_admins` (granting, changing, or removing a
  workspace owner or admin role, on top of `workspace_staff.manage`, except an admin demoting or
  removing themselves, DL-59: workspace owners and system admins; a workspace-level action, so
  `/me` carries it too), and at org level `org.view` (anyone who sees
  the org, §4 "Visibility") and `org.update` (renaming the org, changing its slug: org owners,
  workspace owners/admins, system admins).

  Checkpoint 9 adds (DL-68): `org_member.manage` (listing the org's members, adding and creating
  members, changing roles, removing members: org owners/admins, workspace owners/admins, system
  admins); `org_member.manage_admins` (granting, changing, or removing an org owner or admin role,
  on top of `org_member.manage`, except an admin demoting or removing themselves, DL-59: org
  owners, workspace owners/admins, system admins); and `user.check` (the user check, DL-66: a
  workspace-level action for workspace owners/admins and system admins, with a targeted rule for
  org owners/admins in the workspace and explicit admins of its non-archived projects, so each
  project in the authorization context carries its archived state and each org role its org's
  workspace; anyone else gets a 404).
- **Authorization context:** the user's system-admin flag and their workspace, org, and project
  memberships, loaded once per request and reused by every check, by `allowed_actions`, and by
  list scoping.
- A FastAPI dependency that loads an entity and authorizes it in one step, so an endpoint can't
  get an entity without the check. Entities the user can't see → **404**.
- An access-scoping helper for list queries: results are limited to the user's accessible
  projects and orgs (§4, "Visibility"), with no row-by-row checks.
- **`allowed_actions`** (build plan, "API conventions"): single-entity reads return the actions
  the user may take, evaluated through `authorize()`. Action names come from the registry and are
  exported as an OpenAPI enum.
- **Module gating** (DL-47: the `module` option of the load-and-authorize dependency): a request
  to a module disabled for the project returns 404 before `authorize()`, tested through a
  test-only gated router in `tests/support/` (`sprints` and `github` have no
  endpoints yet). Both are allowed values from Slice 1 and seeded from the project type
  (design-doc §1.1).
- **Test matrix:** one parametrized test per action × role, covering project roles (viewer,
  member, admin), org roles (member; admin and owner, with inherited project admin), workspace
  roles (member; admin and owner, with inherited admin), system admin, and users with no
  access (not on the project, in another org, in another workspace), plus a fail-closed test
  for an unregistered action, archived-project cases for every mutating action, personal
  actions (every admin level denied; the relationship without project access denied), and
  the classification rows (removing `export_controlled`, and on an export-controlled project
  any lowering or removal, denied to inherited admins and allowed to an explicit project
  admin). The export-control gate's rows come in Slice 2.
- **Mutation testing:** mutmut over `app/rules/` and `app/authz/`, run by `wl backend mutate`,
  included in `wl check` when its inputs changed and always in `wl check --full` and CI (DL-99);
  fails on any surviving mutant not marked equivalent
  (`testing-strategy.md`, "Mutation testing").

### Admin audit events (§10.1)
- `log_admin_event()` (in `app/audit/`, beside `log_change()`) is the only writer of
  `audit_event`; it adds the row to the request's session, so the event commits or rolls back
  with the change.
- Every Slice 1 admin and security action records an event (schema-doc, `audit_event`, action
  values). Each action has a test asserting its event.
- No screen and no read endpoint in Slice 1; events are read with SQL. Sign-in successes and
  failures are not recorded
  (they come with sign-in throttling, before the first non-local deployment).

### Workspace, organizations & memberships
- Workspace owner/admin (and system admin): list, add, and create staff (workspace members);
  change their roles; remove them. Create orgs, assign each its first owner, list all orgs in
  the workspace. An org is created with a name and slug; its owners rename it and change its
  slug. Workspace owners (and system admins, DL-45) rename the workspace and change its slug
  (`workspace_updated`). Slugs follow `rules/identifiers.py`, including the reserved list (§3).
- Org owner/admin (and workspace owner/admin): list members; add an existing user by email;
  create a new user (email, username, name, temporary password) and their membership in one
  step; change roles; remove members. Adding by email uses the email-first form (§4): an
  existing account is added after confirmation, otherwise the form continues to account
  creation, with the username pre-filled from the name (DL-66).
- **The user check** (DL-66; S1-C9): `GET /api/workspaces/{workspace_id}/user-check` with exactly
  one of `email`, `username`, or `name` (none or several is a 422):
  - `email`: `{email, exists}`, whether an account has that email, and never its name, username,
    or orgs;
  - `username`: `{available, problem}`, the username rule's problem or `taken`, like the slug
    checks;
  - `name`: `{suggestion}`, an available username from the name. The rule,
    `suggest_username(name, suffix=None)` in `rules/identifiers.py`, lowercases the name,
    removes accents, and drops every other character the username rule doesn't allow, then
    joins the first and last remaining word with a hyphen (`jane-doe`; "Jane 2nd" gives
    `jane-2nd`, "李 Smith" gives `smith`, one word gives `jane`). It cuts the result to the
    rule's 40 characters, or with a suffix number `n` shortens the base so base plus `-n` fits
    in 40, and strips trailing hyphens after any cut; it returns `None` when no valid username
    results. The service asks for the next suffix (`2`, `3`, …) while the candidate is taken.

  One audience for every form of the check: those who may add or create a person in the
  workspace (workspace owners and admins, org owners and admins, admins of a project that isn't
  archived, system admins). The action is `user.check` (DL-68): the route is at workspace level
  but the right can come from an org or project role, so it has a targeted rule, with its spec
  tests. Anyone else gets a 404, as for the workspace pages (design-doc §4, "Visibility"). A user changing their
  own username gets no live check; a taken one is the 422 `taken` on save (UI-FRM-9). An admin's
  edit form (S1-C10, S1-C15) skips the check while a field still holds the user's current value,
  so the check never takes a user ID: given one, it would tell an admin whether a chosen user has
  a given email. The form shows the suggestion until the admin edits the username; the server
  still validates on submit.
- Any project member (inherited admins included) lists the project's members (DL-78). Project
  admin (including inherited): add a user with a project
  role (admin, member, viewer), choosing from the org's members and the workspace's staff (the
  picker lists no one else, and adding by user ID rejects anyone else with a 404); add by email
  with the email-first form (§4): a new email creates the user, an org membership (member), and
  the project membership; an org member's or staff member's email adds only the project
  membership (staff never get an org membership this way); any other existing account is added
  to the org as a member and to the project after the admin confirms; change roles; remove
  members.
- **Removing an org member, or workspace staff,** offers to also remove their project
  memberships (in that org; for staff, in the workspace's projects), checked by default
  (§4). Each removal is its own audit event.
- Removing any membership leaves the user's sessions alone (§4): access ends on the next
  request because `authorize()` re-checks memberships.
- Guards: the last active owner of an org, and of the workspace, can't leave or be demoted without
  naming a replacement owner (`new_owner_id`, DL-59), or be deactivated (DL-72; DL-74); only owners can grant, change, or remove
  the owner and admin roles at their level (§5 role tables; at the workspace level, system admins
  too, DL-45; at the org level, workspace owners/admins and system admins too, DL-68), except that
  an admin may demote or remove themselves (DL-59).
- **The workspace and org API** (Checkpoint 8, DL-55):

  | Endpoint | Does | Action |
  |---|---|---|
  | `GET /api/workspaces/{workspace_id}` | the workspace (name, slug) with its `allowed_actions` | `workspace.view` |
  | `PATCH /api/workspaces/{workspace_id}` | rename, change slug (`workspace_updated`, old and new values) | `workspace.update` |
  | `GET /api/workspaces/{workspace_id}/slug-availability?slug=` | `{available, problem}`: the slug rule's problem, or `taken` (the workspace's own slug counts as available) | `workspace.update` |
  | `GET /api/workspaces/{workspace_id}/staff` | the staff list (offset paging, `ListSpec`: sort by name or email, filter by role, `q` over name, email, and username from S3-C13; deactivated people only with `include_deactivated=true`, from S2-C21a, DL-293, DL-294), each row with its `is_active` and `allowed_actions` (from S1-C15, DL-102) | `workspace.view` |
  | `POST /api/workspaces/{workspace_id}/staff` | add an existing account, email first (design-doc §4): `email`, `role`; already staff is a 422 `already_member` on `email`, no account a 422 `no_account` on `email` (the form goes on to create one), a deactivated account a 422 `account_inactive` on `email`; the web form first checks the email (S1-C9's user check, DL-66) and confirms adding that person by the email alone (design-doc §4), then posts (`workspace_member_added`) | `workspace_staff.manage` |
  | `POST /api/workspaces/{workspace_id}/staff/new` | create the user (email, username, name, temporary password; `must_change_password` set) and the membership (`role`) in one step (`user_created`, `workspace_member_added`) | `workspace_staff.manage` |
  | `PATCH /api/workspaces/{workspace_id}/staff/{user_id}` | change the role (`workspace_member_role_changed`) | `workspace_staff.manage` |
  | `DELETE /api/workspaces/{workspace_id}/staff/{user_id}?with_projects=true` | remove; `with_projects` (default true) calls the `on_member_removed` handler (a stub until Checkpoint 12) (`workspace_member_removed`) | `workspace_staff.manage` |
  | `GET /api/workspaces/{workspace_id}/orgs` | the workspace's orgs (offset paging, sort by name); each `id`, `name`, `slug`, and, from S3-C0k, `project_count` (archived left out), `member_count` (active accounts), and `owners` (`{id, name}`, the active owners, by name), from three grouped queries per page | `workspace.view` |
  | `POST /api/workspaces/{workspace_id}/orgs` | create an org (name, slug) and its first owner: exactly one of `owner_id` (an existing active user: no such user is a 404, a deactivated one a 422 `account_inactive` on `owner_id`) or `new_owner` (email, username, name, temporary password; `user_created`) (`org_created`, `org_member_added`) | `org.create` |
  | `GET /api/workspaces/{workspace_id}/org-slug-availability?slug=` | the same shape, for a new org | `org.create` |
  | `GET /api/orgs/{org_id}` | the org with its `allowed_actions` | `org.view` |
  | `PATCH /api/orgs/{org_id}` | rename, change slug (`org_updated`) | `org.update` |
  | `GET /api/orgs/{org_id}/slug-availability?slug=` | the same shape; the org's own slug counts as available | `org.update` |

  Granting, changing, or removing an owner or admin role also needs
  `workspace_staff.manage_admins` (403 otherwise; checked before the email on an add). A staff
  row's `allowed_actions` are the caller's `workspace_staff.*` actions, plus, from S1-C15, the
  `user`-level actions on that person (`user.manage`, `user.view_access`, as on a users-list row;
  DL-102), and no `workspace_staff.*` action on an owner's or
  admin's row unless the caller holds `manage_admins` (an admin's own row carries
  `workspace_staff.manage`, for stepping down, DL-59), so the UI never offers what the API would
  refuse with a 403 (the last owner's own row still offers changes the guard refuses unless a
  replacement is named). A role change to the role already held changes and records nothing. A
  workspace admin may demote or remove themselves without `manage_admins` (DL-59). Demoting or
  removing the workspace's last active owner (DL-74) is a 422 `validation_error` of type `last_owner`, on
  `role` (a demotion) or on the path's `user_id` (a removal), unless the request names a
  replacement (DL-59, Checkpoint 8a): whoever may demote or remove an owner (`manage_admins`)
  may pass `new_owner_id` (a body field on the role change, a query parameter on the removal),
  and that staff member becomes owner in the same transaction (`workspace_member_role_changed`
  for them too). 422 on `new_owner_id`: not staff `not_member`, deactivated `account_inactive`,
  the target themselves `same_user`, the target not an owner `not_owner`; naming someone already
  an owner is accepted (nothing to promote). A role change or removal locks the owners' rows, then
  the target's, then the replacement's, so concurrent changes queue in one order. S1-C9's org
  guard and self-service work the same way. `create_app` adds a `ReservedSlug` enum
  (`RESERVED_SLUGS`) to the OpenAPI schema's components, with a test that it's there, for the
  S1-C14a router test (owner decision, Oct 7, 2026).
- **The org members API** (Checkpoint 9, DL-67):

  | Endpoint | Does | Action |
  |---|---|---|
  | `GET /api/orgs/{org_id}/members` | the member list (offset paging, `ListSpec`: sort by name or email, filter by role, `q` over name, email, and username from S3-C13; deactivated people only with `include_deactivated=true`, from S2-C21a, DL-293, DL-294), each row with its `is_active` and `allowed_actions` (from S1-C15, DL-102) | `org_member.manage` |
  | `POST /api/orgs/{org_id}/members` | add an existing account, email first (design-doc §4): `email`, `role`; already a member is a 422 `already_member` on `email`, no account a 422 `no_account` on `email` (the form goes on to create one), a deactivated account a 422 `account_inactive` on `email`; the web form first checks the email (the user check, DL-66) and confirms by the email alone (`org_member_added`); from S3-C0m, an optional `projects` (`project_id`, `role` defaulting to member, `export_control_confirmed` where the project is export-controlled, at most 200) adds the person to each too, all or nothing, each project locked first and its confirmation checked under the lock, each its own `project_member_added`: the project service does it, calling the org's (DL-379); a project sent twice is a 422 `duplicate` on `projects.<i>.project_id`, one outside the org a 404, an archived one a 403 | `org_member.manage`, and `project_member.manage` on each project |
  | `POST /api/orgs/{org_id}/members/new` | create the user (email, username, name, temporary password; `must_change_password` set) and the membership (`role`) in one step (`user_created`, `org_member_added`); `projects` as the add (DL-379) | `org_member.manage`, and `project_member.manage` on each project |
  | `GET /api/orgs/{org_id}/member-projects` | the add's projects step (S3-C0m, DL-379): the org's live projects (offset paging, `ListSpec`, by name, at most 200 a page), each with `id`, `key`, `name`, and `export_controlled`; whoever holds `org_member.manage` holds `project_member.manage` on each; from S5-C0h, an optional `email` leaves out those its account is an explicit member of | `org_member.manage` |
  | `GET /api/orgs/{org_id}/member-check?email=` | the add's first step (S5-C0h): `already_member` and `inactive` for the email's account, both false when there is none | `org_member.manage` |
  | `PATCH /api/orgs/{org_id}/members/{user_id}` | change the role, with an optional `new_owner_id` (`org_member_role_changed`) | `org_member.manage` |
  | `DELETE /api/orgs/{org_id}/members/{user_id}?with_projects=true` | remove, with an optional `new_owner_id` query parameter; `with_projects` (default true) calls the `on_member_removed` handler (a stub until Checkpoint 12) (`org_member_removed`) | `org_member.manage` |
  | `GET /api/workspaces/{workspace_id}/user-check` | the user check (DL-66, above) | `user.check` |

  Granting, changing, or removing an org owner or admin role also needs
  `org_member.manage_admins` (403 otherwise; checked before the email on an add), and a member
  row's `allowed_actions` follow the staff rows' rule (the `user`-level actions included, DL-102):
  no `org_member.*` action on an owner's or admin's row unless
  the caller holds `manage_admins`, an admin's own row carrying `org_member.manage` for stepping
  down (DL-59). The org's last-owner guard (`last_owner`, on `role` or the path's `user_id`), the
  replacement owner (`new_owner_id`, an org member: `not_member`, `account_inactive`,
  `same_user`, `not_owner`), a no-op role change, and the lock order work as for staff, with
  TD-25's fix applied to both (adding an owner takes the owner lock too; one race test).

### Users (system admin, plus workspace-admin and org-admin scope)
- Create (through the org and project flows above), deactivate, reactivate, reset password
  (sets `must_change_password`), sign out everywhere. Deactivate, reset password, and sign out
  everywhere run in the `auth` service.
- Deactivation deletes all the user's sessions immediately.
- **Account actions follow rank (§4)** (deactivate, reactivate, reset password, sign out everywhere,
  and changing a user's email, name, or username), decided by `rules/account_rank.py`: the target
  holds at least one membership in the actor's scope, and every membership the target holds is
  covered by an actor role at an equal or higher rank (system admin \> workspace owner \> workspace
  admin \> workspace member \> org owner \> org admin \> org member \> project-only user). Users
  with no memberships: workspace owners/admins and system admins, until an org admin adds them to
  their org by email, which brings them into that admin's scope (an accepted risk, DL-69). Tested both ways at each boundary:
  e.g. an org admin can reset another admin of their org but not a workspace member, a user in
  another org, or a user on another org's project; a workspace admin can't reset the workspace owner
  or a system admin. The rule trusts the memberships it's given, so the loader builds them from real
  joins (a project membership's org and workspace from `project.organization_id` and
  `project.workspace_id`, never from the actor's context), with an integration test of a
  project-only user in another org (S1-C3 security review).
- Guard: the last active system admin can't be deactivated or have the flag revoked.
- Users can update their own name and username (format and uniqueness checked); they can't
  change their own email in v1 (§4).
- Admins change another user's email, name, and username under the rank rule, in the `user` service.
  The email is lowercased and must be unique (`taken`); the admin path refuses the actor's own
  account (users can't change their own email in v1, §4), with a test; an email change signs the
  user out everywhere through `auth`'s `on_email_changed` handler. The admin password reset also
  refuses the actor's own account (they use change password, which asks for the current one; S1-C4
  security review, owner decision Oct 7, 2026), with a security test. Every other account action may
  target the actor's own account (owner decision, Oct 7, 2026; the last-owner and last-system-admin
  guards still apply), with a test for each. Every profile edit, the user's own or an admin's,
  records one `user_updated` event with the old and new value of every changed field (an admin's,
  one per covering org when they act through several orgs' roles, DL-75).
- The workspace users list shows which users hold system admin (read-only; granting and
  revoking stay in the CLI), as text in its Role column with their workspace role ("Owner,
  System admin"), and lists system admins with no workspace role last (from S2-C0j, DL-188).
- **Access review, per person** (design-doc §5, "Access review"): every org and project the
  person can reach and through what, derived from memberships. Workspace owners/admins and
  system admins open it for anyone, org owners/admins for a person within their rank scope
  (the full rank rule: every membership the person holds is covered), and every user for
  themselves; anyone else gets a 404.
- **The account API** (Checkpoint 10, DL-72):

  | Endpoint | Does | Action |
  |---|---|---|
  | `GET /api/workspaces/{workspace_id}/users` | the users list (`q` over name, email, and username from S3-C13): everyone with a membership in the workspace (staff, org members, project members) and every account with no memberships; each row `id`, `email`, `username`, `name`, `is_active`, `is_system_admin` (read-only), `workspace_role` (the person's staff role, or null; from S2-C0h, DL-183), from S3-C0k `memberships` (each of the workspace's orgs they belong to, by name: `org_id`, `org_name`, `org_slug`, `role`, their org role or null on its projects alone, and `project_count`, every project of it they're on, the archived included, from the memberships the rank rule loads, one query for the orgs' names), and its `allowed_actions` (offset paging, `ListSpec`: sort by name or email, with system admins who have no workspace role after everyone else, from S2-C0j, DL-188; deactivated people only with `include_deactivated=true`, which replaces the `is_active` filter, from S2-C21a, DL-293, DL-294) | `workspace.view` |
  | `POST /api/users/{user_id}/deactivate` | set `is_active` false and delete the user's sessions (`user_deactivated`); already inactive changes and records nothing | `user.manage` |
  | `POST /api/users/{user_id}/reactivate` | set `is_active` true (`user_reactivated`); already active changes and records nothing | `user.manage` |
  | `POST /api/users/{user_id}/reset-password` | `password` (the temporary password the form generates, under the password policy): set it and `must_change_password`, and delete the user's sessions (`password_reset`) | `user.manage` |
  | `POST /api/users/{user_id}/sign-out-everywhere` | delete the user's sessions (`signed_out_everywhere`) | `user.manage` |
  | `PATCH /api/users/{user_id}` | change `email`, `name`, `username` (any subset); one `user_updated` event with the changed fields (per covering org, "Audit scope" below); an email change deletes the user's sessions through `on_email_changed` | `user.manage` |
  | `PATCH /api/me` | the signed-in user's own `name` and `username` (`user_updated`) | signed in |
  | `GET /api/users/{user_id}/access` | the per-person access review: the person (`id`, `email`, `username`, `name`, `is_active`, `is_system_admin`, `workspace_role`), every org they can reach and every project they can reach, each with its `reasons` (and each project its `export_controlled`, from S2-C0g, DL-177) | `user.view_access` |

  The two `PATCH`es return the user: `PATCH /api/users/{user_id}` as a users-list row, `PATCH
  /api/me` as `GET /api/auth/me` returns it (`user`); the four `POST`s return 204. **Who sees whom:** a user target the actor can't see is
  a 404, one they see but may not act on a 403 (`ensure`). The actor sees a user who holds at
  least one membership in the actor's scope (the rank rule's first half), themselves, and, for
  workspace owners/admins and system admins, every user. `user.view_access` is a 404 on any
  denial (design-doc §5, "Access review"). **Errors:** deactivating the last active system admin
  is a 422 `validation_error` of type `last_system_admin`, and the last active owner of the
  workspace or of an org a 422 of type `last_owner`, both on the path's `user_id`; the
  deactivation takes the owners' locks of every workspace and org the user belongs to, and the system
  admins' lock when they hold the flag, before the guard, so it queues behind a handover (TD-27).
  Like every last-owner guard, it counts active owners only (DL-74). **Audit scope:** when a system-admin or
  workspace role of the actor covers the target under the rank rule, one event with no
  `organization_id`; otherwise one event per org whose owner/admin role of the actor covers one
  of the target's memberships, each with that org (DL-75).
  The admin reset of one's own password is a 403 `forbidden` (S1-C4 security review); an admin
  change to one's own email is a 422 of type `own_email` on `email`. A taken email or username is
  the 422 `taken`; the policy's problems on `password`; the username rule's on `username`.
  **Access reasons:** for an org, `system_admin`, `workspace_owner`, `workspace_admin`,
  `org_owner`, `org_admin`, `org_member`, `project_membership` (a role on one of its projects);
  for a project (`id`, `key`, `name`, `organization_id`, `archived`), `system_admin`,
  `workspace_owner`, `workspace_admin`, `org_owner`, `org_admin` (inherited project admin), and
  `project_admin`, `project_member`, `project_viewer`. Orgs sorted by name, projects by key; no
  paging. Each project also carries `access`, `content` or `management` (design-doc §3.1;
  Checkpoint 13, DL-81).
- **The account actions** (DL-73): a user is a target at its own level, `user`: its workspace,
  and the user's ID and memberships for the rank rule (`rules/account_rank.py`), loaded from real
  joins (a user with no memberships is in the only workspace, design-doc §4, "One workspace"). `user.manage` is granted by no role, only its targeted rule: the rank rule
  (`can_manage_account`, the actor's roles from the context); system admins hold it as for every
  action. `user.view_access`: workspace admins (and so owners) and system admins by role, and a
  targeted rule: the user themselves, or the rank rule. A users-list row's `allowed_actions`
  are the `user`-level actions.

### Projects (§1.1, §3)
- Create (any org member, and so org owners/admins, including inherited): name, key (3–6 characters,
  `^[A-Z][A-Z0-9]{2,5}$`, unique in the workspace, uppercased as typed), type, optional description;
  `enabled_modules` seeded from the type, skipping modules not yet allowed (in v1 an `erp` or
  `general` project starts with none); `status` `planning`. The creator becomes the project's first
  admin by default; an org owner/admin (including inherited) may name someone else from the org's
  members and the workspace's staff instead: a separate action, `project.assign_first_admin`,
  returned in the org's `allowed_actions` (on that org's entry in `/me`); a plain org member sending
  it gets 403, and a named user outside those two groups is a 404. The first admin gets a
  `project_membership` row with role admin, even if they also inherit admin, and becomes the lead
  (`lead_id`). Users whose only link to the org is a project membership can't create projects there.
- List (scoped to the user's accessible projects; archived hidden unless `include_archived=true`),
  view, update name / description / type / status / lead / enabled modules (project admin; the lead
  must hold a `project_membership` on the project, otherwise a 422 field error; changes recorded in
  `project_updated`), archive and unarchive (org owner/admin).
- Removing the lead's project membership, by any path (including the `on_member_removed`
  handler, and in an archived project), clears `lead_id` in the same transaction, recorded in
  the `project_member_removed` event's details (Checkpoint 12) and, from Slice 2, in the
  activity feed. A deactivated lead stays the
  lead, shown with the "deactivated" badge.
- **Access review, per project** (design-doc §5, "Access review"; Checkpoint 12): everyone with
  access and why; Checkpoint 13 adds the split of management from content access on an
  export-controlled project. Project admins (including inherited) open it.
- Key is immutable: no endpoint accepts a key change. Key availability is checked live
  (`taken`, in the "Errors from constraints" shape of "API conventions").
- **Unshipped modules:** from S2-C0d, seeding skips them and the API refuses enabling one (422
  `module_unavailable` for `sprints` and `github`; a v2 module, unknown to the API until its slice,
  is a 422 `enum`; DL-136, DL-178); the rows below describe Slice 1
  as built.
- **Module guidance** from `GET /api/module-guidance` (DL-76): the recommended modules per type, a
  best-practice note per module, and each module's `available` flag (shipped or not; `sprints` and
  `github` are not yet), so the UI greys out unavailable modules; with `modules_holding_data` on the
  project read, the UI shows the warnings when disabling a recommended module or one that holds
  data. "Holds data" is a per-module hook that returns false until the module's slice implements
  it.
- **The projects API** (Checkpoint 11, DL-76):

  | Endpoint | Does | Action |
  |---|---|---|
  | `POST /api/orgs/{org_id}/projects` | create: `name`, `key` (uppercased as typed), `type`, optional `description`, optional `enabled_modules` (else seeded from the type: its v1 modules, so a software project gets `sprints` and `github`, design-doc §1.1), optional `first_admin_id`; `status` `planning`; the first admin (the creator, or `first_admin_id`) gets an explicit admin `project_membership` and becomes the lead (`project_created`, `project_member_added`); 201 with the project | `project.create`; `first_admin_id` also `project.assign_first_admin` |
  | `GET /api/orgs/{org_id}/projects` | the org's projects the caller can open (offset paging, `ListSpec`: sort by name, key, or status, by default status then name (from S4-C14, DL-475); filter by `status` and `type`, `q` over name and key from S3-C13; archived hidden unless `include_archived=true`, and only archived with `archived_only=true`, from S2-C0g, DL-181; both at once a 422, DL-182; only the caller's favorites with `favorite=true`, from S4-C13; each with `archived`, from S4-C14, and `is_favorite` and `allowed_actions`, from S4-C15, TD-154) | `org.view` |
  | `GET /api/orgs/{org_id}/first-admin-candidates?q=` | the create dialog's picker: the org's active members and the workspace's active staff (offset paging, sort by name, `q` over name, email, and username; DL-152) | `project.assign_first_admin` |
  | `GET /api/orgs/{org_id}/project-key-availability?key=` | `{available, problem}`: the key, uppercased as create does, with the key rule's problem or `taken` (anywhere in the workspace) | `project.create` |
  | `GET /api/projects/{key}` | the project (`id`, `key`, `name`, `description`, `type`, `status`, `lead_id`, `lead_name` (the lead's name, or null with no lead; from S1-C16, DL-111), `lead_is_active` (whether the lead's account is active, or null with no lead; from S1-C16a, DL-113), `enabled_modules`, `archived`, `organization_id`) with its `allowed_actions` and `modules_holding_data` (each module's has-data hook; empty until a module's slice implements it) | `project.view` |
  | `PATCH /api/projects/{key}` | change `name`, `description`, `type`, `status`, `lead_id` (null clears it), `enabled_modules` (`project_updated`, the changed fields); a `key` is ignored like any unknown field | `project.update` |
  | `POST /api/projects/{key}/archive` | set `archived_at` (`project_archived`); 204 | `project.archive` |
  | `POST /api/projects/{key}/unarchive` | clear it (`project_unarchived`); already unarchived changes and records nothing; 204 | `project.unarchive` |
  | `PUT /api/projects/{key}/favorite`, `DELETE /api/projects/{key}/favorite` | from S2-C21c: star or unstar the project for the caller (`project_favorite`); 204, idempotent; no audit event or activity entry (DL-304) | `project.favorite` |
  | `GET /api/module-guidance` | for each type, the recommended modules; for each module in design-doc §1.1's table, v2 included (`available` false, so its names aren't typed by `ProjectModule`), a best-practice note and `available` (static, for the create dialog before a project exists) | signed in |
  | `GET /api/me/work`, `GET /api/me/work/approvals`, `GET /api/me/work/tasks`, `GET /api/me/work/reviews` | My work (design-doc §11): `{sections: {favorites: {available, items, total}, organizations: {…}, approvals: {…}}}` (a section whose query failed is `{available: false}`); `favorites` holds every favorite (DL-369; its endpoint, `GET /api/me/work/favorites`, went in S3-C0j, DL-371); `approvals` holds its first 10 items, and its own endpoint pages them (offset-paged). A project item: `id`, `key`, `name`, `type`, `status`, `lead_id`, `lead_name` (from S2-C0f, DL-153), `organization_id`, `organization_slug`, and, from S2-C0g, `organization_name` and `my_access` (the user's explicit project role, or `inherited_admin`; DL-153); from S2-C21c `is_favorite` and its `allowed_actions` (DL-306); from S3-C0f `archived`. `favorites` (S2-C21c): the caller's favorite projects they can open, archived left out, by name (DL-302, DL-332). From S3-C0f, `organizations` (DL-329, DL-330, DL-349, DL-359) replaces `projects` (and `GET /api/me/work/projects` goes): one item per org the caller can open a project in, by org name, each `id`, `slug`, `name`, `projects` (the first 5 open projects, DL-368: Active, Planning, On hold, each by name) with `total` (all its open ones) and `listed_total` (the projects its org list shows: every one but the archived; the page shows no "All" link at 0); the projects are those the caller can open (`project_scope`), and an org with none open has no `projects`; from S3-C0f to S4-C14 it also sent the rest, as `hidden` and `hidden_total` (DL-475). From S2-C14, `approvals`: the caller's pending `approval` rows, each `request_id`, `requested_at`, `requested_by_id`, `requested_by_name`, `note`, `entity_type`, `entity_number`, `title` (the revision's under approval), `revision_number`, `project_key`, `project_name`, `organization_slug`, oldest request first; requests not pending, deleted requirements, archived projects, and every project whose content the caller can't see (§5, §3.1) left out (DL-236). From S3-C0f, the past decisions (`decisions`, `GET /api/me/work/decisions`) are gone (DL-333). From S3-C11, `tasks` (the caller's assigned tasks in any status but `done` or `cancelled`) and `reviews` (`in_review`, the caller the reviewer), each its first 10 items and `total`, and each its own endpoint (offset-paged; `sort` of `priority`, `due_date`, `updated_at`, by default priority then due date, undated last, DL-415); a task item: `id`, `number`, `title`, `type`, `status`, `priority`, `due_date`, `project_key`, `project_name`, `organization_slug`; scoped as `approvals` (archived projects and content the caller can't see left out); and `summary`: `{available, due_soon, overdue}`, the caller's open assigned tasks due before `?today=` (the browser's date, the server's UTC date without one, DL-415) plus 7 days, overdue included, and those due before it | signed in |

  `/me`'s org entries carry their org-level `allowed_actions` (`project.create`,
  `project.assign_first_admin`, …). **Errors:** 422 on `key` (the key rule's problems, `taken`);
  a `first_admin_id` who isn't an org member or staff is a 404, and naming one without
  `project.assign_first_admin` a 403 (design-doc §5); naming a deactivated user as `first_admin_id`, or
  changing `lead_id` to one, is a 422 `account_inactive` on that field (an unchanged `lead_id` is no
  change, so a deactivated lead never blocks a save); 422 on `lead_id`, `not_member`, when the lead holds no
  `project_membership`; `enabled_modules` takes the allowed modules only (`ProjectModule`: the v1
  modules), anything else FastAPI's 422 `enum`.
  Archiving an archived project is denied with the other mutations on it (403).
- **The project actions** (DL-77): `project.create` (org members and up, workspace admins, system
  admins; a project-only link to the org grants nothing); `project.assign_first_admin` (org
  owners/admins, workspace admins, system admins); `project.view` (project viewers and up, and
  inherited admins; not a mutation, so allowed on an archived project); `project.update` (project
  admins, inherited included); `project.archive` and `project.unarchive` (org owners/admins,
  workspace admins, system admins; `project.unarchive` archive-exempt). An archived project
  denies every other mutation.
- **The project members API** (Checkpoint 12, DL-78):

  | Endpoint | Does | Action |
  |---|---|---|
  | `GET /api/projects/{key}/members` | the explicit project memberships (offset paging, `ListSpec`: sort by name or email, filter by role, and from S3-C20a by `user_id` (any of, none of; the backlog's person filter chips, DL-428), `q` over name, email, and username from S3-C16, DL-419; deactivated people only with `include_deactivated=true`, for `project_member.manage`, from S2-C21a, DL-293, DL-294), each row (`user_id`, `email`, `username`, `name`, `role`, and, from S1-C16a, `is_active`, DL-113) with its `allowed_actions` (never the `user`-level actions, DL-102); inherited admins without a membership aren't listed (the access review shows them) | `project.view` |
  | `GET /api/projects/{key}/member-candidates?q=` | the picker: the project org's members and the workspace's staff not yet on the project (offset paging, sort by name, `q` over name, email, and username) | `project_member.manage` |
  | `GET /api/projects/{key}/task-person-candidates?q=` | from S3-C13: the task assignee and reviewer pickers: active people who may update the project's tasks (members and up; inherited admins unless the project is export-controlled; DL-347), as `member-candidates`' rows and paging | `task.update` |
  | `GET /api/projects/{key}/approver-candidates?q=` | from S3-C13: the approver picker: active people an approval request may name (viewers and up; inherited admins unless the project is export-controlled; design-doc §6.2, TD-96), as `member-candidates`' rows and paging; from S3-C17, a `user_id` filter (any of), for Re-request's earlier approvers (DL-422) | `requirement.update` |
  | `POST /api/projects/{key}/members` | add with a `role` and exactly one of `user_id` (from the picker, which hides deactivated users; checked in this order: anyone outside the org's members and the staff, a 404; already on the project, a 422 `already_member` on `user_id`; a deactivated account, `account_inactive` on `user_id`) or `email` (email first, design-doc §4, checked in this order: already on the project, `already_member`; no account, `no_account`; a deactivated account, `account_inactive`; an account outside the org and the staff, `outside_org`, each a 422 on `email`, unless `join_org: true` confirms the last, which adds them to the org as a member too, `org_member_added`; since `account_inactive` is checked first, `join_org` never adds a deactivated account); an org member's or staff member's email adds only the project membership (`project_member_added`); 201 with the row | `project_member.manage` |
  | `POST /api/projects/{key}/members/new` | create the user (email, username, name, temporary password; `must_change_password` set), their org membership (role member) through the org service, and the project membership (`role`) through the roster, in one step (`user_created`, `org_member_added`, `project_member_added`); 201 with the row | `project_member.manage` |
  | `PATCH /api/projects/{key}/members/{user_id}` | change the role (`project_member_role_changed`); the role already held changes and records nothing | `project_member.manage` |
  | `DELETE /api/projects/{key}/members/{user_id}` | remove (`project_member_removed`, with `role`); removing the lead clears `lead_id`, recorded as `lead_cleared: true`, and the workstreams they lead, as `workstream_leads_cleared` (DL-409); 204 | `project_member.manage` |
  | `GET /api/projects/{key}/access` | the per-project access review (design-doc §5): everyone who reaches the project, sorted by name, each with `user` (`id`, `email`, `username`, `name`, `is_active`), their explicit `role` (or null), and `reasons` (the `AccessReason` values: an explicit project role, or inherited admin through `system_admin`, `workspace_owner`, `workspace_admin`, `org_owner`, `org_admin`); and `access` (`content` or `management`, from Checkpoint 13, DL-81); not paged | `project.view_access` |

  Two adds of the same person racing: the loser's unique-constraint violation is `already_member`
  on the field it used, `email` or `user_id`, in the shared roster, so staff and org adds get it
  too (DL-80, TD-23). A member row carries `project_member.manage` when the caller holds it. Projects have no last-admin
  guard, handover, or stepping down (DL-71): a project admin grants, changes, or removes any role,
  their own included. **Removal with their projects:** the `on_member_removed` handler the project
  area registers with the roster removes the person's memberships on the org's projects (an org
  removal) or the workspace's projects (a staff removal), archived ones included, clearing a
  lead as above; one `project_member_removed` per project, the remover as actor, with `via`
  (`org_member_removed` or `workspace_member_removed`).
- **The project member actions** (DL-79): `project_member.manage` (project admins, inherited
  included; a mutation, so an archived project denies it) and `project.view_access` (the same
  people; not a mutation), both project level.

### Classification & export control (§3.1; Checkpoint 13)
As built in Slice 1. S2-C0d renames classification to restriction throughout (endpoint,
fields, actions, audit event) and removes the `restricted` level (DL-134), and the UI stops
offering export control (DL-133).

- `rules/classification.py`: effective classification (the stricter level, the union of
  categories) and the raise and lower rules, test-first (`spec-test-writer`) and
  mutation-tested.
- Setting a project's level and categories, at creation (recorded in `project_created`) or
  in settings: project admins (including inherited) set and raise; lowering or removing a
  category is project-admin only; removing `export_controlled`, and on an export-controlled
  project any lowering or removal, needs an explicit project admin. Each change records
  `project_classification_changed`.
- The content/management marking on every action, and `allowed_actions` reflecting the rules
  above. The export-control gate that uses the marking is built in Slice 2, with the first
  content.
- The export-control confirmation (a required field; 422 without it) on every member-add path,
  when marking a project export-controlled, and when creating one, recorded in the audit event.
- A convention test that every classifiable model uses `ClassificationMixin`.
- **The classification API** (Checkpoint 13, DL-81):

  | Endpoint | Does | Action |
  |---|---|---|
  | `PUT /api/projects/{key}/classification` | set `level` (`internal`, `confidential`, `restricted`, or null for unclassified) and `categories` (any of `financial`, `proprietary`, `pii`, `export_controlled`), both required, replacing the current ones; adding `export_controlled` also needs `export_control_confirmed: true` and `confirmed_member_ids`, the project's current explicit members (`project_classification_changed`: the old and new level and categories, and `confirmed_member_ids` when it adds `export_controlled`); the classification already held changes and records nothing; 200 with the project | `project.raise_classification` for a higher level or an added category; `project.lower_classification` for a lower level or a removed category; both for a change that does both; either for a change that does neither, including the classification already held. Unclassified ranks as `internal` (design-doc §3.1), so a change between them is neither |

  `POST /api/orgs/{org_id}/projects` takes optional `classification_level` and
  `classification_categories` (default unclassified, none) under `project.create` alone, and, with
  `export_controlled`, `export_control_confirmed: true` and `confirmed_member_ids` (the first admin
  only), recorded in `project_created`. The project read carries `classification_level` and
  `classification_categories`. On an export-controlled project, every member add (`POST
  /api/projects/{key}/members` either way, and `POST /api/projects/{key}/members/new`) needs
  `export_control_confirmed: true`, recorded in `project_member_added`. **Errors:** a missing or
  false `export_control_confirmed` where it's needed is a 422 of type `confirmation_required` on
  it, and a missing `confirmed_member_ids` the same on that field; `confirmed_member_ids` that
  aren't exactly the current explicit members (every role) is a 422 of type `members_changed` on
  it; either field sent where it isn't needed is a 422 of type `confirmation_not_needed` on it.
  The classification change and every member add hold the project's row lock, so the
  confirmation is checked against the members that commit with it. A change the caller lacks
  the action for is a 403.
- **The classification actions** (DL-82): `project.raise_classification` (project admins, inherited
  included) and `project.lower_classification` (project admins, inherited included; on an
  export-controlled project, an explicit project admin only, which also covers removing
  `export_controlled`), both project-level mutations, so an archived project denies them; the
  project read's `allowed_actions` carries them. The action registry marks every action content or
  management (design-doc §5); every action up to Checkpoint 13 is management.
- **Access reviews** (DL-81): each row of the per-project review, and each project of the
  per-person review, gains `access`: `management` for an inherited admin without an explicit
  membership on an export-controlled project, `content` otherwise.

### Number allocation (§3)
- `allocate_number(project, prefix)` using the lazy upsert on `project_counter`; prefixes come
  from an enum, not strings.
- Tests: first allocation returns 1; sequential allocations increase; **concurrent allocations
  from parallel transactions never collide**; a rolled-back transaction doesn't consume a
  number; different prefixes and projects are independent.
- `allocate_subtask_number(task)`: a direct `UPDATE … RETURNING` on `task.next_subtask_number`
  (built in S3-C8, concurrency-tested as `project_counter`).

### Web screens
- Sign-in; forced password change; account settings (profile, change password); the System /
  Light / Dark theme choice in the user menu (UI-TOK-2, DL-85).
- App shell (ui-design-guide §4): a sidebar with My work, the project selector, and the
  selected project's pages; an org switcher in the header (for users who can see several orgs;
  it switches orgs only); and route guards (unauthenticated → sign-in; `must_change_password` →
  change-password). The org and workspace pages are separate admin pages reached from the user
  menu (ui-design-guide UI-SHL-10), not part of the sidebar or the switcher.
- **My work** as the home page after sign-in (design-doc §11), from the `my_work` area: in
  Slice 1, the projects the user can open (archived ones left out); later slices add their
  sections. It lives at `/`, so it adds nothing to the reserved list. The system-status page
  (the S0 home page's health check) moves to `/status`, which joins the reserved list.
- Project list; create-project dialog with live key validation, type selection, module
  selection showing the recommendations and notes, and a first-admin picker (the org's active members and the
  workspace's active staff, `first-admin-candidates`, DL-152) shown only when the org's entry in `/me` includes
  `project.assign_first_admin`; project settings with name, description, type, status,
  lead (a project with no lead flagged), module toggles and warnings; archive/unarchive.
- Org settings: rename, change slug.
- Org members page: list, add (email-first) or create user, change role, account actions by
  rank, remove (with the project-membership option).
- Project members page: list, add with a role (the picker, or the email-first add-person form
  with a generated temporary password shown once, and the confirmation before adding an account
  from outside the org, `join_org`, DL-78), change role, remove.
- Account creation and password reset forms generate a temporary password meeting the policy
  and show it to the admin once, to pass on (it can't be retrieved afterwards); the admin may
  replace it with their own before saving.
- Workspace settings (workspace owners and system admins, shown through `workspace.update` in
  `allowed_actions`): rename, change slug (with live availability). Users page: a read-only
  system-admin column; editing a user's email, name, and username under the rank rule.
- Access review screens: per project and per person.
- Features and links of an enabled module whose slice hasn't shipped (`sprints`, `github`) are
  shown greyed out or disabled (design-doc §1.1).
- A "no access" page for a signed-in user with no memberships left (design-doc §4,
  "Sessions").
- Workspace admin pages: staff (add, create, change role, remove), organizations (create,
  list), users (deactivate, reactivate, reset password, sign out everywhere, edit email, name,
  and username; accounts are created through the staff and org flows, DL-75). Only
  workspace owners/admins and system admins see workspace pages.
- Browser routes include the org slug (`/{org_slug}/projects/{key}/…`); a stale slug
  redirects; a lowercase key is uppercased and redirected. Top-level routes (`/workspace`,
  `/account`, `/sign-in`, …) are on the reserved-slug list.
- Actions the user can't take are hidden (`allowed_actions`); a state-based denial (archived
  project, last owner) is explained from data the screen already has; for the last owner, with
  a replacement-owner picker that hands ownership over (DL-59).
- Classification on the create-project dialog and project settings (each level with its
  description, categories, the export-control confirmation dialogs) and the project banner
  (level and categories as text, never color alone).
- Loading states use skeleton loaders, not spinners (`frontend/CLAUDE.md`); the first ones are
  built in Checkpoint 14a.
- Every screen targets WCAG 2.2 AA (design-doc §1), checked automatically with axe-core and by
  a manual keyboard and screen-reader pass at slice verification.
- End-to-end tests (Playwright, Chromium): sign-in (landing on My work), forced password
  change, project creation, adding a project member.

### Done when
- [x] `wl seed` creates the workspace and a system admin who is its owner (interactively and
      with flags); the admin signs in, creates an org, and creates its owner.
- [x] `wl seed --demo` builds the demo dataset in an empty database, and refuses one that
      already has a workspace and any stack where `demo_seed_enabled` is off; the end-to-end tests run on it.
- [x] The owner signs in (forced to change password first), creates a project with a key, type,
      and modules, and adds a project member and a project viewer.
- [x] The member sees the project; the viewer sees it but can't change its settings; an org member
      not on the project, a workspace member not assigned to it, and a user in another org all get a
      404 for it; a workspace admin sees it and has project admin on it.
- [x] An org member creates a project and becomes its admin (with a `project_membership` row)
      and its lead; an org admin creates one naming someone else as first admin and lead;
      removing the lead's membership clears the lead.
- [x] An admin changes another user's email under the rank rule: an actor whose roles cover
      every membership the target holds at an equal or higher rank is allowed, any other actor
      is denied; a taken email is refused; the user's sessions end; one `user_updated` event
      records the change (one per covering org, DL-75).
- [x] After sign-in the user lands on My work; the health check is at `/status`.
- [x] A project admin creates a new user for the project, who gets an org membership and the
      project membership; adding by user ID someone outside the org's members and the
      workspace's staff returns 404; adding another org's user by email adds them to the org
      and project after confirmation.
- [x] Removing an org member offers to remove their project memberships; with it unchecked,
      they keep their projects as a project-only user.
- [x] A browser link with a stale org slug redirects to the current one; the same link for a
      project the user can't see is a 404; a reserved slug is rejected.
- [x] Deactivating a user ends their active sessions on the next request; `grant-system-admin`
      and `revoke-system-admin` work, and revoking the last active system admin is refused.
- [x] Every checklist item from §4 has a test (cookie attributes, rejected cross-origin and
      missing-`Origin` mutations, token replaced at sign-in and on password change, expiry),
      as do the sign-in responses and the password policy.
- [x] The `authorize()` matrix and fail-closed test pass, including personal actions (denied
      to every admin level); archived projects reject mutations (unarchive and removing a member
      with their projects excepted).
- [x] A project can be classified at creation and in settings; marking it export-controlled
      (at creation or later) and adding a member to it require the confirmation; on an
      export-controlled project, inherited admins keep management access (the project, its
      settings and members), while removing `export_controlled`, lowering the level, or
      removing a category is refused for them and allowed for an explicit project admin;
      classification changes record their audit events. (Hiding content is Slice 2's.)
- [x] Last-owner (org and workspace) and last-system-admin guards, and the rank rule for
      account actions, are tested.
- [x] Every Slice 1 admin and security action records its audit event.
- [x] List endpoints follow the API conventions: unknown query parameters return 422, and every
      unique constraint is mapped in the error registry.
- [x] `project_counter` concurrency tests pass.
- [x] Mutation testing runs in `wl check --full` and CI (and in `wl check` when its inputs
      changed, DL-99) with no surviving mutants in `app/rules/` and `app/authz/`.
- [x] End-to-end tests run in CI against a seeded stack.
- [x] Accessibility: the axe-core checks pass in component and end-to-end tests, and the manual
      keyboard and screen-reader pass found no unresolved problem on the slice's new screens.
- [x] CI is green.

---

## Slice 2 — Requirements & approvals

**Goal:** requirements can be created, nested, ordered, edited with revisions, compared, deleted
and restored, and approved through named approvers; every content change is logged;
export-controlled content is hidden from anyone without an explicit membership; and the owner's
Slice 1 feedback is in.

**Before starting:** the plan record's open questions (`docs/reviews/s2/S2-plan.md`) answered by
the owner before S2-C0a (done, DL-159 to DL-163); `uv run wl audit` green; the web rows (S2-C15 to S2-C21d) stay
provisional until the owner's screen inventory covers their screens (DL-157; complete, DL-203),
and are re-cut before they start (DL-139).

**Carry-in tech debt** (Fix by: Slice 2 or S2-C0, `tech-debt.md`): TD-19 (S2-C22, the tech-debt
review), TD-31 (S2-C22), TD-40 (S2-C14), TD-42 (S2-C22), TD-44 (S2-C0c), TD-49 (S2-C0g), TD-51
(S2-C0h), TD-52 (S2-C0c for the existing fields; each Slice 2 field with its row), TD-53
(S2-C0c), TD-54 (S2-C0c), TD-55 (S2-C0c), TD-56 (S2-C0h), TD-57 (S2-C0c), TD-58 (S2-C0g), TD-59
(S2-C0h), TD-60 (S2-C0c), TD-61 (S2-C22), TD-62 (S2-C15, DL-157), TD-63 (S2-C22), TD-64 (S2-C22).

### Checkpoints

S2-C0 (DL-124) is planned as rows 0a to 0j (DL-156; 0j inserted, DL-188): Slice 1's leftovers and the owner's UI
feedback (`docs/reviews/s1/S1-ui-feedback.md`, each item marked with its row, DL-137, DL-158),
before the features.

| # | Checkpoint | Includes |
|---|---|---|
| 0a | Simplicity audit | The `simplicity-auditor` agent and `.claude/audit/` with `SOURCES.md` ("Claude configuration"; DL-138), the docs consistency test for C0 or C0a and slice-end records (DL-165), and the `checkpoint` skill's slice-end step; run on `main` as of `e999564`; recorded in `docs/reviews/s2/S2-C0a.md`; the owner decides each finding, and each accepted fix is assigned to the C0 row that touches that code (DL-131) |
| 0b | Tree spike | DL-150: SVAR DataGrid's tree mode against PrimeVue TreeTable on one checklist (tree mode in SVAR's free package; keyboard: arrows to expand and collapse, Tab, focus after a move; `treegrid` semantics: `aria-level`, `aria-expanded`, `aria-rowindex`; a move through our menu with the server mocked to allow and to deny; pointer drag (SVAR); the token theme audit; about 500 rows). Evidence in `docs/spikes/`; the result is a decision-log entry that decides S2-C15 and closes ui-design-guide §10 item 5(g), and, if SVAR wins, widens UI-STY-7, DL-64, and every other statement of SVAR's scope to the tree (DL-167); no product code |
| 0c | Backend leftovers | TD-57 (lock and re-read before the change check in the org, workspace, and user services, a race test each), through one `apply_changes` beside `changed_fields` used by the org, workspace, user, and project services, with org's `_name_and_slug_errors` shared with workspace (S2-C0a finding 8, DL-170); TD-55; TD-53 (one `ERRORS` map in `routers/deps.py`), with `ValidationFailedError.on(loc, message, type)` replacing the three one-field helpers (finding 9, DL-170); TD-54 (`PageResult.with_items`, built for `PageResult.map`: the roster builds its rows with one `await`); TD-52 for the existing fields (DL-143: project, org, workspace, and user names 100 characters, project description 2,000; `Field(max_length=…)`, `wl gen-client`); TD-44 (DL-152: `GET /api/orgs/{org_id}/first-admin-candidates`, the org's members and the workspace's staff, offset-paged with `?q=`, under `project.assign_first_admin`, and the create dialog's picker on it); TD-60 (DL-151: the docs describe the one registry); the `new-area` skill verified and corrected against the `project` area (DL-132) |
| 0d | Restriction, export control, modules | DL-134 (the rename in code, schema doc, and API, `wl gen-client`; `restricted` removed; one migration mapping `restricted` to `confidential`, renaming the columns and CHECK constraints, and rewriting the `audit_event` rows' action, with its downgrade; the spec tests changed with the owner's approval, recorded in DL-134; the schema doc, the developer and user guides, and the `.claude/` files that name built code renamed with it); DL-133 (export control hidden on the create dialog and in settings; the access review's Access column only on an export-controlled project); DL-136 (unshipped modules: seeding skips them, 422 `module_unavailable` on `enabled_modules`, a migration removing `sprints` and `github` from every project, disabled checkboxes with "Not available yet" on create and in settings); the restriction badge in the project header replacing the banner (DL-137) |
| 0e | Shell | DL-135 (the license key as a build-time setting, the CI secret, a placeholder in `.env.example`, an end-to-end check that no license notice renders); dialogs centered, with an end-to-end check that an open dialog is centered in the viewport; the header's "Waterline" and the org's name; the user menu (sign-out with an icon and the danger tone); the project selector ("New project" not indented, "All projects" distinct, the popover headed by the org's name); sign-in spacing (DL-137) |
| 0f | Org admin | The org menu in the header (UI-SHL-4); the org and workspace admin sidebars (UI-SHL-5, UI-SHL-10); the org overview page, `/{org_slug}/overview` (the org's details and projects: name, key, type, status, lead, each linking to its settings; under `org_member.manage`, DL-163), with `lead_name` on the project item (DL-153, `wl gen-client`) |
| 0g | Account & lists | Account settings' Appearance section, with the theme choice removed from the user menu (UI-TOK-2, DL-164); `/account/password`; My work and the project list (status right-aligned; the org and the user's access on My work; the type on the project list; `organization_name` and `my_access` on the project item, DL-153, `wl gen-client`); the workspace users' Role and Status columns; the access review's title and sentence; TD-49 (project pages' actions in the header); TD-58 (`useListQuery` returns to page 1); the org's project list on an `ORG_PROJECTS` spec with `archived_column` in place of the hand-built `include_archived` (S2-C0a finding 10, DL-170); the org overview's archived projects in a section below headed "Archived" (DL-180), from `?archived_only=true` on `ListSpec`'s archived handling (DL-181; with `include_archived=true` too, a 422, DL-182; with API tests and `wl gen-client`); `export_controlled` on the per-person access review's project rows, and its Access shown only on those rows (DL-177; backend, with API tests and `wl gen-client`); the restriction badge's visually hidden "Restriction: " (DL-179) |
| 0h | Forms | Add-person (the email's format checked on step 1, an editable email on step 2 checked again on Create account if it changed (DL-185), the email styled apart from its label; UI-FRM-13); the add-member picker opens its list on focus; project settings (spacing, the Danger zone, the danger confirm; UI-FRM-14); TD-51; TD-56 (settings send only changed fields), with org and workspace settings merged into one `NameSlugSettings.vue` (S2-C0a finding 4, DL-170); TD-59 (`useUsernameSuggestion`), with the add-person and create-org dialogs' new-account fields in one `NewAccountFields.vue` on it (finding 5, DL-170); from S2-C0g's review: the workspace users' Role column with the workspace role (`workspace_role` on the user row, DL-183; backend, with API tests and `wl gen-client`), and a visually hidden "Not export-controlled" in the per-person access review's blank Access cells (DL-184) |
| 0i | Tooling & inventory | The `vue-screen` skill and the `user-guide-verifier` agent ("Workflow items scheduled"; the agent's first run on S2-C0's changes); every item in `S1-ui-feedback.md` checked done or logged; TD-62 (DL-157); the developer guide's Status section cut to one line (S2-C0a finding 2, DL-170); `fresh-clone-verifier`'s step 5 runs the guide's quick checks (`wl doctor`, `wl up`, the health check, plain `wl check`), not `wl check --full` (finding 6, DL-170), and the guide's first-time setup ends with plain `wl check`, naming `wl check --full` as what CI runs (DL-173); from S2-C0h's review: the users list's Role shows the "System admin" badge alone for a system admin with no workspace role (DL-187) |
| 0j | Users list's Role | DL-188: the workspace users list's Role column shows system admin as text ("Owner, System admin", "System admin"), not a badge; `GET /api/workspaces/{workspace_id}/users` sorts system admins with no workspace role after everyone else, across pages (backend, with API tests; `wl gen-client` if the schema changes); the per-person access review's system admin as text too, beside its workspace role (DL-189); the user guide's Users and Access review text |
| 0v | One restriction rule, one person check | The handoff's Package 5 items 1 and 2 (DL-406): the rights a restriction change needs (`needed = [a for a, does in ((raise_, kind.raises), (lower, kind.lowers)) if does]`, in `ProjectService` and `RequirementService`) a pure function in `rules/restriction.py`, test-first by `spec-test-writer`, called from both; `RequirementService._check_reporter` and `_check_approver` one helper taking the action, the field, and whether a miss is a 404 or a 422, each caller's hold kept (TD-101); `ProjectService._check_lead` stays its own (an explicit membership, no hold). No behavior change |
| 0w | The two large services split | The handoff's Package 5 item 4, its service splits only (DL-406): project membership (members, the org-add flow, `_remove_with_projects`) into `services/project_members.py`, and the approval-request code in `requirement.py` (with its `register_on_approved` and `register_on_rejected` handlers) into `services/requirement_approvals.py`, S3-C0v's person check staying in `requirement.py`, as the reporter check uses it too; the import-linter layers and `services/wiring.py` updated. `services/user.py`'s validators and message tables stay. Moves only: the tests pass with import changes alone |
| 0x | One composable for failed actions | The handoff's Package 5 item 3, its reference views only (DL-406): `frontend/src/composables/useActionFailure.ts` for row and menu actions (403, 404, and 409 mapped to their messages, and focus to the alert when the control has gone; the caller reloads first, as each view reloads something different; forms keep `useFormErrors`), with `TrashView.vue` and `RequirementDetail.vue` converted; each other view converted when a later row touches it, logged as tech debt in this row |
| 1 | Models & migration | `requirement`, `requirement_revision`, `approval_request`, `approval`, `activity_log` (schema-doc), one migration, with the `parent_requirement_id` and `approval_request (project_id, status)` indexes (DL-192); the circular foreign keys with `use_alter`, hand-reviewed, downgrade tested; constraint tests; factories; `RestrictionMixin` on `requirement`; the columns marked for later slices not built; the stale-row 404 or 409 decided once, in `get_session`, with `stale_data_handler` and `is_version_conflict` deleted and a test through a stale `requirement` write (S2-C0a finding 7, DL-170); the access review's "Workspace role" term renamed "Role" (DL-191) |
| 2 | Rank helper | `rules/rank.py`: a fractional index from the neighbors' IDs (design-doc §6, "Manual ordering"), test-first (`spec-test-writer`), with Hypothesis, mutation-tested; `direct_update` with `touch_updated_at=False` |
| 3 | Change log & item history | `log_change()` (design-doc §10), the only writer to `activity_log`; `activity_log` append-only in the database, a migration adding the trigger `tr_activity_log_append_only`, a copy of `audit_event`'s, with its test, and S2-C1's `activity_log` constraint tests that write by `UPDATE` rewritten as inserts (DL-193); `GET /api/projects/{key}/requirements/{number}/activity` (cursor-paged, names resolved server-side, former members' included, DL-147, DL-160); the project service logs `status` and `lead_id` changes, including a lead cleared by a member removal on any path |
| 4 | Content access | The export-control gate in `authorize()` (design-doc §5 order); content scoping for lists (`scoping.py`); personal actions checked for content access; matrix rows (inherited admins denied content and allowed management; explicit members allowed); test-first; tested through a test-only content router until S2-C5's routes exist |
| 5 | Requirements: create, read, list | `POST /api/projects/{key}/requirements` (the `RQ` number from the numbering service, revision 1 in the same transaction, `draft`, reporter = creator, restriction at creation, a parent in the same project; title and description limits, DL-143); `GET /api/projects/{key}/requirements` (the ranked tree view, complete up to the cap, DL-159); `GET /api/projects/{key}/requirements/{number}` (with `allowed_actions`); the `requirement.*` actions in the registry |
| 6 | Requirements: update | `PATCH /api/projects/{key}/requirements/{number}` (`version`, 409 when stale; a new revision only when the title or description changes, with `change_note`; status any to any except `approved` (403 to members, 422 `use_approve` to admins, DL-148, DL-161); priority; reporter, admins only, to someone who may create requirements there, else 422 `account_inactive` or `not_member`, an unchanged one no change, DL-211; `requirement.approve_manually` registered here, for the 403/422 split, its endpoint in S2-C11, DL-212); `PUT /api/projects/{key}/requirements/{number}/restriction` (no `version`, and a direct update that doesn't bump it, DL-162, DL-168, with the developer guide's "Direct updates" paragraph, covering restriction writes and the first revision pointer, DL-207; members raise, admins lower, never below the project's); every logged field through `log_change()`; review answers from S2-C5 (DL-131): create sets `current_revision_id` with `direct_update`, so a new requirement starts at `version` 1 (DL-207); a level below the project's is a 422 `below_project`, at creation and in the restriction PUT, and raising a project's level raises its live items stored below it, each logged, without moving their `updated_at` (DL-208, DL-209, DL-210) |
| 7 | Tree operations | `POST /api/projects/{key}/requirements/{number}/move` (`parent_id` or null, `after_id` or `before_id`; same-project and cycle checks; the parent change logged; rank from S2-C2; a rank that would pass 255 characters, or a drop between tied neighbors, rewrites the ranks of that gap's siblings in the move's transaction, DL-204, DL-213, TD-67, TD-69; moves one at a time per project, a reorder not moving `updated_at` and a parent change moving it, DL-214; an integration test sorting generated ranks with `ORDER BY` against Python's order, DL-205) |
| 8 | Delete, restore & trash | `DELETE /api/projects/{key}/requirements/{number}?children=promote\|delete` (design-doc §9: the delete rules; children whose subtree holds one the user can't delete only promotable, DL-221; the pending approval request on each deleted requirement cancelled and logged, DL-224; the requirement read's `can_delete_children` and a trash row's Restore only when the whole action would pass, DL-222); `POST /api/projects/{key}/requirements/{number}/restore` (DL-146's tree rules; promoted children and a restore at the top level change their parent as a move does, the tree lock first, no `version` bump, `updated_at` moved, DL-215; promoted children in the deleted requirement's place, in their order, and a restore at the top level at its bottom, DL-217, rewriting the new parent's children in order when the ranks don't fit, as a drop does, DL-218; a restored item stored below its project's level raised to it, logged, DL-209); `GET /api/projects/{key}/trash` (offset-paged, a `type` filter, what the user may restore, each item by its own rule, an archived project's too, DL-220); a reporter deletes and restores as a project member, DL-219; a delete of the subtree, and a restore, refused (403) for a descendant the user couldn't delete or restore directly, DL-221; a deleted requirement's history is a 404, with a test (DL-206) |
| 9 | Revisions | `GET /api/projects/{key}/requirements/{number}/revisions` (cursor-paged) and `GET /api/projects/{key}/requirements/{number}/revisions/{revision_number}` (DL-145) |
| 10 | Approval requests | `POST /api/projects/{key}/requirements/{number}/approval-requests` (approvers by UUID, 1 to 50 distinct, a deactivated one a 422 `account_inactive`, DL-226; eligibility per §6.2 and export control; bound to the current revision; one pending per entity, another a 422 `pending_exists`, DL-225, checked with the requirement locked, with a concurrency test, DL-229); `GET /api/projects/{key}/requirements/{number}/approval-requests` (offset-paged, newest first, DL-227); `GET /api/approval-requests/{id}` (its `allowed_actions` only the request's own, `approval_request.cancel` and `approval.decide`, never its requirement's; S2-C22); `POST /api/approval-requests/{id}/cancel` (a 422 `not_pending` unless pending; the read's `allowed_actions` carry it only while pending, DL-231); a deleted requirement's requests a 404 on each, DL-228; logged per §10; a request on an approved requirement re-opens it (DL-195); archiving a project cancels its pending requests, each logged (DL-194: the project service's archive calls the approval service, layer 1), with an API test |
| 11 | Decisions & completion | `POST /api/approval-requests/{id}/decision` (`approval.decide`, a personal action no admin level grants; a 422 `not_pending` unless pending, a deleted requirement's request a 404, DL-230; the read offers it only while the caller's own row is pending, DL-233, and deciding again after it is a 403, DL-234); the all-must-approve policy in `rules/` (test-first); completion through the requirement's registered `on_approved` handler; a rejected re-open round moving the requirement back to `draft`, logged, and a rejected re-approval of an "Approved · modified" requirement changing nothing (DL-195; in the `rules/` policy, test-first); `POST /api/projects/{key}/requirements/{number}/approve` (`requirement.approve_manually`, registered in S2-C6, DL-212; `version`, 409 when stale, DL-169; cancelling a pending request; the only path to `approved` by hand, DL-148, DL-161); the stale-revision warning field |
| 12 | Approver replacement: project paths | Design-doc §6.2's replacement for: a project membership removed directly; the project marked export-controlled; an explicit membership removed on an export-controlled project; a replacement that completes a request; an API test per path (an archived project has no pending requests to replace, DL-194) |
| 13 | Approver replacement: other paths | The org and workspace removals (with their projects); an org or workspace role change or removal that took inherited admin away; `revoke-system-admin` (`changed_by` null); deactivation; the call sites in the layer order ("Notes" below); projects locked first (DL-235): each path locks its projects before the person's rows, and the project member add and the removal "with their projects" take the project before the org and staff rows, with a race test of a requester's org removal against an approver's project removal (TD-81) and of a request naming someone against their org removal "with their projects"; an API test per path |
| 14 | My work: approvals | The approvals section (`GET /api/me/work`, `GET /api/me/work/approvals`; its item and order, DL-236; the `(approver_id, decision)` index; export-controlled content left out); TD-40 (each section its own error state, backend and page; on the page only the error state, the approvals section's UI is S2-C20b's, DL-237, DL-277, DL-284) |
| 15 | Tree widget *(provisional)* | The `RequirementsTree` wrapper on PrimeVue TreeTable (DL-174), with `MoveToMenu` outside the widget (Move up and Move down on the selected row, the server deciding each, DL-243): the table's name through `pt.table`, the expand button `aria-hidden`, Right on a closed row only opening it, a move splicing the node objects in place, `treetable` in the preset (its border on `--color-border-subtle`), and the keyboard, axe, and move component specs (`docs/spikes/S2-C0b-tree/results.md`; the theme audit in S2-C17, DL-243) |
| 16 | Markdown view & editor *(provisional)* | DL-140, DL-141, DL-142: `MarkdownView`, `MarkdownEditor`, the CSP (`style-src 'self' 'unsafe-inline'`, DL-246), and the XSS corpus; the end-to-end payload test runs in S2-C18 (DL-245) |
| 17 | Requirements page *(provisional)* | The page at `…/:key/requirements` and the project navigation's Requirements entry; the tree (S2-C15), opening with only the top-level rows showing (every branch closed) and an "Expand all" that opens the second level at once and the deeper rows a batch per frame, with no single pause over 1 s at the 2,000-row cap, guarded end to end (3 s in CI; DL-175, DL-253, DL-254), replaced by "Expand requirement" in S2-C18c (DL-271); `MoveToMenu`'s Move to top, Move to bottom, Move after…, and "Move to…", beside S2-C15's up and down (DL-243); the tree's theme audit, end to end in both themes (DL-243); split from the create dialog (DL-249) |
| 17a | Create requirement *(provisional)* | The create dialog (title, the description in `MarkdownEditor` pre-filled with the template by type, DL-149; priority; the parent), dialog only, closing onto the new row in the tree, revealed, selected, and focused (DL-255): its expansion to a full page and landing on the new item are S2-C18a's (DL-250, DL-261); no restriction fields (DL-251); the markdown components' browser checks (TD-88) |
| 18 | Requirement detail *(provisional)* | The requirement's page (`…/:key/requirements/:number`), opened from the tree's ID, now a link, with only the focused row's link in the Tab order (DL-264, DL-266): its title, ID, description through `MarkdownView`, priority, and reporter; the status menu and badges (DL-148), with the badge in a Status column on the tree (DL-252); the restriction badge (the effective restriction, from `effective_restriction_level` and `_categories` on the read, `wl gen-client`, DL-265) and the control that raises or lowers the restriction (`PUT …/restriction`, DL-251); the "No acceptance criteria" note; "Approved · modified"; the end-to-end test that a stored XSS payload doesn't run (DL-245); split from editing (DL-261) |
| 18a | Edit requirement *(provisional)* | An edit mode on the requirement's page (DL-263): the title, the description in `MarkdownEditor`, and the priority become a form in place, with the change note, Save, and Cancel (a new revision only when the title or description changes); 409 handling; the create dialog's expansion to a full page (`…/:key/requirements/new`) and landing on the new item once created (DL-250), replacing S2-C17a's close onto the new row (DL-255) |
| 18b | Item side panel *(provisional)* | UI-SHL-11, DL-262: opening a requirement from the tree opens it in a side panel over the list (`?open=RQ-<n>`, Back closes it), with Open full page and Copy link (the full-page route); built as the shared panel tasks reuse in Slice 3 (DL-139) |
| 18c | Expand requirement | DL-271, DL-272: "Expand all" removed; "Expand requirement", a button in Expand all's place beside the move menu, opens the selected requirement's whole branch level by level (its first level always, as its arrow does; below it, branches in tree order until the next would pass 500 rows under it, a level partly open if need be; the first level at once and the deeper branches 25 a frame, "Expanding…" until done), saying when deeper rows stay closed, and enabled on a branch already open, disabled by state with its reason when nothing with children is selected (UI-TOK-10); the end-to-end guard on a 2,000-row tree under one top-level requirement, its limits unchanged (1 s, 3 s in CI), its fixture stopping on exactly 500 rows, asserted; the component specs; the user guide's Requirements section; TD-93; TD-89 reworded (the pause is reached by opening branches by hand) |
| 19 | History *(provisional)* | The requirement's tab strip, below its details and description on the full page and in the side panel, the edit mode unchanged (DL-268), opening on History, the selected tab not in the URL (DL-269); the History tab (DL-147): the requirement's activity entries (S2-C3's endpoint, cursor-paged, newest first) in plain language, the actor's and user fields' names from the server, with the "Deactivated" badge (DL-160), and "System" for an app command's change (DL-274); a parent change's parent by its ID, with a "Deleted" badge while it's deleted (`*_is_active` false), no parent as "the top level", and an approval's revision number, resolved by the server in `old_value_name` and `new_value_name` (DL-276; backend, with API tests and `wl gen-client`); "Show more" for the next page (UI-TBL-9, DL-273); the user guide's History; the Revisions tab joins it in S2-C19a (DL-267) |
| 19a | Revisions & compare *(provisional)* | DL-145, DL-267: the Revisions tab: the revision list (S2-C9's endpoints, cursor-paged, "Show more" for the next page, UI-TBL-9), each revision's number, author (with the "Deactivated" badge), date, and change note; the compare as design-doc §6.1 and UI-MD-3 say (`jsdiff`, BSD-3-Clause; the From and To pickers and their defaults; unchanged runs collapsed; the title its own field) |
| 20 | Approvals: requester *(provisional)* | DL-277: the requirement's Approval section, on its page and in the side panel (the latest request: its status, revision, requester, note, approvers with their decisions and comments and the "Deactivated" badge, and the stale-revision warning, `newer_revision_exists`); the request dialog (`approval_request.create`): the approver picker on the project's explicit members, deactivated left out (DL-278, TD-96), and the note, pre-filled with the same approvers after a rejection (screen inventory Piece 6), leaving out and naming anyone who can no longer be named (DL-282); re-open on an approved requirement (DL-195); cancel (`approval_request.cancel`); approve by hand, a confirm dialog (`requirement.approve_manually`, 409 when stale; DL-148); the flagged state, "An approver no longer has access", with Cancel and Re-request (Re-request cancels, then opens the request dialog pre-filled, DL-281; DL-279: `flagged` on the request's item and read, computed when read; backend, with API tests and `wl gen-client`); `approved_revision_number` on the requirement's read, shown in the Approval section and used by Revisions' default compare (DL-280, TD-95; backend, with API tests and `wl gen-client`); the user guide's approvals |
| 20a | Approvals: approver *(provisional)* | DL-277, DL-284: the decide panel on the requirement for a named approver whose row is pending (`approval.decide`; approve with an optional comment; rejecting prompts for a comment and asks to confirm without one, DL-196; a request no longer pending says so, design-doc §6.2); the approver's review in the panel (DL-283, DL-285, screen inventory Piece 6): the bound revision's title and description, and on a re-approval the changes since the last approved revision (S2-C19a's compare); no backend change; the approvals end-to-end test ("requesting and deciding an approval", both themes); the user guide's deciding |
| 20b | My work: approvals *(provisional)* | DL-284: My work's approvals section (S2-C14's endpoints; its item and order, DL-236), each item opening the requirement; "See my past decisions" (DL-286): the `decisions` section (`GET /api/me/work`, `GET /api/me/work/decisions`; backend, with API tests, export control and other projects' rows left out included, and `wl gen-client`), shown as "My past decisions" under the approvals; the user guide's My work |
| 21 | Delete dialog & trash *(provisional)* | DL-287 to DL-291: Delete in the requirement's header (page and side panel), landing on the tree with "<ID> moved to Trash." (DL-287); `has_children` on the requirement's read and `deleted_by_is_active` on a trash row ("Deactivated" after the deleter, TD-77) (backend, with API tests and `wl gen-client`, DL-288); the delete dialog (children promote or delete, shown only with children; "delete them too" only with `can_delete_children`, DL-222; the pending-request note, DL-289); the Trash page (`…/:key/trash`, newest first, Restore where allowed, an archived project's with none), the last item of the project navigation for `requirement.view` (DL-202, DL-291), and restore, reloading the list (DL-146, DL-290); the end-to-end test "deleting and restoring a tree" |
| 21a | Show deactivated *(provisional)* | DL-200, DL-238, DL-293 to DL-297: the four people lists (`GET /api/orgs/{org_id}/members`, `GET /api/projects/{key}/members`, `GET /api/workspaces/{workspace_id}/staff`, and `GET /api/workspaces/{workspace_id}/users`) return active people only; `?include_deactivated=true`, declared on `ListSpec` like `archived_column`, returns everyone (DL-293). For anyone but that list's admins it's a 422 `not_permitted` through `check_permitted`; the admins are `org_member.manage`, `project_member.manage`, and `workspace_staff.manage` for staff and users (DL-294). The users list's `is_active` filter is removed, and the create-org dialog stops sending it. Backend, with API tests and `wl gen-client`. A "Show deactivated" checkbox above each list for its admins (moved into Slice 3's filter bar, TD-97), in the URL through `useListQuery` (UI-TBL-2), mixing deactivated people in with the badge (the users list: its Status column) (DL-295); with only deactivated people, the "nothing yet" empty state, and for the list's admins one sentence pointing to the checkbox (DL-297). The built pickers leave deactivated people out: add member and first admin already do; the lead picker keeps only a current deactivated lead, with the badge (DL-296). The access reviews are unchanged (DL-296). The user guide's lists. Supersedes DL-102 and DL-113 in part, as DL-200 records |
| 21b | Session list *(provisional)* | DL-197, DL-238, DL-242, DL-298 to DL-301: `session.user_agent` (nullable, the sign-in request's `User-Agent` cut to 512 characters; no IP address or location, DL-242), with its migration; `GET /api/me/sessions` (the user's live sessions, offset-paged on a `ListSpec`, newest activity first; each `id`, `user_agent`, `created_at`, `last_seen_at`, `is_current`) and `POST /api/me/sessions/sign-out-others` (ends every other session, 204; the user row locked first, with a race test against a sign-in in flight, as the other session-ending paths), both in the `auth` area, for any signed-in user, with no registered action, as `PATCH /api/me` (DL-298); `signed_out_other_sessions` in `audit_event`, recorded only when a session ended (DL-300; with the action's CHECK in the migration); backend with API tests and `wl gen-client`. Account settings' Sessions section after Password: each session's device from `deviceLabel()` in `labels.ts` ("Unknown device" with none, DL-299), "This session" on the current one, signed in and last active as a date and time, the current one "Active now" (DL-301), and **Sign out other sessions**, blocked with "You have no other sessions." when there are none (UI-TOK-10; the first 200 sessions, TD-98), the list reloaded and "Your other sessions are signed out." in a status (DL-298). The user guide's Account settings. Review answers from S2-C21a (DL-131): the roster pages' empty-state pointer reworded, "Deactivated people aren't listed here. To include them, select Show deactivated.", so it doesn't say anyone is hidden |
| 21c | Favorite projects *(provisional)* | DL-197, DL-238, DL-302 to DL-305: the `project_favorite` table (`user_id`, `project_id`, unique together; no index beyond it, since rows are looked up by user), with its migration and constraint test; `project.favorite`, a visible management action, denied on an archived project, test-first by `spec-test-writer` (DL-303); `PUT` and `DELETE /api/projects/{key}/favorite` in the `project` area, which owns the table (DL-307), 204 and idempotent, with no audit or activity entry (DL-304); `is_favorite` on My work's project items, and the `favorites` section in `GET /api/me/work` and `GET /api/me/work/favorites` (the user's favorites they can still open, archived left out, by name; export-controlled content isn't involved, the item being the project's management fields) (DL-302); backend with API tests and `wl gen-client`. My work's Favorite projects section first, and a star button on each row of it and of Projects (DL-305), shown when the item's `allowed_actions` has `project.favorite` (each project item gains `allowed_actions`, DL-306), its state from `is_favorite`, both sections reloaded after a change. The user guide's My work |
| 21d | Documentation page *(provisional)* | DL-197, DL-238, DL-308 to DL-311: `docs` joins `RESERVED_SLUGS` (design-doc §3, `rules/identifiers.py`, test-first by `spec-test-writer`), with no migration: an org or workspace already using it keeps it, its URLs and settings working, and a test proves it (DL-309). The `/docs` route (signed in, in the shell, its own lazy chunk) and the user menu's **Documentation** item before Sign out (UI-SHL-4); the page imports `docs/user-guide.md` with `?raw`, the web service mounting the file read-only and Vite's `server.fs.allow` listing its folder (Vite checks a `?raw` import by its id, query included, so a file entry never matches; in Compose the folder holds only the guide); no endpoint or action (DL-308); `wl gen-client` for the `ReservedSlug` enum gaining `docs` (DL-309). The guide rendered through `MarkdownView` at level 0, its `#` heading the page's `h1` with no `PageHeader` (DL-310), then a **Contents** `nav` (`aria-label`, not a heading) of hash links to each `##` section, a hash on load focusing its section instead of the `h1` (DL-311); `MarkdownView` gains opt-in heading ids (`docs-` plus the text's words, `-2` on a repeat), kept by DOMPurify, with the XSS corpus extended, and selecting an entry moves focus to its heading (DL-311). The user guide's opening rewritten for readers: its heading **User guide**, its Status block and "kept current" line gone (DL-310), and a Documentation section. The developer guide's Compose table (the `web` mount) |
| 22 | Slice verification | As S1-C17, plus `simplicity-auditor` after `repo-auditor` (DL-138); "Done when" walked through; a manual keyboard and screen-reader pass; the tech-debt review (TD-19, TD-31, TD-42, TD-61, TD-63, TD-64, TD-66); the retro, including whether `repo-auditor` keeps its lean category (DL-166), and S2-C0a's findings 1 (the git guard against Claude Code permission rules, after a trial in a scratch session) and 3 (one list of agents, skills, and hooks) (DL-171) |

**Groups** ("Pull requests"): five review points, on the `s2` branch with one PR.

| Group | Name | Checkpoints |
|---|---|---|
| 1 | `s2-prep` | 0a–0j (audit, spike, Slice 1's leftovers, the owner's UI feedback, tooling) |
| 2 | `s2-foundations` | 1–4 (models, rank, change log, content access) |
| 3 | `s2-requirements` | 5–9 (requirements, tree, delete and trash, revisions) |
| 4 | `s2-approvals` | 10–14 (requests, decisions, replacement, My work) |
| 5 | `s2-web` | 15–21d, 22 (the web screens, the four inventory rows, DL-238, and slice verification) |

Checkpoints 0d, 2, 4, 5, 6, 8, 10, 11, 12, 13, 21c (DL-303), and 21d add or change `app/rules/` or `app/authz/`
code, so each starts with `spec-test-writer` (DL-15); each row confirms it against its content
when it starts. The `security-reviewer` runs on every checkpoint from 0c to 14, and on 16, 18, 19, 20, 20b, 21, and 21a to 21d (DL-241, DL-247, DL-276, DL-279, DL-284, DL-288). The
`ui-reviewer` runs whenever a diff touches `frontend/src/` or `frontend/e2e/` (DL-62).

The sections below describe the content; the table above is the order of work. The plan's
fixes, decisions, conventions, each row's actions, threat-model pass, and open questions are in
`docs/reviews/s2/S2-plan.md` (S2-C21a to S2-C21d's added at their re-cuts, DL-240).

### Requirements (§6, §6.1, §7, §9)
- **Rank** (DL-4): requirements are ordered by `rank` among siblings, so the rank helper
  (fractional indexing, computed by the server from the neighbors' IDs; design-doc §6, "Manual
  ordering") and its Hypothesis tests come with the tree. Slice 3 uses it for tasks, the backlog,
  and the board.
- **Status** (DL-148): any status to any other, except into `approved` (a project admin by hand,
  `requirement.approve_manually`, or a completed request); new requirements start as `draft`.
- **Revisions:** revision 1 at creation (§6.1); a new one only when an explicit save changes the
  title or description. Any two revisions can be compared, not only the approved one against the
  current one (§6.1, DL-145).
- **Acceptance-criteria templates** by project type, in the frontend (DL-149).
- **Restriction:** requirements get `RestrictionMixin`; members raise an item's level and add
  categories, project admins lower them; item changes are logged (`restriction_level`,
  `restriction_categories`; design-doc §3.1, §10).
- **The delete dialog grows by slice** (design-doc §9): Slice 2, child requirements (promote or
  delete) and cancelling a pending approval request; Slice 3, linked tasks; Slice 5, linked test
  cases. Reviewers shouldn't flag the Slice 2 dialog as incomplete.
- **Trash and restore** (DL-146): one page per project, listing by type; restoring a requirement
  restores the descendants deleted with it.
- **Circular foreign keys.** `requirement.current_revision_id` and `approved_revision_id` →
  `requirement_revision`, which references `requirement`. The migration needs `use_alter` (or the
  foreign keys added after both tables exist). Autogenerate gets this wrong, so review it by hand,
  and test the downgrade.
- **Columns from later slices:** `requirement.workstream_id` (Slice 3) and `search_vector`
  (Slice 6) aren't built in Slice 2. They carry the schema doc's `Added in Slice <n>.` marker.
- **Length limits** (DL-143): requirement title 200 characters, description 20,000; revision
  change notes 500; approval-request notes and approver comments 2,000.

### Content access and export control (§3.1, §5)
- **The export-control gate** (design-doc §5, §3.1) is built here, with requirements as the first
  content: on an export-controlled project, every content action (read or mutation) by a user
  without an explicit membership is a 404, whatever their admin level; management actions pass.
  Matrix rows: inherited admins denied content and allowed management; explicit members allowed.
  The "Done when" gets the Slice 1 item's other half: content hidden from an inherited admin who
  isn't a member, and shown once they're added with the confirmation. The UI no longer offers
  export control (DL-133), so the tests and the try-it script mark a project through the API.
- **Personal actions and export control:** the personal-action matrix rows for an
  export-controlled project (the relationship without an explicit membership denied) are tested
  here, with the gate and `approval.decide` (§5).

### Approvals (§6.2)
- **Decided:** manual approval by project admins, which cancels a pending request (design-doc
  §5, "Requirement approval by hand"; §6.2); `approval.decide` is a personal action, allowed only
  to a named approver whose own `approval` row is still pending, with content access to the
  project (§5, "The choke point"; DL-234); approver
  eligibility and replacement, including a replacement that completes a request (§6.2).
- **Approver eligibility** on export-controlled projects: explicit members only (§3.1, §6.2).
- **Archiving cancels pending requests** (DL-194, §6.2), so there's no replacement in an
  archived project: the requester-admin check below never runs there, and needn't get past the
  archived step of `authorize()`.
- **Re-opening** (DL-195, §6.2): decisions are final; a project admin re-opens an approved
  requirement with a new request, and only a rejected re-open round moves it back to `draft`.
- **Approver replacement touches Slice 1 flows.** Every path that takes away the access needed
  to decide (§6.2) gets the replacement: removing a project membership (directly, or with an org
  or workspace removal); removing or changing the org or workspace membership or role that gave
  inherited admin; `revoke-system-admin` (in the `auth` service, called by the app CLI:
  `changed_by` is null, so `activity_log.changed_by` is nullable); marking a project
  export-controlled, or removing an explicit membership on one; deactivating a user. Services in
  layers 2–3 (auth, workspace, org, project) call the approval service (layer 1) directly, which
  the layer order allows. To decide whether the requester still holds project admin, the
  approval service builds the requester's authorization context and calls
  `authorize(requester, "approval_request.create", project)`, so the export-control rule is
  applied in one place, with no upward call. S2-C12 and S2-C13 fix the exact call sites, with an
  API test for each path. **Projects are locked first** (DL-235): a path other than a project's
  own first locks, `FOR UPDATE` and in ID order, the live projects where the person has a
  pending row or requested a pending request, before any user or membership row; it makes the
  change, then looks again and locks any project a request created meanwhile, and runs the
  replacement on each. Two replacements in a project then take turns, so neither reads access
  that the other is changing (TD-81).

### Change log (§10)
- `log_change()` is the only writer to `activity_log`, and a trigger rejects every `UPDATE` and
  `DELETE` on it (DL-193). The requirement detail page's History tab
  reads it (DL-147), with the requirement's approval requests' entries from S3-C0q (DL-388:
  their IDs a subquery from the approval repository, `(entity_type, entity_id)` on both
  tables); the project activity feed's API and page come in Slice 3.
- **Project status and lead:** the project service also logs `status` and `lead_id` changes to
  `activity_log` (`entity_type = project`; §10), besides their `project_updated` audit event,
  including a lead cleared because the lead's membership was removed (by any path, archived
  projects included), alongside its `project_member_removed` event.

### My work (§11)
- My work gains its approvals section in the `my_work` area: approvals pending the user's
  decision, using the `approval` index on `(approver_id, decision)`, and their past decisions
  (DL-286); each section gets its own
  error state (TD-40). Its project items gain `organization_name`, `lead_name`, and `my_access`
  (DL-153).

### Web screens
- **S2-C0's screens** (DL-137, the rules in ui-design-guide §4 to §6): the org menu in the header,
  the admin sidebars, the org overview page, account settings' Appearance section and the change
  password page, My work and the project list's fields, the workspace users' columns, the
  add-person and add-member changes, project settings' Danger zone, the restriction badge, and
  centered dialogs.
- **The tree widget** (DL-174, from the S2-C0b spike): the requirement tree is PrimeVue
  TreeTable, so Slice 2 adds no SVAR package; SVAR arrives with the board in Slice 3 (DL-64).
  Rank fits the wrapper: a move goes through our menu, the client sends neighbor IDs, and the
  server computes rank (UI-SVR-5).
- **Rendered markdown** (DL-140, DL-141, DL-142; ui-design-guide UI-MD-1 and UI-MD-2): one
  `MarkdownView` and one `MarkdownEditor`, built once in S2-C16 and reused by comments in
  Slice 6.
- The requirements page, requirement detail (with History and Revisions), the approvals UI, the
  delete dialog, and the Trash page (S2-C17 to S2-C21), re-cut against the completed screen
  inventory before they start (DL-139, DL-203).
- **The four inventory rows** (DL-238): "Show deactivated" on the built Slice 1 lists and the
  built pickers (DL-200), the session list in Account settings, favorite projects on My work
  (DL-197), and last the Documentation page (S2-C21a to S2-C21d), each re-cut before it starts.
- End-to-end tests (Playwright, Chromium): creating and editing a requirement; requesting and
  deciding an approval; a stored XSS payload that doesn't run; deleting and restoring a tree.

### Done when
- [ ] A member creates a requirement (an `RQ` number, `draft`, revision 1, the type's template),
      edits it (a new revision only when the title or description changes; 409 on a stale
      version), nests, reorders, and moves it ("Move to…" refuses a cycle and another project's
      parent).
- [ ] Members move any status to any other except into Approved; a project admin approves by
      hand, which records the approved revision and cancels a pending request.
- [ ] An admin requests approval from named approvers (a viewer allowed; someone without access
      is a 404); each approver decides only their own row, and no admin level (system admin
      included) can decide for them; when all approve, the requirement records the request's
      revision; a later edit shows "Approved · modified", and the compare view shows the change.
- [ ] Every approver-replacement path in design-doc §6.2 has an API test; archiving a project
      cancels its pending requests.
- [ ] Deleting offers promote or delete for children and cancels a pending request; restoring
      brings back the descendants deleted with it; the trash shows each user what they may
      restore, and a deleted requirement's history is a 404.
- [ ] On a project marked export-controlled through the API, an inherited admin without an
      explicit membership gets a 404 for every requirement read and list, revisions, history,
      approvals, and the trash, and My work leaves it out; management still works; once added
      (with the confirmation) they see the content.
- [ ] My work's approvals section lists pending approvals, and a failing section doesn't fail the
      page.
- [ ] A stored XSS payload in a description doesn't execute (component and end-to-end tests), and
      the CSP header is present.
- [ ] The member and user lists and the pickers leave deactivated people out (the lead picker
      keeps a current deactivated lead, DL-296), and the scope's admins find them with "Show deactivated"; a user sees their sessions and signs out the
      others; a starred project stays at the top of My work; the user menu's Documentation opens
      the user guide (DL-238).
- [ ] No `classification` remains in the API or UI; Restricted is gone; an unshipped module can't
      be enabled.
- [ ] S2-C0a's audit record exists with every finding decided, and every item in
      `S1-ui-feedback.md` is done or logged.
- [ ] The accessibility checks pass and the manual keyboard and screen-reader pass found nothing
      unresolved; mutation testing has no survivors in `app/rules/` and `app/authz/`; CI is
      green.

---

## Slice 3 — Tasks

**Goal:** tasks can be created, triaged, ordered, worked on a board and a backlog, broken into
subtasks, moved through the transition rules, deleted and restored; requirements show their
tasks; phases and workstreams exist; every list has the filter bar and CSV export where
decided (saved filters last, as a nice-to-have); My work shows the user's tasks and reviews; the project activity feed
exists; and the owner's Slice 2 feedback is in. After this slice Waterline can track its own
build (build plan, slice overview).

**Before starting:** the plan record's open questions (`docs/reviews/s3/S3-plan.md`, Q1 to Q14;
a `Qn` below is one of them) answered by the owner before S3-C0a (done, Nov 10, 2026); `uv run wl audit` green; the web rows (S3-C16 onward) provisional, re-cut before each
starts (DL-139). The slice-boundary audit findings are all placed already: Y4 in S3-C0a, Y6 in
S3-C0d, A2 and A3 as TD-100 and TD-101; Y1, Y2, Y3, Y5 were applied by the retro.

**Carry-in tech debt** (Fix by: Slice 3 or an S3 row):

| TD | Row |
|---|---|
| TD-103 | S3-C0a |
| TD-92 | S3-C0d |
| TD-101 | S3-C6 (assignee and reviewer would be a third and fourth copy of the check: one shared helper) |
| TD-38, TD-41, TD-96 | S3-C13 (server search) and S3-C17 (the pickers) |
| TD-97, TD-102 | S3-C16 (the filter bar) |
| TD-37 | S3-C29 (My work's "see all" for approvals: its route exists, so frontend only) |
| TD-19, TD-42, TD-64, TD-68, TD-86, TD-100 | S3-C33 (the tech-debt review; TD-64 is 387 of 600 lines, and Slice 3's ~16 actions shouldn't cross it; TD-100 only if no row touches approval reads first) |
| TD-73 | S3-C7 (DL-345 decided: the one-statement rewrite, shared with the tree; it was due Slice 7) |

### Checkpoints

The polish group (S3-C0a to S3-C0q, then the Package 4 and 5 rows) runs first. S3-C0a to S3-C0h are as decided (DL-312 to
DL-343; S3-C0h also DL-360; S3-C0j also DL-363 to DL-371), in this order: the panel before tasks are built on it, the breadcrumbs before the docs
pages that use them, and the full page's header with the panel's. S3-C0i to S3-C0m are new: a
spike, and the Slice 2 feedback the handoff didn't cover (each `S2-ui-feedback.md` item marked
with its row, as Slice 2 did, DL-137, DL-158). S3-C0n is the design skill's trial; S3-C0o
applies its outcome (DL-381 to DL-385), and S3-C0p and S3-C0q fix its open findings (DL-395). The outside review's
handoff (`docs/reviews/design-changes/2026-11-18-outside-review-handoff.md`, DL-390) comes
around S3-C0p: its Packages 1 to 3 (design changes) before it, Packages 4 and 5 (code) as rows
after it, from S3-C0r, before S3-C1; one package at a time. A row the owner marks
*(auto-continue)* after its name goes on to the next row after its report when every gate is
green, every finding is fixed, and nothing is open for the owner; a group's last row always
stops (DL-393; a trial for the rest of Slice 3, its verdict at the Slice 3 retro). No row is
marked yet (owner, Nov 19, 2026). Each polish row but 0b (a tooling trial whose
outcome goes through `design-change`, DL-316), 0i, and 0n (spikes, no product code) changes built
code, so each is a checkpoint with its tests and full review (`ui-reviewer` when the diff touches
the frontend, DL-62), and each updates the rules it changes (ui-design-guide, design-doc §11,
screen inventory, user guide) when it's built.

| # | Checkpoint | Includes |
|---|---|---|
| 0a | Project pages share their setup | `useProjectPage` (`frontend/src/views/project/useProjectPage.ts`) also returns the reload after a refusal, `exportControlled`, and the 403 page's who-to-ask sentence on a content page, and a `ProjectPageLoading.vue` holds the loading block; the eight project pages (home, settings, members, access review, Trash, requirements, new requirement, the requirement page) use them; it holds only what every project page needs. Specs for both; every page's specs still pass (Slice 2 retro, simplicity finding Y4). TD-103 |
| 0b | The git guard's trial | A scratch clone with Claude Code permission rules (`ask` for `gh pr merge` and `gh api`; `deny` for `--no-verify` and force-push) and a hook refusing commits on `main`; a checklist of about 15 commands the owner runs in a scratch session, including a forbidden command inside a compound one and a redirect into `.git/` or git config (DL-24); the outcome, replacing the guard (superseding DL-26) or keeping it, goes through `design-change` (DL-316). Tooling: no app code |
| 0c | The manual pass's setup command | The demo seed (`wl seed --demo`, or a `--manual-pass` variant) creates every state the slice-verification pass needs: nested requirements, one with headings, a long URL, and a list in its description and three revisions; approval requests pending, approved, and "Approved · modified"; Trash items; more than eight projects in one org; an export-controlled project; a deactivated member; a second session (DL-320). Tests for the seed |
| 0d | The item side panel as a split pane | DL-321 to DL-326: a split pane at 64rem and wider, the overlay below; resizable (560px, 400 to 800px, a keyboard separator, the width in `localStorage`); swapping items, and **Discard your changes?** before leaving unsaved edits (TD-92); focus on the title, a labelled complementary region, the open row marked by more than color; the panel's header (ID and status, the three icon buttons, Edit, Change status, ⋯ More actions) and definition list; the full page's matching header. `ItemPanel` is shared, so tasks inherit it. UI-SHL-11 rewritten. With Y6 if the requirement forms' shared fields still match: a `RequirementFields.vue` for Title, Description, and Priority, with the refs the 422 focus needs; otherwise dropped, said in its record |
| 0e | Breadcrumbs | DL-327, DL-328: one breadcrumb component on PrimeVue's `Breadcrumb` above the `h1` of every page but the top-level ones, replacing the single back links; the requirement read's `ancestors` (or what already serves it), and a parent in the Trash shown unlinked if that can happen; a new UI-SHL rule; WCAG 2.4.8 in the guide's table |
| 0f | My work grouped by organization | As decided (DL-329, DL-330, DL-332, DL-334; past decisions removed, DL-333), with three changes: the order is Favorites, then each organization, then Approvals waiting for you (below the projects, superseding DL-333's approvals-first); each organization's section shows its first **10** projects (active first) with "Showing 10 of N", its count, and **All N projects**, and the hidden-projects toggle (superseding DL-331's "every project"); so `GET /api/me/work` returns each org's first 10 and its total, which settles the row's open question (DC-2026-11-09, decision B) |
| 0g | Documentation: a guide and a reference | DL-335 to DL-342: `docs/user-guide.md` moved to `docs/behavior-reference.md` (history kept, never shown in the app) and a reader's guide, one page per topic under `docs/user-guide/`, with front matter, groups, and pages; `/docs` a landing page and `/docs/:slug` articles, with the docs nav in the sidebar; the article layout with On this page; `MarkdownView`'s docs mode (callouts, keys, local images; the CSP's `img-src` checked); the guide rewritten for readers. The rule "the reference changes with behavior; the guide only when what a user does or sees changes" in the `checkpoint` and `design-change` skills, the `CLAUDE.md` files, and `docs-consistency`; `user-guide-verifier` checks both (DL-336); every pointer to `docs/user-guide.md` updated. TD-104 is logged for docs-only search |
| 0h | Generated documentation screenshots | DL-343: `wl docs-screenshots` (the e2e stack, `seed --manual-pass` (DL-361), Playwright through a short list of named shots, light and dark WebP in `docs/user-guide/images/`); docs mode shows the `-dark` image in the dark theme; alt text on every image; regenerated at slice verification. Developer tooling, but a checkpoint: it needs S3-C0g's docs mode and images folder (recorded in `DC-2026-11-09-s2-retro-and-ui-polish.md`). With DL-360: `main` without the `--content-wide` cap (the token, route meta `fullWidth`, and its type removed; every statement of the cap rewritten: UI-SHL-7, UI-SHL-11, the shell diagram, the token table, and the developer guide's Side panels); forms keep `--content-narrow`, guide text `--content-prose`; On this page at the right of `main` on a wide screen; e2e: a list page's table and a guide article at a wide viewport. And the owner's feedback on S3-C0g (DL-131): a callout's icon lost its `viewBox`, size, and paths to the sanitizer (DOMPurify checks each attribute against the URL pattern) and drew at 300 by 150; the attributes kept in docs mode, a spec asserting them |
| 0i | Backlog widget spike | DL-344: SVAR DataGrid (row drag, never exercised in the Oct 10 spike, UI-SVR open item 5c) against PrimeVue DataTable's row reorder, on one checklist: pointer drag, the move menu outside the widget, a server-denied move snapping back, keyboard, axe, the token theme audit, ~2,000 rows. Evidence in `docs/spikes/`; the result is a decision-log entry deciding S3-C19 and UI-SVR-2's backlog line. The owner sees a working example of each option (a runnable demo in the spike folder, and screenshots or a short recording in the results) before deciding; no product code |
| 0j | Shell feedback | The sidebar stays put while the page scrolls; browser tab titles (one short pattern, e.g. `WTL-RQ-12 · Waterline`, as a UI-SHL rule); the sidebar says whose items it shows (org vs project, a heading or label); project selector (arrow right-aligned, "All projects" styled apart without the link look, the filter behind a search button); Account's "Change password" a button; the design skill's trial moved to S3-C0n (DL-374); and the owner's decisions after S3-C0h (to be tuned after their UI review): form pages left-aligned at 48rem and a guide article centered at 100ch (DL-367, DL-373, after the owner's look; UI-SHL-7, the token tables in the guide and `docs/ui/tokens.css`, and `frontend/CLAUDE.md`'s form rule), My work at 5 projects per organization and Favorites uncapped, `GET /api/me/work/favorites` removed (DL-368, DL-369, DL-371; backend, the spec tests rewritten, `wl gen-client`), `build.assetsInlineLimit: 0` (DL-370); with the code, every doc that states the old behavior: the API table's My work row, design-doc §11 "My work" and §4's CSP bullet, the screen inventory's My work rows, UI-MD-1, and TD-37 with its line in the slice's tech-debt table (favorites need no "see all"), callout tones (DL-364), guide screenshots opening full size in a new tab and loading lazily (DL-363), table header scope and the guide's id check (DL-366) |
| 0k | Admin pages feedback | Org overview ("Archived projects" heading; an archived project shown as Archived, not its old status; the "Name" line removed; the slug under the title, the owner's "or a better way"); the deactivated marker on people lists reworked, with fixed column widths when shown; workspace users' Role column gains the user's orgs and projects (backend: a memberships summary on the user row, API tests, `wl gen-client`); workspace orgs table gains project and member counts and owners (backend, same); access review ("Why they reach it" renamed; an inherited admin's project role shown as "Admin (inherited)", per Q12h). The org-member add's project step is its own row, S3-C0m (Q12g) |
| 0l | Project & requirements feedback | Project settings (Save restriction in the primary tone, DL-377; Modules per Q12c); add-member dialog (focus on the dialog's title, the list not opening on its own; both add paths default to Member, DL-378); requirements page (the selection hints, the toolbar right-aligned to the table, the title-to-table spacing); "Awaiting approval" on the tree per Q12b (DL-376; backend: a field on `RequirementItem`, which has none today); History and Revisions spacing with a rule between entries; the full page's spacing (title vs description); compare revisions per Q12e; Trash per DL-350, its explanation text removed, the nav link replaced by a Trash link in the Requirements header |
| 0m | Add an org member to projects too | Q12g: the org's add-person form gains an optional last step, a multi-select of the org's projects the actor may add members to, each with a role (Member by default); backend: the add takes the projects, adds each membership through the project service in the same request (each its own audit event; the export-control confirmation where it applies), all or nothing; API and race tests; `wl gen-client`. R2 for this row (DL-379): both org adds take an optional `projects`, the project service doing the add (it calls the org's), each project checked with `project_member.manage`, no new action; the step's list from `GET /api/orgs/{org_id}/member-projects` |
| 0n | Frontend design skill trial | DL-374, Q12i, DL-380: Impeccable 4.8.0, installed by the owner as a Claude Code plugin at local scope in a scratch clone (`docs/spikes/S3-C0n-impeccable/`: its `setup.py`, the supply-chain findings, the checklist), at full strength (its hook, `PRODUCT.md`, `DESIGN.md`, live mode with a development-only CSP allowance in the clone), telemetry and live mode's copy-edit agent off; it's tried with `vue-screen` on the requirement detail panel, its result compared with the current process; the outcome (keep it, with where it sits in the screen process, or drop it) goes through `design-change`, as the git guard's trial did (DL-316). A spike: no product code beyond the trial screen's changes, which the owner keeps or discards |
| 0o | The design trial's outcome | DL-381 to DL-385, from S3-C0n's results (`docs/spikes/S3-C0n-impeccable/results.md`, its F numbers; the trial's code in `results/trial.diff`, re-applied by hand, never merged or cherry-picked). **Impeccable** (DL-381): each developer's install in the developer guide (the pinned marketplace, local scope, the `gitCommitSha` check), its settings in `.claude/settings.json`'s `env` (hook off, telemetry and update checks off; its engine cache its default, `~/.impeccable`, DL-389) and `DESIGN.md` and `.impeccable/` in `.gitignore`, `PRODUCT.md` committed at the repository root (from the trial's, deferring to `docs/ui-design-guide.md`) and `DESIGN.md` not (owner, Nov 17), and `vue-screen`'s new step: it checks `PRODUCT.md` against `docs/ui-design-guide.md` and refreshes it where a rule it names has changed, then runs `/impeccable critique` and `audit` before `ui-reviewer` (owner, Nov 17), first run on this row's screens, confirming the hook stays silent and writes nothing outside `.impeccable/`; anything else goes to the owner. **The trial's kept fixes:** F1 (the split pane's scroll container `relative`, and `frontend/CLAUDE.md`'s rule for every scroll container), F2 (the tree's toggle `shrink-0`), F3 (no raised fill on the tabs and the tree, in the preset), F4 (the separator's drag: the press's default prevented, one pointer, a lost capture reverts, with a real-pointer e2e), F6 (Approval's fields in the details list's pattern), F8 (no-wrap only in the tree's status cell), F9 and F29 (the e2e placed after the 320px test's comment), and `frontend/CLAUDE.md`'s two trial rules (a shared component's new style, a browser default's fix); not F28 (the compact Edit: discarded). **The owner's decisions:** headings shift relative to the content's top heading (DL-382; F7); the split pane from 80rem (DL-383; F5, TD-108; TD-109's width); one note on an empty description, "No description: the requirement has no acceptance criteria." (F11); a warning, never a block, without acceptance criteria in Request approval and Approve by hand (DL-384; F12); the default width leaves the list 30rem (DL-385; F10). The trial's open findings are S3-C0p's. With the code, every doc that states the old behavior: UI-MD-1, `frontend/CLAUDE.md`'s `MarkdownView` level rule, UI-SHL-11, design-doc §3 and §6, the screen inventory, the developer guide's side panels, the behavior reference, the user guide's approvals page and its screenshots, TD-108 and TD-109, and the slice's "Done when" (64rem) |
| 0p | The design trial's open findings: the panel | From S3-C0n's results (F numbers in `docs/spikes/S3-C0n-impeccable/results.md`), after S3-C0o, through `vue-screen` with its Impeccable step (DL-381), on the requirement panel and its full page; frontend only (DL-395): F13, the waiting state reads **Awaiting approval** in the header and on the request, approvers' **Not decided** kept (DL-386); F14, the Approval section's next step (Request approval, Re-request, or an approver's decision) is its one primary button (DL-377) and Approve by hand a quiet secondary action after a separator, its confirmation kept (owner, Nov 17); while a request is pending, Approve by hand's confirmation is in the danger tone and names the approvers it bypasses, and the blocked Request approval sits after the actions that can be taken, its reason beside it (S3-C0o's Impeccable critique, findings 1b and 4; owner, Nov 18); F15, the title a size above its sections (`text-xl` in the panel, `text-2xl` on the page, DL-396) and the acceptance-criteria note muted helper text under the description, not an `Alert`, beside DL-384's warning (DL-395); F16, Open full page, Copy link, and Close after the title on its row (DL-387); F17, edit mode hides the action row, its heading reads "Editing <ID>" (the title only in its field), and the details keep view mode's grid, fields in place of values, with no reflow (DL-395); F18, the empty live region takes no space. With the code, every doc that states the old behavior: UI-SHL-11, UI-FBK-5's approval-request labels, the behavior reference, the user guide's requirements and approvals pages and their screenshots |
| 0q | The design trial's open findings: History and the status menu | F21 (DL-388, DL-395), through `new-area` for the read and `vue-screen` for the screen: History lists the approval requests' activity rows already logged (requested, approved, rejected, cancelled, an approver replaced; approved added by DL-397), each entry carrying its `entity_type` (`ActivityEntry`, `wl gen-client`), on screen as "requested approval", "approved the approval request", "rejected the approval request", "cancelled the approval request", and "replaced approver <A> with <B>"; Change status shows the current status with a check icon, `aria-disabled`, and "(current)", and the line "Approved is set by an approval." With the code: design-doc §6's History and §10's History line, the build plan's "Change log (§10)" note, the behavior reference, the user guide's requirements page and its screenshots |
| 0r | The approver's email, the session time zone, and the stale comments | DL-399: TD-124 (`ApprovalRead` gains the approver's `email`, `wl gen-client`; Approve by hand's confirmation names each bypassed approver with it); the handoff's Package 4 item 1 (the application's database connections set `timezone=UTC` in `connect_args`' `options`, with a test that a connection reports `UTC` for `SHOW timezone`); TD-125 (the four tests it names get explicit, longer limits, each with a one-line reason, DL-398); TD-120 (the three comments say Slice 8 for GitHub, the spec test's with the owner's approval, Nov 23) |
| 0s | Backend robustness | The handoff's Package 4 items 2, 3 and 4 (DL-400): explicit handler registration (`services/wiring.py`); the untested lock (a concurrency test that fails without it, or the line removed); a deadlock (SQLSTATE `40P01`) a 503 with `Retry-After: 1`, TD-83 kept open for Slice 7 (the handoff said Slice 6a, which doesn't exist) |
| 0t | Module choice hidden until a module ships | The handoff's Package 4 item 5 (DL-400); superseding DL-136 in part, recorded in its commit |
| 0u | Tooling | The handoff's Package 4 items 6, 7 and 8 (DL-400): the worker off by default (a Compose profile, back in Slice 7; the handoff said Slice 6a, which doesn't exist; DL-404); the timing test out of the gate (its own CI job, `continue-on-error`), superseding DL-257 and the gating parts of DL-253 and DL-254 (DL-403); the audit lens inlined (DL-405) |
| 1 | Models & migration | `phase`, `workstream`, `task`, `subtask` (schema-doc), one migration; `requirement.workstream_id` (marked Slice 3); `task`'s `(project_id, status, rank)`, `ix_task_assignee_id_status`, `ix_task_reviewer_id_status`; `ix_task_requirement_id`, `ix_task_phase_id` (DL-407); `RestrictionMixin` on `task`; not built: `task.sprint_id`, `milestone_id` (Slice 4), `search_vector` (Slice 6), `task_dependency` (Slice 6, F1); constraint tests; factories |
| 2 | Task rules & actions | `rules/task_transitions.py` (design-doc §5's table: who may make each transition, `allowed_transitions` computed from it), `rules/branch_name.py` (the lowercase ID plus a title slug, design-doc §6; non-ASCII and length handled), the task types allowed per project type (DL-352), all test-first by `spec-test-writer` and mutation-tested; the `task.*`, `subtask.*`, `phase.*`, `workstream.*` actions in the registry, each marked content or management; their matrix rows (export control included) |
| 3 | Phases | `GET/POST /api/projects/{key}/phases`, `GET/PATCH/DELETE …/phases/{id}`, `POST …/phases/{id}/move` (rank among the project's phases); hard delete only while no task references it (422 `in_use`); `status`, dates, and baselines logged (`entity_type = phase`); members and up |
| 4 | Workstreams | `GET/POST /api/projects/{key}/workstreams` (`include_archived`), `GET/PATCH …/workstreams/{id}`, `POST …/move`, `…/archive`, `…/unarchive`; the lead a project member (the project lead's rule); archived hidden from pickers, still shown on items; `workstream_id` on a requirement's `PATCH`, logged, same project |
| 5 | Tasks: create, read, list | `POST /api/projects/{key}/tasks` (the `TA` number, `todo`, reporter = creator, priority `medium`, rank at the bottom, restriction at creation, requirement/phase/workstream in the same project and visible, title and description limits, DL-143); `GET …/tasks` per Q2 (the ranked view, the 2,000 cap with `truncated`; declared filters `status`, `type`, `priority`, `assignee` (with `me` and `__is_null`), `reviewer` (with `me`), `workstream`, `phase`, `requirement`; display sorts `rank` (the default), `number`, `priority`, `due_date`, `updated_at`, and from S4-C15 `status` (the workflow order), `title`, `assignee` (the name); owner, Nov 24, 2026, R2); `GET …/tasks/{number}` with `allowed_actions` and `allowed_transitions`; the project's allowed task types on the project read (DL-352, `wl gen-client`) |
| 6 | Tasks: update | `PATCH …/tasks/{number}` (`version`, 409 when stale; every field in design-doc §6; status through `rules/task_transitions.py`, a denied transition 403, its `is_project_admin` as `authorize()` grants `task.reassign_reporter` (the same in S3-C7; owner, Nov 24, 2026); assignee and reviewer per DL-347, through the shared person check S3-C0v builds (DL-406); reporter reassignment admins only, as requirements, DL-211; every logged field through `log_change()`, §10); `PUT …/tasks/{number}/restriction` (no `version`, as requirements, DL-162) |
| 7 | Task order | `POST …/tasks/{number}/move` (`after_id` or `before_id`, optional `status` for a cross-column drop: status and rank in one request, the transition checked first, nothing saved if denied); rank from `rules/rank.py`; the whole project's task order rewritten in one statement on a tie or past the cap, moves one at a time under the tree's project-row lock (DL-345, closing DL-216), with race tests; TD-73 (the tree's rewrite becomes the same one statement) |
| 8 | Subtasks | `GET/POST …/tasks/{number}/subtasks`, `PATCH/DELETE …/subtasks/{n}`, `POST …/subtasks/{n}/move`; numbers from `task.next_subtask_number` (`allocate_subtask_number`, a direct `UPDATE … RETURNING`, concurrency-tested like `project_counter`); hard delete; members and up; the task read's `subtasks_done` / `subtasks_total` |
| 9 | Delete, restore & trash | `DELETE …/tasks/{number}` (`task.delete`: reporter as member, or admin, design-doc §5), `POST …/restore` (`task.restore`, as `requirement.restore`); subtasks hidden and restored with the task (§9); `GET /api/projects/{key}/trash` across both tables: `TRASH` becomes a union of deleted requirements and tasks (its `type` filter, declared already, gains `task`), newest first, each row's `allowed_actions` |
| 9a | A requirement's linked tasks on its delete | The requirement delete's linked-tasks choice beside `children` (`tasks=detach\|delete`; delete only when the user could delete each task directly, `can_delete_tasks` on the read; each unlink logged `unlinked`; restore re-links nothing); split from S3-C9 (owner, Nov 24, 2026, R3) |
| 10 | Requirement ↔ task reads | `GET …/requirements/{number}/tasks` (the requirement's tasks, for its page and the approver's review panel, DL-196); the tree items' coverage fields (`task_count`, `tasks_done`, DL-199); the tree's filters per DL-351: `status`, `priority`, `workstream`, `reporter` (with `me`), approval state (awaiting approval, approved, not approved), and `has_tasks`; no sorts, the tree keeps rank order (owner, Nov 24, 2026, R2) |
| 11 | My work: tasks | `GET /api/me/work/tasks` (assigned to the user, any status but `done`/`cancelled`) and `GET /api/me/work/reviews` (`in_review`, the user reviewer), each also a section of `GET /api/me/work` with its total, on the two indexes; the summary's `due_soon` count (the user's open assigned tasks with `due_date` before today plus 7 days, overdue included, and the overdue part); export-controlled content and archived projects left out (design-doc §11) |
| 12 | Activity | In the `activity` router: `GET /api/projects/{key}/activity` (cursor-paged, declared filters: entity type, actor, field, date; names resolved server-side, "System" for actorless entries, parents and revisions named as on History, DL-275, DL-276; scoping per Q10); `GET …/tasks/{number}/activity` (the task's History, as the requirement's) |
| 13 | Server-side pickers | `?q=` search on the people candidates the pickers need: `GET /api/projects/{key}/task-person-candidates` (assignee and reviewer, DL-347; `task.update`), `GET /api/projects/{key}/approver-candidates` (everyone §6.2 allows, TD-96; `requirement.update`), and `?q=` with offset paging on the existing `*-candidates` endpoints (TD-41) and the project list (the selector, TD-38); no new action; scoped as their lists (owner, Nov 24, 2026, R2) |
| 14 | CSV export | `GET …/requirements/export.csv` and `GET …/tasks/export.csv`: the list's filters (the tree's per DL-351) and the visible columns (`columns=`), same scoping and cap as the list, formula-injection escaping, a `Content-Disposition` filename with the project key and date |
| 15 | Get started & home numbers | The checklist (design-doc §11, DL-201) computed on the project home read (member besides the first admin, DL-421; a dated phase; a requirement and a task); the per-project hide flag (a column, its migration, `PUT/DELETE …/get-started/hidden`, project admins); headline numbers per Q11 |
| 16 | Filter bar | DL-419: the shared `FilterBar` (search `q`, Add filter, a chip per filter in use with its operator and values in a popover and a named remove, Clear, the URL through `useListQuery`, the result count announced, UI-TBL-2/3), with the enum type (any of, none of) and the toggle; first used on the four people lists, each with search (project members gains `q` on name, email, username: backend, API tests, `wl gen-client`), role where declared, and "Show deactivated" as the bar's last control (TD-97); the Actions column only when a row has an action (TD-102); a UI-TBL rule |
| 16a | Filter bar feedback | The owner's answers at S3-C16's report: Clear (and Clear filters) leaves the toggle alone (DL-420); the bar's controls at one type size; a divider between the popover's operator and its values |
| 17 | Searchable pickers | DL-422: one `PersonPicker` (the add-member dialog's searchable combobox, shared) on S3-C13's endpoints, replacing the 200-row pickers (TD-41): the replacement owner on the workspace and org rosters (a project's roster has no last-owner guard, DL-71), the new org's owner, and the first admin (a **Me** / **Someone else** radio pair, Me chosen, Someone else showing the picker); the approver picker (TD-96) on `approver-candidates`, approvers added one at a time into a list with named Remove buttons, and its `user_id` filter (any of) so Re-request still names those left out (DL-282); the project selector searching `/orgs/{org_id}/projects?q=` on the server, opening on the first page and saying when more match than it shows (TD-38) |
| 18 | Board widget *(provisional)* | The `TaskBoard` wrapper on SVAR Kanban (DL-64; UI-SVR-1 to 7): pinned packages and their licenses, `svar-theme.css`, accessible name, visible and announced selection, server-decided moves (`api.intercept`), the move menu and status control outside the widget; component specs on a fixture; task status, priority, and severity tones (UI guide open item 8) |
| 18a | Picker feedback | The owner's answers at S3-C17's report: `PersonPicker`'s muted last row, "<n> more matches, click to expand", adding the next page (DL-423); `LinkPopover`'s server search announcing its results (DL-424) |
| 19 | Backlog widget *(provisional)* | DL-372: our own wrapper on PrimeVue DataTable's row reorder and virtual scroller (S3-C0i's fixes: the handle column's header named, `datatable.root.borderColor` and `bodyCell.selectedBorderColor` in the preset, the scroller named as the scroll region, one tab stop in the rows), every move to the server first, the move menu outside the table; its component specs |
| 20 | Backlog page *(provisional)* | DL-425: Tasks in the project nav, the task views as tabs with Backlog alone until the board's page (`…/:key/tasks/backlog`); the ranked list per DL-346 on `TaskBacklog`, its move menu (top, up, down, bottom, after…), manual vs display sort (drag and the move menu only in manual); the filter bar with search (`q` over the title on the task list and its export: backend, API tests, `wl gen-client`), the enum filters (status, type, priority), and **Show done and cancelled** last; a minimal read-only task panel in the split pane (ID and title, status, type, priority and severity, assignee and reviewer, description), until S3-C23; the Trash link in the Tasks header (DL-350); Export CSV (S3-C14); the end-to-end spec (TD-138) |
| 20a | Backlog filters: people and references *(provisional)* | DL-419, DL-425, DL-428: the filter bar's user type (assignee, reviewer: `PersonPicker` searching the project members, `GET …/members?q=`, plus a fixed **Me**; the members list gains a `user_id` filter, as approver-candidates', so a chip names the people in a reloaded or shared URL: backend, API tests, `wl gen-client`) and reference type (workstream and phase from their project lists; requirement from the requirements list searched in the browser by ID or title), each with a third operator, **Is empty** (`__is_null`), beside any of and none of (UI-TBL-10); and S3-C20's review answer (DL-131): the task title cell truncates to one line with an ellipsis while the task panel is open, so Priority and Assignee stay in view (Impeccable's proposal (a); the full title in the panel) |
| 21 | Board page *(provisional)* | DL-430: `…/:key/tasks/board`, its tab beside Backlog's (S3-C20): columns per DL-346 (every Done task; Cancelled left off), a cross-column drop through S3-C7 (a denial snaps back with its message), the card's status control, `TaskBoard` (S3-C18) on the page; the backlog's filter bar but Status (search, type, priority, assignee, reviewer, workstream, phase, requirement), the same URL parameters, so a filter carries over between the tabs; no Order (the columns are the project's order) and no Show done and cancelled; a selected card opens the backlog's read-only task panel with **Open** beside the menus (`?open=TA-7`, DL-425, DL-431), for readers too; the Tasks header's Export CSV (what the board shows) and Trash on both tabs; `e2e/svar-known-issues.ts` at the board's first end-to-end axe run, if it finds a SVAR defect CSS can't fix (UI-SVR-7; moved from S3-C18 by the owner, Nov 28, 2026) |
| 21a | Selecting a task opens it | DL-432: on the backlog and the board, from 80rem (the split pane, UI-SHL-11) selecting a task (a click, or Enter or Space on a board card, a click or the keyboard's selection on a backlog row) opens it in the side panel, so the selected task is the open one, and selecting another swaps it; the board's **Open** button goes at those widths; closing the panel keeps the task selected (Move and Change status still act on it) and focus goes back to it. Below 80rem (the panel a modal overlay) selecting only selects, and the backlog's ID and the board's Open open it, as built. The requirement tree is unchanged (DL-264). DL-433: the board spans the page's width, its five columns sharing it (SVAR's flex column layout, a minimum width each, scrolling sideways only below that); the board's **Change status**, **Move**, and **Open** sit on the filter bar's line, at its end, wrapping with it at narrow widths. Specs and the backlog and board e2e at both widths; UI-SVR-6, UI-SHL-11, the guide's Tasks page, the behavior reference |
| 22 | Create task *(provisional)* | DL-434: **New task** in the Tasks header (both tabs) for those who may create tasks (`task.create`): the create dialog (title, type per DL-352, description with `MarkdownEditor`, priority, requirement; no assignee, which is set on the task, S3-C23), expandable to `…/:key/tasks/new` with what was typed, landing on the Tasks tab it came from with the new task open in the side panel (`?open=TA-n`) and selected; "Add task" in a requirement's header actions, on its page and in the requirements side panel, for `task.create` (its requirement pre-filled, landing on the backlog with the task open); the ERP type labels (`bug` → Defect, design-doc §1.1) are built, `taskTypeLabel` (S3-C20, their first use) |
| 23 | Task detail *(provisional)* | DL-436: the task in `ItemPanel`, replacing S3-C20's minimal panel (DL-425), and at `…/:key/tasks/:number` (S3-C0d's header, the panel's **Open full page**): every field shown (type, status, priority and severity, assignee and reviewer, reporter, phase and workstream, dates, estimate and time taken, the requirement or the "No requirement" flag, restriction, branch name; the requirement, phase, and workstream named by the task read, DL-437: backend, API tests, `wl gen-client`), the description through `MarkdownView`; **Edit** (`task.update`) turning title, description, type, priority, and severity into one form saved together (`version`, a 409 prompting a reload), as the requirement's (DL-263), severity for bugs, with its unsaved-edits prompt in the panel (S3-C0d); the status menu from `allowed_transitions`, its own control beside Edit (a refused move says why); **Copy branch name**. And S3-C21a's answers (DL-435): at split widths selecting a task opens it with focus kept on the row or card (the ID and Open still move it to the title); the backlog's Move on the filter bar's line, as the board's (DL-433) |
| 23a | Task detail: people and planning *(provisional)* | DL-436, DL-438: in S3-C23's Edit form, assignee and reviewer (`PersonPicker` on `task-person-candidates`, DL-347; S3-C13), phase and workstream (live ones; a task's archived workstream kept), start and due dates (`DateField`, PrimeVue's `DatePicker`) and estimate and time taken (`NumberField`, its `InputNumber`; DL-411's limits), and the requirement (a link, or none; one in the trash named with a "Deleted" badge, `requirement.deleted` on the read); the reporter stays read-only (TD-144); the restriction through the requirement's dialog (`PUT …/tasks/{number}/restriction`); each change logged as S3-C6 records it |
| 24 | Subtasks & History | DL-439: on the task's detail (panel and page), a Subtasks section after the description (S3-C8's endpoints, `subtask.manage`): the checklist of titles (check off, rename, the reorder menu, delete with confirm), "3 of 5 done" beside its heading (the task read's counts; not on rows or cards), an Add field under the list that clears and keeps focus; then a tab strip with History alone on S3-C12's endpoint, the requirement's History shared and taught the task's fields; a subtask's description waits (TD-145) |
| 25 | Requirement ↔ tasks | DL-440: the requirement's **Tasks** tab after History and Revisions (loaded when opened; each task's ID linking to its page, title, status, assignee, every status in the backlog's order, "2 of 5 done"; Add task stays in the header, DL-434); the approver's review shows the same list, each task opening to its subtasks, read-only (DL-196); the requirement read's `linked_task_count` and `subtree_linked_task_count` (backend, API tests, `wl gen-client`) and the delete dialog's linked-tasks choice, asked only when the delete touches tasks, with their count (design-doc §9; `can_delete_tasks`'s note); the tree's Tasks coverage column, "2 of 5", a dash when none; a restored task's link in Trash to its page; the end-to-end "deleting a requirement with tasks" |
| 26 | Requirement tree filters & CSV *(provisional)* | DL-441: the filter bar's boolean chip (Yes or No, no operator; DL-419) and its search field made optional (the tree takes no `q`); the filter bar on the requirement tree per DL-351 over S3-C10's filters (status, priority, workstream, reporter with Me, approval with "Awaiting approval" per Q12b, has tasks), every branch open while filtered, context ancestors muted ("not a match" for screen readers) and still openable, the move menu off while filtered with a polite note saying so; Export CSV of the matches (S3-C14) |
| 26a | Filters without operators *(provisional)* | DL-442: the filter bar without its operator on every list (any of the values ticked; a link's `…__not` dropped), **None** first and alone for a person or reference filter (`…__is_null`); the bar's yes-or-no type and the tree's Has tasks filter removed; a filtered requirement tree as a flat list of its matches in tree order, each with its parent path, no Expand requirement, Move off with its note; the specs, the e2e (tree and backlog), the behavior reference, and the user guide |
| 26b | Filter fixes and a Tasks filter *(provisional)* | DL-443 and the owner's bug at S3-C26a's report: a requirement's ID in the filtered tree, and an ancestor's in the panel, open the panel over the list as it is (the address's filters kept, as the backlog's ID does); Clear with a match selected reveals it in the whole tree, selected and focused; the parent path set visibly apart from the row's ID and title; the tree's **Tasks** filter, None only (`tasks__is_null` in the address, `has_tasks=false` to the API; chip "Tasks: None"); a divider under None in the popover; the specs, the e2e (the tree's ID kept filtered, Clear revealing the match), the behavior reference, and the user guide |
| 27 | Timeline *(provisional)* | DL-199, DL-444, DL-445: `…/:key/timeline` (Timeline in the project nav, for `phase.view`), the basic Timeline: a table of the project's phases in their order (Name, Status badge, Start, End, Baseline start, Baseline end; a missing date a dash); for `phase.manage`, **New phase** and Edit in one dialog (name, description, dates, baselines, status; `DateField`), each row's ⋯ More actions holding Edit…, the moves (top, up, down, bottom; one its place rules out listed with its reason, as a subtask's), and Delete… with a confirm, a phase still in use refused with why; phase status labels and tones in `labels.ts`; the empty state; specs, the e2e, the user guide |
| 27a | Workstreams *(provisional)* | DL-348, DL-444, DL-445: `…/:key/workstreams` (after Timeline in the nav, for `workstream.view`): a table of the workstreams in their order (Name, Lead with the "Deactivated" badge, description), **Show archived** mixing in the archived with a badge; for `workstream.manage`, **New workstream** and Edit in one dialog (name, description, lead through `PersonPicker` on the project's members), the moves, Archive, and Unarchive in each row's ⋯ More actions (as the Timeline's); the empty state; specs, the e2e, the user guide |
| 28 | Activity page *(provisional)* | DL-419, DL-446: the filter bar's date type (a chip whose popover holds From and To, each optional and inclusive, the days UTC); `…/:key/activity` (Activity in the project nav after Workstreams, for `project.view_activity`): the feed with the filter bar (item type, person with None as System, field, date) over a cursor feed (UI-TBL-9), plain-language entries as on History, each naming its item, a requirement's or task's ID linking to its page; the empty and no-results states; specs, the e2e, the user guide |
| 29 | My work: tasks and summary *(provisional)* | The summary tiles at the top (DL-349): Approvals waiting, Assigned to you, Waiting for your review, Overdue or due this week, each a link to its section with its full text ("2 approvals waiting"), never color alone, a zero shown as such; the two task sections below Approvals, each opening the task; "see all" for every section (TD-37), shown in place (DL-447); design-doc §11 and the user guide updated |
| 30 | Project home *(provisional)* | DL-449: the Get started checklist (ticks, links, hide; shown again from Settings); the current phase (the first active one in the Timeline's order, or "No phase in progress"; a new field on the project read); the headline numbers per Q11, each a link to its filtered list; the status menu in the home's header for `project.update` (Q12f) |
| 31 | Item-ID auto-links *(provisional)* | `{KEY}-RQ-n`, `{KEY}-TA-n(.m)` (and `TC` from Slice 5) linked in `MarkdownView` (DL-144), routed by key; never inside code spans or existing links; XSS-corpus cases added |
| 32 | Saved filters *(nice-to-have; last feature row; the web half provisional)* | Backend: the `saved_filter` table (Q8: per list, per project; `UNIQUE(user_id, project_id, list, name)`), its migration and constraint tests; `GET/POST /api/me/saved-filters`, `PATCH/DELETE …/{id}` (the user's own only); a saved query validated against its list's spec when applied, not when saved. Web (DL-450): the filter bar's Saved filters menu (apply, save, a link to manage them) and Account settings' Saved filters section (rename, delete); saved filters only on project lists (the menu isn't shown on the org and workspace people lists). If the slice runs long, it moves to a later slice through `design-change` rather than being split |
| 32a | Review answers *(provisional)* | DL-448, DL-451: the task's and the requirement's details grouped under labelled headings (classification, people, planning) in view and edit mode, in place of F17's one grid; Workstreams' Archive success message with **Undo** (unarchives, the message saying so); `assignee_name` on My work's task item (`wl gen-client`) and on Waiting for your review's rows; `dismiss(returnTo)` in `useActionFailure` saying "Alert dismissed" (unit test), each view that hand-rolls it moved onto it; the specs, ui-design-guide, design-doc §11, the developer guide, and the user guide |
| 33 | Slice verification | At its start, the ten user-guide screenshots left unstaged since S3-C29 regenerated and committed (DL-452 (4)); the details' first group renamed **Overview** (DL-452 (1): `TaskDetail`, `EditTaskForm`, `RequirementDetail`, `RequirementFields`, their specs, the user guide's tasks and requirements pages); as S2-C22, with the `slice-end` skill's reviewers (`fresh-clone-verifier`, `user-guide-verifier` in both parts, DL-336, `docs-consistency`, `repo-auditor`, then `simplicity-auditor`); `wl docs-screenshots` (DL-343); "Done when" walked through; the owner's manual pass on the DL-320 sheet; the tech-debt review (TD-19, TD-42, TD-64, TD-68, TD-86, TD-100); every `S2-ui-feedback.md` item done or logged; the behavior reference pruned to what no test asserts (DL-393); the retro, including S3-C20's deferred Impeccable proposals (b) a display sort's value as a column, (c) a note that a filtered list's moves place tasks among the shown ones (`docs/reviews/s3/S3-C20.md`; its (d), opening a task selects its row, decided by DL-432), a visible match count on a filtered list (DL-443 (5); UI-TBL-3 announces it only), and a task's and a requirement's details groups, a requirement's one-fact People group among them (DL-452 (2)) |

**Groups** ("Pull requests"), on `s3` with one PR:

| Group | Name | Checkpoints |
|---|---|---|
| 1 | `s3-polish` | 0a–0q, then the outside review's Package 4 and 5 rows from 0r (DL-394, DL-395) (Slice 2 polish, the retro's changes, the spike, the rest of the feedback, the review's fixes); its last row is the review point |
| 2 | `s3-foundations` | 1–4 (models, rules and actions, phases, workstreams) |
| 3 | `s3-tasks` | 5–10 (tasks, order, subtasks, delete and trash, requirement links) |
| 4 | `s3-views` | 11–15 (My work, activity, pickers, CSV, project home) |
| 5 | `s3-web` | 16–33 (saved filters, 32, last) |

**`spec-test-writer`:** S3-C2, S3-C0j (the My work spec tests at 5, DL-368), and each row that adds an action or changes `app/rules/` (S3-C3,
C4, C5, C6, C7 if the rank rule changes, C8, C9, C12 for `project.view_activity`, C15, C32; C5,
C6, C8, and C9 for their targeted rules, owner, Nov 24, 2026); each row confirms it when it
starts.
**`security-reviewer`:** every row from S3-C1 to S3-C15 (routers, authorization, scoping), S3-C0e (the
requirement read's `ancestors`), S3-C0f (My work's cross-project read), S3-C0g (rendered
markdown's docs mode and the CSP's `img-src`), S3-C0j (docs mode's new attributes, DL-363 and DL-366; My work's limit, DL-368; the build's asset inlining, DL-370; the favorites endpoint removed, DL-371), S3-C0k
and S3-C0l (new backend fields), S3-C0m (membership adds), S3-C0o (a third-party plugin and its settings, DL-381), S3-C0q (History's read takes the approval requests' rows, DL-388, DL-395), S3-C0r (the approver's email on the approval read, DL-399), S3-C0s (the error handlers' new 503, DL-400), S3-C0v and S3-C0w (the reporter and approver checks, and the membership code, moved, DL-406), S3-C31 (rendered markdown), S3-C32 (saved filters' backend), S3-C32a (a new field on My work's read, DL-448),
and each web row that adds a route. **`ui-reviewer`:** whenever the diff touches `frontend/` (DL-62).

**Slice verification, from Slice 3:** runs `wl docs-screenshots` (DL-343), and
`user-guide-verifier` in its two parts, the behavior reference followed literally and the guide
checked against it (DL-336); the owner's manual pass on the sheet DL-320 describes.

The table above is the order of work. The plan's fixes, decisions, conventions, each row's
actions, threat-model pass, and the owner's answers are in `docs/reviews/s3/S3-plan.md`.

### Done when
- [ ] (The polish group) An item opened from a list opens beside it at wide widths, the list
      still usable, resizable by mouse and keyboard; leaving unsaved edits asks first; below
      80rem (DL-383) it's the overlay it was.
- [ ] Every page but the top-level ones shows its breadcrumb trail, folding under 40rem.
- [ ] My work lists Favorites, then each organization's first 5 projects you can open (DL-368), with
      hidden projects behind each org's toggle, then approvals; past decisions are gone (DL-349).
- [ ] `/docs` is a landing page and articles for readers, generated screenshots in both themes;
      `docs/behavior-reference.md` holds what no test asserts (DL-393), and `user-guide-verifier` checks both.
- [ ] Pages span the width beside the sidebar (DL-360); a form or settings page is left-aligned at
      `--content-narrow`, and a guide article is centered, its text up to `--content-prose` (100ch)
      (DL-367, DL-373).
- [ ] The eight project pages share `useProjectPage`'s setup; the git guard's trial is decided;
      the manual pass is set up by one command.
- [ ] Every item in `S2-ui-feedback.md` is done or logged.
- [ ] A member creates a task with and without a requirement (the latter flagged), triages it,
      and orders the backlog by drag and by the move menu; a server-denied move snaps back.
- [ ] On the board, a drop into another column changes status and rank in one request; a
      transition the rules deny is refused and the card returns; the status control does the same
      without a drag.
- [ ] The transition table holds for assignee, reviewer, both, neither, and project admin.
- [ ] Subtasks number as `TA-n.m`, never reused after a delete, concurrency-tested.
- [ ] Deleting a requirement offers detach or delete for its tasks, delete only where allowed;
      tasks appear in Trash and restore with their subtasks.
- [ ] Copy branch name gives `wtl-ta-45-sign-in-throttling`.
- [ ] Phases are created, dated, reordered, and deleted only while unreferenced; workstreams
      archived and unarchived; date, status, and workstream changes are logged.
- [ ] My work shows the summary tiles, Favorites, each organization's first 5 projects, then
      approvals, tasks assigned to me, and tasks waiting for my review, with "see all".
- [ ] The project activity feed shows every logged change with filters (scoped by the
      export-control gate like all content; export control itself is on hold, Q10).
- [ ] Every list has the filter bar (a filtered requirement tree showing its matches, each
      with its parent path, DL-442); CSV export holds the list's rows as filtered (a filtered tree's matches, without
      their context ancestors) and escapes formula cells.
- [ ] A saved filter reapplies (S3-C32, unless moved to a later slice).
- [ ] A new project's home shows the Get started checklist to its admins, ticking itself.
- [ ] Item IDs in markdown link to their items.
- [ ] Accessibility: axe passes in component and end-to-end tests (SVAR's known issues listed,
      not hidden); the manual pass finds no unresolved problem.
- [ ] CI is green.

---

## Slice 4 — Workflow and readiness

**Goal:** the Slice 3 retro's actions are checks, not prose; agents work under tighter
guardrails and a fast inner loop; Waterline runs a database of its own that survives, and agents
read and update its tasks with an API token; a Sonnet `builder` agent builds rows from tasks an
Opus orchestrator writes, tried on the UI group; the backend logs with request IDs; the test
suite's API layer is reviewed and its gaps filled; the owner's Slice 3 UI feedback is in; and
Slice 3's carried-over findings are closed (DL-455, DL-458). After this slice the tool tracks its
own build.

**Before starting:** the plan record's open questions (`docs/reviews/s4/S4-plan.md`, Q1 to Q27;
a `Qn` below is one of them) answered by the owner (done, Dec 12, 2026), and the row files'
own questions (`Q-C<n>-<m>`, done Dec 13); `uv run wl audit`
green. Every row is written in full in the plan record's Part 2 (work, requirements, tasks,
tests, consumers, docs, what it leaves out, done when), its full text in its own file,
`docs/reviews/s4/rows/S4-C<n>.md`, which wins over Part 2's summary; the build plan holds the one-line
Includes, and the plan record and Waterline's own instance both hold the rows until the app is
more mature, the repo winning where they differ (DL-462).

**Carry-in tech debt** (Fix by: Slice 4 or an S4 row):

| TD | Row |
|---|---|
| TD-125 | S4-C2 |
| TD-114 | S4-C13 |
| TD-143 | S4-C14a |
| TD-117, TD-147, TD-149 | S4-C15 (TD-149: the value dropped, Q17) |
| TD-107, TD-118, TD-119, TD-144 | S4-C16a |
| TD-145 | S4-C17 |
| TD-109, TD-110, TD-139 | S4-C21 (re-verified by hand, then fixed, kept, or closed by the owner, Q15) |
| TD-19, TD-64, TD-86, TD-116 | S4-C21 (the tech-debt review) |

**Groups** (the owner looks at each group's screens at its review point, A6):

| Group | Rows | Review point |
|---|---|---|
| G1 Guardrails and loop | S4-C1, S4-C2 | after S4-C2 |
| G2 Waterline for Waterline | S4-C3 to S4-C5 | after S4-C5: the owner sees a task created and updated by an agent |
| G3 Hardening | S4-C6 to S4-C11 | after S4-C11 (S4-C8 also stops for the owner's approval of its proposal) |
| G4 UI feedback, the workflow trial (A7) | S4-C12 to S4-C20 (with S4-C14a, S4-C16a) | after S4-C14a, S4-C17, S4-C20 |

**The workflow trial (DL-464):** G4's screen tasks are built by the `builder` agent (Sonnet)
from tasks the orchestrator writes in Waterline's own instance; backend and shared-code tasks are
the orchestrator's, first. A builder row starts after a readiness run returns no questions; a
builder doesn't guess but asks, and during the trial the owner confirms each of the
orchestrator's recommended answers; each row's work log (`docs/reviews/s4/work-logs/`) is
checked by `checkpoint-reviewer` against the diff. A row marked *(auto-continue)* goes on to the
next after its report when every gate is green, every finding is fixed, and nothing is open for
the owner, which a builder's question or a try-out (Q11, Q12) is (DL-393, DL-454 (4)). The trial
stops, and the rest of G4 is built as in Slice 3, if two G4 rows running need a `fix(...)` commit
or an owner's look finds more than five items. The trial ended at S4-C21's retro: DL-477 to
DL-479 replaced these rules for every slice.

### Checkpoints

| # | Checkpoint | Includes |
|---|---|---|
| 0 | Planning | The plan record `docs/reviews/s4/S4-plan.md` from the draft (every section discussed with the owner; each `S3-ui-feedback.md` item mapped to a row or a logged decision; each Slice 4 tech-debt entry placed; the chat handoff applied, its gap report copied to `docs/audit/`); the rows below, each in the retro's row template (A1) with its own file under `docs/reviews/s4/rows/`, the builder's rows to the builder-ready bar; the plan for testing the new workflow (A7); DL-458 to DL-471; the readiness review and `docs-consistency`; docs only (DL-457) |
| 1 | Agent guardrails (H1) | `permissions` in `.claude/settings.json`; `protect_files.py` covers the lockfiles, `.env*`, `.claude/settings.json`, `.claude/hooks/**`; the spec-test freeze; the untrusted-content and two-failed-attempts rules; the PR template; A2's consumer list and A3's fail-first proof in the `checkpoint` skill; `chore:` |
| 2 | Inner loop and gates (H2) | `wl fast`; the xdist test out of the unit tier; the frontend coverage floor raised; the format hook reports lint errors, never blocking (Q6); `wl check` fails on overdue tech debt (A4, O9); TD-125's slow tests; `chore:` |
| 3 | Waterline's own instance | A second Compose project (`waterline-own`) with its own volume, never seeded or wiped; `wl own up/down/backup/restore/admin/seed` (`own up` migrates); `wl manual-pass`, the manual pass on its own stack (DL-454 (5)) |
| 4 | API tokens | `api_token` table, hashed and prefixed, expiring, revocable, resolving to a user; bearer auth beside the session; `wl admin token create/list/revoke`; audit events; `security-reviewer` |
| 5 | The builder agent and the plan's import | `.claude/agents/builder.md` (`model: sonnet`): don't guess, ask through the orchestrator (the owner confirms each answer in the trial), a work log per row checked by `checkpoint-reviewer`, the readiness run; `model:` set on the agents Q3 picks; the task template; the `checkpoint` skill's orchestrator steps; token usage per checkpoint recorded; the orchestrator imports every row into the own instance (those done as done) |
| 6 | Observability: backend (H3) | Request-ID middleware, `configure_logging`, redaction, access log, event names, `request_id` in the error body (`wl gen-client`), job correlation, Compose log rotation; `security-reviewer` |
| 7 | Observability: frontend (H4) | `app.config.errorHandler` and `unhandledrejection`; "Reference: …" in error UI; no client error endpoint (Q9: Slice 8 decides); `ui-reviewer` |
| 8 | Test-suite value review (H5) | Measure `tests/api` (durations, per-test coverage); propose how to cut its time; **stops for the owner's approval**; docs only (`docs:`) |
| 9 | One app for the API tests (H5) | The owner's answer to C8: the API tests' `client` fixture shares one app per test process; no test removed |
| 10 | Testing-plan gaps (H6) | Hypothesis fuzzing over request schemas (no 500s), in `wl check --full` and CI only (Q10); query-count assertions on list endpoints |
| 11 | Shared-code cleanup | `useAnnouncer`; one URL-filter picking helper (the two `chosen` copies); slice-number comments re-numbered (DL-455) |
| 12 | Layout and text *(auto-continue)* | Section spacing and dividers (a guide rule); hint and instruction text removed; A5's `ui-reviewer` checks |
| 13 | Shell and navigation *(auto-continue)* | My work de-selects the project; Favorites in the project selector (`favorite=true` on the org's project list); the org overview reachable from the org name; Members, Activity, Trash as tabs under Project settings (Q23); Access review in ⋯; TD-114 |
| 14 | My work and the org's project list *(auto-continue)* | My work's tiles and counts; projects by status (Q26); "Show archived" on the org's project list (Q24) |
| 14a | Forms and admin lists | Save disabled until changed (four forms); Sessions collapsed; one add-member form (org and project); Owners column; deactivated users' rows; TD-143 |
| 15 | Lists and filters *(auto-continue)* | Saved filters inside Add filter; Expand and Move on the filter line; a list settings menu (Show done and cancelled); the sort, tried live (Q11) and picked by the owner (Dec 18): a Sort by group in Add filter shown as a chip, and sortable column headers in both directions (the task list's sorts gain `status`, `title`, `assignee`); the match count (O7); TD-117, TD-147, TD-149 (dropped); TD-154 (a star on the org's project list, the owner, Dec 18) |
| 16 | Item panel layout *(auto-continue)* | Buttons at the top; tabs set apart; History and Revisions one line each; Compare behind a button; Approve by hand outlined; Approval by status; one actions menu (DL-469) |
| 16a | Item panel: Info and its tech debt *(auto-continue)* | Info condensed, tried live (Q12, O8); `useItemDetail` (simplicity 2); TD-107, 118, 119, 144 |
| 17 | Subtasks and deleting a task | Subtasks as a checklist (Q13 (a)), with a subtask's description (TD-145); a screen deletes a task (DL-454 (2)) |
| 18 | Backlog and board *(auto-continue)* | Bigger Backlog/Board tabs; drag handles; Title then Assignee; one priority display; board tiles; Move and Change status off the board; a task move on an out-of-date view is a 409 (O1) |
| 19 | Timeline and Workstreams *(auto-continue)* | Drag to reorder and `useRowActions` (O2); the "Move to bottom" indent; Start/End vs Baseline (Q14); what a workstream is, on screen and in the guide |
| 20 | Documentation | The humanizer pass over `docs/user-guide/`; collapsible sidebar sections; Previous and Next alike, with arrows (the owner, at review: not a button) |
| 21 | Slice verification | `slice-end`: reviewers (`docs-consistency` and `user-guide-verifier` on Opus, Q3), an Impeccable critique of the changed screens (Q21), TD-109, TD-110 and TD-139 re-verified (Q15), the tech-debt review (TD-19, 64, 86, 116), screenshots, the trial's numbers against Slice 3, the retro, the merge |

### Done when

Written at S4-C21 from what the slice delivered (the owner, Dec 21, 2026); the rows' own Done-whens
are in `docs/reviews/s4/rows/`.

- [ ] Waterline's own instance (`wl own up`) keeps its data across `wl own down` and `up`; no
      other `wl` command seeds or wipes it.
- [ ] A token from `wl admin token create` reads and updates a task with `Authorization: Bearer`;
      a revoked token is a 401, and a bearer request that also sends a cookie is a 401.
- [ ] Every error body carries `request_id`, and an error a screen shows gives it as its reference.
- [ ] My work shows its tiles and counts for open projects only; the org's project list orders
      projects by status, with Show archived and a star on each row.
- [ ] Project settings holds Members, Activity and Trash as tabs; a settings form's Save waits for
      a change.
- [ ] The requirements and task lists keep saved filters inside Add filter and show the match
      count; the task list also shows a sort as a chip with sortable column headers, and keeps Show
      done and cancelled in a list settings menu.
- [ ] The item panel has its buttons on top and one actions menu; a task's subtasks are a
      checklist, and a task can be deleted from its screen.
- [ ] The backlog moves tasks by a drag handle and by Move, and the board by drag; a move made on
      an out-of-date view is refused and the list reloads.
- [ ] Timeline and Workstreams reorder by drag and from the row's menu; a phase past its baseline
      end shows how many days late it is.
- [ ] Documentation's sidebar groups collapse, and Previous and Next look alike.

## Slice 5 — Sprints, milestones, and gates

**Goal:** a project plans its work in sprints, from the backlog to a completed sprint's summary; it
tracks milestones, gates, and releases against their baselines, and signs gates off through
approvals; the Timeline shows the plan as a picture beside its table; a module can be turned off;
and the Slice 4 retro's findings and the owner's UI feedback are in (DL-482).

**Before starting:** the plan record's questions (`docs/reviews/s5/S5-plan.md`, Part 5) answered by
the owner (done, Dec 24, 2026, but for Q11, which only S5-C0m waits for); `uv run wl audit` green.
The plan record's Part 2 holds each row's requirements, endpoints, and actions; the row's tasks are
in `docs/reviews/s5/rows/S5-<row>.md`, which wins where the two differ, and is read against the code
again when the row starts (DL-478, DL-482).

**Carry-in tech debt** (Fix by: Slice 5 or an S5 row):

| TD | Row |
|---|---|
| TD-156 | S5-C0e |
| TD-168, TD-169 | S5-C0h |
| TD-158, TD-159, TD-161 | S5-C0i |
| TD-160 | S5-C0j |
| TD-162, TD-163, TD-164, TD-165 | S5-C0l |
| TD-167 | S5-C10 |
| TD-19, TD-64, TD-86, TD-116, TD-139 | S5-C16 (the tech-debt review and the manual pass) |

**Groups** (the owner looks at each group's screens at its review points):

| Group | Rows | Review point |
|---|---|---|
| G1 Cleanup | S5-C0a to S5-C0e | after S5-C0e |
| G2 Feedback and polish | S5-C0f to S5-C0m | after S5-C0i and S5-C0m |
| G3 Sprints | S5-C1 to S5-C7 | after S5-C5 and S5-C7 |
| G4 Milestones and gates | S5-C8 to S5-C15 | after S5-C11 and S5-C15 |

**Security reviewer:** S5-C0h, S5-C0k, S5-C1, S5-C8, S5-C12 and S5-C12a, and any row the `checkpoint` skill's list
names.

### Checkpoints

| # | Checkpoint | Includes |
|---|---|---|
| 0 | Planning | This record; the build plan's Slice 5 section; the decision-log entries; the readiness review and `docs-consistency`; docs only |
| 0a | Tooling and process deletions | Simplicity 5, 7, 12, 13; one tech-debt regex |
| 0b | One actions menu, one announcer | Simplicity 1, 2, 6; the double clipboard announcement; one person-picker adapter, the Lead picker's search |
| 0c | One side-panel composable | Simplicity 3 |
| 0d | Item services' shared loading and locks | Simplicity 4 |
| 0e | Our own focus tooltip | TD-156 |
| 0f | Tabs, spacing, and forms | One tab style; "No changes to save" on hover and focus; admin-page spacing and columns; My work's rows |
| 0g | Shell and navigation | The organization menu; favorites in the project menu; the project de-selected on Account; Documentation's groups open |
| 0h | Adding people | The "already a member" bug; a way back; Users' missing add; TD-168, TD-169 |
| 0i | Requirements page and filters | The toolbar, the hint, the filter menu; TD-158, TD-159, TD-161 |
| 0j | Item panel and subtasks | The panel's header, tabs, Approval hint, status, More details; subtasks (TD-160) |
| 0k | Restriction: categories hidden, exports marked | The UI hides categories; the CSV header and file name (DL-488) |
| 0l | Smaller list fixes | TD-162, TD-163, TD-164, TD-165; a task count per workstream |
| 0m | Documentation text | The guide pages rewritten |
| 1 | Sprints: table and API | `sprint`; list, create, read, edit, delete |
| 2 | Tasks in sprints | `task.sprint_id`; filter; move into a sprint |
| 3 | Starting and completing a sprint | Start, complete, summary |
| 4 | Sprints page and the module | The page and dialogs; `sprints` ships; the turned-off page |
| 5 | Sprint planning in the backlog | Sprint sections; Move to sprint |
| 6 | The task's sprint, and the sprint filter | Sprint on the task, in Create task, and as a filter |
| 7 | Completing a sprint, and its summary | The complete dialog; the summary page |
| 8 | Milestones: table and API | `milestone`; list, create, read, edit, delete |
| 9 | Tasks in milestones | `task.milestone_id`; filter; progress |
| 10 | Milestones on the Timeline | The table, its dialogs, slippage; phase-order warnings (TD-167); the dialogs' shared code |
| 11 | Milestone page and the task's milestone | Panel and full page; Milestone on the task, lists, and board |
| 12 | Gate approvals: requests | Request, read, cancel, approve by hand |
| 12a | Gate approvals: decisions | Decide, re-open, replacement, My work, the feed |
| 13 | Gate approvals: screens | The Approval section on a gate; My work |
| 14 | The visual timeline | Phases as bars and milestones as markers, read-only |
| 15 | Project home | Current sprint and next milestone; the checklist |
| 16 | Slice verification | `slice-end` |

### Done when

- [ ] A member creates a sprint, fills it from the backlog by drag and by the Move menu, and starts
      it; a second sprint can't be started while one is active.
- [ ] The backlog and the board filter by sprint.
- [ ] Completing a sprint asks where its unfinished tasks go; its summary lists what finished and
      what rolled over.
- [ ] With Sprints turned off, its sidebar entry is gone, its page says it's off, and turning it on
      again brings everything back.
- [ ] Milestones, gates, and releases show on the Timeline with their progress and days late, and in
      the picture above the tables; the lists and the board filter by milestone.
- [ ] A gate is requested, approved, rejected, and re-opened by named approvers, who find it on My
      work; a member can't approve one by editing its status.
- [ ] Adding someone already in the organization says so at the first step.
- [ ] No screen shows restriction categories; an export with anything restricted in it says the
      level in its file name.

## Later slices — placements decided so far

Journey decisions (Oct 6–7, 2026) placed in the slice that builds their feature. These are
notes for each slice's planning, not plans.

- **Slice 9** (DL-155): when `github` ships, whether existing software projects get it turned on
  (DL-136; Sprints: on, DL-483).
- **Slice 6** (DL-487): its planning places the board opening on the active sprint, with a control to
  show every task, and TD-142 with it.
- **Slice 6:** `test_result.assignee_id` (assigning a planned case); "Re-run failed cases"
  (a new run of the `failed` cases, optionally the `blocked` ones, as `not_run` rows, with
  `test_run.source_run_id`; design-doc §8); correcting a result while its run is open, with
  `status` and `actual_result` changes logged (`entity_type = test_result`; design-doc §10);
  My work's test-case section, with `ix_test_result_assignee_id_status` (schema-doc,
  `test_result`).
- **Slice 6** (DL-239): CSV export of the test-case and test-result lists.
- **Slice 6** (DL-199): the requirement tree's test coverage columns (test-case count, latest
  result).
- **Slice 6** (DL-350): the Test cases page gets the Trash link in its header.
- **Slice 6** (DL-195, DL-448): its planning decides what a rejected re-open round does to a
  completed test run's exit sign-off.
- **Slice 7** (`docs/reviews/s3/S3-plan.md`, F1): builds `task_dependency` (schema-doc).
- **Slice 7:** sending a task back from review prompts for an optional comment (design-doc §5,
  "Targeted rules — Task status transitions").
- **Slice 7** (DL-197): comment edit and delete by their authors, with the "edited" marker
  (`comment.edited_at`), and project admins deleting any; the header search bar and its results
  page; the approver's review panel gains the item's comments (DL-196).
- **Slice 8** (DL-471): its planning reviews the bearer-request exemption from the `Origin`
  check: kept, narrowed to the versioned API (DL-460's `/api/v1`) if tokens move there, or
  removed if tokens go.
- **Slice 8** (DL-239; pre-deployment hardening, DL-393): the workspace audit log page (`/workspace/audit`; an actorless event's
  actor shown as "System", DL-275), before the first
  non-local deployment.
- **Slice 8** (DL-460, DL-461): the API's version prefix (`/api/v1`), an additive-only rule with
  a deprecation window, an `openapi.json` diff test failing on a removed or renamed field, and
  the planned rate limiting keyed on the caller (a user, a token); browser error reports to the
  backend decided with log shipping (S4 plan Q9).
- **Slice 9** (DL-393): the system-admin operations screen: a failure indicator and a read-only list of
  failed jobs and webhook deliveries, failed jobs read through a wrapped helper in
  `app/jobs/`, and a `wl admin` command to retry a failed job (design-doc §13, "Operations
  screen").
- **Slice 9** (DL-460): API keys and the public API for outside callers, tied to a named first
  consumer (DL-393); without one by Slice 9's planning, they wait.
