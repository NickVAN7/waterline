> Copied into the repository at S4-C0 (DL-459) from the outside audit, unchanged below this note. Its slice numbers predate DL-455: its Slice 7 (pre-deployment hardening) is now Slice 8, and its Slice 8 (GitHub) is now Slice 9. Its H1 to H6 are S4-C1, S4-C2, and S4-C6 to S4-C10.

# Baseline gap report: waterline (`s3`)

| | |
|---|---|
| **Date** | 2026-12-06 |
| **Commit** | `343bf07` on `s3` (S3-C27, Timeline), 118 commits ahead of `main` (`664eb92`) |
| **Audited against** | agentic baseline 2.0.0 (104 rules) |
| **Supersedes** | the 2026-12-05 report on `main`. Its decisions and agreed plan carry over, updated here |
| **Repo has adopted baseline** | No. It has its own Claude workflow, scored here for equivalence |
| **Scope** | All sections. The Claude workflow (WF, CTX, AGT, GIT, SEC) in depth; the code areas (API, DATA, FE, OBS) by facts and spot checks |
| **Overall score** | 192 / 219 (88%) · 0 UNKNOWN · 7 N/A |

## Summary

`s3` is ahead of `main` by a whole slice's work and by an outside review of the workflow (Nov 18, DL-390 to DL-395). That review changed several things this audit looks at:
- The git guard is now a small, scoped allow-list (DL-391).
- Reviewers run in parallel, each on its own test database, and CI runs as parallel jobs (DL-392).
- The `CLAUDE.md` files were pruned from about 52 KB to 20 KB. New rules have to state their scope in one line, and shared infrastructure is built with its first consumer (DL-393).
- **Slice 7 is now "Pre-deployment hardening"; GitHub moved to Slice 8 and ERP to 9+** (DL-393 (14)).

Against baseline 2.0.0, all six rules the baseline adopted from waterline pass on `s3`: the scoped git allow-list, "nothing counts as verified because the session that did the work says so", one batch of fixes on one snapshot, sabotage checks, and the slice-end docs-consistency, fresh-clone and simplicity reviews. Every mechanical gate passed apart from one known test (see "Test suite health").

What's still open is the same as on `main`, minus two items `s3` fixed:
- `.claude/settings.json` still has no `permissions` block.
- `protect_files.py` still doesn't cover lockfiles, `.env*` or the Claude config.
- No instruction says to treat repository content as untrusted.
- There's still no structured logging or request IDs.

Fixed on `s3`: the ESLint warning, and the hook tests that depended on the git version (the guard was rewritten, and `wl doctor` now requires git ≥ 2.31).

### Scorecard

| Section | Score | MUST fails/partials | SHOULD fails/partials | Unknown |
|---|---|---|---|---|
| WF Workflow | 13/14 (93%) | 0 | 1 | 0 |
| CTX Consistency | 14/14 (100%) | 0 | 0 | 0 |
| CODE Code | 15.5/17 (91%) | 1 | 0 | 0 |
| TEST Testing | 30/30 (100%) | 0 | 0 | 0 |
| SEC Security | 17/23 (74%) | 2 | 0 | 0 |
| GIT Git | 17/19 (89%) | 1 | 1 | 0 |
| AGT Agents | 16.5/21 (79%) | 3 | 0 | 0 |
| API | 17.5/19 (92%) | 1 | 0 | 0 |
| DATA | 10/10 (100%) | 0 | 0 | 0 |
| FE Frontend | 20/20 (100%) | 0 | 0 | 0 |
| OBS Observability | 5.5/16 (34%) | 3 | 3 | 0 |
| ENV Environment | 16/16 (100%) | 0 | 0 | 0 |

New rules scored for the first time (baseline 2.0.0), all PASS:
- CTX-6 docs-consistency at slice end
- TEST-14 sabotage checks by `checkpoint-reviewer`
- GIT-7 scoped git allow-list, tested in real git
- AGT-8 one snapshot, one batch of fixes (DL-105, DL-106, DL-108)
- AGT-9 `simplicity-auditor` at slice end
- ENV-8 `fresh-clone-verifier` at slice end

### Top 5 gaps

