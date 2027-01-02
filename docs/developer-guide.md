# Waterline — Developer Guide

How to set up a workstation, run the project, and add to it. Kept current at every checkpoint;
if a step here is wrong, fixing it is part of the work. The *why* behind the rules lives in
`design-doc.md` and `build-plan.md`; this guide is the *how*.

Where the project stands is the root `CLAUDE.md`'s **Status** (DL-315).

## 1. Workstation setup

### Prerequisites

| Tool | Version | Why |
|---|---|---|
| Git | ≥ 2.31 | Source control |
| Docker + Compose v2 | Docker ≥ 20.10, Compose ≥ 2.24.4 (`wl e2e`'s override uses `!reset` and `!override`), daemon running | The local stack: Postgres, the API, the web dev server, and, with the `jobs` profile, the worker |
| uv | ≥ 0.12 | Python versions, dependencies, and running everything; `uv audit` (`wl audit`) |
| Python | 3.14 | The backend (`uv` installs it: `uv python install 3.14`) |
| Node | 22.x, ≥ 22.18 (with npm) | The frontend's tools (tests, lint, types, client generation) run on the host |
| GitHub CLI (`gh`) | any recent, signed in (`gh auth login`) | The pull-request workflow (section 10): opening PRs and checking CI. Not checked by `wl doctor` |

On Windows, work inside WSL 2 with Docker Desktop's WSL integration enabled, and keep the clone
on the Linux filesystem (not under `/mnt/c`).

### First-time setup

Clone the repository, then work from its root:

```bash
git clone https://github.com/NickVAN7/waterline.git && cd waterline
uv sync --all-packages           # root env: the `wl` CLI, its test/lint tools, pre-commit
uv run wl doctor                 # check the toolchain; fix anything marked ✗ (the pre-commit
                                 # warning clears after `pre-commit install` below)
uv sync --directory backend      # backend env (backend/.venv)
npm ci --prefix frontend         # frontend tools (frontend/node_modules). Its
                                 # vulnerability count includes allowlisted advisories: `wl
                                 # audit` is the gate; don't run `npm audit fix`
(cd frontend && npx playwright install chromium)    # the end-to-end tests' browser
(cd frontend && sudo env "PATH=$PATH" npx playwright install-deps chromium)
                                 # its system libraries, once per machine (apt; `env PATH`
                                 # because sudo resets PATH and won't find an npx installed by
                                 # fnm or nvm); it asks for your password, and only `wl e2e`
                                 # needs it; skip it if they're there: `wl e2e` exiting 127
                                 # means they aren't (see Troubleshooting)
uv run pre-commit install        # git hooks: ruff, Prettier, ESLint, generated files
uv run wl up                     # build and start the stack; applies migrations; the
                                 # first run makes .env (local settings, never committed)
                                 # from .env.example (DL-480): set VITE_PRIMEUI_LICENSE
                                 # in it (below), then `wl up` again
                                 # a second checkout beside yours: `export
                                 # COMPOSE_PROJECT_NAME=<name>` first (section 5)
uv run wl check                  # the commit gate; should be green on a fresh clone
                                 # (`wl check --full` is what CI runs, section 10)
                                 # the first run also mutation-tests the backend
                                 # (no green run recorded yet), so it takes longer
```

Then open <http://localhost:5173>: it sends you to sign in. Build the demo data first ("Demo
data" in section 5) to have someone to sign in as; <http://localhost:5173/status> shows whether
the API and database are up without signing in. Without a browser, `curl
http://localhost:8000/api/health` answers `{"status":"ok","database":"ok"}`.

**The PrimeUI license key** (DL-135): PrimeVue 5 needs the owner's Community License key, or every
page shows an "Invalid PrimeUI License" notice and `wl e2e` (so `wl check --full`) fails on it.
Ask the owner for the key and put it in `.env` as `VITE_PRIMEUI_LICENSE` (never committed; CI has
it as the repository secret of the same name). Vite builds it into the app, so `wl up` after
changing it; it ships in the browser bundle, which is expected. Vite builds every variable whose
name starts with `VITE_` into that bundle, so a secret never gets that prefix. Claude Code's
agents read no `.env` (its deny rules): for their copies, such as `user-guide-verifier`'s, put
the key in the gitignored `.claude/settings.local.json` too, as `"env": {"VITE_PRIMEUI_LICENSE":
"<key>"}`; Compose takes it from the environment (DL-480).

Nothing is installed on the workstation beyond the tools above: Postgres, the API, the worker,
and the Vite dev server run in Docker. Tests and the other `wl` tools run on the host and reach
Postgres on `localhost:${POSTGRES_PORT}`.

The dev containers run as you, not root (TD-11): `wl` passes your user and group IDs to the
images (`HOST_UID`, `HOST_GID`), so anything they write into the mounted source is yours, and
`wl up` creates `frontend/node_modules` before Docker would make that mount point as root.

`wl doctor` exits non-zero if any required tool is missing or too old, and warns (without
failing) if the pre-commit hooks aren't installed; `wl check` fails without them, or on `main`
(its repository-state step, section 11).

## 2. Repository layout

```
backend/        FastAPI app (its own uv project: backend/pyproject.toml, backend/uv.lock)
frontend/       Vue 3 + TypeScript (Vite); its own npm project (package.json, package-lock.json)
docs/           design, schema, build plan, testing strategy, screen inventory, UI design
                guide (ui-design-guide.md, with reference copies in ui/), this guide, the
                behavior reference, the reader's guide (user-guide/: a page per topic,
                images/),
                tech-debt log, decision log, reviews/ (s<n>/: one record per checkpoint;
                design-changes/: one per tooling design change, DL-393), spikes/
tools/cli/      the developer CLI (`waterline` / `wl`), a member of the root uv workspace
pyproject.toml  root uv workspace: makes `wl` and pre-commit runnable from the repo root
docker-compose.yml   the local stack: postgres, migrate, api, web, and worker (`jobs` profile; section 5)
.github/workflows/ci.yml   CI: `wl check --full` on every push to main and every pull request (section 10)
docker/postgres/initdb/   first-start scripts for the postgres container (test database)
.env.example    local settings template; the first `wl up` copies it to .env (gitignored)
.claude/        Claude Code setup: skills (checkpoint, slice-end, test-writer, migration,
                new-area, design-change, vue-screen), agents (checkpoint-reviewer,
                security-reviewer, fresh-clone-verifier, user-guide-verifier,
                docs-consistency, spec-test-writer, row-test-writer, repo-auditor,
                ui-reviewer, simplicity-auditor, builder),
                hooks (see section 11)
```

There are **three Python environments**, deliberately separate:

- `.venv/` (root): the `wl` CLI, its test/lint tools, and pre-commit. Never deployed.
- `backend/.venv/`: the app and its dev tools. Its lockfile is `backend/uv.lock`.
- The backend's dependencies never mix with the CLI's (build-plan, "Developer CLI").

## 3. The developer CLI (`wl`)

Run from anywhere in the repo as `uv run wl <command>` (or `wl <command>` with the root venv
activated). `waterline` is the same program. Every command accepts `--dry-run`, which prints the
underlying commands instead of running them, and stops at the first failing step.

| Command | Does |
|---|---|
| `wl doctor` | Toolchain check: Git, Docker (daemon, Compose), uv, Python 3.14, Node 22, npm, pre-commit hooks (found via `git rev-parse`, so worktrees work; `wl check` fails when `core.hooksPath` is set) |
| `wl check` | The gate before every commit (DL-99): lockfiles up to date, generated client fresh, lint, format check, types, import rules, tests, coverage gates — backend, then frontend, then CLI, whose first step is the repository's state (DL-391: `core.hooksPath` unset, pre-commit's hook installed, not on `main`) — and mutation testing when anything it depends on changed since its last green run (the backend's `app/`, `tests/`, `pyproject.toml`, or `uv.lock`; the hash is kept in `backend/mutants/inputs.sha256`), saying so when it skips it. `--full` is everything CI runs: mutation testing whatever changed, the fuzz tests, then `wl audit`, then `wl e2e`. `--closing <ID>` (the `checkpoint` skill's gate) first fails on any open `docs/tech-debt.md` entry whose Fix by starts with `<ID>` (`S4-C1` isn't `S4-C13`, and a re-target's `S4-C9; was S4-C1` is due at S4-C9 only), `--dry-run` included |
| `wl fast` | The inner loop while working, not a gate: ruff on the changed backend Python, the backend's unit tier (`tests/unit`, no database, one process, no coverage), and `vitest related --run` on the changed files under `frontend/src/`. "Changed" is `git diff --name-only HEAD` plus untracked files git doesn't ignore, deleted ones dropped |
| `wl e2e [args]` | The Playwright end-to-end tests on their own stack: the Compose project `waterline-e2e` (`docker-compose.e2e.yml`: no published database or API port, the web server on `127.0.0.1:5174`, `DEMO_SEED_ENABLED=true`), cleared of anything an earlier run left, built, seeded with `seed --demo`, tested in the `light` and `dark` projects, and always torn down with its volume. Runs beside the dev stack, but only one `wl e2e` at a time: a second run shares the project, and its first step clears the first run's stack. Extra args go to `playwright test` (e.g. `wl e2e sign-in --project light`) |
| `wl docs-screenshots` | Regenerate the guide's screenshots (DL-343): the `wl e2e` stack, seeded with `seed --manual-pass` (DL-361), then Playwright through `playwright.screenshots.config.ts`, which saves each shot in `frontend/e2e/screenshots/guide.shot.ts` as light and dark WebP (1440 by 900) in `docs/user-guide/images/`, and always tears the stack down. Run it at slice verification and whenever a UI change affects a shot; a shot removed from the list leaves its files, which `guide.spec.ts` refuses as unused once no page shows them |
| `wl audit` | Supply-chain gates (needs the network): `uv audit` on `uv.lock` and `backend/uv.lock`, `npm audit` on `frontend/package-lock.json` (both include dev dependencies), and gitleaks over the whole git history. Fails on any known vulnerability not in `audit-allowlist.toml`, or any secret. See "Supply-chain audit" below |
| `wl lint` | Backend: ruff check, ruff format --check, pyright, import-linter. Frontend: ESLint, Prettier --check, vue-tsc. CLI and `.claude/hooks/`: ruff check, ruff format --check, pyright |
| `wl review-copy <dir> [--with-env]` | A throwaway copy of the repository as it is about to be committed: a clone, the uncommitted changes (`git diff HEAD --binary`) applied, and the untracked, non-ignored files; `.env` only with `--with-env`, which also gives the copy a test database of its own (`WATERLINE_TEST_DATABASE=waterline_test_<8 hex>`, DL-392). The reviewers' sabotage copy and `fresh-clone-verifier`'s copy (DL-29). Never changes the repository |
| `wl tokens <since>` | The tokens this repository's Claude Code sessions used since an ISO date or datetime (UTC without an offset): the main session, then each subagent type, then the total. Read from the transcripts in `~/.claude/projects/`; a review record's "Cost" line |
| `wl discard-copy <dir>` | Drops a `--with-env` copy's test databases (its own and its workers') and deletes the copy (DL-392); refuses any other directory |
| `wl test` | All tests with coverage gates |
| `wl fmt` | ruff format and safe ruff fixes (backend, CLI, and `.claude/hooks/`); Prettier and safe ESLint fixes |
| `wl backend check\|lint\|test\|fmt` | The same, backend only |
| `wl backend fuzz` | Generated request bodies to every endpoint that takes one (`pytest -m fuzz`); fails on any 5xx (section 9) |
| `wl backend mutate` | Mutation testing (mutmut) over `app/rules/` and `app/authz/`, from a clean slate; fails on any mutant not killed (section 9) |
| `wl backend test <args>` | pytest with `<args>` passed through, e.g. `wl backend test -k health -x`. A filtered run skips coverage (`--no-cov`), since a subset can't meet the gate, and runs in one process (`-n 0`), so `breakpoint()` works; pass `-n auto` to spread it over workers |
| `wl frontend check\|lint\|test\|fmt` | The same, frontend only (the npm scripts in `frontend/package.json`) |
| `wl cli check` | The same, the developer CLI and the hooks only, after the repository-state step; CI's `cli` job (DL-392) |
| `wl frontend test <args>` | `vitest run <args>`, e.g. `wl frontend test src/api -t network`, without the coverage gate |
| `wl gen-client` | Export `backend/openapi.json` from the code, then generate `frontend/src/api/schema.d.ts` from it. Run after any API change and commit both files |
| `wl up [args]` | `docker compose up --detach --wait --build --renew-anon-volumes`: build the images, start the stack (migrations first), and wait until it's up. Extra args go to compose (e.g. `wl up postgres`). With no `.env`, first makes one from `.env.example`, and never overwrites one (DL-480) |
| `wl down [args]` | `docker compose --profile '*' down`, so the `jobs` worker stops too. Data survives in the named volume; `wl down -v` deletes it |
| `wl logs [service]` | `docker compose logs --follow`, for one service when named (e.g. `wl logs api`) |
| `wl migrate` | `docker compose run --rm --build migrate`: `alembic upgrade head` against the dev database, in the Compose `migrate` service (its image rebuilt first if dependencies changed) |
| `wl backend migration "<message>"` | `alembic revision --autogenerate -m "<message>"` on the host; review the generated file by hand |
| `wl manual-pass [--down]` | The slice's manual pass on its own stack (DL-454 (5)): the `wl e2e` stack cleared, started, and seeded with `seed --manual-pass`, then left running at `http://manual-pass.localhost:5174`; `--down` removes it with its volume |
| `wl own up` | Waterline's own instance ("The own instance" in section 5): build it from the working tree and start it, migrating it; when its database already exists, back it up first (`wl own backup`) |
| `wl own down` | Stop the own instance. Its data stays: it takes no arguments, so no `-v` |
| `wl own backup` | `pg_dump -Fc` of the own database to `~/.waterline/backups/own-<YYYYMMDD-HHMMSS>.dump` |
| `wl own restore <file name>` | Asks first, then backs the current database up (as `wl own backup`) and replaces it with that backup (a file name in `~/.waterline/backups`), the api and web stopped meanwhile. `--yes` skips the question, for tests only |
| `wl own admin <args>` | `python -m app.cli <args>` on the own instance, as `wl admin` |
| `wl own seed [flags]` | Its workspace and first system admin, as `wl seed`; refuses `--demo` and `--manual-pass` |


