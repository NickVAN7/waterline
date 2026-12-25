# S5-C0a — Tooling and process deletions

Read `common.md` first.

- **Kind:** checkpoint; its content is `chore` (the commit body says so, DL-468)
- **Prerequisites:** S5-C0; a session the owner started with `WATERLINE_GUARDRAIL_EDIT=1` (DL-465),
  for T0a.3's hook
- **Built by:** orchestrator
- **Reviewers:** `checkpoint-reviewer`; `docs-consistency` too, since skills and agents change
- **Leaves out:** anything a user of the app sees; `simplicity-auditor`'s other findings (C0b to C0d)

## What exists

- `wl tokens --json` (`tools/cli/src/waterline_cli/main.py`, `tokens`): nothing reads it.
- The audit lens (`.claude/agents/simplicity-auditor.md`, "The lens") is copied from other projects
  (DL-405). Its React examples, two Verification checklists, and idempotency points don't fit this
  repository.
- The spec-test freeze (DL-459) lists spec tests the file tools may not edit. The review record holds
  each file's hash, and `checkpoint-reviewer` compares them, so the list repeats a check.
- `app/jobs/enqueue.py` has a `queueing_lock` option only `ping`'s tests use (DL-404).
- `tech_debt.py` reads `docs/tech-debt.md` with two expressions, `_FIX_BY` and `_OPEN`.

## Requirements

- **R0a.1** `wl tokens` has no `--json`; its table is unchanged.
- **R0a.2** The lens has no React / JSX section, no Verification checklist, and no idempotency point.
- **R0a.3** No spec-test freeze: no command, list, hook branch, or skill step. The hash check stays,
  and changing a spec test still needs the owner's approval.
- **R0a.4** `enqueue.py` takes no `queueing_lock`; every other enqueue behavior is unchanged.
- **R0a.5** `overdue()` reads an entry with one regular expression, with the same results.

## Tasks

### T0a.1 (O) (WTL-131) `wl tokens` without `--json`
- **Files:** `tools/cli/src/waterline_cli/main.py` (the `as_json` option, its branch, and `import
  json` if nothing else uses it), `tools/cli/tests/test_tokens.py`, `docs/developer-guide.md` section
  3 (the `wl tokens` row).
- **Tests:** `test_json_prints_the_rows_and_their_total` goes. New: `test_json_is_not_an_option`
  (`wl tokens 2026-12-15 --json` exits 2). `test_the_table_ends_with_the_total` passes unedited.
  Proves R0a.1.

### T0a.2 (O) (WTL-132) The audit lens
- **Files:** `.claude/agents/simplicity-auditor.md`, `.claude/audit/SOURCES.md`.
- **Change:** in "The lens", delete: "React / JSX" with its code block; both "Verification" headings
  with their lists; and the four Red Flags about idempotency (the `SELECT` then `INSERT` race, the
  derived key, the same key with another body, the retention window). The headings that name what was
  copied say what is left out, and so does `SOURCES.md`. Every line kept stays verbatim.
- **Tests:** none (an agent's text). Proves R0a.2, by the reviewer's read.

### T0a.3 (O) (WTL-133) The spec-test freeze goes
- **Files, deleted:** `tools/cli/src/waterline_cli/spec_freeze.py`, `.claude/spec-freeze.txt`.
- **Files, changed:**
  - `tools/cli/src/waterline_cli/main.py`: the `spec-freeze` command and its two imports.
  - `.claude/hooks/protect_files.py`: `FREEZE_FILE`, `frozen`, `is_frozen`, their branch in `main`,
    the `PROTECTED` entry, and the docstring's words about the list.
  - `tools/cli/tests/test_commands.py`: every `test_spec_freeze_*` and their helper.
  - `tools/cli/tests/hooks/test_protect_files.py`: the freeze cases. New:
    `test_a_spec_test_is_not_blocked` (an edit under `backend/tests/unit/rules/` exits 0).
  - `.claude/skills/test-writer/SKILL.md`: the "frozen spec test" bullet becomes "A spec test is
    changed only with the owner's approval; ask."; the step that runs `wl spec-freeze` goes, but
    recording the hashes stays.
  - `.claude/skills/checkpoint/SKILL.md`: step 4's `spec-freeze` words and step 6's `--clear` bullet.
  - `.claude/agents/builder.md`: "a file listed in `.claude/spec-freeze.txt`;". The next words
    already forbid spec tests.
  - `CLAUDE.md` ("Skills, agents, and hooks": "the frozen spec tests"); `docs/build-plan.md` (the
    repository layout, the CLI table); `docs/developer-guide.md` (section 3's row, section 11's
    protected files and "Spec-test freeze" bullets).
- **Tests:** the hook test above; `uv run wl spec-freeze` exits 2 (no such command). Proves R0a.3.
- **Leaves alone:** every other guard in `protect_files.py`; the records under `docs/reviews/s4/`.

### T0a.4 (O) (WTL-134) No `queueing_lock`
- **Files:** `backend/app/jobs/enqueue.py`: `_defer` keeps only its first branch and `enqueue_ping`
  loses the argument, so `AlreadyEnqueued` and the savepoint go, and both return `int`.
  `backend/tests/integration/jobs/test_enqueue.py`: the two queueing-lock tests go.
  `backend/tests/integration/jobs/test_request_id.py`: the call loses the argument.
  `docs/developer-guide.md` section 6: the "at most one pending job" bullet goes.
  `docs/design-doc.md` §13, consequence 4: its second sentence becomes "Work that needs at most one
  pending job adds a `queueing_lock` inside a savepoint then (scenario G)."
- **Leaves alone:** `test_task_registry.py`, `backend/CLAUDE.md`'s rule, and developer guide section
  6's "defer-time options only in `enqueue.py`": they forbid the option on a task's decorator, which
  still holds. The spike and scenario G are evidence.
- **Tests:** the other enqueue tests pass unedited. Proves R0a.4.

### T0a.5 (O) (WTL-135) One tech-debt expression
- **Files:** `tools/cli/src/waterline_cli/tech_debt.py`.
- **Change:** one compiled `_FIELD` (`^- \*\*(?P<name>[^*:]+):\*\*(?P<value>…)` up to the next field or
  the end) reads an entry's fields into a `dict`; `overdue` looks at `Status` and `Fix by`.
- **Tests:** `test_tech_debt.py` passes unedited. Proves R0a.5.
- **Leaves alone:** `backend/tests/support/docs.py`: another package, which checks the log's format.

## Docs

A decision-log entry (the next free number), "The spec-test freeze goes; the recorded hashes stay",
superseding DL-459 in part, with DL-459's "Superseded by" line. DL-404 and DL-405 need no entry: the
code now matches the first, and the lens is still copied verbatim under the second.

## Done when

`grep -rn "spec.freeze" . --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=.venv` finds
only `docs/reviews/`, the decision log, and T0a.3's own test.