1. **SEC-2 / AGT-1: no `permissions` block in `.claude/settings.json`.** The agent can read `.env` and run `uv add` / `npm install` without asking. (impact H, effort S)
2. **AGT-3: protected paths are incomplete.** Lockfiles, `.env*`, `.claude/settings.json` and `.claude/hooks/` aren't blocked, so the agent can edit its own guardrails. Spec tests are hash-checked at review. (impact H, effort S)
3. **SEC-8: no untrusted-content rule.** Nothing in the `CLAUDE.md` files or the 9 agents says to treat repository, fetched or vendored content as data. `simplicity-auditor.md` now carries third-party prompt sections copied in verbatim (`.claude/audit/SOURCES.md`). (impact H, effort S)
4. **OBS-1 / OBS-2 / API-2: no structured logging or request IDs.** Unchanged since `main`. The new deadlock handler in `core/errors.py` logs with an interpolated message and no request ID. (impact H, effort M)
5. **AGT-2: lint feedback arrives only at commit time.** `format_file.py` is unchanged: it formats and never reports. (impact M, effort S)

## Agreed checkpoint plan (updated for `s3`)

To be scheduled after Slice 3 ends. Changes since the `main` report: H1's ESLint item is dropped (fixed on `s3`), H2's git-version item is dropped (resolved), and each checkpoint now notes the outside review's rules that apply to it.

| # | Checkpoint | Kind | Contents |
|---|---|---|---|
| H1 | Agent guardrails | design change, `chore:` | `permissions` block; protect lockfiles, `.env*`, `.claude/settings.json` and `.claude/hooks/**` (with hook tests); edit-time freeze for the current checkpoint's spec tests, applied after `spec-test-writer` finishes; untrusted-content and stop-after-two-failures rules; PR template. **Under DL-393:** each new protection gets its one-line scope statement (2); the two prose rules stay one line each, or go into the agent files, because no check can enforce them (7) |
| H2 | Inner loop and test hygiene | design change, `chore:` | `wl fast` (backend unit tier DB-free + `vitest --changed` + ruff on changed files, under 60s); move the parallel-run unit test; raise the frontend coverage floor (80% → near the measured 97.9% lines); decide on lint feedback in the format hook |
| H3 | Observability: backend | design change, then checkpoint (`security-reviewer`) | Request-ID middleware, logging setup, redaction, access log, event-name convention, `request_id` in the error body (`wl gen-client`), job correlation, Compose log rotation. **Under DL-393 (11)** (build with the first consumer): its consumers already exist (every request, the error handlers including the new deadlock handler, health, the job task), so it isn't ahead of them |
| H4 | Observability: frontend | checkpoint (`ui-reviewer`) | Global error handler, reference IDs in error UI, client errors reported to the backend's own logs (no third-party service) |
| H5 | Test-suite value review | measure, then a design change the owner approves | Now stronger: `tests/api/authz/` is 2,167 of 3,257 API cases (67%; about half on `main`). Durations and per-test coverage on `tests/api`; permission-loading tests per user type; trim each endpoint's API authorization tests to one user per outcome |
| H6 | Testing-plan gaps | checkpoint | API input fuzzing with Hypothesis over the request schemas, aimed at 500s; query-count assertions on list endpoints. No new dependencies |

**Deferred: revisit later**
- **Expand → migrate → contract (DATA-6).** One line on design-doc §4's "Before the first non-local deployment" list. Slice 7 (pre-deployment hardening) is now where that list is worked through.
- **Operation metrics (OBS-6), log shipping, metrics backend, tracing, error tracking.** Decide together in Slice 7, once hosting is known. No third-party dependencies until then.
- **Public API (API-7), split in two (owner, 2026-12-06):**
  - **Contract groundwork, Slice 7:** a version prefix (`/api/v1`) and an additive-only rule; an `openapi.json` diff test that fails on removed or renamed fields; Slice 7's planned rate limiting designed around the caller (user or, later, key), not only the user.
  - **API keys and the public API, Slice 8, tied to a named first consumer** (DL-393 (11)), such as a GitHub Action or CI script that updates tasks or posts test results. If no consumer is named by Slice 8 planning, the keys wait for one.
