# Review record: DC-2026-12-22 — The Slice 4 retro

- **Change:** the owner's Slice 4 retro decisions (S4-C21, `docs/reviews/s4/S4-C21.md`),
  recorded as **DL-477** (the orchestrator answers from a source; the owner confirms at the row's
  end), **DL-478** (builder rows after the trial), **DL-479** (`row-test-writer` writes the tests
  of every row that changes code, first), **DL-480** (the verifiers' `.env`; which commands ask;
  what and why in every request) and **DL-481** (the Slice 5 placements). Tooling code: `wl up`
  makes `.env` from `.env.example` when there's none (`tools/cli`), with three tests. Applied on
  `s4` before the merge (DL-19).
- **Kind:** tooling (`chore:`) plus docs, agents and skills (`docs:`).
- **Base commit:** `ba453ad` (chore(deps) after S4-C21).
- **Owner decisions during the change** (Dec 23, 2026):
  - `checkpoint-reviewer`'s three questions: confirmed as answered (DL-477), see pass 1.
  - Docker permissions: option A plus three asks. Read-only `docker` commands are allowed;
    `docker volume rm|prune` and `docker system prune` ask; any other `docker` command prompts,
    or in auto mode goes to its check.
  - The `wl` commands that wipe or overwrite data ask: `wl down -v`/`--volumes`, `wl own
    restore`, `wl own admin`.
  - Every command that may ask the owner says in its description what it does and why (root
    `CLAUDE.md`, DL-480 (5)).
  - `docs-consistency` decision 1: "every row that changes code" (option a).
- **Owner-only step:** `.claude/settings.json` `permissions`, edited by the owner to DL-480
  before the commit; checked in the pass-2 snapshot.
- **Not part of this change:** seven regenerated user-guide screenshots (date noise only), left
  unstaged.

## Totals