**App admin commands** (`backend/app/cli.py`, run as `python -m app.cli <command>` in a one-off
container from the api service's image: `docker compose run --rm api ...`, after the migrations):

| Command | Does |
|---|---|
| `wl seed [flags]` | Create the workspace and its first system admin, who is its owner (refused once a workspace exists). Each value comes from its flag, else its environment variable, else a prompt (the password twice); with no terminal, a missing value is an error. Flags and variables: `--workspace-name` (`SEED_WORKSPACE_NAME`), `--workspace-slug` (`SEED_WORKSPACE_SLUG`), `--email` (`SEED_EMAIL`), `--username` (`SEED_USERNAME`), `--name` (`SEED_NAME`); the password has no flag, only `SEED_PASSWORD` or the prompt, since `wl` prints the command it runs. Every value is checked first (slug, username, email, and the password policy), all problems at once |
| `wl seed --demo` | Build the demo dataset instead, workspace and system admin included ("Demo data" in section 5): refused once a workspace exists, and unless `DEMO_SEED_ENABLED=true` (the `.env.example` default; off otherwise, and never on in production, since every demo account has the same public password). Takes no other values |
| `wl seed --manual-pass` | Refused on the dev stack: the manual pass's data goes on its own stack, `wl manual-pass` (DL-454 (5)). There, `seed --manual-pass` builds the demo dataset plus every state the slice's manual pass needs ("Demo data" in section 5); `wl docs-screenshots` seeds its own run of that stack with it (DL-361). Not for `wl e2e`, whose tests count what `--demo` builds |
| `wl admin grant-system-admin <email>` | Give the account the system-admin flag (the only way to; design-doc §4) |
| `wl admin revoke-system-admin <email>` | Take it away, handing over their undecided approvals where the flag was their only access (logged with no actor); refused for the last active system admin |
| `wl admin token create --user <email> --name <name> --days <1–90>` | An API token for that account (DL-460), printed once with its expiry date: store it then, since only its hash is kept. Logged as `api_token_created` with no actor. `wl own admin token create …` makes one on the own instance |
| `wl admin token list [--user <email>]` | Every token (or one account's), revoked and expired ones included: prefix, account, name, created, expires, last used, revoked; never the token |
| `wl admin token revoke <prefix>` | Revoke the token with that prefix at once (`api_token_revoked`); revoking one again says so and changes nothing |

The CLI is a **thin orchestrator**: the real tool configuration is in each project's
`pyproject.toml`, so `uv run pytest` in `backend/` gives the same result as `wl backend test`,
both coverage gates included (the 100% gate on `app/authz/` and `app/rules/` is a pytest hook in
`backend/tests/conftest.py`).

**Supply-chain audit.** `wl audit` first checks that it can reach the advisory databases and
fails with a clear message if it can't; there's no switch to skip it. Then:

- **Python:** `uv audit --frozen` in the root and in `backend/` (all groups, dev included; the
  command is experimental in uv, hence `--preview-features audit-command`).
- **npm:** `python -m waterline_cli.audit npm` runs `npm audit --json` in `frontend/` and fails
  on any advisory the allowlist doesn't name (npm has no ignore option).
- **Secrets:** the manual-stage pre-commit hook `gitleaks-history` scans every commit. The
  `gitleaks` pre-commit hook scans staged changes on every commit. Both use the gitleaks
  version pinned in `.pre-commit-config.yaml`; pre-commit builds it the first time (installing
  Go for that if needed, so the first run needs the network and takes a little longer).

Policy: any known vulnerability fails. To ignore an advisory (only when it can't be fixed yet),
add an entry to `audit-allowlist.toml` (`[[python]]` or `[[npm]]`, with `id`, `reason`, and
`tech_debt`) and the matching tech-debt entry, whose Fix by is the deadline; the docs
consistency tests fail if the entry isn't open or its Fix by has passed. Remove both once the
fix lands. A red audit is fixed before any checkpoint starts, with a `chore(deps):` commit on
the slice branch. A real secret is rotated at once (pushed history is never rewritten); a false
positive goes in `.gitleaksignore` (its fingerprint) with the owner's approval.

**Adding a command:** add a function returning its steps to `tools/cli/src/waterline_cli/steps.py`,
a Typer command in `main.py` that calls `run_steps(..., dry_run=dry_run)`, and a dry-run case in
`tools/cli/tests/test_commands.py`. The `--help` and `--dry-run` tests pick up new commands
automatically.

## 4. Backend architecture

Calls flow one way: **routers → services → repositories → models**. See `build-plan.md`
("Backend architecture", "Feature map") for each layer's responsibilities and
`backend/CLAUDE.md` for the rules that are easy to break.

```
backend/app/
  main.py         create_app(): settings, database, routers (all under /api)
  core/settings.py     Settings (env vars / repo-root .env), TEST_DATABASE_NAME
  core/db.py           engine, sessionmaker, get_session / SessionDep (one transaction per request)
  core/base_model.py   Base, naming convention, IdMixin, TimestampMixin, BaseModel,
                       SoftDeleteMixin, VersionMixin, check_version
  core/enums.py        enum_type (VARCHAR + CHECK enum columns)
  core/errors.py       error format: AppError and its subclasses, ErrorBody, the handlers
  core/request_guard.py   the Origin and JSON-only checks (middleware, before everything else)
  core/migration_filters.py   what Alembic autogenerate ignores (procrastinate's objects)
  core/security.py     password hashing (Argon2id, off the event loop), session tokens
  core/csv.py          CSV export: cell() formula escaping, CsvExport, export_query, csv_response
  core/labels.py       the words a person sees for stored values (exports; matches labels.ts)
  models/ schemas/ repositories/ services/ routers/   one file per aggregate in each
  routers/deps.py      shared router dependencies: SettingsDep, AuthServiceDep, SignedInUserDep,
                       AuthzContextDep, authorized()
  rules/          pure business rules, no database
  authz/          authorize(), the action registry, targets, list scoping (pure: no queries)
  audit/          log_admin_event() (Slice 1, S1-C4) and log_change() (Slice 2)
  jobs/           background jobs: app.py (jobs_app), enqueue.py, task_names.py, tasks/, worker.py
```

- Every route lives under `/api` (including the OpenAPI schema at `/api/openapi.json` and
  interactive docs at `/api/docs`), so the Vite proxy can serve the app and API from one
  origin. The docs are served only when `API_DOCS_ENABLED=true` (the `.env.example` default
  for local dev); the setting defaults to off, and stays off in production.
- `wl up` runs the API in Compose (the `api` service, uvicorn with `--reload` on the mounted
  `backend/`): <http://localhost:8000/api/health>, and the docs at
  <http://localhost:8000/api/docs>. `create_app` is a factory, so settings are read when the
  app starts, not on import. To run it on the host instead (e.g. under a debugger), stop the
  service (`docker compose stop api`) and run
  `uv run --directory backend uvicorn --factory app.main:create_app --reload --no-access-log`.
- **The API's schema is a committed file.** `backend/openapi.json` is exported from the code by
  `python -m app.openapi_export` (no database or `.env` needed) and is the input to the
  frontend's generated types. After any change to a route, schema, or error response, run
  `uv run wl gen-client` and commit `backend/openapi.json` and `frontend/src/api/schema.d.ts`
  with the change. `wl check` (and the pre-commit hooks) fail while either is out of date, and
  neither may be edited by hand.

### Errors

Every error response has one body: `{"code": ..., "message": ..., "details": {...},
"request_id": ...}` (`ErrorBody` in `app/core/errors.py`). Clients branch on `code`, never on
`message`. `request_id` is the response's `X-Request-ID` ("Logging" below).

- **Raise, don't build responses.** Services and repositories raise an `AppError` subclass;
  handlers registered in `create_app` turn it into the response. Never raise FastAPI's
  `HTTPException` or return an error `JSONResponse` from an endpoint.

  | Raise | Status | Default `code` |
  |---|---|---|
  | `NotFoundError` | 404 | `not_found` (also for entities the caller may not see: 404, not 403) |
  | `ForbiddenError` | 403 | `forbidden` |
  | `ValidationFailedError([FieldError(loc, message, type)])`, or `ValidationFailedError.on(loc, message, type)` for one field | 422 | `validation_error` (same `details.fields` shape as request validation) |
  | `ServiceUnavailableError` | 503 | `service_unavailable` |

  Pass a more specific message, `code`, or `details` where the client needs them:
  `ForbiddenError("Change your password first.", code="password_change_required")`. A new kind
  of error is a new subclass with its own status and code.
- **Handled for you:** request validation is 422 `validation_error` with
  `details.fields = [{"loc": [...], "message": ..., "type": ...}]`; an unknown route is 404
  `not_found`; a wrong method is 405 `method_not_allowed`; a deadlock Postgres broke (SQLSTATE
  `40P01`) is 503 `service_unavailable` with `Retry-After: 1`, as the request's transaction was
  rolled back (`operational_error_handler`; interim for TD-83); text the database can't store (a
  NUL, or half a surrogate pair, both valid in JSON) is 422 `validation_error` with one entry that
  names no field (`loc: []`, `unsupported_character`; `unstorable_text_handler`). Any other
  database error is a 500.
- **Constraint violations** (`app/core/constraint_errors.py`): every unique constraint
  declares, in its `info`, either the field error a user gets when they trigger it,
  `info=user_error("email", "taken", "This email is already in use.")`, or `internal_only()`
  when no request should ever violate it (a random token). A mapped violation becomes 422
  `validation_error` on that field (`loc: ["body", "email"]`); an unmapped `IntegrityError` is
  a logged 500. `test_every_unique_constraint_in_the_app_declares_its_error` fails if a new
  unique constraint declares neither. CHECK and foreign-key constraints may declare one too.
  The service still checks first (a clear message, live availability checks): the constraint
  is the source of truth for a race.
- **Anything else** (an exception no handler covers) is 500 `internal_error`, "Something went
  wrong.", with empty `details`: nothing about the error reaches the client. It is logged on the
  server (event `error.unhandled`, logger `app.core.errors`) with its traceback. `UnhandledErrorMiddleware` does this;
  if the response had already started (a streaming response failing midway), the status can't
  change, so the exception is re-raised for the server to log.
- **Stale rows:** a stale save is 409 `stale_version` when the row was changed by someone else,
  and 404 `not_found` when it's gone: deleted, or soft-deleted since this request loaded it (a
  row already soft-deleted when loaded, e.g. one being restored, isn't gone). On a
  non-versioned table a stale row can only mean it's gone. On a versioned table SQLAlchemy
  can't tell the two apart, so `get_session` decides, in one place (`stale_row_error`): a
  `before_flush` hook records the versioned rows each flush writes (and whether each was
  soft-deleted when loaded), and after the rollback it looks them up, then raises
  `StaleRowError` (409) or `NotFoundError` (404). A `StaleDataError` raised outside a
  `SessionDep` request has no handler: it's a 500. `direct_update` returning `None` means the
  row is gone too: raise `NotFoundError`. An error whose table can't be read stays 409 (the
  conservative answer; a test using SQLAlchemy's real wording fails if the wording changes).
- Document an endpoint's error statuses with `responses=ERRORS` (`app/routers/deps.py`: 401,
  403, 404, and 422, each an `ErrorBody`).

### Logging

The rules are design-doc §3's "Logging" (DL-473). In code:

- **Log an event name with fields,** never a formatted message:
  `logger.warning("db.deadlock", extra={"method": ..., "route": ...})`, the logger from
  `logging.getLogger(__name__)`. Names are `<area>.<what happened>`. An extra can't be named
  like a `LogRecord` attribute (`message`, `name`, `args`, `msg`, ...): Python raises a `KeyError`.
- **The route, never the path:** `route_template(scope)` (`app/core/request_context.py`) gives
  `/projects/{key}` (FastAPI leaves the `/api` prefix out of an included router's `path`), or
  `unmatched`.
- **The request ID is added for you** to every line, error body, and job. `RequestContextMiddleware`
  sets it (outermost, so the request guard's 403 and a 500 have it too) and writes the
  `http.request` line once the response is sent: INFO, or WARNING for a 5xx. Outside a request it
  is `-`. Two libraries' lines differ: uvicorn's own (startup, shutdown, its errors) are plain text
  with no ID, and procrastinate's line for a job's end has `-`.
- **Redaction** is by field name, so give a secret's field a name that says what it is, or
  better, don't log it.
- **Settings:** `LOG_LEVEL` (default `INFO`) and `LOG_FORMAT`, `json` (the default) or `text`
  (what `.env.example` and Compose use). `configure_logging` (`app/core/logging.py`) applies them
  in the API and the worker.
- **Find a request:** take the ID from the screen's "Reference: …" (a server error's, UI-FBK-17),
  the response's `X-Request-ID` header, or the error body,
  then `uv run wl logs api | grep <id>`.

### Security helpers

`app/core/security.py`:

- `await hash_password(password)` → an Argon2id hash for storing; `await
  verify_password(hash, password)` → `True`/`False` (a malformed hash is `False`, never an
  error). Both run in a worker thread: always await them, never call argon2 directly.
- `await verify_password_for_unknown_user(password)` → always `False`, after the same hashing
  work: sign-in calls it when the email has no account, so timing doesn't reveal which emails
  exist. `password_needs_rehash(hash)` → whether a stored hash uses older parameters (re-hash
  on a successful sign-in).
- `generate_token()` → a new session token (32 random bytes, 43 URL-safe characters) for the
  cookie; `hash_token(token)` → its SHA-256 hex digest, the only form ever stored.
- `generate_api_token()` → a new API token and its prefix (`wlt_<6 hex>_<43 characters>`, the
  prefix its first 10); `parse_api_token(value)` → the token if it's well-formed, else None.
  Store `hash_token(token)` as for a session.
- Mark tests of security behavior `@pytest.mark.security` (run just those with
  `wl backend test -m security`).

### Authentication

Sign-in, sign-out, and `/me` are in the `auth` area (`routers/auth.py`, `services/auth.py`,
`repositories/auth.py`); design-doc §4 has the rules.

- **The signed-in user:** an endpoint that needs one takes `user: SignedInUserDep`
  (`app/routers/deps.py`). It reads the `__Host-session` cookie, finds a live session (within
  its lifetime and idle timeout, its user active), brings `last_seen_at` up to date at most
  every 5 minutes, and returns the user; otherwise it raises 401 `not_authenticated`. While the
  user must change their password it raises 403 `password_change_required` instead (the forced
  change). Only `/me` takes `UserPendingPasswordChangeDep`, which lets that user through
  (change-password takes its cookie-only twin, `SessionUserPendingDep`, below); sign-out needs no user at all, nor `GET /api/auth/password-policy` (open to
  anyone, DL-91: the requirements, each with its `code`, which is the 422 `type` it prevents,
  a `label`, and its number, from `rules/password_policy.py`). Any other new endpoint takes `SignedInUserDep`.
- **API tokens** (DL-460, design-doc §4): `SignedInUserDep` and `UserPendingPasswordChangeDep`
  also accept `Authorization: Bearer <token>` instead of the cookie, finding a live token (not
  revoked or expired, its user active) and writing `last_used_at` at most once a minute; both at
  once is 401 `ambiguous_credentials`. `AuthRepository.end_access` (deactivation, admin reset,
  "sign out everywhere", email change) deletes the sessions and revokes the user's tokens.
  Endpoints about the sessions themselves take
  `SessionUserDep` (the session list, "sign out other sessions") or `SessionUserPendingDep`
  (change-password), which read the cookie only, so a token there is 401. A bearer request with
  no cookie skips the `Origin` check (DL-471), never the JSON-only check. To try one on the own
  instance: `uv run wl own admin token create --user <email> --name <name> --days 30`, then
  `curl -H "Authorization: Bearer <token>" http://localhost:8100/api/auth/me`.
- **Change password** (`POST /api/auth/change-password`, `current_password` and
  `new_password`): 422 on `current_password` (`incorrect`) or `new_password` (the password
  policy's problems, each its own `type`); on success the session keeps its row but gets a new
  token (a new cookie), the user's other sessions are deleted, `must_change_password` is cleared,
  and `password_changed` is recorded.
- **Password and identifier messages:** `password_errors()`, `identifier_error()`,
  `required_error()`, `email_error()`, and `new_user_errors()` (`app/services/user.py`) turn the
  problems into field errors (`under=` for a nested object, e.g. `("body", "new_owner")`); use
  them wherever a password, username, slug, or new account is set.
- **Accounts an admin creates** (staff, an org's first owner, org members, project members)
  go through `UserService.create_account(actor_id, workspace_id, new, organization_id=...)`:
  validated, `must_change_password` set, `user_created` recorded. Pass the org's ID when the
  account is made through that org (its members, later its projects' members), so its admins see
  the event (design-doc §10.1, "Scope"); the roster does this for org members.
- **Staff and org members share one set of rules** (`app/services/roster.py`, DL-70): the
  email-first add, the create, the owner-only rule for owner and admin roles, stepping down, the
  last-owner guard and handover, and the lock order (the person's projects first, DL-235, then
  the owners' rows; adding an owner takes that lock too, TD-25). A role change or removal also
  hands the person's pending approvals over where it took their access (design-doc §6.2):
  `ApprovalService.lock_projects` before anything else, `replace_for` after the change, as
  deactivation and `revoke-system-admin` do. The workspace and org services each describe their
  roster in a `RosterSpec` and call a `Roster`. Project members are a third roster with no owner role
  (`owner=None`, `manage_admins=None`; DL-71): it uses the list, the email-first add (whose
  `admit` hook adds the project's `outside_org` and `join_org` step, DL-78, and returns any details
for the added event, such as the export-control confirmation, DL-81), and `add_user`; the
  project members service (`ProjectMemberService`, `app/services/project_members.py`, a
  subclass of `ProjectService`, S3-C0w) changes roles and removes members itself. Two adds of one person racing: the
  roster turns the loser's unique violation into `already_member` on the field it used (`loc`,
  DL-80). Project member changes lock the project row first, then the membership.
- **Registered handlers** (below) register when their area's module is imported, at module
  level; `app/services/wiring.py` imports every service module, and `app/main.py`, `app/cli.py`,
  and `app/jobs/worker.py` import it, so no process runs without them. A new service module is
  added there (`tests/unit/services/test_wiring.py` checks the registries from a fresh
  interpreter).
- **Removing a member "with their projects"** calls the handlers registered with
  `register_on_member_removed()` (`app/services/roster.py`), each given a `MemberRemoval`
  (`organization_id` is None for staff). The project area registers one
  (`ProjectMemberService.remove_with_projects`, `app/services/project_members.py`): it removes the person's memberships on the org's (or
  workspace's) projects, archived ones included, clearing a lead, with `via` in each event. Tests
  of what the roster passes stand in for it with the `removals` fixture (`tests/api/conftest.py`).
- **Changing a project's restriction** calls the handlers registered with
  `register_on_restriction_changed()` (`app/services/project.py`), each given the project (its
  new level already set) and the actor. Each item area registers one that lifts its live rows
  stored below the project's level, a call to `lift_items(...)` with its model (requirements and
  tasks, DL-208 to DL-210), so a lower lifts nothing. A content item area also shares
  `check_item_restriction` (the level and categories at creation) and `set_item_restriction`
  (the restriction `PUT`) from `app/services/project.py`, and `check_person` (a person newly
  named on an item) from `app/services/user.py`.
- **An approval request completing or rejected** calls the handlers registered for its entity
  type with `register_on_approved()` and `register_on_rejected()` (`app/services/approval.py`),
  each given the request and the deciding user. An approvable area registers both (the
  requirement area: `RequirementApprovalService.complete_approval`
  (`app/services/requirement_approvals.py`, a subclass of `RequirementService`, S3-C0w), which
  records the approval, and `reject_approval`, which moves a rejected re-open round back to
  `draft`, DL-195); the decision holds the entity's lock.
- **The user check** (`GET /api/workspaces/{id}/user-check`, DL-66) answers one of `email`,
  `username`, or `name`; `suggest_username()` (`app/rules/identifiers.py`) builds the name's
  username, and `UserService.check` adds `-2`, `-3`, … while it's taken.
- **Account actions** (DL-72, DL-73) take a user loaded by `load_user` (`app/routers/deps.py`):
  an `AccountSubject` (the user, their workspace, and their memberships as the rank rule's
  `Account`, from `UserRepository.accounts`). Deactivate, reset password, and sign out everywhere
  are in `AuthService`; reactivate and profile edits in `UserService`. Record their events with
  `UserService.log_account_event`, which writes one per covering org (DL-75). An email change ends
  the user's sessions through the handler `auth` registers with `register_on_email_changed()`.
- **Projects** (`app/services/project.py`, DL-76): a key is normalized with
  `normalize_project_key` (create, the availability check, and the by-key loader `load_project`);
  a taken key is the unique constraint's 422. Update, archive, and unarchive lock the project row
  first (`ProjectRepository.lock`) and check again, so an archive committing meanwhile still
  denies an update. Modules come from `app/rules/modules.py`: the
  type's seed (`seed_modules`), its recommendations, and which modules have shipped (`_SHIPPED`;
  a module's slice adds itself there). The project list's `ListSpec` (`PROJECTS`) and row mapping
  (`item`) live in `app/services/my_work.py`, the lower layer, so the project area can share them;
  an endpoint with other query parameters besides a list's extends its query model
  (`OrgProjectQuery`), since FastAPI reads a query model only as the sole query parameter.
- **My work** (`app/services/my_work.py`): each section's query runs in a savepoint and a
  database error marks it `available: false` (the one sanctioned savepoint-and-continue).
- **Last-owner guards** count active owners (DL-74): lock the owners with `lock_owners` once,
  before the target's row, then compare `active_owners` (both on the workspace and org
  repositories). Postgres keeps the lock on a row that stopped matching, so every owner change
  queues behind the first; locking them again deadlocks with a new owner's own step-down (S3-C0s). A deactivation locks the
  owners of every workspace and org the user belongs to first, so it queues behind a handover
  (TD-27).
- **Updates** of an entity without `version` go through `apply_changes(session, entity,
  values)` (`app/audit/admin_event.py`, TD-57; a versioned one uses `check_version`, whose 409
  the re-read would defeat): it locks and re-reads the row (`FOR NO KEY UPDATE`), sets each value that differs, and
  flushes, so two edits at once compare in turn. Validate before it; the event records what it
  returns, `change_details(changed)`: `{"old": {...}, "new": {...}}`, the changed fields only.
- **Length limits** (DL-143) are `Field(max_length=...)` on the request schemas, from
  `app/schemas/limits.py`; a value over one is FastAPI's 422 `string_too_long` on the field.
- **`ReservedSlug`** isn't returned by any route: `create_app` adds it to the OpenAPI schema's
  components (`_add_schema_components`, `app/main.py`).
- **Error codes:** sign-in returns 401 `invalid_credentials` for an unknown email or a wrong
  password (the same body either way) and 403 `account_inactive` for a deactivated account with its
  correct password; a password over 256 characters is a 422 on `password` (`string_too_long`) before
  any hashing (DL-49), as is a `current_password` over 256 on change password (DL-52). A
  successful sign-in deletes the session the browser sent, if any (DL-53). Sign-out is always 204,
  with or without a session, and clears the cookie.
- **Middleware errors** (DL-54): besides its own responses, every `POST`, `PUT`, `PATCH`, or
  `DELETE` can return 403 `origin_rejected` (no path is exempt yet), and any request whose body
  isn't JSON can return 415 `unsupported_media_type` (`app/core/request_guard.py`). They come before
  routing, so no route declares them in the OpenAPI schema; clients branch on `code` as for any
  error.
- **Session lengths:** `SESSION_IDLE_TIMEOUT` and `SESSION_LIFETIME` in `.env` (ISO 8601
  durations such as `P7D`; defaults 7 and 30 days; Compose passes them to the backend
  services). The idle timeout must be over 5 minutes, the gap between `last_seen_at` writes;
  the app refuses to start otherwise. The test `settings` fixture pins both to the defaults;
  a test of other lengths builds its app from `settings.model_copy(update=...)`. Both are
  checked against the database clock, so tests backdate `last_seen_at` or `expires_at` with
  `func.now() - timedelta(...)`. Expired rows aren't deleted
  yet (the nightly cleanup is TD-14); they're ignored.
- **The `Origin` and JSON-only checks** run in `RequestGuardMiddleware`
  (`app/core/request_guard.py`), before routing: a `POST`, `PUT`, `PATCH`, or `DELETE` whose
  `Origin` doesn't name the request's own `Host` is 403 `origin_rejected`; then any request with
  a body that isn't `application/json` is 415 `unsupported_media_type`. `ORIGIN_EXEMPT_PATHS`
  is empty; adding a path needs the owner's approval (design-doc §4).
- **The cookie** is set with `Secure`, `HttpOnly`, `SameSite=Lax`, and `Path=/` in every
  environment. Reach the dev server at `localhost`: browsers accept a `Secure` cookie over plain
  http only there.

### Authorization

`app/authz/` decides; it never queries (mutation testing runs only database-free unit tests
against it). Design-doc §5 has the rules; the build plan's "Authorization (§5)" the actions.

- **Actions** are registered in `REGISTRY` (`app/authz/actions.py`), one `ActionSpec` each: its
  level, the lowest workspace, org, and project role that grants it, whether it's a mutation,
  `archive_exempt`, for a personal action its `relationship`, `visible` (granted to anyone
  who can see the target, e.g. `org.view` for a project member with no org role), and a targeted
  `rule(ctx, target)` checked after the roles (e.g. `user.check`: an admin role anywhere in the
  target's workspace, DL-68). Each action is marked `access`, content or management (design-doc
  §3.1; the default is content, the closed side, so every management action says so). The
  export-control gate reads it: a content action on an export-controlled project needs an
  explicit `project_membership`, whatever the user's admin level, and `ensure()` makes that
  denial a 404; a personal action needs content access too.
  `explicit_when_export_controlled` makes only the explicit project role grant it on an
  export-controlled project (`project.lower_restriction`, DL-82). Real actions
  are members of
  `Action` (exported as an OpenAPI enum). An area registers its actions in its own checkpoint
  (DL-44); an unregistered action is denied. A project-level action normally sets
  `workspace_role=ADMIN, org_role=ADMIN` (inherited project admin).
- **The context** (`AuthzContext`): the user's system-admin flag and memberships (each org's
  workspace in `org_workspaces`; each project's org, workspace, and `archived` state), loaded once
  per request (`UserRepository.authz_context`; an endpoint takes `ctx: AuthzContextDep`).
- **Targets:** `workspace_target(ws)`, `org_target(org)`, `project_target(project, entity)` (with
  the project's `archived`, `enabled_modules`, and `export_controlled`), and
  `user_target(workspace_id, user_id, account)` for a user (level `user`, DL-73), whose actions
  apply the rank rule to `rank_account(ctx)` (`app/authz/context.py`). A user is seen by
  themselves, the workspace's owners/admins and system admins, and anyone with a membership of
  theirs in scope (`in_scope`, `app/rules/account_rank.py`); otherwise a 404.
- **Checks:** `authorize(ctx, action, target)` → bool; `ensure(...)` raises 404 when the user
  can't see the target or, on an export-controlled project, its content without an explicit
  membership, and 403 when they can but may not act; `allowed_actions(ctx, target)` for a
  single-entity read; `module_enabled(target, module)`.
- **Endpoints on one entity** take `authorized(loader, action, module=...)`
  (`app/routers/deps.py`): `loader` is a dependency returning `(entity, target)` or None; the
  endpoint gets the entity only once the check passes (404 for missing or unseen, then the
  module, then 403). `hide_denial=True` makes every denial a 404 (the access review). A
  requirement's and a task's loaders call `load` and `load_deleted` (the trash) of their services'
  shared base, `ItemService` (`app/services/item.py`), which also locks an item's row
  (`_lock_live`).
- **Lists** scope their query: `project_scope(ctx)` / `org_scope(ctx)` give the `Scope`, and
  `scope_clause(scope, id_column, workspace_column, org_column)` (`app/repositories/base.py`)
  the `WHERE`. A list of content across projects (My work's approvals, tasks, and reviews) takes
  `content_scope(ctx)` instead, and passes `scope_clause` the row's project's
  `export_controlled=` expression (as `ProjectRepository.visible` does): an export-controlled
  project's rows are then reached only through an explicit membership.
- **Tests:** `tests/support/authz.py` has the personas, test-only actions
  (`register_test_actions(monkeypatch)`), a test-only router, and `sign_in_as`;
  `tests/support/content.py` a test-only content router (`register_content_actions`).

### Import rules (enforced)

`import-linter` checks these on every `wl lint` / `wl check`; the contracts are in
`backend/pyproject.toml` under `[tool.importlinter]`:

| Contract | Means |
|---|---|
| Layers | `routers → services → repositories → models`; a lower layer never imports a higher one, directly or indirectly |
| Routers never touch repositories or models | Routers go through a service |
| Rules are pure | `app/rules/` may not reach SQLAlchemy, psycopg, procrastinate, models, repositories, services, routers, jobs, or audit — **directly or indirectly**. Anything a rule needs (e.g. an enum) must live in a module that doesn't import SQLAlchemy |
| authz and audit sit below services | `app/authz/` and `app/audit/` never reach services or routers, directly or indirectly (services call them) |
| Only the worker imports job modules | `app.main`, routers, services, repositories, models, schemas, core, authz, audit, rules, `jobs.enqueue`, and `jobs.app` never import `app.jobs.tasks` or `app.jobs.worker`, directly or indirectly; enqueue by task name. A new top-level `app.*` module is added to this contract's list |
| Jobs never import routers | Jobs reuse services, not HTTP endpoints |
| Service layers: services call lower layers only | Each service is in a layer (`docs/build-plan.md`, "Cross-area rules"); it may import only services in lower layers, directly or through any other module (e.g. `jobs/`), never a same-layer sibling. Reach upward with a registered handler. A new service module is added to its layer in the contract |

`backend/tests/unit/test_import_contracts.py` proves each contract fails on a real violation,
so a contract can't silently stop working. If you add or change a contract, add a violation
case there — including an indirect path (A → B → forbidden) wherever indirect imports matter.

## 5. Database

### The Compose stack

| Service | Runs | Host port |
|---|---|---|
| `postgres` | Postgres 18, data in the `postgres-data` volume | `POSTGRES_PORT` (5432) |
| `migrate` | `alembic upgrade head` once, then exits | — |
| `api` | uvicorn with `--reload`, `backend/` mounted | `API_PORT` (8000) |
| `worker` | the procrastinate worker, `backend/` mounted | — |
| `web` | the Vite dev server, `frontend/` mounted, and `docs/user-guide/` read-only for the Documentation pages (DL-308, DL-335); proxies `/api` to `api` | `WEB_PORT` (5173) |

- `api`, `worker`, and `migrate` share the backend image; `migrate` runs first, and `api` and
  `worker` start only once it has succeeded (the worker can't run without procrastinate's
  schema). So `wl up` always leaves a migrated database. Inside Compose they reach Postgres at
  `postgres:5432`, whatever `POSTGRES_PORT` publishes on the host.
- `wl up` rebuilds the images when their inputs changed (cached otherwise), so a dependency
  change (`uv add`, `npm install`) takes effect on the next `wl up`. It also renews the web
  container's `node_modules` volume from the image; the host's `frontend/node_modules` is a
  separate install, used by the host tools.
- The `worker` starts only with the `jobs` profile: `COMPOSE_PROFILES=jobs uv run wl up` (off
  by default until the job queue's first real job, Slice 8); `wl down` stops it either way.
- The `api` reloads on code changes. The `worker` doesn't: after changing a job or a service it
  calls, restart it (`docker compose restart worker`).
- `wl logs` follows every service's logs; `wl logs api` just one.
- The backend image is named after the Compose project (`waterline-backend`). A second stack
  under another project name (`COMPOSE_PROJECT_NAME`, e.g. a fresh-clone check) gets its own
  image, containers, network, and volumes. It publishes the same host ports, though, so stop the
  main stack first (`wl down`) or change the ports in its `.env`.
- Ports are published on `127.0.0.1` only, so nothing in the stack (the dev database, with its
  public default password, included) is reachable from other machines on your network.

### The own instance

Waterline's own data (its plan, tasks, and the agents' work, from Slice 4) lives on a third
stack beside the dev and end-to-end ones (DL-454): the Compose project `waterline-own`
(`docker-compose.own.yml` over `docker-compose.yml`), with its own containers, network, image
(`waterline-own-backend`), and volume (`waterline-own_postgres-data`). It is never seeded with
demo data and never wiped: only the `wl own` commands name its project, and `wl own down` takes
no `-v`.

| Service | Host port |
|---|---|
| `api` (the image's code, no `--reload`, demo seed and API docs off) | `127.0.0.1:8100` |
| `web` (the Vite dev server, `frontend/` mounted, as on the dev stack) | `127.0.0.1:5273` |
| `postgres` (no test database; `~/.waterline/backups` mounted at `/backups`) | `127.0.0.1:5532` |

- **First time:** `uv run wl own up`, then `uv run wl own seed` (the workspace and your admin
  account, as `wl seed`), then sign in at `http://own.localhost:5273`.
- **Updating it:** `uv run wl own up` again rebuilds it from the working tree and migrates it, so
  the API changes only then. It backs the database up first, every time the volume exists.
- **Backups** are `~/.waterline/backups/own-<YYYYMMDD-HHMMSS>.dump`, written by `wl own backup`,
  by every `wl own up`, and by every `wl own restore` (before it restores). Nothing prunes them or copies them elsewhere.
- **A branch's migration** reaches the own data when `wl own up` runs on that branch. If the
  branch is dropped, restore the latest backup taken before it:
  `uv run wl own restore own-<YYYYMMDD-HHMMSS>.dump` (it asks first). It recreates the whole
  database, so close any other connection to port 5532 first (a `psql`, a database GUI, the
  `jobs` worker): while one is open, the restore stops with an error and changes no data (start the
  app again with `uv run wl own up`, or close the connection and restore again).
- The dev `.env`'s database password is shared, which is acceptable on loopback.
- **Its own hostname:** every stack sets the same session cookie, and a browser shares a
  cookie between ports of one host, so signing in to one stack on `localhost` signs you out of
  another. Use `own.localhost:5273` for the own instance and `manual-pass.localhost:5174` for the
  manual pass (any `*.localhost` name reaches this machine), and `localhost:5173` for the dev
  stack.

### Demo data

`uv run wl seed --demo` fills an empty dev database with a fixed workspace to look at in the
browser (`backend/app/demo.py`; build plan, S1-C13a). The end-to-end tests run on the same data.
To start over: `uv run wl down -v && uv run wl up && uv run wl seed --demo`. It runs only where
`DEMO_SEED_ENABLED=true` (in `.env.example`; an `.env` copied before S1-C13a needs the line
added).

Every account's email is `<username>@harbor.example`, and every password is `harbor-demo`.
The workspace is Harbor Consulting (`harbor`), with two orgs, Acme Manufacturing (`acme`) and
Globex Retail (`globex`). Each step is recorded in the audit log as the person who would take it:
the system admin creates the orgs, each org's owner adds its members, creates its projects, and
archives `LEGACY`, and each lead adds the project's members. Each step is checked against the
permission its endpoint checks, so a step the app would refuse fails the seed.

| Username | Role |
|---|---|
| `admin` | System admin, workspace owner |
| `wendy` | Workspace admin |
| `olivia`, `oscar` | Owner of `acme`, of `globex` |
| `liam`, `lena`, `luke` | Leads (project admins) of `ERP`, `PORTAL`, and the archived `LEGACY` (`acme`) |
| `leo`, `lucy` | Leads of `INV` and `FIN` (`globex`; `FIN` is Confidential, `financial`) |
| `amara`, `ella`, `ivan`, `noah` | Project admin of `ERP`, `PORTAL`, `INV`, `FIN` |
| `ben`, `chloe` | Members of `ERP` and the archived `LEGACY` |
| `finn`, `jade`, `omar`, `priya` | Members of `PORTAL`, `INV`, `FIN`, `FIN` |
| `sam` | Member of both `acme` projects (`ERP`, `PORTAL`) |
| `max` | Member of both `globex` projects (`INV`, `FIN`) |
| `casey` | In both orgs: member of `PORTAL` and `INV` |
| `dev`, `hana`, `kira`, `quinn` | Viewers of `ERP`, `PORTAL`, `INV`, `FIN` |
| `fiona`, `felix` | Members of `ERP` who must change their password at sign-in (one per theme run of the end-to-end flow) |
| `nora` | No memberships: the no-access page |

**For the manual pass**, `uv run wl manual-pass` starts the end-to-end stack at
`http://manual-pass.localhost:5174`, seeded with `seed --manual-pass` instead of `--demo`, and leaves it
running beside the dev stack (`uv run wl manual-pass --down` removes it). It builds the same data plus every state the slice's manual keyboard and screen-reader
pass needs (DL-320), each step again by the person who would take it:

| State | Where |
|---|---|
| Eleven projects in one org | `acme` gains `CRM`, `WMS`, `HRS`, `BIR`, `EDI`, `MOB`, `SRV` (lead `lena`, member `sam`) and `RADAR`: sign in as `olivia` (the owner) to see all eleven, or `sam` for nine |
| An export-controlled project | `RADAR` (lead `liam`, member `ben`) |
| Nested requirements | `PORTAL`'s `RQ-1` › `RQ-2` › `RQ-3`, reported by `finn` |
| Headings, a list, and a long URL in a description, three revisions | `RQ-2`, Sign-in |
| Approval requests: pending, approved, "Approved · modified" | `RQ-4`, `RQ-5`, `RQ-6`, asked by `lena`, approver `ella` (sign in as `ella` for one waiting) |
| Trash items | `RQ-7` deleted alone by `finn`; `RQ-8` with its child `RQ-9` by `lena` |
| A deactivated member | `hana` (a viewer of `PORTAL`), deactivated by `wendy` |
| Tasks, phases, workstreams, a saved filter | `PORTAL`: 60 tasks, more than the backlog draws (`TA-1` to `TA-6` in every status, `finn`'s `TA-1` overdue with a checklist, `TA-2` a bug due soon in review by `ella`, both delivering `RQ-2`); phases Discovery, Build (Active), and Launch; workstreams Web, Mobile, and Legacy integrations (archived); `finn`'s saved backlog filter "My urgent work" |
| A second session | `admin` has one from Firefox on Windows, beside the one you sign in with; it ends after 7 idle days, so seed shortly before the pass |

### Local Postgres

- On **first start with an empty volume** the `postgres` image creates the dev database and
  user from `.env` (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`), and
  `docker/postgres/initdb/` creates the test database, `waterline_test`, owned by the same user.
- Those first-start steps never run again on an existing volume. To start over (or after
  changing the user, password, or init script): `wl down -v && wl up`.
- `POSTGRES_PORT` in `.env` sets both the published port and where the host (tests, `wl backend
  migration`) connects; change it if something else already uses 5432.
- Tables are created only by Alembic, never by hand or with `create_all`: the `migrate` service
  applies migrations on every `wl up`, and `wl migrate` applies a new one while the stack runs.

### Sessions and transactions

- Endpoints get a session with `SessionDep` (`app/core/db.py`). It is **one transaction per
  request**: committed after the endpoint returns and **before** the response is sent (the
  dependency uses `scope="function"`), rolled back on any exception. A failed commit is a 500,
  never a false success.
- Services may `flush()` when they need database-generated values; nothing else commits.
- The one exception to "one session per request" is the health check, which pings on its own
  short-lived session (`SessionMakerDep`) so a dropped connection is reported as 503 instead of
  failing the request's commit.
- Sessions use `expire_on_commit=False`, so objects stay readable while the response is built.

### Models

- App tables subclass `BaseModel` (`app/core/base_model.py`), which gives them:
  - `id`: a UUIDv7 assigned **when the object is constructed**, so it's known before flush.
  - `created_at` / `updated_at`: `timestamptz` from the database clock (`now()`, the
    transaction's start time), `updated_at` refreshed by the ORM on every update. The mapper
    uses `eager_defaults`, so both come back with the INSERT/UPDATE and are readable without
    a lazy load. Never set them by hand.
- A table without an `id` (e.g. a composite primary key) subclasses `Base` with
  `TimestampMixin` instead.
- **If a model defines `__mapper_args__`, merge the mixin's:**
  `__mapper_args__ = {**TimestampMixin.__mapper_args__, "version_id_col": ...}`. Replacing it
  drops `eager_defaults`, and then reading a timestamp after flush fails in async code.
- **Parent and child in one flush:** knowing the parent's `id` early doesn't tell SQLAlchemy to
  insert the parent first. Without a `relationship()` between them, flush the parent before
  adding the child (or add the relationship).
- **Constraint names** come from the naming convention on `Base.metadata`, so leave `name=`
  off except for CHECK constraints, which need a short one:

  | Kind | Pattern | Example |
  |---|---|---|
  | Primary key | `pk_<table>` | `pk_task` |
  | Foreign key | `fk_<table>_<column>_<referred table>` | `fk_task_project_id_project` |
  | Unique | `uq_<table>_<columns>` | `uq_project_workspace_id_key` |
  | Check | `ck_<table>_<name>` | `ck_task_status` |
  | Index | `ix_<table>_<columns>` | `ix_task_project_id` |

- Import every model module in `app/models/__init__.py`, so Alembic autogenerate sees it.

**Enums** (`app/core/enums.py`). Define the enum as a `StrEnum` in `app/enums.py`, which
doesn't import SQLAlchemy (so `rules/` can use it), and map it with `enum_type`, naming it after
the column:

```python
status: Mapped[TaskStatus] = mapped_column(enum_type(TaskStatus, "status"))
```

It's a `VARCHAR(64)` with a CHECK named `ck_<table>_status` that lists the values (`"in_review"`,
not `"IN_REVIEW"`); the ORM rejects other strings before they reach the database. Filter with
members (`Task.status == TaskStatus.DONE`), never string literals. Adding, renaming, or removing a
value needs a hand-written migration (autogenerate doesn't see CHECK changes; see the `migration`
skill).

**Soft delete** (`SoftDeleteMixin`, for `deleted_at` tables). Every ORM `SELECT`, including the
related rows a query loads, hides rows with `deleted_at` set. Trash and restore queries opt in,
as does History's naming of a deleted parent (DL-276):
`select(Task).execution_options(include_deleted=True)` (the key is `INCLUDE_DELETED`). Two
caveats: `session.get()` returns an object already in the session's identity map without
querying (so load by ID with `get_by_id`, below), and raw SQL (`text()`) is never filtered. The
filter also applies to loading a **parent**: a comment whose task is soft-deleted loads with
`comment.task == None`, so trash and restore screens put `include_deleted=True` on the query
that loads the parents too. And the filter reaches related rows only through the query that
loaded the object: loading a relationship on an object no filtered query loaded (one just
created in the session, or loaded with `include_deleted=True`), e.g. `await
session.refresh(task, ["comments"])`, isn't filtered. Load related rows with a query and
`selectinload` instead.

**Optimistic locking** (`VersionMixin`, for `version` tables). List it **before** `BaseModel`:

```python
class Task(VersionMixin, SoftDeleteMixin, BaseModel): ...
```

Every ORM update checks and increments `version`. Update schemas carry the version the client
loaded, and the service calls `check_version(task, payload.version)` before changing anything;
the ORM's own check then catches a write between this request's load and its commit. Both raise
`StaleDataError`, which `get_session` turns into **409** `{"code": "stale_version", ...}` (see
"Errors" in section 4); the UI prompts a reload.

**Direct updates** (`app/repositories/base.py`). Rank moves (with a requirement's parent change,
by a move, a delete's promote, or a restore at the top level, DL-214, DL-215), counters, an item's restriction (DL-168), and a new item's first revision pointer
(DL-207) use `direct_update`, which runs
`UPDATE … RETURNING` outside the unit of work, so it doesn't bump `version` (someone editing the
item's content at the same time doesn't get a 409; a new requirement starts at `version` 1).
Every call says whether `updated_at` moves, with the required `touch_updated_at` keyword
(DL-210): a rank write passes `False` (a display-order change isn't an edit), as do the first
revision pointer and items lifted by a project raise (nobody edited them); a counter write such
as adding a subtask, an item's own restriction change, and a parent change pass `True`. It returns the new values (so `{"next_subtask_number": Task.next_subtask_number + 1}`
works as a counter), or `None` if no row has that id, and writes every changed column onto the
object if the session has it loaded, so it stays readable without a lazy load. A move's rank
writes go through `write_ranks(session, Model, writes)` instead: every row's new rank in one
`UPDATE … FROM (VALUES …)`, `updated_at` held, however many rows a rewrite takes (DL-345, TD-73);
a flat list's move resolves its `after_id`/`before_id` with `anchor_position(...)`
(`app/services/ordering.py`) on the shared `ItemMove` schema (`app/schemas/move.py`).

**List endpoints** (`app/core/lists.py`; build plan, "API conventions", "Lists"). Declare a
`ListSpec` per list: sortable fields (an allowlist; `id` is always the last tiebreaker), the
default sort, `sort_first` (a fixed order ahead of the requested sort, built in the repository
module: the users list's system admins with no workspace role last, DL-188), filters (`Filter(name, column, FilterType.ENUM, enum=...)`, or `CustomFilter` for
a filter on another table, written with `EXISTS`, never a join, so no item repeats: DL-35),
`search` columns for `?q=`, `archived_column` (archived rows hidden, with `?include_archived=true`
or alone with `?archived_only=true`; both at once is a 422 `conflict`, DL-181, DL-182),
`active_column` (a people list's `User.is_active`: deactivated people hidden, with
`?include_deactivated=true`, DL-293), `paging="cursor"` for append-only feeds, and
`paging="ranked"` for a ranked view with declared filters (no `limit` or `offset`; `sort` stays;
the task list, S3-C5). A spec with no `sorts` takes no `sort` at all and keeps its `sort_first`
order (the requirement tree's rank, S3-C10). The router takes `Annotated[SPEC.query_model, Query()]` (unknown
parameters are a 422, and every filter is in the OpenAPI schema) and passes the parsed query to
the service; the **repository** builds a statement already scoped to what the user may see and
calls `fetch_page(...)` (items, `total`, `limit`, `offset`), `fetch_feed(...)` (newest first,
`next_cursor`), or `fetch_ranked(..., cap)` (every match up to the cap, and `truncated`), with `current_user_id` for `me`. A filter marked `restricted=True` (a field only
some users may filter by) and `include_deactivated` (the list's admins only,
DL-294; the roster's `manage` action) apply only when the endpoint passes them in `permitted=` (decided through `authorize()`); otherwise they're a 422
`not_permitted` on the parameter. Response bodies are `Page[ItemSchema]` / `Feed[ItemSchema]`;
`page.with_items(rows)` turns a `PageResult` into the response with the rows built from it.
Parameters by filter type: enum, reference, and user `name` (repeat for any of; a user filter
also takes `me`), `name__not`, `name__is_null`; date `name__lt`, `name__gt`, `name__is_null`;
text `name__contains`; boolean `name`; number `name__gte`, `name__lte`. Examples:
`tests/support/lists.py`.

**CSV export of a list** (`app/core/csv.py`, DL-418; S3-C14). A sibling route `…/export.csv`
with the list's own action and loader, registered **before** the list's `…/{number}` route
(which would read `export.csv` as a number), taking `export_query(SPEC, MyColumn)`: the list's
query model plus `columns=`, a `StrEnum` of the columns in their default order in `app/enums.py`.
The service reads the rows through the same private method as the list (so its filters, scoping,
and cap can't drift), builds a `CsvExport` (file name `{KEY}-<list>-{date}.csv`, headers, each
row's values in `selected(query.columns, list(MyColumn))` order, `truncated`, and `restriction`,
which is `export_restriction(project, rows)` of the rows in the file, DL-488), and the router
returns `csv_response(export)`: UTF-8 with a BOM, CRLF, every value cell through `cell()`
(formula escaping), `Waterline-Truncated: true` when capped, and the restriction in the file name
and `Waterline-Restriction`. Values read as on screen: labels
from `app/core/labels.py` (a new enum member needs its label there, which
`tests/unit/core/test_csv.py` checks, and the same words as the frontend's `labels.ts`), people
by name, items by display ID, an empty cell for nothing.

**Admin events** (`app/audit/admin_event.py`, design-doc §10.1): every admin and security action
calls `log_admin_event(session, action=..., actor_id=..., workspace_id=..., ...)` in the same
request. It adds the row to the session (no flush, no commit), so the event and the change
commit together; the database refuses any later edit. `details` must never hold a password,
hash, or token: a key that names one raises `SecretInDetailsError`.

**Change log** (`app/audit/change_log.py`, design-doc §10): after changing an item, call
`log_change(session, project_id=..., entity_type=..., entity_id=..., action=...,
changed_by=..., field=..., old=..., new=...)` for each logged field (design-doc §10 lists them;
`field` is required for `updated`). Pass enum members, IDs, and dates as they are: the helper
stores them as text; for link events `old`/`new` are the other entity's ID. `changed_by` is None
only when an app CLI command made the change, and `changed_at` is the database's. Like admin
events, it adds the row without flushing or committing, and the database refuses any later edit
or delete (DL-193). An item's history is read through `ActivityService` (names resolved at read
time, DL-160).

**Numbers** (`app/services/numbering.py`, design-doc §3): requirements, tasks, and test cases
get their per-project number from `NumberingService(session).allocate_number(project,
NumberPrefix.TASK)`, inside the request's transaction (a rollback undoes it). One atomic upsert
on `project_counter` locks only that (project, prefix) row until commit, so parallel requests
never collide and other prefixes and the project itself aren't blocked. Subtasks take theirs
from `allocate_subtask_number(task)`: a direct `UPDATE … RETURNING` on
`task.next_subtask_number`, which holds the task's row (two creates take turns), bumps no
`version`, and moves the task's `updated_at`. Never compute `MAX(number) + 1`.

**Get by ID** (`app/repositories/base.py`): `get_by_id(session, Model, id)` is always a query,
never `session.get()`, so the soft-delete filter applies even to an object already in the
session (`include_deleted=True` for trash and restore screens). Repositories use it for every
load by ID. It is **not scoped** to the user's orgs and projects: endpoints reach single
entities only through the load-and-authorize dependency, and any other caller authorizes
before using or returning the row. List and feed queries never use it.

**Restriction** (`RestrictionMixin`, design-doc §3.1; "classification" until S2-C0d, DL-134):
adds `restriction_level` (enum `internal` or `confidential`, nullable: null is the None level) and
`restriction_categories` (`text[]`, default `{}`). The model also adds
`restriction_categories_check(...)` to its `__table_args__` with the categories it allows:
`PROJECT_CATEGORIES` on `project`, `CONTENT_ITEM_CATEGORIES` on content items
(`export_controlled` is project-only in v1). `app/rules/restriction.py` has the effective
restriction (`effective(item, project)`) and whether a change raises or lowers it
(`change(old, new)`; None ranks as Internal). The project service checks an export-control
confirmation with `export_control_confirmation(values, needed=..., members=...)`
(`app/services/project.py`, used by `project_members.py` too): the 422s
`confirmation_required`, `members_changed`, and `confirmation_not_needed`, under the project's row
lock, with the confirmation returned for the audit event (DL-81). `set_restriction` checks its
rights after taking the project's lock, against the project and the caller's own project role
read again under it (`with_current_role`): a removal takes that lock first, so an explicit admin
removed meanwhile can't lower (owner decision, S1-C13 review). An approval decision loads the approver's whole
authorization context again under its locks, and refuses a deactivated account (TD-82), so a
removal, role change, revocation, or deactivation that committed while it waited is seen. Every requirement write checks its right
again once it holds the project, whose row the hold or the tree lock (`lock_tree`) reads again:
a create, edit, restriction change, move, delete, or restore sees an export-control change or archive that committed
while it waited (TD-80).

**Relationships** are always `lazy="raise"`: load what you use with `selectinload` /
`joinedload` in the repository. Touching an unloaded relationship raises instead of emitting
SQL (which async sessions can't do).

**Convention checks** (`tests/unit/core/test_model_conventions.py`) walk every mapped model and
fail if a relationship isn't `lazy="raise"`, a model dropped `eager_defaults=True` (for example
by replacing `__mapper_args__`), a model has a `version` column that isn't checked (for
example `VersionMixin` listed after `TimestampMixin`), or a restrictable model (`project`,
`requirement`, `task`, `testcase`, or one with a `restriction_*` column) doesn't use
`RestrictionMixin`.

### Migrations

- Change the models, then `wl backend migration "add phase"` to autogenerate a revision in
  `backend/migrations/versions/` (named `YYYY_MM_DD_HHMM-<rev>_<slug>.py`, formatted by ruff).
  **Review it by hand**: autogenerate misses some changes (e.g. renames) and can't write data
  migrations. Database functions and triggers aren't in the models at all, so they are always
  written by hand with `op.execute` (e.g. `audit_event`'s append-only trigger), with a
  downgrade that drops them.
- `wl migrate` applies it to the dev database; the test run applies all migrations to the test
  database automatically.
- Never edit a committed migration; add a new one. Every migration must downgrade cleanly.
- There is one migration history: every migration, app tables or infrastructure (such as
  procrastinate's schema), chains after the current head. No branch labels.
- The database URL comes from app settings (`migrations/env.py`), never from `alembic.ini`.
- **Migration checks** run with the tests (so in `wl check`), each on a scratch database:
  every migration upgrades from empty, round-trips (down one step and up again), and
  `alembic check` finds no drift between the models and the migrations. To check drift by hand
  against the dev database: `uv run --directory backend alembic check`.

## 6. Background jobs

Jobs run on procrastinate, with the queue in Postgres (design-doc §13). The rules come from the
S0-C3 spike (design-doc §13, "Transactional enqueue").

### Running the worker

```bash
uv run --directory backend python -m app.jobs.worker
```

It processes jobs until stopped (Ctrl+C or SIGTERM finish the current job first).
`COMPOSE_PROFILES=jobs uv run wl up` runs it as the Compose `worker` service (it doesn't reload:
`docker compose restart worker` after changing a job); run it on the host as above only with
that service stopped. Plain `wl up` doesn't start it: a job enqueued then waits in the queue. The API never opens
a procrastinate connection; only the worker does.

### Enqueueing

- Enqueue **only** through a function in `app/jobs/enqueue.py`, passing the caller's session:
  `await enqueue_ping(session, "hello")`. The job is written in the caller's transaction, so it
  commits or rolls back with the data, and the worker isn't woken until the commit.
- Arguments are IDs and plain values, never ORM objects. Jobs must be idempotent (every queue
  retries).
- Never call procrastinate's `defer_async()` directly: without the caller's connection it uses
  a separate transaction, and a failed request leaves an orphan job behind.

### Adding a job

1. Add its name to `app/jobs/task_names.py`.
2. Write it in a module under `app/jobs/tasks/`, registered with
   `@jobs_app.task(name=task_names.MY_JOB)`, and import the module in
   `app/jobs/tasks/__init__.py`. It accepts `request_id: str = "-"`, which `_defer` sends, and
   sets it while it runs, as `ping` does. Put run-time options (e.g. `retry=`) on the decorator, but
   **defer-time options (`queue`, `priority`, `lock`, `queueing_lock`) only in `enqueue.py`**:
   the API process never registers jobs, so decorator options would apply in the worker but be
   silently ignored when enqueueing. `tests/unit/jobs/test_task_registry.py` checks this for
   every name in `task_names.py`.
3. Add an `enqueue_my_job(session, ...)` function to `app/jobs/enqueue.py` that calls
   `_defer(session, task_names.MY_JOB, ...)`.
4. Test the enqueue function in the rolled-back harness, and the job itself (the job function
   can be called directly; a full worker run needs the `concurrency` fixture).

`enqueue.py` defers by **name** and never imports job modules: jobs call services, often in
higher layers, and the import-linter contract "Only the worker imports job modules" enforces
it.

### procrastinate's schema

- The migration `add procrastinate schema` applies a vendored copy of procrastinate 3.10.0's
  `schema.sql` (`backend/migrations/sql/`), so it never changes when procrastinate does. Its
  downgrade removes every procrastinate object, including queued jobs.
- Autogenerate ignores procrastinate's objects (`app/core/migration_filters.py`).
- **Upgrading procrastinate:** stop the workers, bump the pinned version, then add a hand-written
  migration that applies procrastinate's migration files for the versions in between
  (`procrastinate/sql/migrations/`, in file-name order, vendored under `migrations/sql/`). A
  version's `_pre_` and `_post_` files go in the same migration: v1 deploys with the workers
  stopped, so there's no mixed-version window to split them across. Restart the workers after
  deploying.

## 7. Frontend

Vue 3 (Composition API, `<script setup lang="ts">`), TypeScript strict, Vite, Vue Router, Pinia.
The rules are in `frontend/CLAUDE.md`, and the UI rules in full, by rule ID, in
`docs/ui-design-guide.md`; this section is the how.

```
frontend/src/
  main.ts            imports the styles and mounts createWaterlineApp()
  App.vue            AuthLayout or AppLayout (the route's `meta.layout`) around the router view,
                     keyed by path (a new path is a new page; a query change keeps it), and
                     app/UnhandledAlert.vue, for an error no view handled
  api/client.ts      the configured openapi-fetch `client`, `api()`, `ApiError`, the session hook
  api/schema.d.ts    generated by `wl gen-client`; never edit
  app/               createApp.ts (Pinia, router, PrimeVue, session hook), router.ts, the two
                     layouts (AppLayout is the shell), shell/ (OrgMenu, UserMenu,
                     ProjectSelector, ProjectPages, LinkPopover, SidebarLink), labels.ts
                     (display labels),
                     routeFocus.ts, tip.ts (`v-tip`, an icon button's tooltip),
                     session.ts; unhandledErrors.ts (a component's error or a rejection nobody
                     caught: logged, and UnhandledAlert.vue's
                     alert); guards/auth.ts; styles/ (main.css, tokens.css, base.css);
                     theme/preset.ts (PrimeVue's colors), theme/svar-theme.css
                     (SVAR's, UI-SVR-3)
  components/        shared UI components: Button, Alert, FormAlert, FormField, TextField,
                     SelectField, PasswordField, PasswordRequirements, TemporaryPasswordField,
                     TemporaryPasswordNotice, Badge, EmptyState, ErrorState, Skeleton,
                     Pagination, SuccessStatus, PageHeader, PageTabs (a page's tabs; their look in
                     `tabLook.ts`, UI-SHL-16), ModalDialog, ItemPanel,
                     ConfirmDialog, GroupError, MoreActionsMenu, Icon,
                     NameSlugSettings, FilterBar (a list's search, filters, and toggle,
                     UI-TBL-10),
                     CursorFeed (a cursor-paged feed with "Show more", UI-TBL-9),
                     PersonPicker (the searchable people combobox, DL-422) and
                     RequirementPicker over it (a form's requirements, searched locally),
                     TaskBoard and TaskCard (the board, the only SVAR import, UI-SVR-4),
                     StatusMenu (a Change status menu: a task's, a requirement's, project home's,
                     DL-395, DL-489),
                     ItemActionsMenu (an item's one Actions menu: Edit and ⋯'s actions, R16.8),
                     TaskBacklog (the backlog: DataTable with row reorder, DL-372),
                     DateField and NumberField (PrimeVue's DatePicker and InputNumber on
                     FormField, DL-438)
  composables/       shared logic: useFormErrors, useActionFailure, useAnnouncer, useCopy,
                     useLoad, useListQuery, usePasswordPolicy, useAvailability, useRouteOrg, useSettingsSave,
                     useSignOut, useTheme, usePeopleList,
                     useSplitWidth (the item panel's 80rem split width, DL-383),
                     useItemPanel (a list page's open item: its URL, unsaved edits, delete),
                     useUsernameSuggestion, useWorkspace,
                     temporaryPassword,
                     allowedActions (`allows()`)
  stores/            Pinia stores: currentUser, currentOrg (the current org and project)
  views/<area>/      screens by backend area name, singular: auth/ (sign-in, change password),
                     my_work/, project/ (org project list, project home, the create
                     dialog, the restriction badge and fields, settings, members with
                     the AddMemberDialog picker, the access review), user/ (account
                     settings, access review, the account-action dialogs), workspace/ (staff,
                     orgs, users, settings), org/ (overview, members, settings), roster/ (what staff and
                     org and project members share: `RosterPage`, the list with its row menus, and the add
                     person, change role, and remove dialogs), task/ (the backlog page and its
                     read-only task panel, DL-425); plus status/ and errors/ (404,
                     403, no access)
  test/              helpers for the specs: a11y.ts, api.ts (typed responses), projects.ts,
                     overlay.ts (`stubResizeObserver`, `stubDialog`, `stubWidth`), router.ts,
                     workspace.ts
                     (`mountWorkspaceView`, `mountSignedIn`), org.ts (`mountOrgView`,
                     `mountOrgPages`), picker.ts (`choosePerson`, `typeInPicker`,
                     `openPicker`: a `PersonPicker` or `RequirementPicker`, by its id)
frontend/e2e/        Playwright specs; support/ (a11y.ts, demo.ts)
```

**Routes:** `/` My work; `/sign-in` (signed out only); `/account` (account settings);
`/account/password` (change password, from account settings); `/account/change-password` (the
forced change); `/account/no-access` (a user with no memberships, who is sent there from
everything but account settings and change password); `/status` (open to
anyone); `/workspace/staff`, `/workspace/orgs`, `/workspace/users`,
`/workspace/users/{user_id}/access`, and `/workspace/settings` (workspace administration, DL-104;
`/workspace` goes to staff; anyone without `workspace.view`, or whom the API refuses, gets the
403 page, `ForbiddenView`, saying who to ask, UI-FBK-14);
`/{org_slug}/members` and `/{org_slug}/settings` (org administration, DL-104, for anyone with
`org_member.manage` in the org's `/me` entry; anyone else, or anyone the API refuses with a 403,
gets the 403 page, and an org the API no longer finds, the not-found page, since an org's
existence isn't public, UI-FBK-14);
`/{org_slug}/projects` and `/{org_slug}/projects/{key}` (an org's projects and a
project's home; a stale org slug or a lowercase key is redirected to the project's own; an org
page open when its org's slug changes moves to the new URL, `useRouteOrg`);
`/{org_slug}/projects/{key}/members`, `/{org_slug}/projects/{key}/access`, and
`/{org_slug}/projects/{key}/settings` (a project's members, for anyone who sees it; its access
review, for `project.view_access`; its settings, for whoever `hasSettings`; anyone else gets the
403 page, and the redirects are a project home's, `useProjectPage`);
anything else, the not-found page. Every top-level segment is on the reserved-slug list
(`router.spec.ts` checks it against `ReservedSlug` in `backend/openapi.json`).

- **Running it:** `wl up` serves it at <http://localhost:5173> (the `web` service, hot reload on
  the mounted source). To run Vite on the host instead: `docker compose stop web`, then
  `npm run dev --prefix frontend`; it proxies `/api` to `API_PROXY_TARGET`, default
  `http://localhost:8000` (the `api` service's published port).
- **One origin:** the browser only talks to Vite, which forwards `/api/*` to the API
  (`vite.config.ts`, `changeOrigin` off so the API sees the browser's own `Host` and `Origin`).
  Vite's own CORS handling is off (`server.cors: false`), so cross-origin behaviour, including
  preflights, is decided by the API alone. Every route the router doesn't know shows the
  not-found page; Vite serves `index.html` for any non-file path, so deep links work.
- **Content-Security-Policy** (design-doc §4, DL-142): Vite sends it on every response
  (`contentSecurityPolicy`, `vite.config.ts`): scripts only from our own origin, no plugins, no
  framing; inline styles allowed, since PrimeVue and Vite inject `<style>` tags (DL-246, TD-87).
  Anything that needs another origin (a script, a font, a frame) changes the policy, which is a
  design change. `e2e/csp.spec.ts` checks the header, that the app runs with no violation, and
  that an injected inline script doesn't run. A production server must send the same header.
- **Calling the API:** always through `@/api/client`, typed by the generated schema:

  ```ts
  import { api, ApiError, client } from '@/api/client'

  const health = await api(client.GET('/api/health')) // typed from the schema
  ```

  `client` sends requests to the page's origin with `credentials: 'include'` and JSON bodies.
  `api()` returns the data, or throws an `ApiError` with the response's `status`, `code`,
  `message`, and `details`. When there's no standard body to read, the code is
  `network_error` when the API couldn't be reached (fetch couldn't connect, `status` 0; or
  a proxy answered 502, 503, or 504 without the standard body, which is what Vite sends when the
  API is down) or `unexpected_response` otherwise (`status` 0 for a success whose body isn't
  JSON). Any other failure (e.g. a cancelled request) is rethrown as it is, not wrapped.
  Branch on `code`, never `message`. ESLint rejects `fetch` (bare, `window.`,
  `globalThis.`, `self.`) and `openapi-fetch` imports outside `src/api/`;
  `src/api/lint-rules.spec.ts` proves the rules fire.
- **After an API change:** `uv run wl gen-client`, then use the new types; commit both
  generated files.
- **Signing in and route guards:** `src/app/guards/auth.ts` loads the current user once
  (`GET /api/auth/me`; a 401 means signed out) and sends a signed-out visitor to `/sign-in`
  with `next` (the page they asked for), and a user who must change their password to
  `/account/change-password`. `meta.public` opens a route to anyone, `meta.guest` only to the
  signed out. `next` is used only when it's a path on this site (`safeNext`: one leading `/`,
  never `//` or `/\`). A 401 on any later request (the session ended) or a 403
  `password_change_required` goes through the client's session hook (`onSessionProblem`,
  wired in `src/app/session.ts`), so views never handle either.
- **Forms:** `useFormErrors(labels)` maps a 422's `details.fields` to each field (by the last
  part of `loc`), moves the rest into the form's alert, and builds the screen-reader
  announcement; other failures get our own wording (`FORM_MESSAGES`: retry for a network error,
  reload for a 409). See `src/views/auth/SignInView.vue`.
- **What a polite live region says:** `useAnnouncer()`: `announce(text)` clears `said` and sets it
  after `ANNOUNCE_DELAY_MS`, so a repeat is read again (UI-FRM-6); `quiet()` clears it and cancels
  one still waiting. A component keeps its own timer only when its logic is more than that (words
  worked out when the timer fires, a clear at another moment).
- **A list's URL filters:** `pickFilters(values, valid)` (`src/components/filters.ts`) keeps each
  field's valid values and its None (`__is_null`, DL-442); each view has its own `valid` table.
- **Row and menu actions:** `useActionFailure()` holds the action's alert (its `message`, a
  `count` that re-keys it so the same words are read again, its `alert` ref); the caller reloads
  what the failure changed (permissions, the list, the item), then `show(messageFor(status,
  {403, 404, 409, other}), error)`, which moves focus to the alert when the control that had it has
  gone; `error` gives the alert its `reference` (UI-FBK-17); pass `undefined` when there's none.
  The alert's dismiss calls `dismiss(returnTo)`: the alert goes, "Alert dismissed" is said in
  `said` (shown in the view's polite live region), and `returnTo` puts focus back on the control
  that failed, or where it was (UI-FBK-13, DL-448); `quiet()` stops it at the view's next action,
  so a region shown again after a reload doesn't repeat it. See `src/views/project/TrashView.vue`
  (S3-C0x).
  A view whose failing control isn't a row or menu action uses it too: Sessions' sign out other
  sessions keeps its button and moves focus to the alert itself (DL-454).
- **Styles:** Tailwind v4 utilities from the tokens (`src/app/styles/tokens.css`, a copy of
  `docs/ui/tokens.css`; a new color pair goes in `docs/ui/check_contrast.py`, which `wl check`
  runs against it through a docs consistency test; by hand,
  `python3 docs/ui/check_contrast.py frontend/src/app/styles/tokens.css`). PrimeVue reads the
  same tokens through `src/app/theme/preset.ts`. Dark mode follows the system;
  `data-theme="light"`/`"dark"` on `<html>` overrides it: account settings' Appearance section
  sets it (`useTheme`, kept in `localStorage`, applied by `main.ts` before mounting).
- **Loading a region:** `useLoad(() => api(...))` gives `data`, `error`, `loading`, and `retry`.
  Show `Skeleton` while there's no data (it appears after 300 ms), `ErrorState` (Try again, and
  `:error` for its reference) on an error, mark the region `aria-busy` while loading, and announce "Loading …" and the result
  in a polite live region. A 404 from a record's own read shows `NotFoundView` in place. See
  `src/views/my_work/MyWorkView.vue`.
- **List state in the URL:** `useListQuery({ limit })` reads the page from `?offset=`;
  `linkTo(offset)` is the location of another page, which `Pagination` links to (a
  `nav aria-label="Pagination"` whose Previous and Next stay focusable, `aria-disabled`, at the
  ends). A query-only navigation moves neither focus nor the title (`routeFocus.ts`), so the list
  announces its new count instead. `returnWhenEmpty(page.data)` sends a page that loads empty
  past the first (an old link, or its last row removed) back to the first (TD-58); a page with
  two paged lists names the second's offset apart (`offsetKey`, the org overview's
  `archived_offset`) and each `Pagination` after its list (`label`). Put the polite live region outside the `aria-busy` region:
  screen readers hold back changes inside a busy one. See `src/views/project/OrgProjectsView.vue`.
- **A list's filter bar** (`FilterBar`, UI-TBL-10, DL-419): declare the single-valued
  parameters in `useListQuery`'s `filters` (`q`, a toggle) and the repeated ones in `multi` (an
  enum filter's `role`), read as `filter` and `values`; `filtered()` takes a string or a list
  ('' or [] clears one). A filter has no operator: it's any of its values, so a list never reads
  an old link's `<name>__not` (DL-442). Pass the bar the current values (only ones the list
  knows: drop the rest before the request too), apply its `change` with
  `router.replace(query.filtered(changes))`, and give the no-results state (UI-FBK-8) a Clear
  filters that calls the bar's `clear()` through a template ref. The bar holds no state but the
  typing. A filter whose value may be unset sets `empty`, which lists None first (its
  `<name>__is_null`, in `multi` too, `['true']` to the bar; send the API `true`; a link with
  both None and values is None; a filter of None alone, as the tree's Tasks, declares no
  options and maps its `<name>__is_null` to the API's parameter itself); a person filter passes `search` (the people the
  list may name) and names the ids in the URL itself, as the backlog's do from the members list's
  `user_id` (DL-428), through `useMemberNames`. A
  list without `q` leaves out `searchLabel`, and the bar has no search (DL-441). `emptyLabel`
  renames None for a list ("System" on Activity). A date filter sets `date` (and no options): the
  bar shows From and To, inclusive UTC days, and writes the API's exclusive `<name>__gt` and
  `<name>__lt`, both in `multi` and checked with the bar's exported `isDay` before the request
  (DL-446). A cursor feed's no-results state goes in `CursorFeed`'s `empty` slot. A filter type
  other than these joins with the list that first declares one (DL-419). See `src/views/roster/RosterPage.vue`, `src/views/task/TasksView.vue` for the
  person and reference filters, and `src/views/activity/ActivityView.vue` for the date filter on
  a feed. A list with display sorts passes `sort` (`{ fields, value }`, the fields from
  `labels.ts`, as `TASK_SORTS`): the bar adds a Sort by group to Add filter and shows the sort in
  use as a chip; Clear resets it, and a saved filter keeps it (S4-C15). A widening toggle
  (`toggle`) is a checkbox item in the bar's List settings menu (`ListSettingsMenu`), at its
  end; a page with a count or actions after the bar passes `settingsTo`, a selector for an element
  last on that line, as `TasksView.vue` does (UI-TBL-10); a list without a bar uses that menu on its own, as `OrgProjectsView.vue` does.
- **A success with no other visible trace** (a saved profile) shows `SuccessStatus` under the
  form's buttons, which is visible and polite.
- **Allowed actions:** `allows(entity, 'project.create')` (`@/composables/allowedActions`)
  hides an action the user may never take; the server still checks.
- **Markdown** (UI-MD-1, UI-MD-2): show stored markdown only with `<MarkdownView :source>`,
  the one place `v-html` is allowed (markdown-it with raw HTML off, then DOMPurify; links only
  `http`, `https`, and `mailto`, plus, inside the router on an org page, item IDs (`KEY-RQ-n`,
  `KEY-TA-n(.m)`) as links under the route's org, opened in the app (DL-144); `new-tab` (the
  editor's Preview) opens every link in a new tab; images as links; headings one level down; `- [ ]` task lists as
  marks drawn in tokens, named "Done" or "Not done"). A guide page's body renders at level 0 in
  docs mode (`docs`, `images`; DL-341), never stored content. Edit it with `MarkdownEditor` (`v-model`, `id`, `label`, `error`; Write
  and Preview tabs; `focus()` returns to Write). A new XSS vector goes in
  `MarkdownView.xss-corpus.ts`, which its spec runs through the renderer.
- **The guide** (DL-335 to DL-342): a page is `docs/user-guide/<slug>.md` (the slug is its
  address, `/docs/<slug>`), starting with front matter:

  ```
  ---
  title: Trash
  group: Using Waterline
  order: 6
  description: Delete a requirement, and bring a deleted one back.
  ---
  ```

  `group` is one of Get started, Using Waterline, Administration, or Reference
  (`views/docs/guide.ts`'s `GROUPS`); `order` places it in its group; `description` is its card's
  line and its lead. The body starts at `##`: one section per task, named for it. In the body,
  `> [!TIP]`, `> [!NOTE]`, and `> [!WARNING]` are callouts, `++Esc++` a key, `[Trash](/docs/trash)`
  a link to another page (or `/docs/trash#restore-a-requirement`, a section: its words in
  lowercase, joined by hyphens), and `![What it shows](images/<file>)` an image from
  `docs/user-guide/images/`: a screenshot `wl docs-screenshots` takes, named in
  `frontend/e2e/screenshots/guide.shot.ts` (add a shot there: a name, a demo user, a path), with
  alt text saying what it shows. Leave out route paths, exact messages, and numeric limits: those
  belong in the tests, or in `docs/behavior-reference.md` when no test asserts them (DL-393),
  while the guide changes only when what a user does or sees changes. `guide.spec.ts` checks every page's
  front matter, headings, links, and images (each in light and dark, and none unused).
- **Menus and popovers** come from PrimeVue (`Menu`, `Popover`; UI-STY-3). `LinkPopover` is the
  menu button with a popover of links that the org menu and project selector share; opening
  it moves focus inside (the popover sits at the end of `<body>`, out of the Tab order). A spec
  that opens one stubs `ResizeObserver` (`stubResizeObserver()`, `@/test/overlay`), turns
  transitions back on (`stubs: { transition: false }`, so the overlay's `show` and `hide` events
  fire), waits a tick after mounting before opening it, and unmounts its wrappers
  (`enableAutoUnmount(afterEach)`) before the body is cleared.
- **Dialogs:** `ModalDialog` is the native `<dialog>` (UI-FRM-14): `open()` puts focus on the
  element marked `data-autofocus` (a confirmation's Cancel) or the first field (its title with
  `startOnTitle`, for a first field that opens a list on focus, DL-378), and closing
  returns focus to whatever had it, or to `fallbackFocus` when that's gone (a removed row).
  `MoreActionsMenu` puts focus back on its own button before an action runs, so a dialog it opens
  returns there. Specs call `stubDialog()` (`@/test/overlay`): jsdom has no `showModal()`. A
  confirmation whose action moves focus itself (a navigation) passes `navigates`, so it doesn't
  return focus to its opener a task later (`ConfirmDialog`). A form
  alert's Retry goes through `retryFromSubmit(form, submit)`, which focuses the submit button
  before repeating the action (UI-FRM-7).
- **Breadcrumbs** (UI-SHL-14, DL-327): `Breadcrumbs` takes `crumbs` (`{ label, to?, mono?, icon? }`,
  the last the page itself); `PageHeader` and `RosterPage` take `crumbs`, `ProjectHeader` takes
  `trail` (the crumbs after the project's). A project page's trail starts from `projectCrumbs`
  (`@/app/crumbs`, with `orgCrumb` and `WORKSPACE_CRUMB`). The fold under 40rem is CSS
  (`sm:hidden` on the "…", `max-sm:hidden` on the middle crumbs), so jsdom shows both; its menu
  mounts on first use. A spec's own router needs the routes the crumbs link to, or the crumb's
  `RouterLink` throws: wrap its routes in `withTrailRoutes` (`@/test/router`), which adds a
  placeholder for each one it leaves out; `trail()` (`@/test/trail`) reads the trail back as its
  links and current crumb. A crumb the viewer may never open is left out (DL-358).
- **Side panels** (UI-SHL-11, DL-321 to DL-326, DL-355, DL-356): `ItemPanel` holds its own `<aside>` (the
  split pane at 80rem and wider, DL-383, named by `label`, with the resizing separator; its
  default width leaves `main`'s list 30rem, DL-385, and a drag belongs to the pointer that
  started it, a lost capture reverting it) and `<dialog>`
  (the overlay below), and one teleport that moves the content, its `meta` slot (ID and status, on
  the three buttons' line) and default slot (the item) under its header, between them. The list page calls
  `useItemPanel` in `setup` with `parse` and `format` (its `?open=RQ-7`) and `reload`, and binds
  `panel`, `detail`, `discarding`, `dismiss`, `closed`, and `deleted` in its template; it opens,
  swaps, and closes the panel from the URL (Close goes Back when the entry before is the list
  without it, else replaces). So every way out goes through its route guards, which ask **Discard
  your changes?** while the item's `dirty` is true. The item's view is shared with its full page
  (`RequirementDetail`, with `inPanel`, which teleports its buttons, `StatusMenu` and `ItemActionsMenu`, to
  the box beside the panel's title, `ITEM_PANEL_ACTIONS`; its fields in the forms `RequirementFields`), and tells the list what it shows (`changed`), so the list updates its row
  in place (`RequirementsTree`'s `update()`; the tree's data is a shallow ref) and marks the open
  row (`openNumber`). Specs set the width with `stubWidth(wide)` (`@/test/overlay`; jsdom has no
  `matchMedia`), whose `resize()` crosses the breakpoint. The `<aside>` is teleported to
  `AppLayout`'s column after `main` (`#side-pane`, provided as `sidePane`; in place when mounted
  without the layout), so it runs from under the header to the window's foot and the whole page
  narrows beside it (DL-356); `main` has no width cap on any page (DL-360).
- **Live availability** (UI-FRM-9): `useAvailability(value, noun, check, skip)` debounces, keeps
  only the latest answer, and gives the message for a polite live region under the field; `skip`
  leaves out a value that needs no check (the person's own username).
- **Temporary passwords** (UI-FRM-11): `TemporaryPasswordField` before saving (generated, at
  least the policy's minimum, from `GET /api/auth/password-policy`), `TemporaryPasswordNotice`
  after (shown once, with Copy). A dialog that reopens its form keys it on each opening, so the
  field generates a new password.
- **Admin rosters:** a page gives the dialogs in `views/roster/` a `Roster` (its roles, scope
  words, and endpoints); the dialogs show what the server answers, including the last-owner
  refusal that brings up the replacement-owner picker (DL-59). `AccountActions` holds the account
  dialogs and turns a row into its menu items from the row's `allowed_actions` (DL-102).
- **Adding a screen:** a view in `src/views/<area>/`, a route in `src/app/router.ts` (above the
  not-found route, which must stay last), and a `*.spec.ts` next to it that calls
  `expectNoA11yViolations()` (`@/test/a11y`). Give the page one `h1`, in `PageHeader` with the
  page's primary actions (UI-SHL-8; the auth card's pages use a plain, smaller `h1`, and `/docs`
  the guide's own): navigation sets the title
  to `<short title> · Waterline` (the `h1`'s `data-tab-title`, through `PageHeader`'s `tabTitle` or
  `ProjectHeader`'s `page`, else its text; UI-SHL-9) and moves focus to it. A form page caps its
  form at `--content-narrow` itself: `main` has no cap (UI-SHL-7). A page whose `h1` comes from its data sets
  `meta: { settlesItself: true }` and calls `settlePage()` once it has loaded (see
  `src/views/project/ProjectHomeView.vue`); a reload after a user's action that replaces the page
  (now the not-found or 403 page) calls `replacedPage()` instead, which focuses the new `h1` on a
  visit's first page too.

## 8. Conventions

- **Python 3.14**, pyright **strict**, ruff (rules and line length 100 in `pyproject.toml`).
  No relative imports.
- Files are named by aggregate and the name repeats across layers (`models/task.py`,
  `schemas/task.py`, …). Create a layer's file when its slice needs it, not up front.
- Schemas are Pydantic models separate from the ORM models: `TaskCreate`, `TaskUpdate`,
  `TaskRead`, `TaskListItem`.
- Never hand-edit generated files (`backend/openapi.json`, `frontend/src/api/schema.d.ts`)
  or lockfiles; change dependencies with `uv add` / `uv remove` in the right project, or
  `npm install` / `npm uninstall` in `frontend/`.
- Warnings are errors in tests (`filterwarnings = ["error"]`).

## 9. Testing

Strategy, layers, and gates: `testing-strategy.md`. Layout in `backend/tests/`:

| Folder | For | Example |
|---|---|---|
| `unit/` | Pure code, no database (rules, authz, helpers) | `test_import_contracts.py` |
| `integration/` | Repositories and services against Postgres | `core/test_db.py` |
| `api/` | Endpoints over HTTP | `test_health.py` |
| `factories/` | polyfactory factories, one per model (`TaskFactory` in `task.py`) | `BaseFactory` |
| `support/` | Test-only helpers, e.g. tables for exercising the base model | `models.py` |

- A schema-doc column marked `Added in Slice <n>.` for a slice that isn't finished shows as a
  skipped case of `test_model_column_matches_schema_doc`; nothing else should skip.
- Tests use pytest's `importlib` import mode, so test folders have no `__init__.py` (only the
  importable helper packages `factories/` and `support/` do).
- **Postgres must be running** (`wl up`). Each worker migrates its own test database to head
  once per session (`waterline_test` itself under `-n 0`, or the name in
  `WATERLINE_TEST_DATABASE`, which a `wl review-copy --with-env` copy sets, DL-392); tests never
  touch the dev database.
- **Tests run in parallel** (pytest-xdist, DL-100): `pytest` alone spreads the suite over one
  worker per core, at most 8 (`addopts` in `pyproject.toml`). Each worker drops, recreates, and
  migrates its own database, `waterline_test_gw<n>`, at its start; they stay until the next run
  (`wl down -v` clears them). `-n 0` runs in one process on `waterline_test` (filtered runs do,
  and so does mutmut). Coverage is combined across workers, so the gates are unchanged. A test
  that passes alone but fails in the full run depends on another test's state or order: fix
  the test, never the worker count. Run one full `pytest` at a time per test database: a second
  run on the same one drops the first's worker databases. A review copy's runs use its own
  (`<name>`, and every database named after it: `<name>_gw<n>`, a killed run's scratch ones),
  which `wl discard-copy` drops with the copy (DL-392).
- **Async tests** run on the anyio plugin: mark the module `pytestmark = pytest.mark.anyio`.
  A synchronous test must not use async fixtures.

**Database fixtures** (`tests/conftest.py`). Each test that uses one gets its own connection
inside an outer transaction that is always rolled back, so tests never see each other's data:

| Fixture | Gives |
|---|---|
| `session` | An `AsyncSession` for arranging and asserting; factories persist through it |
| `sessionmaker` | Sessions that join the test transaction (`join_transaction_mode="create_savepoint"`): their commits only release savepoints |
| `connection` / `engine` | The raw connection and the session-scoped test engine |
| `client` (api/) | An `httpx.AsyncClient` on the real app, one per test process (`shared_app`), whose per-request sessions join the test transaction. A test that changes the app itself makes its own with `create_app`. It's built by `api_client(app)` (`tests/support/api.py`) on `https://testserver`, sending `Origin: https://testserver` by default. Build any other client with `api_client` too: httpx won't send the `Secure` session cookie over `http://`, and a mutation without the `Origin` is a 403 |
| `settings` | `Settings` from the environment, with API docs on and the session lengths pinned to their defaults |

```python
pytestmark = pytest.mark.anyio


async def test_health_reports_database_ok(client: AsyncClient) -> None:
    response = await client.get("/api/health")

    assert response.status_code == 200
```

**Factories** (`tests/factories/`). Subclass `BaseFactory[Model]` with `__model__ = Model`,
then `await TaskFactory.create_async(status=...)` in a test that uses `session`. `BaseFactory`
persists with `flush` (never commit), leaves `id` and database-set timestamps to the model, and
is reseeded from a fixed seed before every test, so generated values are reproducible. Set any
value the test depends on explicitly.

- Each factory sets `__set_as_default_factory_for_type__ = True`, so a related model is built
  through its own factory. Foreign keys are never generated: a model's many-to-one
  `relationship()` builds the parent (`ProjectFactory` builds an org and its workspace), or the
  test passes one (`ProjectFactory.create_async(organization=org)`).
- Text fields get realistic values with `Use(...)` and Faker (`BaseFactory.__faker__`), in the
  formats the rules expect: lowercase emails, slug-format usernames and slugs (`fake_slug`),
  project keys. Nullable fields default to `None` explicitly, so a factory never makes an
  archived or restricted row by chance.
- Every factory user's password is `FACTORY_PASSWORD` (`tests/factories/user.py`), hashed once
  per run.
- A primary-key column that isn't a foreign key (e.g. `project_counter.prefix`) is only set if
  the factory sets `__set_primary_key__ = True`.

**Rules** (`app/rules/`, pure: no database) are written **test-first**, and so is `app/authz/`:
write interface stubs (signatures and types, returning one fixed wrong answer), invoke the
`spec-test-writer` agent, which writes the tests from the design doc's rules and tables without
reading the implementation and proves each fails against the stub, then implement until they pass.
For `app/authz/` it also writes the integration and API tests and their test-only routers in
`tests/support/`; tell it which built modules it may read (the app factory, `app/core/errors.py`,
the auth dependencies), never the ones being implemented. It tests a real endpoint only when the
docs specify it (method, path, error responses) and you've stubbed its route; for any other
endpoint, write the denial test yourself once it's built, under the sabotage check (DL-32). Its
files and their `git hash-object` go in the review record ("Spec tests"); a spec test changes only
with the owner's approval. S1-C3's rules predate `spec-test-writer` (DL-11): their tests were
written test-first by the implementing session, and aren't hash-protected spec tests; the later
ones (`suggest_username` in `identifiers.py`, `modules.py`, `restriction.py`) came with spec
tests. The rules: `identifiers.py` (project keys, slugs and the reserved top-level routes in `RESERVED_SLUGS`,
usernames; each check returns an `IdentifierProblem` for the field error), `password_policy.py`
(`password_problems(...)`; the caller checks the hash and passes `same_as_current`), and
`account_rank.py` (`can_manage_account(actor, target)`, from both users' memberships),
`modules.py` (each type's recommended modules, and the shipped ones it seeds, DL-136),
`restriction.py` (the effective restriction, the raise and lower rules, and the rights a change
needs, `needed_rights`), `rank.py` (`rank_between`, the fractional keys items are ordered by;
`place`, the rank writes for a drop, rewriting the order on a tie or past `RANK_MAX`, which every
move uses),
`approval_policy.py` (a request's outcome from its rows, the status after a rejection, an
approver's replacement, and the approver who completed it), `task_transitions.py` (who
may move a task between statuses, `may_transition` and the read's `allowed_transitions`, DL-408),
`task_types.py` (a project type's task types, DL-352), and `branch_name.py` (a task's branch name
to copy, DL-408). `app/rules/`
and `app/authz/` are held to 100% line and branch coverage by a hook in `tests/conftest.py`, so a
plain `uv run pytest` fails below it. A `match` that covers every type of its subject (pyright
checks: the function's return type would otherwise allow `None`) marks its last `case` with `#
pragma: no branch`, since that case can't fail to match.

**Property tests** (Hypothesis) cover rules with a large input space: generate inputs, check an
invariant against an independent oracle (e.g. "accepted exactly when 3-6 uppercase letters or
digits, starting with a letter"), never against the code under test. Locally, examples vary
between runs and failures are replayed from `.hypothesis/` (gitignored); CI (`CI` set) uses the
`ci` profile, derandomized. A property over the database (e.g. numbering) runs each example in
a savepoint it rolls back, with `suppress_health_check=[HealthCheck.function_scoped_fixture]`.

**Fuzz tests** (`wl backend fuzz`; `tests/api/fuzz/test_request_schemas.py`) send each endpoint
that takes a body 50 generated ones; any 5xx fails, and the message names the route and the
smallest body that does it. They're marked `fuzz` and `addopts` leaves them out (`-m "not fuzz"`); to
run one route, `uv run pytest -m fuzz -n 0 --no-cov -k "saved-filters"`. A new route is included by
itself: give a new path parameter its value in `PATH`, and a new field that names an existing item
its values in `KNOWN`. If `test_the_route_accepts_a_plain_body` then fails, the route needs more
than its required fields: add them to `NEEDED`.

**Query counts** (`tests/api/test_list_query_counts.py`): `count_queries(engine)`
(`tests/support/queries.py`) records the SQL run inside its block. A new list endpoint adds a
function that adds one row, and its route, to `LISTS`.

**Mutation testing** (`wl backend mutate`; in `wl check` when anything it depends on changed, and always in `wl check --full` and CI, DL-99): mutmut changes `app/rules/`
and `app/authz/` one small edit at a time (`[tool.mutmut]` in `pyproject.toml`) and runs their
unit tests against each; every mutant must be killed. On a failure, `uv run mutmut results`
lists the survivors and `uv run mutmut show <name>` shows one: kill it with a new or sharper
test. Only an equivalent mutant (one that can't change behavior) may be excluded, with
`# pragma: no mutate` and a comment why. The run starts from a clean `mutants/` (gitignored),
since mutmut's cached results can be stale. A new unit-test folder for `app/rules/` or
`app/authz/` goes in `pytest_add_cli_args_test_selection`.

**Concurrency tests** need real commits on separate connections (parallel transactions, or a
worker in the same test), so they use the `concurrency` fixture instead: it yields a
sessionmaker whose sessions really commit, on an engine with a pool for 20 parallel transactions
and a Postgres `lock_timeout` of 5 seconds. It refuses to run alongside any
rolled-back-transaction fixture (`connection`, `sessionmaker`, `session`, `client`). Afterwards,
pass or fail, it truncates the tables named in `@pytest.mark.concurrency(...)` and then checks
that **every** table is empty: a test that left rows elsewhere fails with the table's name (and
the rows are removed, so later tests start clean). Truncating cascades along foreign keys, so
naming a parent (`workspace`) also empties the tables that reference it. Helpers in
`tests/support/concurrency.py`:

- `committing_factories(concurrency)`: factories inside it write through a session that commits
  on exit, for committed parents (`async with committing_factories(concurrency): project = await
  ProjectFactory.create_async()`).
- `run_in_parallel(concurrency, n, work)`: runs `work(session, index)` in `n` (up to 20)
  transactions that are all open before any work starts (a start barrier), commits each, and
  returns the results in order; the section fails with `TimeoutError` after 10 seconds.
- `wait_until_blocked_on_a_lock(engine, pid)`: for a test that needs one transaction to be
  waiting on another's lock before it continues.

Sabotage-check a race test against a non-atomic version of the code (`test-writer` skill): the
allocation tests fail against a read-then-write allocator.

```python
@pytest.mark.concurrency("procrastinate_jobs", "procrastinate_workers")
async def test_committed_job_is_processed_by_the_worker(concurrency: SessionMaker, ...) -> None:
    async with concurrency() as session:
        await enqueue_ping(session, "hello")
        await session.commit()
    ...
```

For a race, hold one transaction's row lock, start the other in a task, and use
`wait_until_blocked_on_a_lock(engine, pid)` (`tests/support/concurrency.py`) before letting the
first commit, so the two really overlap; bound it with `anyio.fail_after`. See
`tests/integration/core/test_versioning_concurrency.py`, which also uses
`committed_support_tables` for committed test-only tables.

**Migration tests** use `scratch_database`: a new, empty database for one test, dropped
afterwards (see `tests/integration/test_migrations.py`).

- Name tests after the behavior (`test_member_cannot_delete_approved_requirement`); one
  behavior per test; parametrize tables.
- **Coverage gates:** backend 90% line + branch overall (in `pyproject.toml`), and 100% for
  `app/authz/` and `app/rules/` (run by `wl backend test`).
- **Frontend tests** are Vitest specs next to the code they test (`src/**/*.spec.ts`), run in
  jsdom with Vue Test Utils. Mock only the API client: spy on the method the component calls,
  with results typed from the generated schema (see `src/views/status/StatusView.spec.ts`, and
  the helpers in `src/test/api.ts`):

  ```ts
  vi.spyOn(client, 'GET').mockResolvedValue({ data: healthy, response: new Response() })
  ```

  Assert what the user sees (text, roles, links), not component internals. Spies are restored
  after each test (`restoreMocks`). The client itself is tested against a fake `fetch`
  (`src/api/client.spec.ts`). **Coverage gates** (`vitest.config.ts`): 80% of lines overall,
  90% in `src/composables/`, `src/stores/`, and `src/app/guards/`. Every view and component
  spec runs axe (`expectNoA11yViolations`, WCAG 2.2 AA tags plus `target-size`; contrast is
  left to the browser runs, since jsdom can't compute it).
- **End-to-end tests** (`frontend/e2e/`, Playwright, Chromium) run through `wl e2e` against
  the demo data, each spec in the `light` and `dark` projects. A test tagged `@timing` (the
  tree's, DL-403) is left out unless `WL_TIMING_TEST` is set: `WL_TIMING_TEST=1 uv run wl e2e
  --grep @timing` runs it alone. Each page is checked with axe
  (`expectNoA11yViolations(page)`, contrast included, once running animations have finished,
  so an overlay mid-fade isn't read as low contrast) and, on the shell's pages,
  `expectFocusNotObscured(page)` (`e2e/support/a11y.ts`). `signIn(page, username)`
  (`e2e/support/demo.ts`) signs in as a demo user. A flow that changes data uses its
  own user or keys per run (`forcedChangeUser`: `fiona` in light, `felix` in dark; the
  requirements spec works in `ERP` as `ben` in light and `PORTAL` as `finn` in dark). A wrapped
  widget's spec also runs the theme audit, `expectOnlyTokenColors(page, selector)`
  (`e2e/support/theme.ts`), which fails on any color under the selector that isn't a token, at
  rest and in each interactive state (a selection, an open menu).
- **CLI tests** live in `tools/cli/tests/`: every command's `--help` works, every command has
  `--dry-run`, dry-run output matches the expected commands, and the doctor checks are tested
  with fake probes. The CLI is held to **100% line + branch coverage** (in
  `tools/cli/pyproject.toml`), so a test that claims to cover an error path but never reaches
  it fails the gate. The Claude Code hooks (`.claude/hooks/`, with their shared
  `hook_paths.py`) are tested here too (`tools/cli/tests/hooks/`, importing them from
  `.claude/hooks/` through pytest's `pythonpath`), under the same gate and pyright's strict
  mode.

**Docs consistency tests** (`tests/unit/docs/test_docs_consistency.py`, parsers in
`tests/support/docs.py`) read the docs, `.claude/`, `Base.metadata`, and `git log`; no
database. They check:

| Check | Fails when |
|---|---|
| Model tables documented | a model table has no ``### `<table>` `` section in `schema-doc.md`, or is listed under "Deferred tables" |
| Columns and enum values | a model's columns, or an enum column's values, differ from its schema-doc field table. The column check runs per column (`table.column`). A documented column whose Notes cell starts with `Added in Slice <n>.` is **skipped** (`added in Slice <n> (schema-doc)`) until slice `<n>` is finished (its last checkpoint, or a later slice's, has a `checkpoint(<ID>):` commit), and required from then on; a malformed marker is a `DocsStructureError`. A model column with no documented row always fails |
| One owner per table | a schema-doc table isn't in exactly one "Owns (tables)" cell of the build plan's feature map, or the map names a table schema-doc lacks |
| Tech-debt log | an open entry lacks Added/What/Why/Fix by/Status; a resolved entry isn't under **Resolved**, or has more than Added and Status (DL-313); the numbers aren't 1..n, each once, ascending in each section; a `TD-<n>` reference (in `docs/` outside `docs/reviews/`, the `CLAUDE.md` files, or `.claude/`) has no entry, or an open entry's Fix by is already past |
| Decision log | an entry lacks Date/Decision/Supersedes/Superseded by/Applies to/Source, numbers aren't 1..n, a Superseded by is neither `none` nor another entry (`DL-<n>`), or a `DL-<n>` reference (same files as TD references) has no entry |
| Audit allowlist | an `audit-allowlist.toml` entry names a tech-debt entry that doesn't exist or is resolved |
| § references | a `§N` / `§N.M` (same files as TD references) isn't a numbered heading in `design-doc.md`; `§` means a design-doc section, so refer to this guide's sections as "section N". The exceptions: `guide §N` (or `ui-design-guide §N`) names a section of `docs/ui-design-guide.md`; in that guide a bare `§N` is its own section; in `.claude/agents/ui-reviewer.md` a bare `§N` is its own section or the guide's; and in both, `design-doc §N` still means the design doc |
| Claude configuration | the agents and skills in `.claude/` differ from those listed in section 11 below, the one list (DL-317) |
| Token contrast | `docs/ui/check_contrast.py` fails on `frontend/src/app/styles/tokens.css`: a pair below its §3.1 minimum in either theme (ui-design-guide UI-TOK-3, TD-61) |
| Review records | from Slice 2 on (DL-138, DL-165): the latest `checkpoint(<ID>):` commit has no `docs/reviews/s<n>/<ID>.md`; a slice has an `S<n>-C1` record but no `S<n>-C0` or `S<n>-C0a` record; or the record of the slice's last row has no `## simplicity-auditor` heading |

Fixing a failure: the message names both files and the mismatch. Update whichever side is
wrong (usually the doc); when the right answer is a design question, ask the owner. A
`DocsStructureError` means a doc no longer has the structure the parser expects (a heading,
table header, or field line); restore the structure, or update the parser in the same commit.
Never skip or weaken a check to get green. The overdue Fix-by check, the `Added in Slice <n>.`
column check, and the review-records check need full git history (a shallow clone fails with a
message saying so).

## 10. Git workflow

- Work proceeds one **checkpoint** at a time (`build-plan.md`), one commit per checkpoint,
  closed out with the `checkpoint` skill.
- **Pull requests:** one branch, `s<n>`, and one draft PR per slice; push after every
  checkpoint commit; pushed commits are never rewritten (red CI gets a `fix(<ID>):` commit); the
  PR merges at the slice's end with a merge commit, on the owner's say-so. The rules: build plan,
  "Pull requests"; the steps: the `checkpoint` and `slice-end` skills. GitHub enforces them
  (DL-27).
- **CI** (`.github/workflows/ci.yml`, GitHub Actions) runs `wl check --full`'s parts as parallel
  jobs on every push to `main` and every pull request (DL-392): `wl backend check` with `wl
  backend fuzz`, `wl frontend
  check`, `wl cli check`, `wl audit`, and `wl e2e`, then a last job named `wl check`, the status
  check the ruleset requires, which passes only when all five did. A sixth job, `timing test (not
  gating)`, runs only the tree's `@timing` test (DL-403) with `continue-on-error`, outside
  `check`'s needs: its numbers are in its log, and it never fails the run. A CLI test keeps the
  gating jobs' commands equal to `wl check --full`'s, so a green `wl check --full` locally means
  a green run there. Each job installs only what it needs from the lockfiles (`uv sync --locked`, `npm ci`);
  the backend, CLI, and audit jobs check out the full history (`fetch-depth: 0`, for the docs
  consistency tests and gitleaks). The backend's tests run against a `postgres:18` service
  container; the test database is created by the same init script as in
  Compose (`docker/postgres/initdb/`). There's no `.env` in CI: the workflow sets the
  `POSTGRES_*` variables. A new tool the checks need goes into the workflow's setup steps and
  the developer guide's prerequisites together. `wl check --full` includes `wl audit`, so CI also
  scans the dependencies and the git history for every push; it needs the network, which the
  runners have.
- The pre-commit hooks run gitleaks on the staged changes (secrets); ruff (lint with safe
  fixes, and format) on the backend and CLI;
  Prettier and ESLint (safe fixes) on the frontend (they need `frontend/node_modules`); a check
  that `backend/openapi.json` and `frontend/src/api/schema.d.ts` match what `wl gen-client`
  would produce, so a generated file can't be hand-edited or left stale; and
  whitespace/YAML/TOML/merge-conflict/large-file checks. If a hook modifies files, review them,
  `git add`, and commit again.
- `uv run wl check` must pass before a checkpoint goes to review, and CI (`wl check --full`)
  before it's reported (DL-99). A failure only CI finds gets a `fix(<ID>):` commit.

## 11. Claude Code configuration

The repository's Claude Code setup lives in `.claude/` and is version-controlled. This section is
its one full list (DL-317); the root `CLAUDE.md` keeps only the rules for when to use each.

- **Skills** (`.claude/skills/`): `checkpoint`, `slice-end` (a slice's last checkpoint: the
  slice-end reviewers, the retro, the merge; DL-393), `test-writer`, `migration`, `new-area`,
  `design-change`, `vue-screen` (the recipe for a screen or dialog).
- **Agents** (`.claude/agents/`): `checkpoint-reviewer`, `security-reviewer`,
  `fresh-clone-verifier`, `user-guide-verifier`, `docs-consistency`, `spec-test-writer`,
  `row-test-writer`, `repo-auditor`, `ui-reviewer`, `simplicity-auditor`, `builder`.
- **row-test-writer** (Opus, DL-479): writes the tests of every row that changes code (backend, component and
  end-to-end) before the row's code, from the row's file and the docs, asking instead of
  guessing, and proves each fails; only it changes them afterwards. Started by the `checkpoint`
  skill's step 0.
- **builder** (Sonnet, DL-463): builds one task of a builder row from its eight-point description
  in the row's file until `row-test-writer`'s tests pass, asks instead of guessing (DL-464,
  DL-478), never changes those tests, never commits. Started by the
  `checkpoint` skill's step 0. The session needs `WL_BUILDER_TOKEN` (the own instance's
  `claude-builder` user) and `WL_OWNER_TOKEN` (the orchestrator's) in the environment it was
  started with, so no token is in a prompt: make each with `wl own admin token create` (section 3).
- **Models** (DL-463): `builder`, `fresh-clone-verifier`, and `docs-consistency` run on Sonnet
  (`model:` in their files); `slice-end` runs `docs-consistency` on Opus, and `row-test-writer`
  is on Opus (`model: opus`, DL-479). The others use the session's model.
- **When the agents run:** `row-test-writer` at the start of every row that changes code (DL-479);
  `spec-test-writer` at the start of a checkpoint that adds or changes `app/rules/` or
  `app/authz/`; the reviewers at its close, in parallel, each running tests only
  in its own copy (`wl review-copy --with-env`, DL-392); the slice-end agents at a slice's last
  checkpoint; a slice's planning checkpoint (`S<n>-C0`) the readiness review (a read-only
  `general-purpose` agent) and `docs-consistency` instead of `checkpoint-reviewer` (DL-457);
  `docs-consistency` in every design change (DL-456). Which agent runs when,
  and with what inputs: the `checkpoint`, `slice-end`, and `design-change` skills.
- **Design changes** outside a checkpoint's scope go through the `design-change` skill: a
  decision-log entry per decision, every affected doc updated, `docs:` commits (tooling code in
  `chore:`/`ci:` commits, reviewed by `checkpoint-reviewer`); a change to built code becomes a
  new checkpoint with a letter suffix (`S1-C13a`).
- **Hooks** (`.claude/settings.json`, scripts in `.claude/hooks/`), run with `uv`, which must be
  on your `PATH`:
  - Claude's edit tools can't change `backend/openapi.json`, `frontend/src/api/schema.d.ts`, or
    a committed migration. Regenerate the client with `uv run wl gen-client`; fix a
    committed migration with a new one. They also can't change `.pre-commit-config.yaml`, which
    is yours to edit (DL-30), or git's own files:
    anything in `.git/`, `~/.gitconfig`, or `.config/git/` (DL-31).
  - **Protected paths** (`protect_files.py`): the lockfiles, `.env` files (not
    `.env.example`), `.claude/settings.json` and `.claude/hooks/`
    can't be edited by the file tools. Defends against an accidental edit by Claude's file tools;
    a `Bash` write is out of scope (the git guard's model, DL-391).
  - **Owner override** (DL-465): start the session with `WATERLINE_GUARDRAIL_EDIT=1` to let the
    file tools edit `.claude/settings.json` and `.claude/hooks/`; the lockfiles and `.env` files stay
    blocked.
  - **Permissions** (`.claude/settings.json` `permissions`, DL-480): `uv run wl` runs without
    asking, except `wl down -v`/`--volumes`, `wl own restore` and `wl own admin`, which wipe or
    overwrite data and ask. The read-only `docker` commands (`ps`, `compose ls|ps|logs|config`)
    run without asking; `docker volume rm|prune` and `docker system prune` ask; any other
    `docker` command prompts, or in auto mode goes to its check. Adding or removing a package,
    `npx --yes` and web fetches ask. Reading or editing a `.env` file is denied, and Claude Code
    applies that to the `Bash` commands it recognizes as reading or writing one too (`cat`,
    `grep`, `cp`). A command that may ask says in its description what it does and why. Stop a
    slip (reading a secret, adding a package, or losing data unasked); a script that reads a
    file, and a flag placed before the subcommand or flag a rule names (`docker -H x volume rm`,
    `wl down --remove-orphans -v`), are out of scope.
  - After Claude edits a file, it is formatted with the backend's ruff (backend), the developer
    CLI's ruff (`tools/cli/` and `.claude/hooks/`, as `wl lint` checks them), or Prettier
    (frontend). Then that file alone is linted (`ruff check`, or ESLint for `.ts` and `.vue`
    once `frontend/node_modules` has it), and what the linter reports, its first 40 lines, is
    handed to Claude as context: "Lint errors in <file> (not blocking; fix before the commit)".
    It never blocks an edit; `wl check` is the gate.
  - The **git guard** (`guard_git.py`, DL-391) stops the direct form of a forbidden git or gh
    command and keeps git usage to one plain command per call. It looks only at a call whose
    program is git or gh (first, or after `&&`, `||`, `;`, `|`, `$(`, a backtick, `bash -c`,
    `sh -c`, `eval`, `xargs`, or `env`); text that only mentions git (a path, a heredoc's body,
    `diff -x .git`) isn't checked. That call must be **one git or gh command and nothing else**:
    no operator, substitution, or redirect, and the one heredoc allowed is a quoted one for `git
    commit -F - <<'EOF'` (an unquoted heredoc runs the `$(...)` in its body). Use `git -C <path>`
    for another directory. Evasion (a script, `bash -c` text built at run time, a redirect) is out
    of its scope, and so is a variable prefix (`SKIP=<hook> git commit`): GitHub's rulesets
    (DL-27), CI, and `wl check`'s repository-state step (below) cover it. It allows by subcommand, not by flag:
    - Any flags: `status`, `log`, `diff`, `show`, `blame`, `reflog`, `ls-files`, `ls-tree`,
      `rev-parse`, `rev-list`, `describe`, `grep`, `cat-file`, `shortlog`, `merge-base`,
      `for-each-ref`, `show-ref`, `check-ignore`, `fetch`, `add`, `rm`, `mv`, `restore`.
    - `switch`, but not `-C`/`--force-create` (it moves a branch; `--force` reads as its prefix,
      so use `-f`); `hash-object <file>` with no
      options (DL-29; `-w` would write an object), for the spec-test hashes.
    - `remote [-v]`; `branch` listing (`-a`, `-r`, `-v`, `-vv`, `--list`, `--show-current`) or
      creating one (`git branch <name>`); `stash` (`push`, `pop`, `apply`, `drop`, `list`,
      `show`); `config --get <key>`, `config get <key>`, `config --list`/`list`; `checkout
      <branch>` with no flags; `pull` and `pull --ff-only`; `merge`, `rebase`, `cherry-pick`,
      `revert`, `am` with `--abort` only.
    - `commit`, except `--no-verify` or `-n`, on `main`, or `--amend` once HEAD is on the remote.
      A refused long option is refused abbreviated too, as git accepts it (`--no-verif`).
    - `push`, except with `--force`, `-f`, `--force-with-lease`, `--force-if-includes`,
      `--delete`, `-d`, `--mirror`, or `--no-verify` (with `=<value>`, abbreviated, or among
      short flags: `-uf`), a refspec with `:` or `+`, or `main` as its target (`refs/heads/main`,
      a bare push or `HEAD` from `main`, or a push destination that is `main`).
    - Everything else, `reset` and `clean` included, is blocked: ask the owner to run it (`!
      <command>` in the prompt).
    - gh: `pr create`/`view`/`list`/`checks`/`diff`/`status`/`ready`/`edit`, `run
      list`/`view`/`watch`/`rerun`, `auth status` (no options: `--show-token` prints the token),
      `repo view`, `issue list`/`view`, and `gh api` reads. `gh pr merge`, and any other `gh api`
      call (a method, a field, an input file, GraphQL), asks you first (DL-25).
  - **`wl check`'s repository-state step** (`waterline_cli.doctor repo-state`, first in the
    developer CLI's checks): it fails when `core.hooksPath` is set, when the pre-commit hook is
    missing or isn't pre-commit's, or when the branch is `main`. In CI (`CI` set) only the first:
    CI installs no hooks and checks out no branch.
  - The guard's tests are a table of commands and verdicts, with every command shape the guard
    trial's friction log recorded, and real git for the three rules that read the repository
    (a commit on `main`, an amend of a pushed commit, a push to `main`). All three hooks, and the
    `hook_paths.py` helpers they share, are linted, formatted, type-checked, and tested with the
    developer CLI (`wl lint`, `wl test`; tests in `tools/cli/tests/hooks/`).
- **Impeccable** (DL-381), a third-party Claude Code plugin pinned to 4.8.0 (commit `414603b`,
  Apache-2.0), used only for `/impeccable critique` and `/impeccable audit`, as `vue-screen`'s
  step before `ui-reviewer`. Each developer installs it at local scope, from the repository root,
  with the shell CLI (the `/plugin` command in a session ignored `--scope local` in S3-C0o).
  Local, never project scope: a committed `enabledPlugins` names only the marketplace, not the
  pinned commit, so a clone whose marketplace follows `main` would run an unreviewed release; it
  would also enable a third-party plugin, its hooks, and its engine for everyone who clones,
  where installing it yourself is the only consent they get.
  ```
  claude plugin marketplace add pbakaus/impeccable#skill-v4.8.0
  claude plugin install impeccable@impeccable --scope local
  ```
  Then check it's the reviewed code, not only the tag (a tag can be moved): in
  `~/.claude/plugins/installed_plugins.json`, `impeccable@impeccable`'s local entry for this
  repository has `"gitCommitSha": "414603bf14c7a344edb466bb1f85690c77ce8b7d"`. If it doesn't,
  `claude plugin uninstall impeccable@impeccable --scope local` and tell the owner. A marketplace
  added without the tag follows `main`: remove it first (`claude plugin marketplace remove
  impeccable`). A newer release is a supply-chain check and an owner decision first.
  - Its settings are `.claude/settings.json`'s `env`, so every session gets them: its design hook
    off (`IMPECCABLE_HOOK_DISABLED`), telemetry and update checks off, live mode's copy-edit
    agent off. Its engine cache is its default, `~/.impeccable` (DL-389): the launcher starts on
    every edit even with the hook off, and a relative cache path put a copy of the engine in
    whichever directory the shell was in. Live mode isn't used, and the CSP doesn't change for it.
  - `.impeccable/` and `DESIGN.md` are ignored by git (`DESIGN.md` isn't kept); `PRODUCT.md`, the
    product context it reads, is committed at the root and defers to `docs/ui-design-guide.md`.
    `vue-screen` keeps it current.
  - The engine is a native binary it downloads on first use. The launcher checks the SHA-256 the
    plugin ships only on that download and its version's cache; it runs any other copy it finds
    first without that check: `$IMPECCABLE_BIN`, a binary beside the launcher, or an
    `impeccable` on your `PATH`. So at install, check `IMPECCABLE_BIN` is unset, there's no
    `~/.impeccable/bin/impeccable`, and `command -v impeccable` prints nothing. The engine runs
    unsandboxed, with your session's environment, and the launcher starts on every edit even
    with the hook off (its engine, not the launcher, honors `IMPECCABLE_HOOK_DISABLED`).
- Type `/hooks` in Claude Code to see the active hooks. To turn hooks off temporarily on your
  own machine, set `"disableAllHooks": true` in `.claude/settings.local.json` (not committed).

## 12. Troubleshooting

| Symptom | Fix |
|---|---|
| `wl e2e` fails with Chromium exiting 127, or `error while loading shared libraries: libnspr4.so` | Chromium's system libraries are missing: `cd frontend && sudo env "PATH=$PATH" npx playwright install-deps chromium`. Plain `sudo npx …` says `npx: command not found`, because sudo resets `PATH`. |
| `warning: VIRTUAL_ENV=… does not match the project environment path` | Harmless when running `uv run` inside `backend/` from an activated root venv; `wl` strips `VIRTUAL_ENV` for its subprocesses. Deactivate the root venv or use `wl`. |
| `wl doctor`: Docker daemon not reachable | Start Docker Desktop (with WSL integration on Windows) or `sudo service docker start`. |
| `wl doctor`: Python 3.14 not found by uv | `uv python install 3.14` |
| `uv lock --check` fails in `wl check` | A `pyproject.toml` changed without relocking: run `uv lock` in that project (root or `backend/`) and commit the lockfile. |
| `wl check` reinstalls pytest/ruff/pyright in the root venv, or they're missing | A plain `uv sync` at the root installs only the root's own dependencies and removes the CLI's dev tools. Use `uv sync --all-packages`. (`uv run` adds missing packages back on its own.) |
| Tests stop with "Can't reach the test database" | Start the stack: `uv run wl up`. If it says `database "waterline_test" does not exist`, the volume predates the init script: `uv run wl down -v && uv run wl up`. |
| `wl up`: port 5432 is already allocated | Another Postgres is running. Set `POSTGRES_PORT` in `.env` (e.g. 5433) and rerun `wl up`. The same goes for 8000 (`API_PORT`) and 5173 (`WEB_PORT`). |
| `wl up` fails with `service "migrate" didn't complete successfully` | A migration failed: `docker compose logs migrate` shows why. Fix it (with a new migration if the failing one is committed) and rerun `wl up`. |
| `wl up`: the `web` build fails at `npm ci` | `frontend/package-lock.json` doesn't match `package.json`: run `npm install --prefix frontend` and commit the lockfile. |
| `npm ci` on the host fails with `EACCES` in `frontend/node_modules` | The folder was created as root by a `wl up` from before the dev containers ran as you (TD-11): `sudo rm -rf frontend/node_modules && npm ci --prefix frontend`. |
| `wl check` fails at `openapi_export --check` or `check:client` | The API changed without regenerating the client: `uv run wl gen-client` and commit `backend/openapi.json` and `frontend/src/api/schema.d.ts`. |
| The status page (`/status`) says "Could not reach the server" | The API isn't running or reachable from Vite: `wl logs api`; for a host-run Vite, check `API_PROXY_TARGET`. |
| A job change has no effect | The `worker` doesn't reload: `docker compose restart worker`. Plain `wl up` doesn't start it at all: `COMPOSE_PROFILES=jobs uv run wl up`. |
| `docker compose up`: `set POSTGRES_DB in .env` | No `.env` yet: `uv run wl up` makes one from `.env.example`. |
| The API fails at startup with a validation error for `postgres_user` | No `.env` (or the variables aren't set): `uv run wl up` makes one from `.env.example`. |
| `MissingGreenlet` when reading `created_at`/`updated_at` | The model replaced `__mapper_args__` without keeping `eager_defaults`; merge `TimestampMixin.__mapper_args__` (see "Models"). The convention checks catch this. |
| `InvalidRequestError: 'Task.subtasks' is not available due to lazy='raise'` | The repository didn't load that relationship; add `selectinload(Task.subtasks)` to its query. |
| A versioned model never raises `StaleDataError` | `VersionMixin` is listed after `BaseModel`/`TimestampMixin`; list it first. The convention checks catch this. |
| `ForeignKeyViolation` flushing a new parent and child together | No `relationship()` between them, so the child may be inserted first; flush the parent first. |
| The worker logs `TaskNotFound` | The job's module isn't imported in `app/jobs/tasks/__init__.py`, or its name differs from the one in `task_names.py`. |
| CI fails at the docs consistency tests with "git history is shallow" | The checkout lost `fetch-depth: 0`; restore it in `.github/workflows/ci.yml`. |
| CI fails at "Install dependencies" (`--locked`) | A `pyproject.toml` or `package.json` changed without its lockfile: run `uv lock` (root or `backend/`) or `npm install --prefix frontend`, and commit the lockfile. |
| `ModuleNotFoundError: No module named 'app'` in tests | Run pytest from `backend/` (or through `wl`); `pythonpath` is set in `backend/pyproject.toml`. |