- **`AGENTS.md` for portability; extra ruff rules and ESLint `--max-warnings=0`.** Left out.

## Decisions (2026-12-05, carried over)

| Rule | Decision | Where it lands |
|---|---|---|
| DATA-6 | Not needed while deploys are local and stop-the-world. The one rename so far (`a24383c924aa`, classification → restriction) was a single migration, safe under those deploys. N/A until then | One line on the §4 pre-deployment list, which Slice 7 now works through |
| API-7 | A public API with API keys is planned, in two parts (2026-12-06). Until then the generated client is the only consumer: N/A, recorded as a DL entry | **Slice 7 (pre-deployment hardening):** the contract groundwork: a version prefix (`/api/v1`), an additive-only rule with a deprecation window, an `openapi.json` diff test, and rate limiting keyed on the caller. The first deployment creates the first callers that can't be updated in the same commit (open browser tabs). **Slice 8 (GitHub), tied to a named first consumer:** API keys as a new auth mechanism (scope, rotation, revocation, audit events, `security-reviewer`) and the public API's docs. GitHub's webhooks and outbound calls don't consume Waterline's API, so they don't justify keys on their own |

## Test suite health

| Layer | Files | Functions → collected cases | Notes |
|---|---|---|---|
| backend unit (`tests/unit`) | 201 | 676 → 6,122 | DB-free with `-n 0`: 6,117 passed in 52s on 2 cores, with Postgres stopped |
| backend integration | 56 | 359 → 454 | Real Postgres |
| backend api | 74 | 1,270 → 3,257 | 2,167 of them (67%) in `tests/api/authz/` |
| frontend unit/component | 125 | → 2,006 (all passed) | Coverage: 96.1% statements, 93.3% branches, 94.6% functions, 97.9% lines |
| e2e | 21 | | Playwright with axe |
| CLI and hooks | | → 556 | The git guard's file is now a table of cases plus 3 real-git tests |

- **The one unit test that needs the DB** is still `test_strict_coverage_gate.py::test_under_xdist_the_controller_checks_the_combined_data` (it starts an xdist run, which probes the database).
- **New since `main`:** `pytest-timeout` fails any backend test over 120s (DL-392).

## Findings by rule (non-PASS, evidence on `s3`)

### WF
**WF-5 · SHOULD · Stop after two failed attempts: FAIL.** No such rule in the three `CLAUDE.md` files or the skills. Fix: one line (H1).

### CODE
**CODE-4 · MUST · Dependencies approved: PARTIAL.** Lockfiles are committed and `uv lock --check` runs, and DL-129 requires naming a new dependency's license (followed for `pytest-timeout`, MIT, DL-392). But nothing asks before `uv add` or `npm install`. Fix: H1 permissions.

### SEC
**SEC-2 · MUST · Agents can't read secrets: FAIL.** `.claude/settings.json` has `env` and `hooks` but no `permissions`. Fix: H1.

**SEC-8 · MUST · Untrusted content is data: FAIL.** No mention in the `CLAUDE.md` files or the agent files. The repository's two "untrusted input" mentions are in `docs/tech-debt.md` and are about app inputs. Fix: H1, one line in "Always" plus one in each agent file. Name the copied third-party sections in `simplicity-auditor.md`.

### GIT
**GIT-3 · MUST · PR template: PARTIAL.** Still no `.github/pull_request_template.md`. The review records and the `slice-end` skill's merge checks cover most of the intent. Fix: H1.

**GIT-5 · SHOULD · Small PRs: PARTIAL.** Recent checkpoint commits run 350 to 2,138 insertions (S3-C23 `1bd7a3a`: 38 files, +2,138), including their tests and docs. Each is reviewed independently, which offsets the size. No action required.

### AGT
**AGT-1 · MUST · Least privilege: PARTIAL.** The guard is good (DL-391), but there are no deny or ask permissions for files and package managers. Fix: H1.

**AGT-2 · MUST · Act on hook feedback: PARTIAL.** `format_file.py` is unchanged since `main`: it formats and never reports. Fix: H2 decision.

