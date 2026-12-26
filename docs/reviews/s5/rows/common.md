# Slice 5's rows: what every row file shares

Read this first, then the row's file, which wins where the two differ. `docs/reviews/s5/S5-plan.md`
Part 2 is the index: where a row file and the plan differ, the row file wins (it was written against
the code at `338d72b`, Dec 24, 2026).

- **Kind:** one `checkpoint(S5-<row>): <name>` commit, unless the row says otherwise.
- **Tests first:** `row-test-writer` writes them from the row file before any code (DL-479);
  `backend/tests/**/rules/` and `authz/` are `spec-test-writer`'s, in a row marked **spec**.
- **(O)** marks a task the orchestrator does (backend, a migration, a rule, shared code whose callers the
  task can't name), before the
  row's builder tasks. A row "Built by: orchestrator" has only those. Every other task is the
  `builder`'s, once its readiness run returns `READY`.
- **Task keys:** each task's `WTL-<n>` key is made in Waterline's own instance, and written in its
  heading, when the row starts.
- **When a row starts,** the orchestrator reads its file against the code again: an earlier row may
  have moved a name or a line. A line number here is a pointer, never part of the task.
- **Reviewers:** `checkpoint-reviewer`; also `ui-reviewer` when `frontend/src/` or `frontend/e2e/`
  changes; also `security-reviewer` where the row says so.

**Every task, unless it says otherwise:**

- **Files:** nothing outside the files it names, beside their specs.
- **Leaves alone:** permissions (`allowed_actions`), loading, empty, and error states, focus
  handling, announcements, and the API.
- **Look:** Tailwind utilities on our tokens only (UI-STY-1): no hex, `px`, or `p-[13px]`.
- **Tests:** a changed component's spec asserts the new text and behavior and calls
  `expectNoA11yViolations()`; a new control also gets an end-to-end step.
- **A spec named here that doesn't exist** (`ls` it first) is new only when its component is, or
  when the row says "(new)"; otherwise the cases go in the spec of the view that covers the
  component today (a detail in its view's spec, a dialog in its page's).
- **Queries:** a test described with `getByRole` in a `*.spec.ts` asserts the same thing with the
  queries that spec already uses; in an `e2e/` spec it is as written.
- **Migrations:** by the `migration` skill, with a downgrade, and the schema doc in the same commit.
- **API changes:** `uv run wl gen-client`, committing `backend/openapi.json` and `schema.d.ts`.

**At the row's close,** the orchestrator updates the docs the row names, and regenerates only the
screenshots of the guide pages it changes (`uv run wl docs-screenshots`).

**Done when** (every row, beside its own list): its tests pass, `uv run wl check --closing
S5-<row>` and `uv run wl e2e` are green (e2e when code changed), its reviews are resolved, and CI is
green on the push.
