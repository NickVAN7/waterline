# Review record: S5-C0a (Tooling and process deletions)

- **Checkpoint:** Slice 5, row C0a (chore; built by the orchestrator)
- **Base commit:** `2b7de39` (the commit fixing S5-C0's row files comes between, and isn't part of this row)

## Row tests

By `row-test-writer`, before the code. No questions.

| # | File › name | Layer | Proves | Failed before the row with |
|---|---|---|---|---|
| 1 | `tools/cli/tests/test_tokens.py` › `test_json_is_not_an_option` | CLI unit | R0a.1 | `assert 0 == 2` |
| 2 | `tools/cli/tests/hooks/test_protect_files.py` › `test_a_spec_test_is_not_blocked` | CLI unit | R0a.3 | `assert (2, 'Blocked:..., Always).\n') == (0, '')` |

Changed: `test_a_job_logs_with_its_requests_id` (its call loses `queueing_lock`) and
`test_the_owner_override_opens_settings_and_hooks_only` (its freeze-file case goes). Deleted with the
behavior: `test_json_prints_the_rows_and_their_total`; the six `test_spec_freeze_*`; the hook's four
freeze tests; the two queueing-lock tests. R0a.5 is proven by `test_tech_debt.py`, unedited.

| File | git hash-object |
|---|---|
| `tools/cli/tests/test_tokens.py` | `47781f033ac705be0dbebe73329e5839517b27a0` |
| `tools/cli/tests/hooks/test_protect_files.py` | `9b4f84686932e4091e75c3de034ede2699e2e8e4` |
| `tools/cli/tests/test_commands.py` | `2958bc95a1b94c17dd6ffb37b3e9076318972144` |
| `backend/tests/integration/jobs/test_enqueue.py` | `9b8e340b6aa299d8095c3bd17a700465d1a7dd43` |
| `backend/tests/integration/jobs/test_request_id.py` | `301d2a51dffa7d88078cf9371db66e69ea224c64` |

## Shared code and its callers

| Changed | Callers | Covered by |
|---|---|---|
| `_defer` | `enqueue_ping` | `test_enqueue.py`, `test_worker.py`, `test_request_id.py` |
| `enqueue_ping` | tests only (no app code enqueues a job yet, DL-404) | the same |
| `overdue` | `wl check --closing` (`main.py`) | `test_tech_debt.py` |
| `protect_files.main` | the `PreToolUse` hook | `test_protect_files.py` |

## Gates

- `wl check --closing S5-C0a`, first run: stopped at mutation testing. mutmut crashed (exit 139) in its
  clean run, before any mutant (TD-170). The stack's top:

  ```
  File "<frozen os>", line 789 in encode
  File "<frozen os>", line 706 in __getitem__
  File "<frozen _collections_abc>", line 801 in __contains__
  File ".../mutmut/mutation/trampoline.py", line 54 in get_mutant_under_test
  File ".../mutmut/mutation/trampoline.py", line 85 in trampoline
  File ".../mutmut/mutation/trampoline.py", line 172 in _trampoline_wrapper
  File "backend/tests/unit/rules/test_rank_limits.py", line 75 in test_10000_drops_just_after_one_rank_still_give_a_rank_between
  ```

- Second run, on the final tree but for this record's last lines: green (backend 10,077 passed, frontend
  2,489, CLI 677, mutation testing passed).
- `wl e2e`: green, 190 passed.

## Reviews

One snapshot (`wl review-copy`), in parallel. **Totals:** 0 findings.

- **`checkpoint-reviewer`:** ready, no findings. It noted that TD-170, added after the snapshot, pointed at a
  stack this record didn't have yet: added above.
- **`docs-consistency`** (design-change): no fixes, no decisions.

### Sabotage checks (`checkpoint-reviewer`)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| A resolved entry never blocks a close (R0a.5) | Dropped `is_open` in `overdue()` | `test_a_resolved_entry_is_never_overdue` |
| The hook's other guards stay (R0a.3) | Disabled the lockfile branch | `test_a_lockfile_is_blocked`, `test_the_owner_override_opens_settings_and_hooks_only` |
| A job is deferred on the caller's connection (R0a.4) | No `connection=` | 7 of 8 jobs tests |
| A job carries its request's ID (R0a.4) | Dropped the `request_id` line | 3 jobs tests |

It also put the old code back and saw both new tests fail as recorded above.

## Cost

`uv run wl tokens 2026-12-25T05:00`, before the commit (input / cache creation / cache read / output), the
review of S5-C0's fixes included:
main 100 / 303,673 / 8,817,428 / 53,581; checkpoint-reviewer 24 / 129,015 / 986,164 / 15,466;
docs-consistency 16 / 96,833 / 321,869 / 8,351; general-purpose (the fixes' review) 54 / 780,599 /
3,817,325 / 74,986; row-test-writer 16 / 85,216 / 408,717 / 8,391; total 210 / 1,395,336 / 14,351,503 /
160,775

## Decisions

- **DL-492 also supersedes DL-465 in part**, which the row didn't say: DL-465's text names the freeze file.
  Source: DL-465.
- **TD-170's Fix by is S5-C16**, the slice's tech-debt review. Judgment.

No open questions.
