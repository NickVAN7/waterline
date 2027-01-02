# Review record: S5-C0d (Item services' shared loading and locks)

- **Checkpoint:** Slice 5, row C0d (built by the orchestrator)
- **Base commit:** `18e4115`

## Row tests

By `row-test-writer`, before the code. It asked nothing.

| # | Name | Layer | Proves | Fails before the row with |
|---|---|---|---|---|
| 1 | `test_violation_breaks_contract[item-base-imports-an-item-service]` | Unit | T0d.1, Layers: `services/item.py` importing `services/task.py` breaks the service-layer contract | `assert 0 != 0`: `item` is in no layer yet, so 7 contracts kept, 0 broken |

One case, not two: `requirement` is above `task` in the contract, so a base that may not import `task` may not
import `requirement`. The allowed direction is `test_current_app_keeps_every_contract`'s.

| File | New / changed | git hash-object |
|---|---|---|
| `backend/tests/unit/test_import_contracts.py` | changed (one case added) | `68479c03196d50c84ce11cced7b22c8b24acdb40` |

R0d.1's proof is the existing tests, unedited. Those the row names:

| File | git hash-object |
|---|---|
| `backend/tests/api/test_stale_rows_concurrency.py` | `00038fa22c18e3b7a8d78dd006642f4f78cef312` |
| `backend/tests/api/test_task_move.py` | `fd8abe3d4c26ccda0c57192877a4d11c019ab59d` |
| `backend/tests/api/test_requirement_delete.py` | `ead8f94efdd9f0f9d4c49e6dbda3b171842cb0ed` |
| `backend/tests/api/test_list_query_counts.py` | `50f85cdf1eaebd0937dbe39feaafb47da554fe4d` |

## Consumers (A2)

| Changed | Callers | Covered by |
|---|---|---|
| `ItemService` (new) | `RequirementService`, `TaskService` | the rows below |
| `load` | `routers/deps.py` (task, requirement), `SubtaskService.load`, `demo.py` | `api/test_tasks.py`, `test_requirements.py`, `test_subtasks.py`; the demo seed by `wl e2e` |
| `load_deleted` | `routers/deps.py` (both restores) | `api/test_task_delete.py`, `test_requirement_delete.py` |
| `_project`, `_lock_live` | `services/task.py`, `services/requirement.py` | `integration/services/test_task_concurrency.py`, `test_requirement_concurrency.py`, `test_requirement_delete_concurrency.py`, `api/test_stale_rows_concurrency.py` |
| | `services/requirement_approvals.py` (a subclass of `RequirementService`, unedited) | `integration/services/test_approval_concurrency.py`, `api/test_approval_requests.py`, `test_approval_decisions.py` |

## Gates

- First `wl check --closing S5-C0d`, run beside the reviewer's tests: red, 1 failed and 10,077 passed in the
  backend. `tests/integration/test_demo.py::test_the_manual_pass_prints_that_it_built_its_states`: the demo's
  own sign-in was refused as a wrong password. The file then passed on its own, with no change. Its cause
  isn't known; looking for it found TD-173.
- Second, run alone: the backend suite green (10,078 passed), then `mutmut run` crashed (exit 139) in its clean
  run, in Hypothesis's `database.py`, `choices_to_bytes`: TD-170 again. Two native-looking failures in a row could
  mean bad memory, so Argon2 hashed one input 3,254 times on 8 processes: every result the same.
- Third, run alone: the backend suite green again (10,078 passed), then the same crash in `mutmut run`'s clean
  run, under `test_rank.py`. Stopped there, for the owner.
- The gate's steps after mutation testing, run by hand: the frontend's (2,515 passed) and the CLI's (677 passed)
  are green.
- First `wl e2e`: no test ran. The stack's `migrate` container crashed (exit 139); the kernel's log has a general
  protection fault of `alembic` in `libpython3.14.so`. So the crashes aren't mutmut's, and probably this
  workstation's: 45 seconds of plain Python on 6 processes (756 runs) didn't reproduce one.
- Fourth `wl check --closing S5-C0d`, with the workstation's memory changed to one matched pair: 10,078 backend
  tests passed, then combining their coverage failed (`database disk image is malformed`), as TD-152. Every
  coverage file on disk passes SQLite's integrity check, so the fault was in memory or the CPU, not the disk.
- Second `wl e2e`, run alone: green (192 passed), no e2e file edited.
- Dec 27, evening: five more `wl e2e` runs, one of them stopped by a crash in the `api` container, and three more
  `mutmut` runs, all crashed. A Python loop that uses none of our code crashed too, 20 times in 20 runs, and 0 in 20
  with the CPU's turbo off. The owner's diagnosis (Dec 30): the workstation's CPU; the memory passed MemTest86.
- Dec 30, with turbo off, each run alone, and no crash in any: `wl backend mutate` green (765 of 765 mutants killed);
  fifth `wl check --closing S5-C0d` green (10,078 backend, 2,515 frontend, and 677 CLI tests; mutation testing skipped,
  its inputs unchanged since that run); a last `wl e2e` green (192 passed).
- `wl audit` was red that day on five npm advisories, none from this row: fixed first, in `74ec0e3`. The fifth gate
  and the last `wl e2e` ran with that fix in the tree.

## Reviews

One reviewer. No `security-reviewer` or `ui-reviewer`: the diff touches nothing on their lists.
**Totals:** 0 findings. No second pass: only docs changed since (this record and TD-173).

### Pass 1, `checkpoint-reviewer`: ready

No findings, and no questions.

### Sabotage checks (`checkpoint-reviewer`)

| Behavior | Change made (in a copy) | Caught by |
|---|---|---|
| An item deleted while a change waited for its lock is a 404 | `_lock_live`'s `deleted_at` check removed | 4 race tests: "a decision waiting on its requirement's delete…", "an edit waiting on a delete…", and "two deletes at once…" for both items |
| The row is locked and read again before the change | `_lock_live`'s lock removed | at least 9 tests in the approval, requirement, requirement-delete, and task concurrency files |
| Restore finds only an item in the trash | `load_deleted` reads live items | the restore tests (404, not 200 or 403) |

It also put the contract line back to the parent's version: the row's test fails on its assertion.

## Cost

`uv run wl tokens 2026-12-27T17:36`, before the commit (input / cache creation / cache read / output):
main 348 / 839,604 / 17,363,695 / 129,742; checkpoint-reviewer 12 / 70,483 / 224,215 / 7,507;
row-test-writer 16 / 47,938 / 244,123 / 5,586; total 376 / 958,025 / 17,832,033 / 142,835. Main includes
looking into the workstation's crashes, the backup, and the dependency fix.

## Decisions

- **The base's constructor takes the repository and keeps it as `_items`**; the row's sketch declares
  `repository: ItemRepository[M]` on the base. Pyright refuses that: a mutable attribute can't be narrowed to
  `TaskRepository` by the subclass (`reportIncompatibleVariableOverride`). It is still a class, with no new
  `cast` or `Any`, so the row's fallback (four functions) isn't needed. Judgment.
- **`item` is in the contract's lowest layer**, since it calls no service. Source: the build plan, "a new area
  goes in the lowest layer that is above everything it calls".
- **The build plan's feature map and layer table change**, though the row's Docs don't name them. Source: the
  build plan's "its service module is added to the contract", which the table mirrors.
- **TD-173 stays at S5-C16.** Owner, Dec 30, 2026.
- **If the local gate couldn't finish on this workstation, this row alone could be pushed with CI as its final test.**
  Owner, Dec 30, 2026. Not needed: the gate finished green.

## Open for the owner

None.
