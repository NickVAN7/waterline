---
name: test-writer
description: Use whenever writing, changing, or reviewing tests in Waterline (backend or frontend), including the tests inside new-area and migration work. Picks the test layer, enforces assertions that can actually fail, and proves each test catches the bug it names.
---

# Writing tests that can fail

A test exists to catch a specific bug. Coverage is a side effect, not the goal: a test that no
plausible bug would break is worse than no test, because it makes the code look safe.

Read first: `docs/testing-strategy.md` (layers, factories, isolation, gates) and the design-doc
or schema-doc section that defines the behavior you're testing.

**Who writes which test** (DL-479): a row's tests are written before its code by the
`row-test-writer` agent, which follows this skill, and the implementer never changes them (the
`checkpoint` skill, step 0); `app/rules/` and `app/authz/` tests by `spec-test-writer` (section
4). The implementing session writes only a review fix's test (with its fail-first proof) and a
test a gate needs (coverage, a surviving mutant), and a design change's tooling tests.

## 1. List the behaviors before writing any test

Build this table first, from the docs, not from the code:

| Behavior | Source | Layer | Bug it catches | Proof it fails |
|---|---|---|---|---|
| Member can't delete an approved requirement | design §5 deletion table | unit + API | reporter check ignores `approved_revision_id` | spec test: fails against the always-allow stub |

The "Proof it fails" column is required for tests of `backend/app/rules/` and
`backend/app/authz/`, and for every test `row-test-writer` writes (DL-479);
`checkpoint-reviewer`'s sabotage check covers the rest (DL-393).

Where behaviors come from:
- every row of every table in the relevant design-doc section (roles, transitions, deletion);
- every constraint and index in the schema-doc tables you touch (unique, CHECK, partial index);
- every error response the feature can return (404, 403, 409, 422) and its error `code`;
- every side effect: activity-log entries, deleted sessions, counter increments, cancelled
  approval requests, jobs enqueued.

**Every allowed case gets a denied counterpart row.** Authorization and validation bugs hide in
the cases that should fail.

Include the finished table in the checkpoint summary.

## 2. Choose the layer

Use the cheapest layer that can catch the bug.

