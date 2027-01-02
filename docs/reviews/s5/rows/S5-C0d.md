# S5-C0d — Item services' shared loading and locks

Read `common.md` first.

- **Prerequisites:** S5-C0c (order only)
- **Built by:** orchestrator
- **Leaves out:** `PhaseService`, `WorkstreamService`, and `SubtaskService`: they load by ID or
  through a task, and have no trash; the lock order

## What exists

`RequirementService` and `TaskService` repeat four methods, the same but for the model and the
repository: `load`, `load_deleted`, `_project`, and `_lock_live`. The services' order is project
first (`ProjectRepository.hold`), then the item's row (DL-235, TD-74).

## Requirements

- **R0d.1** The four methods exist once, for both services, typed, with no `cast` or `Any` beyond
  today's one. Every query, lock, and lock order is unchanged: the race tests, the query-count tests,
  and the API tests pass unedited.

## Tasks

### T0d.1 (O) (WTL-142) The shared base
- **Files:** new `backend/app/services/item.py`, `services/requirement.py`, `services/task.py`,
  `backend/pyproject.toml` (the layer contract).
- **Change:** a generic base class both services extend:

```python
class ItemService[M: (Requirement, Task)]:
    session: AsyncSession
    repository: ItemRepository[M]   # a Protocol: get_by_number, get_deleted_by_number, lock

    async def load(self, key: str, number: int) -> tuple[M, Target] | None: ...
    async def load_deleted(self, key: str, number: int) -> tuple[M, Target] | None: ...
    async def _project(self, item: M) -> Project: ...
    async def _lock_live(self, item: M) -> None: ...
```

  Each body is today's. The `Protocol` sits in the same file. If pyright (strict) can't type the
  generic without a new `cast`, use four module functions that take the repository instead, and say so
  in the review record: the point is one copy, not a class.
- **Layers:** `services/item.py` is below `requirement` and `task` in the service-layer contract
  (`backend/pyproject.toml`), and imports neither. `tests/unit/test_import_contracts.py` gets the
  violation case the contract's rule asks for.
- **Tests:** none new beyond the contract's case. Existing tests, unedited, are the proof (R0d.1),
  above all `test_stale_rows_concurrency.py`, `test_task_move.py`, `test_requirement_delete.py` and
  `test_list_query_counts.py`. Both services reach the 90% gate as before.

## Touches (consumers)

The routers load items through `load` and `load_deleted` (`routers/deps.py`): the names and
signatures stay, so they don't change. `services/requirement_approvals.py` subclasses `RequirementService` and
calls `_project` and `_lock_live`: it changes only if the four functions are used instead.

## Docs

The developer guide's section on adding an area, and the `new-area` skill, where they show an item
service's `load`: they name the base.

## Done when

`grep -n "async def load_deleted\|async def _lock_live" backend/app/services/{requirement,task,item}.py`
finds each once.