**AGT-3 · MUST · Protected paths: PARTIAL.** `protect_files.py` is unchanged since `main`. Not covered: `uv.lock`, `frontend/package-lock.json`, `.env*`, `.claude/settings.json`, `.claude/hooks/**`. Fix: H1.

### API
**API-2 · MUST · One error envelope: PARTIAL.** `{code, message, details}` is central, and the new deadlock → 503 handler uses it. There's no `request_id`. Fix: H3.

### OBS
**OBS-1 · MUST · Structured logging: FAIL.** stdlib `logging` in `core/errors.py`, `services/health.py` and `jobs/tasks/ping.py`, with no structured configuration.

**OBS-2 · MUST · Request IDs: FAIL.** No request-ID middleware.

**OBS-3 · MUST · Redact at the logger: PARTIAL.** Guards exist at call sites, but there's no redaction at the logger.

**OBS-6, OBS-7, OBS-8 · SHOULD: FAIL.** No operation metrics (deferred by decision), no frontend global error handler, and %-formatted messages instead of event names.

Fix for all OBS items: H3 and H4 (OBS-6 deferred).

### Passing rules
WF-1, WF-2, WF-3, WF-4, WF-6 · CTX-1 to CTX-6 · CODE-1, CODE-2, CODE-3, CODE-5, CODE-6, CODE-7 · TEST-1 to TEST-14 · SEC-1, SEC-3, SEC-4, SEC-5, SEC-6, SEC-7, SEC-9 · GIT-1, GIT-2, GIT-4, GIT-6, GIT-7 · AGT-4, AGT-5, AGT-6, AGT-7, AGT-8, AGT-9 · API-1, API-3 to API-6, API-8, API-9, API-10 · DATA-2, DATA-5, DATA-9, DATA-10 · FE-1 to FE-10 · OBS-4, OBS-5 · ENV-1 to ENV-8

N/A: API-7 and DATA-6 (see "Decisions") · DATA-1, DATA-3, DATA-4, DATA-7, DATA-8 (no data pipelines; jobs are covered by DATA-2).

Smell triage on `s3`:
- **`any`:** the 7 hits are in docs spikes and one test file.
- **`print`:** the 31 hits are in docs tools, spikes, and `openapi_export.py` (a CLI path with `# noqa: T201`).
- **Broad `except`:** deliberate in `enqueue.py`, `security.py`, `errors.py` and `db.py`.
- **String-built SQL:** spikes only.
- **`v-html`:** the one sanctioned use.

## Appendix: commands run (on `s3` @ `343bf07`)

| Command | Exit | Duration | Result |
|---|---|---|---|
| `uv sync --all-packages --locked` | 0 | 6s | |
| `uv run ruff check .` / `ruff format --check .` (backend) | 0 / 0 | 6s / 3s | Passed / 362 files formatted |
| `uv run lint-imports` | 0 | 2s | 7 contracts kept |
| `uv run python -m app.openapi_export --check` | 0 | 6s | Fresh |
| `uv run pyright` | 0 | 19s | 0 errors |
| `uv run pytest tests/unit --no-cov -n 0` (Postgres stopped) | 1 | 57s | 6,117 passed, 4 skipped, 1 failed (the xdist test) |
| `uv run --directory tools/cli pytest tests --no-cov` | 1 | 11s | 555 passed, 1 failed (permission test; this sandbox runs as root) |
| `npm ci` | 0 | 9s | |
| `npm run typecheck` / `lint` / `check:client` | 0 / 0 / 0 | 23s / 17s / 1s | Clean, 0 warnings |
| `npm test` (Vitest + coverage) | 0 | 301s | 125 files, 2,006 tests passed |
| `collect_facts.py --root .` | 0 | 2s | |

Not run: the backend's DB-backed layers and `wl e2e` (no Docker here; CI is the source of truth for them), `wl audit`, and mutation testing.

## Notes for the baseline

`s3` confirms two baseline choices and suggests one change:
- The outside review moved waterline's guard toward exactly what baseline 2.0.0 adopted: look only at calls whose program is git or gh, one command per call, and a stated scope with evasion left to rulesets and CI.
- DL-393 (2), "every protective mechanism states its scope in one line, and reviewers judge it against that line", is worth adding to the baseline as a rule.