`checkpoint-reviewer`: 6 findings in pass 1 (3 major, 3 minor), all fixed; pass 2: 2
minor, both fixed.
`docs-consistency`: 3 fixes (2 fixed, 1 the owner's settings edit, made) and 1 decision, decided
by the owner.

Cost: `uv run wl tokens 2026-12-23T02:18:05`: main 226 input, 222,480 cache creation, 19,581,014 cache read, 74,201
output; `checkpoint-reviewer` (both passes) 82 / 130,192 / 1,933,003 / 30,060; `docs-consistency`
24 / 66,352 / 373,946 / 7,106; total 332 / 419,024 / 21,887,963 / 111,367.

## checkpoint-reviewer (pass 1)

Snapshot: `wl review-copy` of the working tree on `ba453ad` (`reviewed-1`). Verdict: **ready
after fixes**.

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | major | Developer guide section 11's docker ask list missed commands that change or remove things (`docker container rm\|stop\|kill`, `compose up\|stop\|kill\|restart\|create\|build\|pull`, `start\|restart\|cp\|network\|update\|rename\|build\|pull\|push`), so `docker compose stop` would run unasked; an ask beats an allow, so a broad ask can't be narrowed. Fix: allow only the read-only ones, or a complete list | Fixed (owner chose): the read-only commands allowed, the data-losing three ask, the rest prompt or go to auto mode's check; DL-480 (3) and the guide say so, with flag-before-subcommand out of scope |
| 2 | major | The guide described permission settings `.claude/settings.json` didn't have yet (`Bash(docker:*)` still an ask), so the commit would land with drift | Fixed: the owner edited `settings.json` to DL-480 before the commit |
| 3 | major | `vue-screen` §5, `new-area` §9 and `migration` §7 still told the implementing session to write the row's tests, against DL-479 | Fixed: each section opens with "Written by `row-test-writer` before the code (DL-479)…"; the three skills added to DL-479's Applies to |
| 4 | minor | `test-writer` and the testing strategy required "Proof it fails" only for rules/authz, contradicting `row-test-writer` | Fixed: required for rules/authz and every `row-test-writer` test, in all three places |
| 5 | minor | `.env.example`'s header and `docker-compose.yml`'s messages still said to copy `.env.example`, which the deny rules refuse a verifier | Fixed: both say the first `uv run wl up` makes it; no test asserts the messages (grep) |
| 6 | minor | The checkpoint skill said `row-test-writer` reads no design doc; its file says it reads the cited sections | Fixed: "read only the doc sections the row cites, so the block says everything else" |

### Sabotage checks

| Behavior | Source | Change made (in the copy) | Tests run | Caught by |
|---|---|---|---|---|
| `wl up` never overwrites an existing `.env` | DL-480 (1) | `open("x")` changed to `open("w")` in `_env_from_example` | `tools/cli` pytest `-k test_up_` | `test_up_leaves_an_existing_env_alone` |
| `wl up --dry-run` makes no `.env` | dry-run contract | removed the `if not dry_run:` guard | same | `test_up_dry_run_makes_no_env` |
| A fresh clone gets `.env` from the template | DL-480 (1) | replaced the `_env_from_example(...)` call with `pass` | same | `test_up_makes_env_from_the_example_on_a_fresh_clone` |

### Questions (answered per DL-477; confirmed by the owner, Dec 23)

1. A `row-test-writer` test that needs a factory, fixture or seed the row adds: counts as the
   row's missing code, and the agent lists it under Questions (`row-test-writer.md`).
2. An existing test the row breaks that `row-test-writer` didn't list (the S4-C15 case): goes
   back to `row-test-writer`, and the file joins the row's tests (`checkpoint` step 0).
3. A row whose tasks have no Tests block: one test per requirement at its layer; the agent asks
   where the row leaves a test open (`row-test-writer.md`).

Not checked by the reviewer: whether `.claude/settings.local.json`'s `env` reaches a subagent's
Bash; how rules match a command that starts with a variable assignment.

## docs-consistency (pass 1)

Trigger `design-change`, base `ba453ad`, same snapshot.

| # | Kind | Finding | Resolution |
|---|---|---|---|
| 1 | superseded | `docs/testing-strategy.md`: "Tests are written alongside the code" | Fixed: a row's tests are written first, by `row-test-writer`, and land with the code in one commit (DL-479) |
| 2 | superseded | Build plan, Slice 4's trial paragraph: owner confirms every answer, work logs, a question stops auto-continue | Fixed: a closing line says the trial ended at S4-C21's retro and DL-477 to DL-479 replaced its rules |
| 3 | stale | `.claude/settings.json` still had `Bash(docker:*)` | Fixed by the owner's edit (as checkpoint-reviewer 2) |

### Decisions for the owner

1. "Every row" (root `CLAUDE.md`, DL-479's title) or "every row that changes code" (the skill,
   the reviewer). Decided (a): "every row that changes code" in `CLAUDE.md`, DL-479's title, the
   developer guide and `row-test-writer`'s description.

DL-477's "34 of 38" couldn't be checked against `S4-C21.md`; DL-477 now names its source, the
Slice 4 work logs.

## checkpoint-reviewer (pass 2, re-review)

Snapshot `reviewed-2` (with the owner's `settings.json` edit); reviewed the fix diff against
`reviewed-1` and pass 1's resolutions. Verdict: **ready after fixes**. Every pass-1 resolution
checked as resolving its finding; `settings.json`, DL-480 and the guide's Permissions bullet agree.

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | minor | `docs/testing-strategy.md` and the `test-writer` checklist still required "proof it fails" for `rules/` and `authz/` only, after the skill's rule was widened | Fixed: both add every `row-test-writer` test (DL-479) |
| 2 | minor | `uv run wl down --remove-orphans -v` matches the `uv run wl:*` allow and neither `wl down -v` ask, and the guide's out-of-scope line named only a flag before a subcommand | Fixed: the line now reads "a flag placed before the subcommand or flag a rule names (`docker -H x volume rm`, `wl down --remove-orphans -v`)"; auto mode's check is the backstop |

Sabotage checks: none (the fix diff is prose and permission settings only).

Question: `docker compose config`, now allowed, prints the Compose file with `.env`'s values
filled in, today `POSTGRES_PASSWORD` (the public dev password) and `VITE_PRIMEUI_LICENSE` (in the
browser bundle anyway). Neither is a secret (DL-480 (2)); a real secret added to `.env` later
would print unasked. Open for the owner, below.

## Gates

- `uv run wl check` before the re-review: green (backend 10079 passed, 4 skipped; frontend 146
  files, 2489 tests; CLI 694 passed, 100% coverage).
- Fail-first, `wl up`'s `.env` step removed: `1 failed, 2 passed`; restored: `3 passed`.

## Open questions for the owner

1. Keep `Bash(docker compose config:*)` allowed? Recommendation: keep it while `.env` holds no
   real secret (DL-480 (2)), and drop the allow in the change that adds one.
