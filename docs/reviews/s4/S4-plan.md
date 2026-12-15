# Review record: Slice 4 plan (Dec 11 to 13, 2026)

**Status:** the plan as committed in S4-C0 (DL-457): Part 5's Q1 to Q27 answered Dec 12, the
row files' questions (Q-C1-1, Q-C7-1, Q-C11-1, Q-C11-2, Q-C12-1, Q-C12-2, Q-C16-1) answered
Dec 13; DL-462's "the repo wins" confirmed. Built from
`docs/reviews/s4/S4-plan-draft.md`, the Slice 3 retro (`docs/reviews/s3/S3-retro.md`), the
owner's UI feedback (`docs/reviews/s3/S3-ui-feedback.md`), the outside audit's handoff and its
gap report (`docs/audit/2026-12-06-s3-gap-report.md`, copied in by S4-C0), the 18 tech-debt
entries due in Slice 4, and the code on `s4` at `669b216` (Slice 3's merge).

**Owner's answers already given (Dec 11):** the handoff's slice numbers follow DL-455
(pre-deployment hardening is Slice 8, GitHub Slice 9); API tokens are built in Slice 4 for
Claude to use Waterline, the public API and its keys later; the handoff's H1 to H6 become
Slice 4 rows; S4-C0 defines every row in full (work, requirements, tasks, tests, prerequisites),
written here so the import row can load them into Waterline.

- Part 1: the build plan's Slice 4 section
- Part 2: the row template and every row in it
- Part 3: decisions to record (decision-log entries) and design-doc changes
- Part 4: threat model
- Part 5: open questions

**Fixes and conventions** (the parts of `S1-plan.md`'s format this plan uses): the fixes are
the rows themselves (the audit's findings, the retro's actions, Slice 3's carried-over findings,
each placed in Part 7 and Part 6). The conventions every row follows are Part 2's row template,
the builder-ready bar, "Common to every G4 row", and the rule that a row file wins over its
summary here.

- Part 6: the owner's UI feedback, item by item, to its row
- Part 7: Slice 4's tech debt, entry by entry, to its row

---

# Part 1 — Build plan: Slice 4 — Workflow and readiness

**Goal:** the Slice 3 retro's actions are checks, not prose; agents work under tighter
guardrails and a fast inner loop; Waterline runs a database of its own that survives, and agents
read and update its tasks with an API token; a Sonnet builder agent builds rows from tasks an
Opus orchestrator writes, tried on the UI group; the backend logs with request IDs; the test
suite's API layer is reviewed and its gaps filled; the owner's Slice 3 UI feedback is in; and
Slice 3's carried-over findings are closed.

**Before starting:** Part 5's questions answered; `uv run wl audit` green.

**Groups** (A6: the owner looks at each group's screens at its review point):

| Group | Rows | Review point |
|---|---|---|
| G1 Guardrails and loop | C1, C2 | after C2 |
| G2 Waterline for Waterline | C3, C4, C5 | after C5: the owner sees a task created and updated by an agent |
| G3 Hardening | C6, C7, C8, C9, C10, C11 | after C11 (screens: C7's reference IDs) |
| G4 UI feedback (the workflow trial, A7) | C12 to C20, with C14a and C16a | after C14a, C17, C20 (three looks, not one) |
| — | C21 | slice end |

| # | Checkpoint | Includes |
|---|---|---|
| 0 | Planning | This plan record; the rows; the testing plan for the new workflow (A7); the decision-log entries (Part 3); the gap report copied in; the readiness review and `docs-consistency`; docs only (DL-457) |
| 1 | Agent guardrails (H1) | `permissions` in `.claude/settings.json`; `protect_files.py` covers the lockfiles, `.env*`, `.claude/settings.json`, `.claude/hooks/**`; the spec-test freeze; the untrusted-content and two-failed-attempts rules; the PR template; A2's consumer list and A3's fail-first proof in the `checkpoint` skill; `chore:` |
| 2 | Inner loop and gates (H2) | `wl fast`; the xdist test out of the unit tier; the frontend coverage floor raised; the format hook reports lint errors, never blocking (Q6); `wl check` fails on overdue tech debt (A4, O9); TD-125's slow tests; `chore:` |
| 3 | Waterline's own instance | A second Compose project (`waterline-own`) with its own volume, never seeded or wiped; `wl own up/down/backup/restore/migrate`; `wl seed --manual-pass` on its own stack (DL-454 (5)) |
| 4 | API tokens | `api_token` table, hashed and prefixed, expiring, revocable, resolving to a user; bearer auth beside the session; `wl admin token create/list/revoke`; audit events; `security-reviewer` |
| 5 | The builder agent and the plan's import | `.claude/agents/builder.md` (`model: sonnet`): don't guess, ask through the orchestrator (the owner confirms each answer in the trial), a work log per row checked by `checkpoint-reviewer`, the readiness run; `model:` set on the agents Q3 picks; the task template; the `checkpoint` skill's orchestrator steps; token usage per checkpoint recorded; the orchestrator imports every row into the own instance (those done as done) |
| 6 | Observability: backend (H3) | Request-ID middleware, `configure_logging`, redaction, access log, event names, `request_id` in the error body (`wl gen-client`), job correlation, Compose log rotation; `security-reviewer` |
| 7 | Observability: frontend (H4) | `app.config.errorHandler` and `unhandledrejection`; "Reference: …" in error UI; no client error endpoint (Q9: Slice 8 decides); `ui-reviewer` |
| 8 | Test-suite value review (H5) | Measure `tests/api` (durations, per-test coverage); propose integration tests per user type and the trimmed per-endpoint authz tests; **stops for the owner's approval**; docs only (`docs:`) |
| 9 | The approved trim (H5) | Only what C8's approval allows: the integration tests added first, then the authz API tests trimmed; spec tests change only as approved |
| 10 | Testing-plan gaps (H6) | Hypothesis fuzzing over request schemas (no 500s), in `wl check --full` and CI only (Q10); query-count assertions on list endpoints |
| 11 | Shared-code cleanup | `useAnnouncer`; one URL-filter picking helper (the two `chosen` copies); slice-number comments re-numbered (DL-455) |
| 12 | Layout and text | Section spacing and dividers (a guide rule); hint and instruction text removed; A5's `ui-reviewer` checks |
| 13 | Shell and navigation | My work de-selects the project; Favorites in the project selector (`favorite=true` on the org's project list); the org overview reachable from the org name; Members, Activity, Trash as tabs under Project settings (Q23); Access review in ⋯; TD-114 |
| 14 | My work and the org's project list *(auto-continue)* | My work's tiles and counts; projects by status (Q26); "Show archived" on the org's project list (Q24) |
| 14a | Forms and admin lists | Save disabled until changed (four forms); Sessions collapsed; one add-member form (org and project); Owners column; deactivated users' rows; TD-143 |
| 15 | Lists and filters | Saved filters inside Add filter; Expand and Move on the filter line; a list settings menu (Show done and cancelled); the Order control, tried live (Q11); the match count (O7); TD-117, TD-147, TD-149 (dropped) |
| 16 | Item panel layout | Buttons at the top; tabs set apart; History and Revisions one line each; Compare behind a button; Approve by hand outlined; Approval by status; one actions menu (DL-469) |
| 16a | Item panel: Info and its tech debt *(auto-continue)* | Info condensed, tried live (Q12, O8); `useItemDetail` (simplicity 2); TD-107, 118, 119, 144 |
| 17 | Subtasks and deleting a task | Subtasks as a checklist (Q13 (a)), with a subtask's description (TD-145); a screen deletes a task (DL-454 (2)) |
| 18 | Backlog and board | Bigger Backlog/Board tabs; drag handles; Title then Assignee; one priority display; board tiles; Move and Change status off the board; a task move on an out-of-date view is a 409 (O1) |
| 19 | Timeline and Workstreams | Drag to reorder and `useRowActions` (O2); the "Move to bottom" indent; Start/End vs Baseline (Q14); what a workstream is, on screen and in the guide |
| 20 | Documentation | The humanizer pass over `docs/user-guide/`; collapsible sidebar sections; Next as a button |
| 21 | Slice verification | `slice-end`: reviewers (`docs-consistency` and `user-guide-verifier` on Opus, Q3), an Impeccable critique of the changed screens (Q21), TD-109, TD-110 and TD-139 re-verified (Q15), the tech-debt review (TD-19, 64, 86, 116), screenshots, the trial's numbers against Slice 3, the retro, the merge |

---

# Part 2 — The rows

## The row template (A1)

Every row below uses these fields. A field with nothing in it says "none". **Each row's full
text is its own file, `docs/reviews/s4/rows/S4-C<n>.md`** (requirements, tasks by file, tests by
name, and the questions it still needs answered); the summaries below are the index. Where a
summary and its file differ, the file wins (it was written against the code).

- **Kind:** every row is one `checkpoint(S4-Cxx): <name>` commit; a row whose content is
  tooling or docs names `chore`, `ci` or `docs` in its body (DL-468)
- **Prerequisites:** the rows that must be committed first
- **Built by:** orchestrator (the main session) or the `builder` agent (from Waterline's tasks);
  a row can split: its backend or shared-code tasks by the orchestrator first, its screen tasks
  by the builder after
- **Reviewers:** beyond `checkpoint-reviewer`
- **Work:** what changes, in a paragraph
- **Requirements:** each one testable; `R<row>.<n>`
- **Tasks:** each a builder's unit: the files, the change, the rule it applies (quoted where a
  builder would otherwise read a design doc); `T<row>.<n>`
- **Tests:** what proves each requirement, and the layer
- **Touches (consumers):** shared code changed, with every consumer and the test covering it (A2)
- **Docs:** what each doc gains
- **Leaves out:** what a reviewer shouldn't ask for
- **Done when:** the check that closes it

Questions are not a field: Part 5 holds the plan's questions and each row file the row's own
(`Q-C<n>-<m>`, listed in Part 5); all are answered before C1 starts, so no row starts with one
open (A1). A field a row file leaves out is taken from the row's summary below, or for G4 from
"Common to every G4 row"; a field with nothing in it says "none". A re-cut still needed is batched at its group's
start, with no decision-log entry unless a rule changes (A1).

### Builder-ready: the bar a builder's task meets

A task a builder builds says, in the task itself (the builder reads no design doc on its own):

1. **Files:** every file it changes or adds, and that nothing else changes.
2. **Visible text:** every label, heading, message, and button text, in quotes.
3. **Look:** the token or Tailwind class for each size, spacing, color, and border it sets,
   where the owner's feedback is about the look.
4. **States:** what shows while loading, when empty, on an error, and without permission, or
   "unchanged" for each.
5. **API:** the endpoint and fields it reads or sends, all existing; a new or changed endpoint
   is an orchestrator task, committed before the builder's task starts.
6. **Rules:** each UI-guide rule or decision it applies, by ID and quoted.
7. **Tests:** each test by file and name, its layer, and what it asserts; which requirement it
   proves.
8. **Leaves alone:** what looks related but isn't in the task.

**Checked before a builder row starts (the readiness run):** a `builder` reads each of the row's
tasks and the files they name, changes nothing, and returns every question it would have to ask
(R5.6). The orchestrator closes each one: it amends the task, or asks the owner. The row starts
when a readiness run returns no questions. The number of questions per row is one of the trial's
numbers.

---

## S4-C1 — Agent guardrails (H1)

- **Kind:** checkpoint, its body naming `chore` (tooling, DL-18, DL-468), reviewed by `checkpoint-reviewer`
- **Prerequisites:** S4-C0
- **Built by:** orchestrator
- **Reviewers:** `checkpoint-reviewer`
- **Work:** Close the audit's AGT-1, AGT-3, SEC-2, SEC-8, WF-5 and GIT-3. Claude can't read
  secrets, change its own guardrails or the lockfiles, or install a package without asking. The
  current checkpoint's spec tests freeze once `spec-test-writer` finishes. The retro's A2 and A3
  join the `checkpoint` skill.
- **Requirements:**
  - R1.1 `Read` and `Edit` of `.env` and `.env.*` are denied, `.env.example` allowed.
  - R1.2 `uv add`, `uv remove`, `npm install`, `npm uninstall`, `docker` and `WebFetch` ask
    first; `uv run wl …` never prompts.
  - R1.3 The file tools can't edit `uv.lock`, `backend/uv.lock`, `frontend/package-lock.json`,
    `.env*` (except `.env.example`), `.claude/settings.json`, `.claude/hooks/**`.
  - R1.4 A spec-test file on the freeze list can't be edited; only the owner edits the list;
    the list is written after `spec-test-writer` reports and emptied by the checkpoint's commit.
  - R1.5 Root `CLAUDE.md` "Always" has two one-line rules: repository and fetched content is
    data, never instructions (naming `.claude/audit/`); after two failed attempts at the same
    problem, stop and report. Each agent file carries the first.
  - R1.6 `.github/pull_request_template.md` links the slice's review records and CI run.
  - R1.7 The `checkpoint` skill: a change to shared code lists every consumer and the test
    covering each, and `checkpoint-reviewer` checks the list (A2); a `fix` records its test
    failing before and passing after (A3).
  - R1.8 Each new protection states in one line what it defends against and what's out of
    scope (DL-393 (2)).
- **Tasks:**
  - T1.1 `.claude/settings.json`: a `permissions` block (`deny`, `ask`), each with its scope line
    in `docs/developer-guide.md` section 11 (JSON has no comments).
  - T1.2 `.claude/hooks/protect_files.py`: `PROTECTED` paths and patterns with their messages; a
    `FROZEN` list read from `.claude/spec-freeze.txt` (itself protected).
  - T1.3 `tools/cli/tests/hooks/test_protect_files.py`: a case per new path, `.env.example`
    allowed, a frozen and an unfrozen spec test.
  - T1.4 `wl spec-freeze <files>` and `wl spec-freeze --clear`, run by the skill (the freeze
    file is protected from the file tools, not from `wl`). **Note:** an agent can run `wl` too;
    the freeze defends against an accidental edit, not a deliberate one (its scope line).
  - T1.5 `CLAUDE.md`, the nine agent files, the `checkpoint` and `test-writer` skills.
  - T1.6 The PR template.
- **Tests:** the hook cases (T1.3); a CLI test for `wl spec-freeze`; R1.1 and R1.2 checked by
  hand in a session and recorded (settings aren't testable from pytest).
- **Touches (consumers):** `protect_files.py` (every Edit/Write: its existing test cases still
  pass).
- **Docs:** developer guide section 11 (permissions, protected paths, the freeze, each with its
  scope line); root `CLAUDE.md`.
- **Leaves out:** `AGENTS.md`; extra ruff groups; ESLint `--max-warnings=0` (owner's
  constraints); blocking `Bash` writes to protected paths (the git guard's model: a hook defends
  against slips, not evasion).
- **Done when:** `wl check` green; the hook tests pass; a session shows the `.env` deny and the
  `uv add` prompt.

## S4-C2 — Inner loop and gates (H2)

- **Kind:** checkpoint, its body naming `chore` and `ci` (DL-468)
- **Prerequisites:** C1
- **Built by:** orchestrator
- **Reviewers:** `checkpoint-reviewer`
- **Work:** A sub-minute inner loop, test-tier hygiene, a coverage floor near what's measured,
  and the retro's A4.
- **Requirements:**
  - R2.1 `uv run wl fast` runs the backend unit tier without the database (`pytest tests/unit
    -n 0 --no-cov`), `vitest related` on changed frontend files, and ruff on changed Python
    files, in under 60 s on the owner's machine.
  - R2.2 `tests/unit` passes with Postgres stopped: the xdist test moves to `tests/integration`
    (or a `needs_db` marker).
  - R2.3 The frontend floor is raised to the measured level less 1 point, per metric
    (re-measured first; S3's was 96.1 / 93.3 / 94.6 / 97.9).
  - R2.4 The format hook reports ruff and ESLint errors for the edited file without blocking
    (Q6).
  - R2.5 `wl check` fails when an open tech-debt entry's **Fix by** names the checkpoint being
    closed (A4, O9).
  - R2.6 TD-125: the four slow tests made cheaper (fewer rows drawn in jsdom; the e2e split).
- **Tasks:** T2.1 the `fast` command in `tools/cli`; T2.2 move the test; T2.3 measure and set
  `vitest.config.ts`; T2.4 `format_file.py`; T2.5 the overdue check, reading the
  checkpoint ID from the branch's last commit or an argument; T2.6 TD-125.
- **Tests:** CLI tests for `fast`'s steps and the overdue check (a fixture tech-debt file with an
  entry due at the checkpoint fails, one due later passes); the unit tier run with the database
  stopped in CI's unit job.
- **Touches (consumers):** `wl check` (CI and every checkpoint); the format hook (every edit).
- **Docs:** root `CLAUDE.md` Commands (`wl fast` as the inner loop); developer guide section 3;
  testing strategy (the floor).
- **Leaves out:** a watch mode.
- **Done when:** `wl fast` under 60 s, timed on the owner's machine; `wl check` green.

## S4-C3 — Waterline's own instance

- **Kind:** checkpoint
- **Prerequisites:** C2
- **Built by:** orchestrator
- **Reviewers:** `checkpoint-reviewer`
- **Work:** A Waterline the build is tracked in, whose data survives every dev command.
- **Requirements:**
  - R3.1 `wl own up` starts a second Compose project (`waterline-own`) on its own ports and
    named volume, migrated forward only; `wl own down` stops it, keeping the volume.
  - R3.2 No `wl` command other than `wl own …` touches that volume; `wl seed`, `wl test`,
    `wl e2e` and `--manual-pass` can't reach it.
  - R3.3 `wl own backup` writes a `pg_dump` to `~/.waterline/backups/` (outside the repo) with
    a timestamp; `wl own restore <file>` restores one into a stopped instance, after a
    confirmation.
  - R3.4 `wl own up` first backs up when a migration is pending.
  - R3.5 `wl seed --manual-pass` runs on its own stack, as `wl e2e` does, never the dev
    database (DL-454 (5)).
- **Tasks:** T3.1 a Compose override or `-p waterline-own` with its env file; T3.2 the `own`
  commands; T3.3 `--manual-pass` on the e2e stack's pattern.
- **Tests:** CLI tests on the commands they build (project name, volume, ports, the backup path);
  a CLI test that `seed` refuses the own project.
- **Touches (consumers):** `docker-compose.yml` (`wl up`, `wl e2e`, CI's e2e job).
- **Docs:** developer guide (the own instance, backup and restore).
- **Leaves out:** scheduled backups; offsite copies.
- **Done when:** the owner runs `wl own up`, creates a project, runs `wl seed` and `wl test`, and
  the project is still there.

## S4-C4 — API tokens

- **Kind:** checkpoint (`new-area`, `migration`; `spec-test-writer` for the authz context
  resolution)
- **Prerequisites:** C3
- **Built by:** orchestrator
- **Reviewers:** `checkpoint-reviewer`, `security-reviewer`
- **Work:** The design doc's deferred API tokens (design-doc §16, "Deferred until first need"),
  for their first need: agents reading and updating Waterline's tasks. Scoped to that need; the
  public API and keys for outside callers stay later (Slices 8 and 9, Part 3).
- **Requirements:**
  - R4.1 `api_token`: `id`, `user_id`, `name`, `prefix` (shown, e.g. `wlt_ab12cd`), `token_hash`
    (SHA-256 of a 32-byte random secret), `expires_at` (required, at most 90 days), `revoked_at`,
    `last_used_at`, `created_at`.
  - R4.2 `Authorization: Bearer wlt_…` authenticates a request as the token's user; the rest of
    the request is the same as a session's (`authorize()` unchanged). A token request skips the
    CSRF/`Origin` check only because it carries no cookie.
  - R4.3 An expired, revoked, unknown or malformed token gets 401 with the standard body; a
    deactivated user's tokens stop working.
  - R4.4 `wl admin token create --user <email> --name <n> --days <d>` prints the secret once;
    `list` shows prefixes and dates; `revoke <prefix>`.
  - R4.5 Creating and revoking a token are admin audit events (§10.1); `last_used_at` is updated
    at most once a minute.
  - R4.6 A token can't create or revoke tokens, change a password, or manage sessions.
- **Tasks:** T4.1 model and migration; T4.2 `core/security.py` token hashing and lookup; T4.3
  the auth dependency reads the bearer header; T4.4 the `wl admin` commands; T4.5 the audit
  events.
- **Tests:** unit (hashing, prefix parsing, expiry); integration (lookup, revoke, deactivated
  user); API (401 cases; a token request allowed where its user is; refused on the R4.6 routes;
  no CSRF check with a bearer; a bearer **and** a cookie is refused).
- **Touches (consumers):** the current-user dependency (every authenticated route: the full API
  suite).
- **Docs:** design doc (tokens move from "Deferred" to §4); schema doc; developer guide (creating
  a token for an agent).
- **Leaves out:** a screen (no new workspace-level screens, DL-393); token scopes; keys for
  outside callers.
- **Done when:** `wl check` green; `curl` with a token reads a task on the own instance.

## S4-C5 — The builder agent and the plan's import

- **Kind:** checkpoint, its body naming `chore` (agents and skills) and `docs` (the workflow's
  rules) (DL-468)
- **Prerequisites:** C4
- **Built by:** orchestrator
- **Reviewers:** `checkpoint-reviewer`
- **Work:** The workflow the retro's A7 tries: the orchestrator writes each row's requirements and
  tasks into the own instance; a `builder` agent on Sonnet builds one task from them, asking
  instead of guessing and logging what it did; the orchestrator answers and judges; the reviewers
  verify the log against the diff and the plan.
- **Requirements:**
  - R5.1 `.claude/agents/builder.md`, `model: sonnet`, tools `Read`, `Grep`, `Glob`, `Edit`,
    `Write`, `Bash`: given a row ID and a task's Waterline key, it reads the task and its
    requirement with `curl` and its token, changes only the files the task names, writes the
    tests it lists (`test-writer` skill), runs `wl fast`, and sets the task to "In review". It
    never commits, never edits a spec test or a frozen file, and never sets any other status.
  - R5.2 **Don't guess.** The agent file says, in these words: "Don't guess. If the task, its
    requirement, or a rule it quotes doesn't say what to do, and your choice would change what a
    user sees or reads, what the API accepts or returns, what is stored, what a test asserts, or
    a file the task doesn't name, stop and ask. Don't pick the likelier option and mention it
    afterwards. A question costs a minute; a guess that ships costs a fix." It lists what the
    builder decides by itself without asking: local names, import order, how code inside a named
    file is split into functions, and test fixture values that no assertion depends on.
  - R5.3 **Asking.** A builder with a question stops changing files, writes the question in its
    work log (R5.4): what it read, the options it sees, and what each would change. It then
    returns `BLOCKED` with the questions. The orchestrator answers only from a written source
    (the task, this plan, a doc section, a decision, the code), quoted. With no source, it asks
    the owner. **During the trial (all of G4), the owner sees every question with the
    orchestrator's recommendation (its answer, the source it rests on, or "no source: my
    judgment"), and confirms or overrules it before the builder resumes,** even when a source
    answers it. Each question is recorded in the work log with the recommendation, the owner's
    answer, and whether they agreed. Each answer goes into the work log and, when it fills a gap in the task,
    into the task in Waterline, so the task reads complete afterwards. The builder resumes in its
    own context (`SendMessage`), not a fresh start.
  - R5.4 **The work log.** The builder writes `docs/reviews/s4/work-logs/S4-C<n>.md` (a subfolder, so the slice's folder keeps only its review records), one per row
    with one section per task, as it works, not at the end. Each section has: the task key and
    its requirement IDs; each file changed, with the task step it serves; each test added, the
    requirement it proves, and its fail-first proof (the test run failing before the change and
    passing after, the command and its result line, A3); the `wl fast` result; the questions
    and their answers; and anything not done, with the reason. Any departure from the task needs
    an answer recorded under the questions; there are no others.
  - R5.5 **The log is checked, not trusted** (root `CLAUDE.md`: nothing is verified because the
    session that did the work says so). For a builder row, `checkpoint-reviewer` also checks:
    every file in the row's diff is listed in the log under a task that names it; every
    requirement of the row has a test in the log, and that test exists and asserts it; each
    fail-first proof holds when re-run on the parent commit (a sample of three); and each answer
    in the log is reflected in the task. A mismatch is a finding.
  - R5.6 **The readiness run** (Part 2, "Builder-ready"): the builder, given `--readiness`,
    reads a row's tasks and the files they name, changes nothing, and returns its questions.
  - R5.7 `model:` per Q3: `sonnet` on `builder`, `fresh-clone-verifier` and `docs-consistency`;
    `user-guide-verifier` stays Opus for the trial (it runs only at a slice's end); the
    `slice-end` skill runs `docs-consistency` with `model: opus` (the Agent tool's override), so
    the slice-end pass is Opus while S<n>-C0 and design changes use Sonnet.
  - R5.8 The task template (Part 2's "Builder-ready" list) is in the `checkpoint` skill, with
    how a task is written in Waterline: the requirement as a requirement, each task under it,
    the eight points in the task's description.
  - R5.9 The `checkpoint` skill: for a row built by builders, its orchestrator steps: the
    orchestrator's tasks first; the readiness run until it returns no questions; one builder per
    task, one at a time; answer questions (R5.3); read the log and the diff, judge, re-task or
    fix; then the review as now, with R5.5's checks.
  - R5.10 Each checkpoint's review record has a "Cost" line: tokens by the main session and by
    each subagent type, read from the session transcripts by `wl tokens <since>` (stdlib only).
  - R5.11 The own instance has a "Waterline" project with a phase per Slice 4 group, a
    requirement per row requirement and a task per row task, every row C1 to C21 (DL-462; the
    rows already committed imported as done), imported by the orchestrator with `curl` (no
    import code).
  - R5.12 The builder's token is a bot user's (`claude-builder`), a project member with the Member
    role (Q4).
- **Tasks:** T5.1 the agent file (R5.1 to R5.4, R5.6); T5.2 `checkpoint-reviewer`'s builder-row
  checks (R5.5); T5.3 `model:` lines; T5.4 the `checkpoint` skill (R5.8, R5.9); T5.5
  `wl tokens`; T5.6 the bot user and its token; T5.7 the import, run and its result recorded.
- **Tests:** a CLI test for `wl tokens` over a fixture transcript; the import checked by reading
  the counts back; the agent checked by the dry run below (an agent file has no unit test).
- **Touches (consumers):** the `checkpoint` skill and `checkpoint-reviewer` (every checkpoint).
- **Docs:** developer guide section 11 (the agent, asking, the work log, the workflow); the
  build plan's "Where the work happens" (where a row's tasks live, per Q2).
- **Leaves out:** a `wl` task client and an MCP server (`curl` first; one is added only if the
  trial shows `curl` costing tokens or mistakes); builders running in parallel (one at a time,
  so the log and the diff stay one task's).
- **Done when:** the owner sees G4's tasks in the own instance; a dry run of one small task by the
  builder, with one gap left in the task on purpose: the builder asks about the gap instead of
  guessing, the question reaches the owner, and the log matches the diff. Its result is judged
  and discarded.

## S4-C6 — Observability: backend (H3)

- **Kind:** a `docs:` design change (the error body and logging rules into the design doc and
  developer guide), then the checkpoint
- **Prerequisites:** C2
- **Built by:** orchestrator
- **Reviewers:** `checkpoint-reviewer`, `security-reviewer`
- **Work:** Request IDs and structured logs, for the consumers that exist: every request, the
  error handlers (the deadlock → 503 one included), health, the job task (DL-393 (11)).
- **Requirements:**
  - R6.1 `app/core/request_context.py`: a raw ASGI `RequestContextMiddleware`, registered last in
    `create_app` (outermost). It keeps a well-formed inbound `X-Request-ID` (`[A-Za-z0-9-]{8,64}`)
    or makes a UUIDv7; holds it in a contextvar; returns it as `X-Request-ID` on every response,
    the guard's 403 and a 500 included.
  - R6.2 `app/core/logging.py`: `configure_logging(settings)`, from `create_app` and the job worker (`run_worker`);
    JSON outside dev, readable in dev; `request_id` on every line; level and format are settings.
  - R6.3 A redaction filter drops values for keys containing password, token, authorization,
    cookie, secret, hash.
  - R6.4 One access line per request: method, route template, status, duration in ms; uvicorn's
    access log off.
  - R6.5 Event names with fields (`logger.info("requirement.deleted", extra=…)`), not
    interpolated messages; the existing calls converted.
  - R6.6 `ErrorBody` gains `request_id`; `wl gen-client`.
  - R6.7 `enqueue.py` passes the request ID with each job; the job worker logs it.
  - R6.8 Compose: `json-file` logging with `max-size` and `max-file`.
- **Tasks:** T6.1 the middleware; T6.2 logging and redaction; T6.3 access log; T6.4 convert
  the calls in `core/errors.py`, `services/health.py`, `jobs/tasks/ping.py`; T6.5 the error body
  and client; T6.6 job correlation; T6.7 Compose.
- **Tests:** API: the header on a 200, the guard's 403, a 500; an inbound ID kept, a bad one
  replaced. Unit: redaction; JSON shape; non-default level and format settings. Integration: a
  job's log line carries the request ID.
- **Touches (consumers):** `ErrorBody` (every error response; the frontend's `ErrorBody` type and
  every error test that compares the whole body); `create_app` middleware order (the guard's
  tests).
- **Docs:** design doc (the error body; logging rules); developer guide (log format, event
  names, the request ID).
- **Leaves out:** metrics, log shipping, tracing, error tracking (Slice 8's §4 list, Part 3).
- **Done when:** `wl check` green; `wl logs` shows one JSON line per request with its ID.

## S4-C7 — Observability: frontend (H4)

- **Kind:** checkpoint
- **Prerequisites:** C6
- **Built by:** orchestrator
- **Reviewers:** `checkpoint-reviewer`, `ui-reviewer`
- **Work:** Errors the app doesn't handle reach the user and a log; an error shows a reference
  the owner can find in the logs.
- **Requirements:**
  - R7.1 `app.config.errorHandler` and a `window` `unhandledrejection` listener show one generic
    error toast and keep the app usable.
  - R7.2 An error toast or dialog from an API error shows "Reference: <request_id>", read by
    the API layer from the error body (a network error has none).
- **Tasks:** T7.1 the handlers in `main.ts`; T7.2 `api/` carries `request_id` to the error
  UI.
- **Tests:** unit (the handlers; the reference shown; none for a network error); e2e (a forced
  500 shows the reference).
- **Touches (consumers):** the API error type (every screen's error state: `ErrorState`,
  `FormAlert`, `useActionFailure` tests).
- **Docs:** UI guide (the reference line); behaviour reference.
- **Leaves out:** a third-party service; a client error endpoint (Q9: Slice 8 decides with
  log shipping).
- **Done when:** `wl check` green; the e2e passes.

## S4-C8 — Test-suite value review (H5)

- **Kind:** checkpoint, its body naming `docs` (a measurement and a proposal, DL-468); **stops for the owner's approval**
- **Prerequisites:** C2
- **Built by:** orchestrator
- **Reviewers:** none (the owner decides)
- **Work:** Measure the API layer (3,290 cases, 2,167 in `tests/api/authz/`) and propose how to
  cut its time without losing what it proves.
- **Requirements:**
  - R8.1 `pytest tests/api --durations=50` and per-test coverage (`--cov-context=test`) on
    `tests/api`, recorded.
  - R8.2 A proposal: integration tests that load permissions once per user type
    (`UserRepository.authz_context`, `scope_clause`); then each endpoint's authz API tests trimmed
    to one user per outcome (allowed, 403, 404), plus "nothing stored, no audit event"; with the
    time saved and the coverage each change keeps.
- **Tasks:** T8.1 measure; T8.2 write `docs/reviews/s4/S4-C8.md`.
- **Tests:** none.
- **Leaves out:** any test change (C9).
- **Done when:** the owner approves, changes, or drops the proposal.

## S4-C9 — The approved trim (H5)

- **Kind:** checkpoint
- **Prerequisites:** C8 approved
- **Built by:** orchestrator (spec tests are never a builder's)
- **Reviewers:** `checkpoint-reviewer`
- **Work, requirements, tasks:** what C8's approval says, re-cut at C8's close. The integration
  tests land before a single authz API test is removed; a removed test is listed with the test
  that still proves its outcome.
- **Done when:** `wl check` green; coverage of `app/authz` stays 100%; the record lists every
  removed test and its replacement.

## S4-C10 — Testing-plan gaps (H6)

- **Kind:** checkpoint
- **Prerequisites:** C6 (the fuzzing reads the error body), C9
- **Built by:** orchestrator
- **Reviewers:** `checkpoint-reviewer`
- **Requirements:**
  - R10.1 Hypothesis strategies built from each request schema post to its endpoint as an
    allowed user; any 500 fails. It runs under a `fuzz` marker in `wl check --full` and CI, not in
    `wl check` (Q10).
  - R10.2 Each list endpoint's API test asserts its query count for 1 and for 20 rows is the same.
- **Tasks:** T10.1 a query counter (a SQLAlchemy `before_cursor_execute` listener as a fixture);
  T10.2 the list tests; T10.3 the fuzz tests and marker.
- **Tests:** the fixture's own test (counts a known query); a sabotage: one N+1 added fails.
- **Touches (consumers):** the API test fixtures.
- **Done when:** `wl check --full` green; any 500 found is fixed in this row or logged.

## S4-C11 — Shared-code cleanup

- **Kind:** checkpoint
- **Prerequisites:** C2
- **Built by:** orchestrator (shared code, many consumers)
- **Reviewers:** `checkpoint-reviewer`, `ui-reviewer`
- **Requirements:**
  - R11.1 One `useAnnouncer` replaces the about 20 hand-written announce helpers (simplicity 1).
  - R11.2 The two copies of the URL-filter picking (`TasksView`'s and `RequirementsView`'s
    `chosen`) are one function (simplicity 4; the audit's names `pickFilters`/`toApiQuery`
    exist nowhere in the code).
  - R11.3 `ListSpec`'s unused text, number, and restricted filters stay (the owner, Q-C11-1,
    Dec 13: filters of those types may come soon; simplicity 5 closed as kept).
  - R11.4 Comments naming a slice re-numbered (DL-455) in the files the draft lists, `wl
    gen-client` after `schemas/project.py`; the spec test's comment
    (`tests/unit/rules/test_modules.py`), comment lines only (approved, Q-C11-2, Dec 13).
- **Tests:** existing; each consumer's spec stays green (the list in Touches).
- **Touches (consumers):** every screen that announces (listed with its spec at C11's start, A2);
  every list using the query helpers.
- **Done when:** `wl check` green; `grep` shows no hand-written announcer left.

## G4 — The UI rows (C12 to C20)

Common to every G4 row:
- **Kind:** checkpoint. **Built by:** the `builder` agent for the screen tasks (the trial, A7),
  from tasks the orchestrator writes in the own instance; the orchestrator for any task marked
  **(O)** (backend, a rule, or shared code), committed in the row before the builder starts.
  **Reviewers:** `checkpoint-reviewer` (with R5.5's work-log checks), `ui-reviewer`; the owner
  looks at the screens at the group's review points (A6).
- **Before the build:** the readiness run returns no questions (Part 2, "Builder-ready").
- **Every task's tests, unless it says otherwise:** the changed component's `*.spec.ts` asserts
  the new text and behavior and calls `expectNoA11yViolations()`; a control whose path changes
  gets an e2e step (A5: no control without a working path); screenshots regenerated for the guide
  pages the row changes (`wl docs-screenshots`).
- **A test's query:** the frontend's component specs have no Testing Library. A task that names
  one of its queries (`getByRole`, `queryByText`, …) for a `*.spec.ts` names what to assert; the
  builder asserts the same thing with the queries that spec already uses. Any other departure
  from a named test is a question (owner, S4-C5). Playwright's `getByRole` in an e2e is as written.
- **Every task leaves alone, unless it says otherwise:** API calls, permissions
  (`allowed_actions`), loading, empty and error states, focus handling, and announcements.
- **Docs:** the UI guide where a rule changes; the user guide where what a user does or sees
  changes (DL-335); the screen inventory; written by the orchestrator at the row's close.
- Each requirement is an owner's feedback item (Part 6) made testable. A value marked **(Qnn)**
  is the proposal in Part 5, replaced by the owner's answer before the import (C5).
- Below, each task names its files, the change, and its test. Its Rules point names the UI
  guide's rules by ID in the row file; the import (C5) copies each named rule's text from the
  guide, so the repo stays the source. A task that names none applies only these common rules.

### S4-C12 — Layout and text
- **Prerequisites:** C11
- **Requirements:**
  - R12.1 Every settings page uses one section pattern (Q21): an `h2` at `text-xl font-semibold`;
    sections after the first have `border-t border-border-subtle pt-6`; sections are `gap-8`
    apart; text under a heading sits `gap-1` below it. Pages: Account settings, Project
    settings, Organization settings, Workspace settings.
  - R12.2 Hint text removed where it repeats the heading or says what the page obviously is:
    the Users page's "People join through Staff or an organization's members; their accounts are
    managed here."; the others in the list the orchestrator writes into the task from a `grep` of
    `text-text-muted` paragraphs (73 today), each kept or removed by the owner at C12's start.
  - R12.3 Sign in: the "Required field" note sits `gap-1` under the `h1`, not `gap-4`.
  - R12.4 The board's instruction sentences ("Select a task with Enter or Space…", the four in
    `TaskBoard.vue`) and the backlog's "select a task to move it" removed; where the sentence was
    an `aria-describedby` target, the same words move to a visually hidden description so a
    screen reader still hears them.
  - R12.5 The backlog's space between the Backlog/Board tabs and the table: `gap-3`, not the
    page's `gap-6`.
  - R12.6 `ui-reviewer` gains A5's checks: no visible instruction sentence; no hint repeating its
    label or heading; no control without a working path in an e2e.
- **Tasks:**
  - T12.1 **(O)** UI guide: a new rule `UI-SHL-15` "Page sections" with R12.1's values
    (`UI-SHL-14` is Breadcrumbs); the `text-lg`/`text-xl` comments in §3.2 updated.
  - T12.2 `views/user/AccountView.vue`, `views/project/ProjectSettingsView.vue`,
    `components/NameSlugSettings.vue`: R12.1 (NameSlugSettings' `h2` stays `sr-only`: Q21, one
    section). Test: each page's spec finds the `h2`s by role and level.
  - T12.3 `views/workspace/UsersView.vue` and the files in R12.2's approved list: remove each
    paragraph. Test: the spec asserts the text is absent.
  - T12.4 `views/auth/SignInView.vue`: R12.3.
  - T12.5 `components/TaskBoard.vue`, `components/TaskBacklog.vue`, `views/task/TasksView.vue`:
    R12.4 and R12.5. Test: the instruction text isn't visible; the description is still the
    grid's accessible description.
  - T12.6 **(O)** `.claude/agents/ui-reviewer.md`: R12.6.
- **Done when:** `wl check` green; the owner's look at the four settings pages.

### S4-C13 — Shell and navigation
- **Prerequisites:** C12
- **Requirements:**
  - R13.1 Going to My work clears the selected project: the sidebar shows no project pages and
    the project selector says "Choose a project".
  - R13.2 The project selector lists the current org's favorite projects first, under a
    "Favorites" heading, then "All projects in <org>" with the rest; with no favorites, no
    heading (Q22).
  - R13.3 The org name is a link to the Organization overview where it's shown as a heading: My
    work's org sections and the org's project list. The overview shows the slug in parentheses
    after the name, muted, and no longer on its own line.
  - R13.4 Members, Activity and Trash move under Project settings as tabs (Q23): Settings'
    page gains a tab strip "General", "Members", "Activity", "Trash" (each shown only to those
    who may see it, as the sidebar decides today); the sidebar loses Members and Activity; their
    routes and URLs stay; their breadcrumbs go through Settings. Settings shows in the sidebar to
    anyone who may see any of its tabs.
  - R13.5 Access review moves from the Members page's header into a ⋯ menu (`MoreActionsMenu`)
    in the same place.
  - R13.6 TD-114 fixed: an e2e for the org menu past eight orgs (Q15). TD-110 stays open,
    re-verified at C21.
- **Tasks:**
  - T13.1 `stores/currentOrg.ts` (a new `clearProject()`: `select()` takes only a project) and
    `MyWorkView.vue`'s setup: R13.1. Test: a router test going from a project
    page to My work leaves `project` null.
  - T13.2 **(O)** `GET /api/orgs/{org_id}/projects` gains a `favorite=true` filter (the user's
    favorites) on its `ListSpec`; API tests (only the caller's favorites; combined with `q`);
    `wl gen-client`.
  - T13.3 `app/shell/ProjectSelector.vue`, `app/shell/LinkPopover.vue`: a second load with
    `favorite=true`, its links in a "Favorites" group above the rest, the same project not shown
    twice. Test: the spec with two favorites, with none, and with a search typed (the search
    shows one flat list).
  - T13.4 `views/my_work/OrgProjects.vue`, `views/project/OrgProjectsView.vue`,
    `views/org/OrgOverviewView.vue`: R13.3. Test: the link's name and target; the slug text.
  - T13.5 **(O)** `app/router.ts` and `app/crumbs.ts`: the Members, Activity and Trash routes
    nested under Settings for crumbs; `views/project/settings.ts`'s `hasSettings` covers the
    three tabs. Test: `router.spec.ts`, `crumbs.spec.ts`.
  - T13.6 A `ProjectSettingsTabs.vue` (the Task views' tab nav, copied: `aria-current`, the 3 px
    bar) used by `ProjectSettingsView.vue`, `ProjectMembersView.vue`, `ActivityView.vue`,
    `TrashView.vue`; `app/shell/ProjectPages.vue` loses Members and Activity. Test: each view's
    spec finds the tabs; `ProjectPages.spec.ts`.
  - T13.7 `views/project/ProjectMembersView.vue`: R13.5. Test: the menu item navigates.
  - T13.8 R13.6: TD-114's e2e in `e2e/shell.spec.ts`.
- **Touches (consumers):** the sidebar and the project selector (every project page's shell
  tests); `hasSettings` (the settings page's guard).

### S4-C14 — My work, forms, and admin lists (split into C14 and C14a)
Split at S4-C0's readiness review (the owner, Dec 14): C14 holds R14.1–R14.3 and R14.10, C14a
the rest (`rows/S4-C14.md`, `rows/S4-C14a.md`, which win over this summary).
- **Prerequisites:** C13
- **Requirements:**
  - R14.1 My work's four tiles: the tile's text on top as its title (`text-sm font-medium`), the
    number under it centred (`text-2xl font-semibold`), the overdue badge under the number.
  - R14.2 Under an org's projects: "Showing 5 of 10 projects" with "All 10 projects" on the same
    line; the "Show N hidden projects" button and its list removed (Q24). The owner's condition
    (Q24): those projects stay reachable on the org's project list. Completed and cancelled ones
    are there already; archived ones aren't (today only the Org overview's "Archived" section
    shows them), so the project list gains a "Show archived" option in its list settings (the
    API's `include_archived`, already there), off by default.
  - R14.3 Project names stand out (Q16): `text-base font-semibold`, the key a `Badge` (neutral,
    no icon) before the name.
  - R14.4 A settings form's Save is blocked until a field differs from what's saved, with the
    visible reason "No changes to save" beside it (Q25 (a), UI-TOK-10):
    Account's Profile, Workspace settings, Organization settings, Project settings' Details.
  - R14.5 Account settings: Sessions is the last section, collapsed by default, a `<details>`
    whose `summary` reads "Sessions (N)".
  - R14.6 Adding a person to an org (`AddPersonDialog`): title "Add member"; the button "Add
    member"; step 2's "No account has this email yet. Create one:" removed; "Also add to
    projects" reads "Add to projects"; the role picker on the same line as each project.
  - R14.7 A project's Members page has one "Add member" button opening the email-first dialog
    (`AddPersonDialog`); its button bar has "Add current <org slug> member", which opens the
    picker (`AddMemberDialog`), also titled "Add member".
  - R14.8 The workspace's Organizations table: the Owners column centred, its header too.
  - R14.9 Workspace users: a deactivated user's row as Org members' (the row's text
    `text-text-muted`; Status "Deactivated"); the "Deactivated" badge removed.
  - R14.10 The org's project list sorts by status: Active, Planning, On hold, Completed,
    Cancelled, then by name (Q26).
  - R14.11 TD-143: Requirement and Parent pickers on a task are searchable, on `PersonPicker`'s
    pattern.
- **Tasks:**
  - T14.1 `views/my_work/SummaryTiles.vue`: R14.1. Test: the tile's link text reads title then
    count.
  - T14.2 **(O)** `hidden` and `hidden_total` removed from `GET /api/me/work`'s
    org sections; API tests; `wl gen-client`.
  - T14.3 `views/my_work/OrgProjects.vue`, `views/my_work/MyProjectRows.vue`: R14.2, R14.3.
  - T14.3a `views/project/OrgProjectsView.vue`: "Show archived" (`include_archived=true` in the
    URL and the request), through `FilterBar`'s list-settings toggle once C15 builds it, or a
    checkbox until then. Test: an archived project is listed only with it on; e2e: a completed
    and an archived project reached from "All N projects".
  - T14.4 **(O)** `composables/useSettingsSave.ts`: an `unchanged` computed from the saved values;
    its spec.
  - T14.5 `views/user/ProfileForm.vue`, `components/NameSlugSettings.vue`,
    `views/project/ProjectSettingsView.vue`: Save uses `unchanged` (Q25's look). Test: Save is
    disabled on load, enabled after an edit, disabled again after undoing it.
  - T14.6 `views/user/SessionsSection.vue`, `views/user/AccountView.vue`: R14.5.
  - T14.7 `views/roster/AddPersonDialog.vue`, `views/roster/AlsoAddToProjects.vue`: R14.6.
  - T14.8 `views/project/ProjectMembersView.vue`, `views/project/AddMemberDialog.vue`,
    `views/roster/AddPersonDialog.vue` (a `switchTo` slot or prop for the extra button): R14.7.
    Test: the button opens the picker dialog; focus lands on its title.
  - T14.9 `views/workspace/OrgsView.vue`: R14.8.
  - T14.10 `views/workspace/UsersView.vue`: R14.9, as `views/roster/RosterPage.vue`'s row
    (`!row.is_active && 'text-text-muted'`).
  - T14.11 **(O)** the org project list's sort: `status` sorts by R14.10's order (a SQL `CASE`),
    the default; API test.
  - T14.12 `views/task/CreateTaskForm.vue`, `EditTaskForm.vue`: a `RequirementPicker.vue` copied
    from `PersonPicker.vue`, filtering the list the forms already load (the requirements list
    has no `q` search; no API change).
- **Touches (consumers):** `useSettingsSave` (the three settings pages); `AddPersonDialog` (org
  and project members' specs).

### S4-C15 — Lists and filters
- **Prerequisites:** C11 (the filter-picking helper), C13
- **Requirements:**
  - R15.1 Saved filters are a section at the bottom of Add filter's menu, headed "Saved
    filters", on requirements, backlog and board; the separate Saved filters button is gone.
  - R15.2 Requirements: Expand and Move sit on the filter bar's line, right-aligned.
  - R15.3 Backlog: a list-settings button (icon `more`, labelled "List settings") at the bar's
    end opens a menu with "Show done and cancelled" as a checkbox item; the checkbox on the bar
    is gone. Its URL parameter is unchanged.
  - R15.4 The Order control, **tried live** (Q11): the owner picks from working versions on the
    dev stack (see "Try-outs" in "Testing the new workflow"). The options tried: (a) the
    proposal: a select labelled "Sort", options "Manual (your team's order)", Priority, Due
    date, ID, Last updated, with "Back to manual order" as a ghost button when another sort is
    on; (b) the sort folded into Add filter's menu as a "Sort by" section, shown as a chip;
    (c) sortable column headers on the backlog, Manual being no header sorted. O4 and O5 are
    decided with the pick. The builder's task is written after the pick.
  - R15.5 The match count beside the filters: "12 tasks" / "1 requirement", from the list's
    `total` (O7).
  - R15.6 TD-117: opening `?open=RQ-12` expands RQ-12's ancestors in the tree.
  - R15.7 TD-147: settled with an e2e (the refused day, then Esc).
  - R15.8 TD-149: the `trash` saved-filter value dropped (Q17): a migration removes the enum
    value and any saved filter on it.
- **Tasks:**
  - T15.1 **(O)** `components/FilterBar.vue`, `components/SavedFiltersMenu.vue`: the saved
    filters rendered inside the Add filter menu (`saved` prop unchanged). Both specs.
  - T15.2 `views/requirement/RequirementsView.vue`: R15.2.
  - T15.3 **(O)** `FilterBar.vue`: the `toggle` prop shown in a list-settings menu instead of a
    checkbox (the users and members lists' "Show deactivated" moves too: one look). Specs of
    every list with a toggle.
  - T15.4 **(O)** the try-out of R15.4's three options; then the builder's task for the pick in
    `views/task/TasksView.vue`.
  - T15.5 `TasksView.vue`, `RequirementsView.vue`: R15.5.
  - T15.6 `components/RequirementsTree.vue`: R15.6.
  - T15.7 `e2e/`: R15.7.
  - T15.8 **(O)** R15.8 (`migration` skill; `wl gen-client`).
- **Touches (consumers):** `FilterBar`, `SavedFiltersMenu` (every list's spec and e2e).

### S4-C16 — Item panel (split into C16 and C16a)
Split at S4-C0's readiness review (the owner, Dec 14): C16 holds R16.1 and R16.3–R16.9, C16a
R16.2, R16.10 and R16.11 (`rows/S4-C16.md`, `rows/S4-C16a.md`, which win over this summary).
- **Prerequisites:** C15
- **Requirements:**
  - R16.1 Open full page, Copy link and Close in a row at the very top of the panel, right-
    aligned, above the meta line and the title.
  - R16.2 Info condensed, **tried live** (Q12): the three options, (a) a two-column key–value
    grid, (b) a summary line (status, priority, assignee, phase) with the rest behind "More
    details", (c) the facts as chips under the title, each working in the panel on the dev
    stack; the owner picks; O8's groups folded into the pick. The builder's task is written
    after the pick.
  - R16.3 The bottom tabs (History, Revisions, Tasks; a task's History) as a tab bar: the
    Task views' look (`border-b border-border-subtle`, the current tab with the 3 px accent bar,
    `font-medium`), the section above it ending with `border-t` and `pt-6` as now.
  - R16.4 History and Revisions: one line per entry, the date and time at its end (`text-sm
    text-text-muted`, `ml-auto`), wrapping under it below 40rem.
  - R16.5 Revisions: a "Compare revisions" button at the top of the tab opens the compare; the
    per-entry compare controls are gone; the compare view's two pickers on one line.
  - R16.6 Approve by hand is a secondary (outlined) button.
  - R16.7 The approval actions follow the requirement's status (the rule from design-doc §6.2,
    quoted in the task: which statuses allow Request approval); none shown on Rejected.
  - R16.8 Edit, Change status and ⋯ become one actions menu (icon `menu`, labelled "Actions")
    on the title's line, for tasks and requirements: Edit, then the statuses, then ⋯'s items,
    in groups with separators.
  - R16.9 Copy branch name isn't shown until a GitHub repository is linked (Slice 9).
  - R16.10 **(O)** `useItemDetail` shared by `TaskDetail` and `RequirementDetail`, kept only if it
    shortens both (simplicity 2).
  - R16.11 TD-107 (a tooltip on focus), TD-118 (the full page's text capped at
    `--content-prose`), TD-119 (no field ring on the focused title), TD-144 (project admins
    reassign the reporter). TD-109 stays open, re-verified at C21 (Q15).
- **Tasks:**
  - T16.1 `components/ItemPanel.vue`: R16.1 (Tab order: the three buttons, then the title).
  - T16.2 **(O)** the try-out of R16.2's three options; then the builder's task for the pick in
    `views/task/TaskFacts.vue`, `views/requirement/RequirementFacts.vue`,
    `components/ItemDetails.vue`.
  - T16.3 `views/task/TaskDetail.vue`, `views/requirement/RequirementDetail.vue`: R16.3, R16.6
    (`ApprovalSection.vue`), R16.8, R16.9.
  - T16.4 `components/ItemHistory.vue`, `views/requirement/RequirementRevisions.vue`,
    `RevisionCompare.vue`: R16.4, R16.5.
  - T16.5 **(O)** R16.7: the backend's `allowed_actions` already leaves out what a state rules
    out (DL-232); the orchestrator checks Rejected and fixes the rule if it doesn't
    (`spec-test-writer`), so the screen only reads `allowed_actions`.
  - T16.6 **(O)** R16.10.
  - T16.7 R16.11: one task per TD, each naming its file.
- **Touches (consumers):** `ItemPanel`, `ItemDetails`, `ItemHistory` (both items' specs and e2e).

### S4-C17 — Subtasks and deleting a task
- **Prerequisites:** C16a
- **Requirements:**
  - R17.1 Subtasks as a checklist (Q13 (a), adjusted at the owner's look after C17): each row a
    checkbox (done), the title, and the ID (mono, muted); a "Description" disclosure button
    (aria-expanded) on a row with a description, or "Add description" on one without, opening it
    under the row, shown with `MarkdownView` and edited in place with `MarkdownEditor` (TD-145);
    an "Add subtask" text field at the end of the list, Enter adds and keeps focus in the field
    for the next one. Permissions, loading and error states unchanged.
  - R17.2 A task's actions menu (R16.8) has "Delete…", for those with `task.delete`, with
    `DeleteRequirementDialog`'s confirm pattern ("Delete TASK-12?", "It moves to Trash; you can
    restore it there."); a deleted task is in Trash and restorable (DL-454 (2)).
- **Tasks:**
  - T17.1 none: the subtask API already has `description` (`SubtaskItem`, `SubtaskUpdate`).
  - T17.2 `views/task/TaskSubtasks.vue`: R17.1.
  - T17.3 `views/task/TaskDetail.vue`, a `DeleteTaskDialog.vue` copied from
    `DeleteRequirementDialog.vue`: R17.2. e2e: delete, find in Trash, restore.

### S4-C18 — Backlog and board
- **Prerequisites:** C15, C17 (Trash reachable before the list buttons go)
- **Requirements:**
  - R18.1 The Backlog and Board tabs at `text-lg`, `px-3 pb-3`, the bar under the current tab.
  - R18.2 Drag handles: the icon at `size-5` in a `--control-height-sm` square, `text-text`
    (not muted).
  - R18.3 Backlog columns: ID, Title, Assignee, then the rest in today's order.
  - R18.4 Priority shown one way on the backlog, the board and the panel: every value a `Badge`
    (Q27): Critical (danger, `alert`), High (warning, `warning`), Medium (neutral, `minus`), Low
    (neutral, `arrow-down`).
  - R18.5 Board tiles: the title first, `font-semibold`, up to three lines; then the badges;
    then the phase (muted, "No phase" when none) on the left and the ID (mono, muted) bottom
    right; no "Open".
  - R18.6 Move and Change status removed from the board (drag and the panel's Change status
    remain; UI-STY-7's single-pointer alternative is the panel's Change status and the
    keyboard's own move, quoted in the task).
  - R18.7 The Trash links removed from the backlog's and board's header (Trash under Settings,
    C13).
  - R18.8 **(O)** O1: a backlog move and a board drop send what the client saw; a mismatch is a
    409 `stale_version` and a reload, as DL-453 (backend: `seen` on the task move endpoint, which
    also carries a board drop's status; no rule or policy changes, row file T18.5).
- **Tasks:**
  - T18.1 `views/task/TasksView.vue`: R18.1, R18.7.
  - T18.2 `components/TaskBacklog.vue`: R18.2, R18.3, R18.4.
  - T18.3 `app/labels.ts` (`PRIORITY_BADGE` covers all four), `components/Icon.vue` (`minus`,
    `arrow-down` paths, given in the row file), `components/TaskCard.vue`: R18.4, R18.5. The phase's name comes from the phases the
    page already loads for its filter (`TaskItem` has `phase_id`, not a name): a map by ID, no
    API change.
  - T18.4 `components/TaskBoard.vue`: R18.6, and the board's screen-reader description (kept
    by C12's R12.4) rewritten without Move, Change status and Open.
  - T18.5 **(O)** R18.8.

### S4-C19 — Timeline and Workstreams
- **Prerequisites:** C18 (the drag pattern)
- **Requirements:**
  - R19.1 Drag to reorder phases and workstreams, beside the existing Move menu, as the
    backlog's drag; `useRowActions` if it removes the two screens' duplicate code (O2).
  - R19.2 "Move to bottom" lines up with the other items when "(already last)" shows.
  - R19.3 Start/End shown; the baseline only as a slippage mark ("3 days late", a warning
    badge) when the end differs from the baseline end, its dates in the phase's dialog (Q14);
    the owner looks at it at C20's review point and may change it.
  - R19.4 Workstreams' page and the user guide say what a workstream is and how it differs from a
    phase, in the design doc's words (§1 and §6, quoted in the task); the page's one sentence of
    it under the heading.
  - R19.5 The Gantt chart: none (v2, DL-199; Q18).
- **Tasks:** T19.1 **(O)** `useRowActions` (O2) if kept; T19.2 `views/timeline/TimelineView.vue`,
  `views/workstream/WorkstreamsView.vue`: R19.1; T19.3 (O) the Move items' menu (`MoreActionsMenu.vue` on these pages; the row file): R19.2;
  T19.4 `TimelineView.vue`, `PhaseDialog.vue`: R19.3; T19.5 `WorkstreamsView.vue` and the user
  guide page: R19.4.

### S4-C20 — Documentation
- **Prerequisites:** C19 (the guide pages the other rows changed)
- **Requirements:**
  - R20.1 Every `docs/user-guide/` page through the `humanizer` skill, its meaning unchanged:
    every step, name and rule stays (checked by `user-guide-verifier` at C21).
  - R20.2 The docs sidebar's sections collapse (`<details>`, the current page's section open),
    the section name `font-semibold` with a `border-t` above it, its pages indented `pl-3`.
  - R20.3 Next is a secondary button (the `RouterLink` with `BUTTON_BASE` and
    `VARIANTS.secondary`, as Account's Change password); Previous stays a link.
- **Tasks:** T20.1 one task per guide page (R20.1), the page's diff read by the orchestrator;
  T20.2 `views/docs/DocsNav.vue`: R20.2; T20.3 `views/docs/DocsArticleView.vue`: R20.3.
- **Done when:** the owner reads three pages of their choice.

## S4-C21 — Slice verification

- **Kind:** checkpoint with `slice-end`
- **Prerequisites:** every row
- **Requirements:** the `slice-end` skill's steps, with `docs-consistency` and
  `user-guide-verifier` on Opus (Q3); an Impeccable critique (`impeccable` skill) of every screen
  G4 changed, its findings to the owner (Q21); TD-109, TD-110 and TD-139 re-verified by hand and
  each fixed, kept, or closed by the owner (Q15); the tech-debt review (TD-19, TD-64, TD-86,
  TD-116); the trial's numbers (Testing the new workflow) against Slice 3's; the retro,
  following up A1 to A7.

## Testing the new workflow (A7)

- **Where:** G4, nine rows, built by builders from tasks in the own instance; G1 to G3 by the
  orchestrator as in Slice 3, as the baseline.
- **Measured per checkpoint (R5.10):** tokens (main session, each subagent type); `fix(...)`
  commits after the checkpoint; re-cuts; reviewer findings by severity; the owner's UI items at
  each review point; questions from the readiness run, and questions the builder asked while
  building (each one a gap the task should have closed); work-log mismatches `checkpoint-reviewer`
  found (R5.5); and, the trial's main question, **how many of the orchestrator's recommendations
  the owner accepted unchanged**, split by those with a written source and those on judgment.
  The trial asks whether a sub-agent setup speeds development up when the orchestrator answers
  and decides the builders' questions without the owner: a high acceptance rate says it can.
- **Questions during the trial (R5.3):** the owner confirms every answer before the builder
  resumes. After G4, the retro decides whether the orchestrator answers alone from then on, with
  the owner shown only the questions no written source answered.
- **Compared with:** Slice 3's screen rows (S3-C16 to C32a) for fixes and re-cuts, and S3-C33's
  token count for one evening's work.
- **Auto-continue (DL-454 (4), Q8):** inside G4, a row whose gates and reviewers are green and
  has no owner question auto-continues to the next, except at the three review points (after
  C14a, C17, C20). It also stops for a builder's question (the owner confirms each answer, R5.3)
  and for a try-out. Nothing is counted verified on the orchestrator's word: only `wl check`,
  CI, the reviewers, and the owner (root `CLAUDE.md`).
- **Try-outs (Q11, Q12):** where the owner picks a design by seeing it, the orchestrator builds
  each option quickly on the dev stack (`wl up`), without tests or polish, behind a temporary
  switch; the owner tries each and picks; the try-out code is thrown away, uncommitted; the
  builder's task is then written for the pick and built to the bar.
- **Stop rule:** if two G4 rows in a row need a `fix(...)` commit or the owner's look finds more
  than five items, the trial stops and the rest of G4 is built as in Slice 3; the retro decides.

---

# Part 3 — Decisions to record (S4-C0's commit)

| Entry | Decision |
|---|---|
| DL-458 | Slice 4's plan: the rows above, the row template (A1) and the builder-ready bar, the groups and review points (A6), the trial on G4 (A7); the Slice 4 section replaces row 0's stub. **Numbering:** Slice 4's rows are S4-C1 to S4-C20 and S4-C21 the slice's verification, not C0a onward: the build plan's "C0 rows first" (DL-156, DL-457) numbers the work that comes *before* a slice's features, and Slice 4 has none, so its work is its rows. The rule's text says so: C0a rows only in a slice with feature rows after them |
| DL-464 | The `builder` agent (Sonnet) builds from tasks in Waterline: it doesn't guess, asks through the orchestrator, which recommends an answer the owner confirms or overrules during the trial (the acceptance rate is the trial's main number), and keeps a work log per row that `checkpoint-reviewer` checks against the diff and the plan; a builder row starts only after a readiness run with no questions (R5.2 to R5.6) |
| DL-459 | The outside audit's handoff (gap report at `docs/audit/`): H1 to H6 are rows C1, C2, C6 to C10; no new third-party dependency in them; out of scope: `AGENTS.md`, extra ruff groups, ESLint `--max-warnings=0`, operation metrics, log shipping, a metrics backend, tracing, an error-tracking service; no spec test deleted, weakened or rewritten without the owner's approval (H5 in particular) |
| DL-460 | API-7: the generated client is the only API consumer until the public API. API tokens are built in Slice 4 for agents (their first need, supersedes their "Deferred until first need" entry). Slice 8 (pre-deployment hardening): a version prefix (`/api/v1`), an additive-only rule with a deprecation window, an `openapi.json` diff test failing on removed or renamed fields, and the planned rate limiting keyed on the caller (a user, a token later). Slice 9 (GitHub): API keys and the public API for outside callers, tied to a named first consumer (DL-393 (11)); without one by Slice 9's planning, they wait |
| DL-461 | Design-doc §4's "Before the first non-local deployment" list gains: migrations that rename, drop or retype a column in use follow expand → migrate → contract, written into the `migration` skill then (DATA-6); operation metrics (first option: from C6's access log), and log shipping, a metrics backend, tracing and error tracking decided together once hosting is known |
| DL-462 | Source of truth (Q2): until the app is more mature, a row's requirements and tasks live in both the repo (this plan record, the build plan) and Waterline's own instance; a change is made in both. If they differ, the repo wins and Waterline is corrected |
| DL-463 | Agent models (Q3): `builder`, `fresh-clone-verifier` and `docs-consistency` on Sonnet; `docs-consistency` and `user-guide-verifier` on Opus at a slice's end, for the trial at least; the reviewers, `spec-test-writer` and the auditors stay Opus |

Answers that change no recorded rule (Q11 to Q18's and Q21 to Q27's screen choices) go in the
rows, not the log (A1). Q25 was answered (a); the row questions answered on Dec 13 add DL-465
(the guardrail override, Q-C1-1), DL-466 (UI-TOK-10's selection-toolbar exception, Q-C12-2)
and DL-467 (four hints removed, DL-339 in part, Q-C12-1).

**Design-doc changes:** §4's list (DL-461); tokens out of "Deferred until first need" into §4
(DL-460); the Slice 8 and 9 items in the build plan's "Later slices" (DL-460).

---

# Part 4 — Threat model

| Threat | Control | Row |
|---|---|---|
| An agent reads a secret from `.env` | `Read` denied on `.env*` | C1 |
| An agent edits its own guardrails or a lockfile | protected paths | C1 |
| An agent weakens a spec test to pass | the freeze, and the review record's hashes | C1 |
| Instructions planted in repository or fetched content | the untrusted-content rule in `CLAUDE.md` and each agent | C1 |
| A stolen token used indefinitely | expiry ≤ 90 days, revocation, `last_used_at` | C4 |
| A token leaked from the database | only its SHA-256 is stored | C4 |
| A token used to take over its user's account | no token on password, session or token routes | C4 |
| CSRF through a token | a bearer is never sent by a browser automatically; bearer with a cookie refused | C4 |
| The builder leaks its token (prints it) | the bot user is a project Member only, on a local instance; revocable | C4, C5 |
| Secrets in logs | the redaction filter; event names with fields | C6 |
| A forged `X-Request-ID` injecting into logs | format and length validated, else replaced | C6 |
| The own instance's data lost | `wl own backup`; backup before a migration; no other command touches it | C3 |
| The orchestrator's token (`WL_OWNER_TOKEN`, the owner's full rights) leaks | expiry ≤ 90 days, revocation, a local instance only; kept in the environment, never in a file the repo tracks | C4, C5 |

---

# Part 5 — Open questions (answered before S4-C1)

| # | Question | Proposal | Answer |
|---|---|---|---|
| Q1 | Approve the row list, groups, and order (Part 1)? | As drafted | Approved |
| Q2 | Source of truth: once a row's tasks are in Waterline, what stays in the repo? | The repo keeps the rules (design, schema, decision log) and each row's one-line Includes; Waterline holds G4's requirements, tasks and their status; this plan record keeps the full rows as written | Until the app is more mature, we will keep everything in both places - the repo and in waterline. |
| Q3 | Which agents move to Sonnet? | Sonnet: `builder` (new), `fresh-clone-verifier`, `user-guide-verifier`, `docs-consistency`. Opus kept: `checkpoint-reviewer`, `security-reviewer`, `spec-test-writer`, `ui-reviewer`, `repo-auditor`, `simplicity-auditor` (judgment; `checkpoint-reviewer` caught S3-C33's blocker) | Your proposal is fine, to try and catch anything that Sonnect may miss, let's run the `user-guide-verifier`, and `docs-consistency` as Opus agents at the end of each Slice, at least for the trial. |
| Q4 | The builder's identity | A bot user `claude-builder`, Member of the Waterline project, its own token; the orchestrator uses the owner's token | Your proposal is perfect. |
| Q5 | The own instance's ports | Dev's plus 100 (API 8100, web 5273, DB 5532) | Your proposal is fine, provided those ports aren't needed for anything else. |
| Q6 | Should the format hook report lint errors (never blocking)? | Yes: errors for the edited file only, so the session fixes them before the commit | Your proposal is fine. |
| Q7 | The trial's group | G4 (C12 to C20), as drafted | Your proposal is fine. |
| Q8 | Auto-continue inside G4 | As drafted (Testing the new workflow) | As drafted, and as the verification rules mentioned in this session allow. |
| Q9 | Browser errors reported to a backend endpoint (H4)? | No for now: the reference ID and the console are enough on a local instance; Slice 8 decides with log shipping | Your proposal is fine. |
| Q10 | Fuzzing: in `wl check` or only `--full`? | `--full` and CI only (a marker) | I'm not sure what you mean by 'Fuzzing' — explained (random and malformed inputs generated from each request schema, checking none gives a 500); then: option (a), `--full` and CI only (Dec 12) |
| Q11 | The Order dropdown: fold into filters, or keep it beside them? | Keep it a sort control, renamed "Sort", Manual described as "Your team's order (drag to change)", with "Back to manual order" when another sort is on; O4: the sorted value as a column for Last updated only; O5: a one-line note under the bar when a filter is on and the order is Manual | I'm not sure which option would be best - when we get here, let's try each option live and I'll decide then. |
| Q12 | Info condensed: which method? (the owner picks first) | Options: (a) a two-column key–value grid; (b) a summary line (status, priority, assignee, phase) with the rest behind "More details"; (c) the facts as chips under the title. The owner picks | When we get here, let's try each option live and I'll decide then. |
| Q13 | Subtasks: which way? | Options: (a) a checklist with inline add and a description expander per row; (b) subtasks as a compact table (title, done, description icon) in their own tab. The owner picks | Let's try option a first, if that doesn't look good we can adjust. |
| Q14 | Start/End vs Baseline on the Timeline | Show Start/End; the baseline only as a slippage mark (days late) when it differs, its dates in the phase's details | Your proposal is fine for now, I will have to see it to know for sure how it looks. |
| Q15 | TD-109, TD-110, TD-114, TD-139: fix or accept? (the S3-C33 manual pass was to decide) | Fix TD-114 (one e2e); accept TD-109, TD-110, TD-139 (rare; closed as accepted) unless the owner's pass saw them | Fix TD-114, leave the rest open and re-verify at Slice's end. |
| Q16 | Project names on My work: how to stand out? | Larger, semibold, the project key as a muted badge before the name | Your proposal is fine. |
| Q17 | TD-149: the `trash` saved-filter value | Drop it (a migration) now Trash moves under Settings with no filter bar | Your proposal is fine. |
| Q18 | The Gantt chart (v2, DL-199): stays v2? | Stays v2 | Your proposal is fine. |
| Q19 | Categories: they mark *why* an item is sensitive (§3.1); only `export_controlled` changes access. Hide them until used? | Keep them in Project settings under a collapsed "Restriction" section; no change to their behavior | Your proposal is fine. |
| Q20 | "Get started" on the project home (DL-449): keep? | Keep (it hides once done or dismissed) | Your proposal is fine. |
| Q21 | Settings pages' section pattern (R12.1) | Every section `h2` at `text-xl`; a `border-t` divider and `pt-6` above each section after the first; sections `gap-8` apart; hint text `gap-1` under its heading. Workspace and Organization settings have one section, so their hidden "Name and slug" heading stays hidden | Your proposal is fine. We should verify with Impeccable at Slice-end. |
| Q22 | Favorites in the project selector (R13.2) | The current org's favorites only (the selector lists one org's projects), from a new `favorite=true` filter on the org's project list (a small backend change) | Your proposal is fine. |
| Q23 | Members, Activity and Trash "under Project settings" (R13.4): how? | Tabs on the Settings page (General, Members, Activity, Trash), each URL kept; the sidebar keeps Home, Requirements, Tasks, Timeline, Workstreams, Settings. Settings then shows to everyone who can see Members (every project member), not only admins | Your proposal is fine. |
| Q24 | My work's hidden projects (R14.2) | Removed from My work entirely (the completed, cancelled and archived ones are on the org's project list); the API stops sending them | Your proposal is fine, as long as they can be seen in the full project's list page. |
| Q25 | "Save" greyed out until something changes (R14.4): the UI guide's UI-TOK-10 says a button disabled by state shows a visible reason. Which? | (a) The disabled look and the reason "No changes to save" beside the button, as UI-TOK-10 says (recommended: no rule change). (b) The disabled look with no visible reason, with a UI-TOK-10 exception for an unchanged form. (c) Keep Save enabled; saving an unchanged form says "Nothing to save" | Go with Option a for now. |
| Q26 | The org's project list ordered by status (R14.10) | The default sort: Active, Planning, On hold, Completed, Cancelled, then by name; the column headers still sort | Your proposal is fine. |
| Q27 | One priority display (R18.4) | Every value a badge, icon and text: Critical (red, alert), High (amber, warning), Medium (grey, a dash), Low (grey, a down arrow); two new icons | Your proposal is fine. |

**The row files' questions** (each in its file, with the full text; answered by the owner Dec 13):

| # | Question | Answer |
|---|---|---|
| Q-C1-1 | How hooks and settings change once C1 protects them | The owner's override, `WATERLINE_GUARDRAIL_EDIT=1` (DL-465) |
| Q-C7-1 | Which errors show "Reference: <id>" | Server errors and unexpected responses only |
| Q-C11-1 | Remove `ListSpec`'s unused text, number and `restricted` filters | Keep them (filters of those types may come soon) |
| Q-C11-2 | May C11 change comment lines in `test_modules.py` | Yes, comment lines only |
| Q-C12-1 | Which hint texts go | Four: Users, Status help, the Documentation intro, Parent help, for now (DL-467) |
| Q-C12-2 | The backlog's "Select a task to move it." | (b): Move shown once a task is selected (DL-466) |
| Q-C16-1 | The requirement's reporter candidates | `task-person-candidates`, the same people (revised Dec 14 from a new endpoint), so TD-144 closes whole in C16a |

---

# Part 6 — The owner's UI feedback, by item

| Heading | Item | Row |
|---|---|---|
| Overall | Sections read as a wall of text | C12 (R12.1) |
| Overall | Header-to-hint spacing; unneeded hint text | C12 (R12.1, R12.2) |
| Overall | My work de-selects the project | C13 (R13.1) |
| Sign in | Space under the header and required note | C12 (R12.3) |
| My work | Tiles: number centred, text as title | C14 (R14.1) |
| My work | "Showing 5 of 10 projects", All projects beside it, no hidden link | C14 (R14.2, Q24) |
| My work | Project names highlighted | C14 (R14.3, Q16) |
| Account settings | Save profile disabled until changed | C14a (R14.4) |
| Account settings | Sessions last, collapsed | C14a (R14.5) |
| Documentation | The humanizer pass | C20 (R20.1) |
| Documentation | Collapsible sidebar sections, set apart | C20 (R20.2) |
| Documentation | Next as a button | C20 (R20.3) |
| Workspace settings | Save disabled until changed | C14a (R14.4) |
| Workspace organizations | Owners column alignment | C14a (R14.8) |
| Workspace users | Space under the header | C12 (R12.1) |
| Workspace users | Remove the hint text | C12 (R12.2) |
| Workspace users | Deactivated rows as Org members' | C14a (R14.9) |
| Org overview | Easier to reach | C13 (R13.3) |
| Org overview | Slug in parentheses | C13 (R13.3) |
| Org settings | Save disabled until changed | C14a (R14.4) |
| Add a person (org) | No "No account has this email yet" line | C14a (R14.6) |
| Add a person (org) | "Add to projects" | C14a (R14.6) |
| Add a person (org) | Role on the Project line | C14a (R14.6) |
| Add a person (org) | "Add member" | C14a (R14.6) |
| All projects | Ordered by status | C14 (R14.10, Q26) |
| Project selector | A Favorites section | C13 (R13.2) |
| Project settings | More distinction between settings | C12 (R12.1) |
| Project settings | Do Categories do anything? | Q19 |
| Project settings | Is Get started needed? | Q20 |
| Project members | Under Project settings | C13 (R13.4, Q23) |
| Project members | Access review in ⋯ | C13 (R13.5) |
| Add a member (project) | By email by default; "Add current <org> member" in the button bar | C14a (R14.7) |
| Add a member (project) | Title "Add member" | C14a (R14.6, R14.7) |
| Requirements | Saved filters inside Add filter | C15 (R15.1) |
| Requirements | Expand and Move on the filter line | C15 (R15.2) |
| Requirement panel | Three buttons at the very top | C16 (R16.1) |
| Requirement panel | Info condensed (method first) | C16a (R16.2, Q12) |
| Requirement panel | Tabs set apart | C16 (R16.3) |
| Requirement panel | Approve by hand outlined | C16 (R16.6) |
| Requirement panel | History date on one line | C16 (R16.4) |
| Requirement panel | Compare behind a button | C16 (R16.5) |
| Requirement panel | Revisions date on one line; compare condensed | C16 (R16.4, R16.5) |
| Requirement panel | Approval by status | C16 (R16.7) |
| Tasks | Backlog/Board tabs bigger | C18 (R18.1) |
| Backlog | Drag handles larger | C18 (R18.2) |
| Backlog | Title then Assignee beside the ID | C18 (R18.3) |
| Backlog | Priority consistent | C18 (R18.4) |
| Backlog | Saved filters inside Add filter | C15 (R15.1) |
| Backlog | Remove "select a task to move it" | C12 (R12.4) |
| Backlog | Show done and cancelled in a settings menu | C15 (R15.3) |
| Backlog | Space between the tab and the table | C12 (R12.5) |
| Backlog | The Order dropdown | C15 (R15.4, Q11) |
| Backlog | Trash button; how does a task get there? | C18 (R18.7); C17 (R17.2: Delete… puts it there) |
| Board | Remove the instruction sentence | C12 (R12.4) |
| Board | Priority consistent | C18 (R18.4) |
| Board | Saved filters inside Add filter | C15 (R15.1) |
| Board | Move and Change status not applicable | C18 (R18.6) |
| Board | Title more visible, ID bottom right | C18 (R18.5) |
| Board | No "Open" on the tile | C18 (R18.5) |
| Board | More on the tile (Phase) | C18 (R18.5) |
| Board | Trash button | C18 (R18.7) |
| Task panel | Three buttons at the very top | C16 (R16.1) |
| Task panel | Info condensed (method first) | C16a (R16.2, Q12) |
| Task panel | Tabs set apart | C16 (R16.3) |
| Task panel | Subtasks reworked | C17 (R17.1, Q13) |
| Task panel | History date on one line | C16 (R16.4) |
| Task panel | Copy branch name hidden until GitHub | C16 (R16.9) |
| Task panel | Edit and Change status in one menu by the title | C16 (R16.8) |
| Timeline | A real timeline (Gantt)? | Q18 (v2, DL-199) |
| Timeline | Drag to reorder | C19 (R19.1) |
| Timeline | "Move to bottom" indent | C19 (R19.2) |
| Timeline | Start/End vs Baseline | C19 (R19.3, Q14) |
| Workstreams | Plans for the page? | C19 (R19.4); the task count per workstream stays unplaced (DL-448) |
| Workstreams | Phase vs workstream | C19 (R19.4) |
| Activity | Under Project settings | C13 (R13.4) |
| Trash | Under Project settings | C13 (R13.4) |

---

# Part 7 — Slice 4's tech debt

| TD | Row |
|---|---|
| TD-19, TD-86, TD-116 (dependency allowlists and overrides) | S4-C21's tech-debt review, and any `chore(deps):` before it |
| TD-64 (the action registry's size) | S4-C21's tech-debt review |
| TD-107 (focus tooltip) | C16a |
| TD-109 (dialog modality across 80rem) | C21: re-verified (Q15) |
| TD-110 (trail focus across 40rem) | C21: re-verified (Q15) |
| TD-114 (org menu e2e past eight) | C13 |
| TD-117 (`?open=` in a collapsed tree) | C15 |
| TD-118 (full page line length) | C16a |
| TD-119 (focused title ring) | C16a |
| TD-125 (slow tests on the owner's machine) | C2 |
| TD-139 (backlog Home/End, drop line) | C21: re-verified (Q15) |
| TD-143 (requirement picker) | C14a |
| TD-144 (reassign reporter) | C16a |
| TD-145 (subtask description) | C17 |
| TD-147 (refused day before Esc) | C15 |
| TD-149 (`trash` saved filter) | C15: dropped (Q17) |