| Behavior | Layer |
|---|---|
| Pure logic: transition table, approval policy, key/username validation, rank math | Unit (`tests/unit/`) |
| Queries, access scoping, soft delete, optimistic locking, numbering, `log_change()`, cross-area service calls | Integration (`tests/integration/`) |
| HTTP contract: status codes, error body, cookies, CSRF/Origin, 404-not-403, request validation | API (`tests/api/`) |
| Component rendering, composables, stores, route guards | Vitest |
| A user flow across screens | Playwright (only the slice's critical flows) |

**Wiring tests.** A rule proven in a unit test is only enforced if the endpoint actually calls
it. For every authorization rule and business rule, add at least one API or integration test
showing the real endpoint or service denies the forbidden case.

## 3. Rules for every test

1. **Name the behavior**: `test_member_cannot_delete_approved_requirement`, not
   `test_delete_2`.
2. **Assert the outcome, not only the response.** After a mutation, check:
   - the response (status, error `code`, relevant body fields);
   - persisted state, re-read from the database with a fresh query (not the object the service
     returned);
   - side effects (the `activity_log` row with its `action`, `field_changed`, `old_value`,
     `new_value`, `changed_by`; deleted sessions; counter values);
   - the effect on other people: the other user can now see / no longer see / still use
     something.
3. **Expected values are literals from the spec.** Write `assert display_id == "PMT-TA-45"`,
   never `assert display_id == format_display_id(project, task)`. Computing the expected value
   with the code under test makes the test unable to fail.
4. **Set what you depend on.** Pass every value the test relies on to the factory explicitly
   (`TaskFactory(status=TaskStatus.IN_REVIEW, reviewer=reviewer)`). Never assert a value that
   only the factory set as though the code produced it.
5. **Test boundaries on both sides.** Project key: 3 and 6 characters pass; 2 and 7 fail; a
   leading digit fails; lowercase input is uppercased. Dates: equal, one before, one after.
6. **No logic in tests.** No `if`, no loops over expected values (use `parametrize`), no
   `try/except` (use `pytest.raises(..., match=...)`), no `sleep`.
7. **Assert errors precisely**: the status *and* the error `code`; `pytest.raises(IntegrityError,
   match="<constraint name>")` for database constraints.
8. **One behavior per test.** Parametrize tables (roles, transitions) instead of copying tests.
9. **Real database; mock only the outside world.** Mock outbound HTTP (GitHub) at the `httpx`
   boundary. Never mock the unit under test, repositories, `authorize()`, or `log_change()`.

### Banned patterns

| Pattern | Why it's shallow | Instead |
|---|---|---|
| `assert r.status_code == 200` as the only check | passes if the endpoint does nothing | also assert state and side effects |
| `assert result is not None` as the main check | almost anything passes | assert the specific value |
| Expected value from the code under test | can't fail | literal from the spec |
| Asserting a value the factory set | tests the factory | set it, then assert what the code changed |
| Allowed case with no denied case | misses the bug that matters | add the denied row |
| Unit-tested rule with no wiring test | rule may never be called | add an API/integration test |
| `if`/loops/`try` in a test | hides which case failed | `parametrize`, `pytest.raises` |
| Snapshot as the only frontend assertion | passes whatever renders | assert visible text, state, emitted events |

## 4. Prove each test can fail

- A frozen spec test (`.claude/spec-freeze.txt`) is changed only with the owner's approval; ask.
- **`rules/` and `authz/`: test first, by `spec-test-writer`.** The implementing session never
  writes these tests, except a real endpoint's denial test the docs don't yet specify (below;
  DL-32). Write interface stubs first (signatures and types, each returning one fixed
  wrong answer, e.g. always deny), then invoke the `spec-test-writer` agent with the checkpoint ID,
  the design-doc sections and tables to cover, the stub paths, the built modules it may read, and
  the test files it may create or extend. It writes the tests from the docs without reading any app
  code beyond the stubs and the built modules you list, and proves each fails against the stub's
  answer or its opposite. Then `uv run wl spec-freeze <its files>` (DL-459), and implement until
  green. Its output (behavior table, files with their
  `git hash-object`) goes in the review record's "Spec tests" section. If the implementation can't
  pass a spec test, stop and ask the owner whether the doc or the test is wrong; list any change
  they approve in the record. For `authz/`, the agent also writes the integration and API tests and
  the test-only routers (DL-16); list the already-built modules it may read (the app factory, error
  and auth helpers). It tests a real endpoint only when the docs specify it (method, path, error
  responses): stub that route too (its schemas, calling the authorization stub) and list it. For
  an endpoint the docs don't specify, write its denial test yourself once it's built, under the
  sabotage check (DL-32). Tests you add on top for other code follow the rest of this skill.
- **Everything else** (beyond `row-test-writer`'s tests, which prove each fails, DL-479)**:
  sabotage check where in doubt** (no "Proof it fails" entry needed, DL-393).
  For a behavior whose test might not catch its bug, make the smallest change to
  the code that breaks it (invert a condition, remove the `log_change()` call, drop the
  access-scoping filter, skip the version check, return early), run the related tests, and confirm
  at least one fails. Restore the code and confirm with `git diff` that no sabotage remains (a
  leftover would also fail `wl check`).
- **If nothing fails, the test is shallow.** Fix the test; don't move on.
- **Mutation testing** (`docs/testing-strategy.md`): no surviving mutants in
  `app/rules/` or `app/authz/`. Kill a survivor with a new or sharper test. Only a truly
  equivalent mutant (one that can't change behavior) may be marked `# pragma: no mutate`, with a
  comment explaining why.

## 5. Templates

Fixture and helper names below are illustrative; use the ones in `tests/conftest.py` and
`tests/factories/`.

**Unit — a table from the design doc, both sides:**

```python
@pytest.mark.parametrize(
    ("relationship", "to_status", "allowed"),
    [
        # design-doc §5, task status transitions, from in_review
        ("assignee", TaskStatus.DONE, True),
        ("reviewer", TaskStatus.DONE, True),
        ("other_member", TaskStatus.DONE, False),
        ("reviewer", TaskStatus.IN_PROGRESS, True),
        ("assignee_with_reviewer_set", TaskStatus.IN_PROGRESS, False),
    ],
)
def test_transition_from_in_review(relationship, to_status, allowed):
    assert can_transition(TaskStatus.IN_REVIEW, to_status, relationship) is allowed
```

**Integration — state and side effects, not just the return value:**

```python
async def test_deleting_task_hides_it_and_logs_the_actor(session, member):
    task = await TaskFactory.create_async(project=member.project, reporter=member.user)

    await task_service.delete(actor=member.user, project_key=member.project.key, number=task.number)

    assert await task_repo.get_by_number(member.project, task.number) is None
    stored = await task_repo.get_by_number(member.project, task.number, include_deleted=True)
    assert stored.deleted_at is not None
    log = await activity_repo.for_entity(EntityType.TASK, task.id)
    assert [(e.action, e.changed_by) for e in log] == [(Action.DELETED, member.user.id)]
```

**API — tenant isolation (a test every new endpoint needs):**

```python
async def test_task_is_404_for_user_in_another_org(client_for, task, outsider):
    r = await client_for(outsider).get(f"/api/projects/{task.project.key}/tasks/{task.number}")

    assert r.status_code == 404
    assert r.json()["code"] == "not_found"
    assert task.title not in r.text
```

**Concurrency (`@pytest.mark.concurrency`) — parallel transactions, real commits.** Name every
table the test commits to in the marker (they're truncated afterwards; a test that leaves rows
in any other table fails). Committed parents come from factories inside
`committing_factories(...)`; `run_in_parallel` holds every transaction at a start barrier so
they really overlap, under a time limit (`tests/support/concurrency.py`). Sabotage-check a race
test against a non-atomic version of the code.

```python
@pytest.mark.concurrency("project_counter", "project", "organization", "workspace")
async def test_parallel_allocations_never_collide(concurrency: SessionMaker) -> None:
    async with committing_factories(concurrency):
        project = await ProjectFactory.create_async()

    async def allocate(session: AsyncSession, _index: int) -> int:
        return await NumberingService(session).allocate_number(project, NumberPrefix.TASK)

    numbers = await run_in_parallel(concurrency, MAX_PARALLEL, allocate)

    assert sorted(numbers) == list(range(1, MAX_PARALLEL + 1))
```

**Property (Hypothesis) — invariants over many inputs:**

```python
@given(st.lists(st.tuples(st.integers(0, 50), st.integers(0, 50)), max_size=100))
def test_rank_keys_always_sort_between_their_neighbors(moves):
    order = apply_moves(initial_order(), moves)
    assert order == sorted(order, key=lambda item: (item.rank, item.id))
```

**Frontend (Vitest):** mount the component with the typed API client mocked, then assert what
the user sees and can do: text, disabled/hidden actions, emitted events, the 409 reload prompt,
field errors from a 422. Never assert on internal component state.

**Playwright:** only the flows in the slice's "Done when" list, against the full stack.

The frontend spec and e2e traps (overlays, timers, AutoComplete, jsdom's limits, reflow and
forced-colors checks) are in `.claude/skills/vue-screen/traps.md`, "Specs and end-to-end tests".

## 6. Done checklist

- [ ] Behavior table complete, with denied rows and a source for each behavior.
- [ ] Each behavior tested at the cheapest layer that catches it, plus wiring tests for rules.
- [ ] "Proof it fails" filled in for every `rules/` and `authz/` row (spec test failing against
      the stub, or killed mutant; DL-393) and every `row-test-writer` test (DL-479).
- [ ] No banned patterns.
- [ ] `uv run wl check` green.
