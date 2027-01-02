# Waterline — Design Doc (v1, revised)

> Revision notes:
> 1. Folds in a structured review of the original v1 design (nine areas: IDs & placement, status
>    & ordering, test execution, requirement history, deletion, audit & authorization, users &
>    auth, GitHub integration, infrastructure).
> 2. Broadens the tool beyond software projects to ERP implementations run from a
>    finance/operations point of view: project types and modules (§1.1), phases, workstreams,
>    generalized approvals (§6.2), and a 3–6 character project key rule. The ERP-specific modules
>    (RAID, status reports, budget, data migration, cutover) are planned but not yet designed.
> 3. Settles number allocation (`project_counter` table) and switches subtasks to
>    parent-referenced IDs (`PMT-TA-45.2`).
> 4. Sets the v1 scope to software projects, with ERP implementations in v2 (§1), and replaces
>    the tenancy model: a workspace above organizations, workspace/org/project roles, and
>    explicit project membership (§4, §5; DL-2). Source:
>    `screen-inventory.md` (Sept 28, 2026).
> 5. Slice 1 readiness review (Sept 30, 2026): admin audit events (§10.1), sign-in behavior and
>    password policy (§4), identifiers (§3), reserved slugs (§3), system-admin CLI (§4),
>    removing members with their project memberships (§4), and the archive check's place in
>    `authorize()` (§5). API conventions are in `build-plan.md`.
> 6. Oct 5, 2026 review: personal actions in `authorize()` (§5), approver eligibility and
>    replacement (§6.2), manual requirement approval by project admins (§5, §6.2), revision 1 at
>    creation (§6.1), data restriction and export control (§3.1), accessibility (WCAG 2.2
>    AA, §1) and loading states (`screen-inventory.md`, step 5), API rate limiting (§4), and
>    malware scanning for future file uploads (§16).
> 7. Journey decisions (Oct 6–7, 2026), from the screen-inventory journey work: any org member
>    creates projects and becomes their first admin and lead; project status, lead, and
>    description (§1.1, §5, §7); admins change a user's email, name, and username under the
>    rank rule, and workspace owners rename the workspace (§4, §10.1); generated temporary
>    passwords (§4); My work as the home page (§11), access review (§5), and the system-admin
>    operations screen (§13); sprint completion with unfinished tasks (§6); comparing any two
>    requirement revisions (§6.1); test-result assignees and re-running failed cases (§8);
>    copy branch name and send-back comments (§5, §6, §12); roadmap additions (§16). The
>    owner's answers (Oct 7, 2026) to the questions this pass raised are applied too: naming
>    another first admin (§5), project admins reading their project's audit events (§10.1),
>    sign-out on an email change (§4), result corrections and their log (§8, §10), re-run
>    source runs (§8), who opens access review (§5), one `user_updated` event per profile edit
>    (§10.1), the `my_work` read area (§11), and the health page at `/status` (§3).
>
> Table-level detail lives in `schema-doc.md`. The people who use Waterline, the tenancy and
access model, and the screens derived from them are in `screen-inventory.md`.

## 1. Overview

**Working name: Waterline.** Most of an iceberg sits below the waterline, as does most of a
project: the hidden work, dependencies, and risk. The tool keeps status visible above the line
and the traceability behind it available below. The name ties to the company's iceberg logo. It
is used for the repository (`waterline`), container images, the developer CLI (`waterline`, alias
`wl`), and the app's title; the Python package stays `app`, so a later rename is cheap.

A tool for gathering requirements, planning work scope, executing, testing, and reporting on a
project. It is designed to serve two kinds of work from one codebase:

- **Software projects** — requirements, tasks, sprints, test cases, GitHub integration.
- **ERP implementations**, run from a finance/operations point of view — phases and gates,
  functional workstreams, formal sign-offs, UAT cycles, and (as modules land) RAID logs, budget
  vs. actuals, data migration, cutover, and status reporting.

**Scope: v1 is built for software projects; ERP implementations come in v2.** The core
generalizations ERP needs stay in v1: phases, workstreams, generalized approvals (§6.2), and
project type and modules (§1.1). They are cheap to build now and would be an expensive retrofit
later, once v1 data and screens assume a software-only shape. ERP personas and modules are
recorded (`screen-inventory.md`, §16) so v1 doesn't paint them into a corner, but their modules
and screens are designed in v2.

Built for personal use initially, with the data model designed to scale to a firm (a
workspace, §4) running projects for several client organizations.

**Product direction:** a traditional PM tool first (v1). AI-assisted features (requirements
drafting, task breakdown, test-case generation, etc.) are a deliberate v2+ addition.

**Guiding principle — workflow over enforcement.** The app supports good process; it does not
force it. Where a rule is really a team's process choice (review before done, requirements on
every test case, reassigning work when someone leaves), the app makes the state *visible*
(flags, warnings, badges) rather than blocking the action. Hard constraints are reserved for
data integrity and security (uniqueness, tenant isolation, lockout prevention).

**Accessibility: WCAG 2.2 Level AA.** Every screen targets WCAG 2.2 AA, which includes everything
in 2.1 AA except the removed 4.1.1. Consequences for the design:
- **Dragging (2.5.7):** every drag has a single-pointer alternative (§6, "Non-drag
  alternatives").
- **Never color alone:** status, RAG, and badges always carry text or an icon too.
- **Target size (2.5.8):** controls are at least 24×24 CSS pixels.
- **Focus not obscured (2.4.11):** sticky headers and toasts never cover the focused element.
- **Accessible authentication (3.3.8):** password fields allow paste and password managers.

How it's tested: `testing-strategy.md`, "Accessibility". How the screens meet it, rule by rule:
`docs/ui-design-guide.md`.

### 1.1 Project types & modules

One shared core, plus modules switched on per project. There is no separate schema or codebase
per kind of project.

- **Core (always on):** requirements, tasks and subtasks, phases, milestones, workstreams, test
  cases and runs, approvals, comments, tags, links, dependencies, activity log, search.
- **`project.type`** — `software` / `erp` / `general`. It seeds the project's default modules
  when the project is created and selects the display labels the UI uses. Project admins can
  change it later; changing it changes labels and recommendations only, never data or enabled
  modules.
- **`project.enabled_modules`** — seeded from the type; project admins can turn modules on or
  off at any time.
- **Project details** (journey decisions, Oct 6–7, 2026), all editable by project admins:
  - **`project.status`** — `planning` (the default) / `active` / `on_hold` / `completed` /
    `cancelled` (§7). Informational only: it gates nothing and is separate from archiving
    (`archived_at`, §9).
  - **`project.lead_id`** — who to ask about the project: a label, not a permission. The lead
    must hold a `project_membership` on the project (naming anyone else is a 422 field error),
    and defaults to the project's first admin (§5, "Org roles"). Removing the lead's project
    membership (by any path, §4, including in an archived project, as part of removal "with
    their projects") clears `lead_id` in the same transaction (a project admin may also clear it,
    DL-76), recorded in the
    `project_member_removed` event's details and, from Slice 2, as a `lead_id` change in the
    activity log (§10; shown in the project activity feed from Slice 3, DL-147); the UI flags a
    project with no lead. A
    deactivated lead stays the lead and is shown with the "deactivated" badge (§4), for a
    project admin to replace.
  - Status and lead changes are also logged to the activity log from Slice 2, and appear in the
    project activity feed from Slice 3 (§10, DL-147).
  - **`project.description`** — plain text, optional (as on phases and workstreams).

| Module | Adds | Default on for | Status |
|---|---|---|---|
| `sprints` | Sprint planning; sprint board | software | v1 |
| `github` | GitHub App, repo mapping, PR/branch links (§12) | software | v1 |
| `raid` | Risks, assumptions, issues, decisions, change requests | erp | v2 |
| `status_reports` | Published RAG status snapshots | erp | v2 |
| `budget` | Budget lines, actuals, forecast | erp | v2 |
| `data_migration` | Data objects, load cycles, reconciliation | erp | v2 |
| `cutover` | Cutover runbook and rehearsals | erp | v2 |

**A module can be enabled only once it has shipped** (DL-136), v1 and v2 modules alike: a known
module that hasn't shipped is a 422 `module_unavailable`, and a v2 module, which the API doesn't
know until its slice adds it, a 422 `enum` (DL-178). The
API's module guidance tells the UI which modules are **available** (shipped), from one place in
the backend that is updated when a module's slice ships. Until then, seeding skips the module
(every project created before Slice 5 starts with no modules), the API refuses enabling it (422
`validation_error` on `enabled_modules`, as above), and module guidance still lists it as
recommended, with `available` false. The UI offers no module choice until a module has shipped
(DL-402); from then, an unshipped one is a disabled checkbox with "Not available yet". When `sprints` ships (S5-C4), existing software projects get it turned on
(DL-483); Slice 9 decides it for `github`.

- **Disabling a module hides it; it never deletes data.** Re-enabling brings everything back.
  A disabled module's endpoints return 404 for that project. In the UI, a turned-off module's
  page (from a bookmark, say) is an explanatory page inside the project instead of a 404: "The
  Sprints module is turned off for this project. Contact your administrator for questions.",
  with the module's name (Slice 5, DL-239). An unshipped module has no page at all (DL-200).
- **UI guidance on module choice.** Module selection (at project creation and in project
  settings) shows, for the project's type, which modules are recommended and a short
  best-practice note for each. Examples:
  - "ERP implementations: keep a RAID log from day one; steering committees expect one."
  - "Sprints suit an ERP build phase; phases and milestones drive the overall plan."
  - "GitHub linking is only useful when the project's work lands in a repository."

  Turning off a recommended module, or one that already holds data, shows a warning explaining
  what will be hidden. This follows the workflow-over-enforcement principle: guidance, not
  blocking.
- **Display labels.** Stored values stay stable; the UI maps them to labels per project type
  (e.g. `task.type = bug` is shown as "Defect" on ERP projects). The mapping lives in code in
  v1; user-configurable labels are v2+.

## 2. Tech Stack

| Layer | Choice | Rationale |
|---|---|---|
| Backend | Python + FastAPI | Existing familiarity; first-class Anthropic SDK for v2 AI features |
| ORM / Migrations | SQLAlchemy 2.x (plain, not SQLModel) + Alembic | Mature; fits the relational, traceability-heavy model. SQLModel was rejected (build-plan, implementation decision 1) |
| Database | PostgreSQL | Also hosts the job queue and full-text search — no extra services in v1 |
| Background jobs | procrastinate (Postgres-backed queue) | No new infrastructure; jobs enqueue in the same transaction as the data they act on |
| Frontend | Vue 3 + TypeScript; PrimeVue 5 (PrimeUI License, the owner's Community License key, DL-135) + Tailwind v4 on one token set; SVAR Vue Kanban and DataGrid for the board and editable grids, SVAR Gantt planned for v2 | Existing familiarity; accessible widgets we don't hand-build, one palette (`docs/ui-design-guide.md`) |
| Local dev | Docker Compose: `api`, `worker` (behind the `jobs` profile until Slice 8, DL-404), `web`, `postgres`, plus a one-shot `migrate` | Worker and migrate run the same image as `api` with a different command; `migrate` applies migrations before `api` and `worker` start; `web` is the Vite dev server |
| Deployment | Self-hosted/local initially | Stateless API + externalized DB keeps it cloud-portable |

**Backend language decision:** a Node/TypeScript backend was considered for shared types with
Vue. Python/FastAPI was kept — it removes a variable while product decisions are still being
made, and costs nothing on the AI roadmap.

**Queue decision:** procrastinate + Postgres was chosen over ARQ + Redis and Celery. Expected
volume is a few jobs per minute, orders of magnitude below where a Postgres queue strains.
Redis may be added later for its own strengths (caching, rate limiting, real-time pub/sub)
without moving the queue. See §13 for the conventions that keep a later queue migration cheap.

**Async decision:** the backend is async throughout (SQLAlchemy asyncio + psycopg 3). The app is
database-bound, so async buys little raw throughput; it was chosen for team familiarity and to
avoid a later migration if streaming AI responses (v2) or live updates arrive. Rules that keep
it safe (explicit loading, nothing blocking the event loop) are in `build-plan.md`.

**Application architecture:** a layered backend (routers → services → repositories → models),
organized layer-first with one file name per aggregate repeated across layers, in a monorepo
(`backend/`, `frontend/`, `docs/`). The frontend uses types generated from the backend's OpenAPI
schema (`openapi-typescript` + `openapi-fetch`). Layer responsibilities, area ownership, and
cross-area rules are in `build-plan.md` ("Backend architecture", "Feature map").

## 3. Cross-Cutting Conventions

- **Primary keys:** UUIDv7 (time-ordered, index-friendly). UUIDs are the only internal
  references.
- **Human-readable IDs:** every project has a short `key`; requirements, tasks, and test cases
  get a per-project `number`, and subtasks a number within their parent task, displayed as:

  | Entity | Format | Example |
  |---|---|---|
  | Requirement | `{KEY}-RQ-{n}` | `PMT-RQ-12` |
  | Task | `{KEY}-TA-{n}` | `PMT-TA-45` |
  | Subtask | `{KEY}-TA-{n}.{m}` | `PMT-TA-45.2` |
  | Test case | `{KEY}-TC-{n}` | `PMT-TC-7` |

  Entity prefixes are always two letters. ERP modules will add more (e.g. `RK` risk, `IS` issue,
  `CR` change request), assigned when those modules are designed. Subtasks have no prefix of
  their own: the ID shows which task they belong to. The separator is a dot, not a hyphen, so a
  branch like `pmt-ta-45-2fa-login` can't be misread as a subtask.

  Numbers are **never reused** — a deleted `PMT-TA-45` means the next task is still 46, and a
  deleted `PMT-TA-45.3` means the next subtask of TA-45 is still `.4`, because the old ID may
  already appear in PR titles and notes.
- **Number allocation:**
  - **Project-level numbers** (requirements, tasks, test cases, and future module entities) come
    from a `project_counter` table: one row per project per prefix, holding the next value.
    Allocation is a single `INSERT … ON CONFLICT DO UPDATE SET next_value = next_value + 1
    RETURNING` inside the request's transaction. Rows are created **lazily** on first use, so
    new projects need no setup and new modules need no migration or backfill.
  - **Subtask numbers** come from `task.next_subtask_number`, incremented by a direct
    `UPDATE … RETURNING` that deliberately bypasses the ORM, so adding a subtask does not bump
    the task's optimistic-locking `version` (and cause a 409 for someone editing the task).
  - Both go through one helper module (`allocate_number(project, prefix)`,
    `allocate_subtask_number(task)`); endpoints never compute numbers themselves.
  - Only the one counter row is locked, and only until the request commits: creating a task
    doesn't block creating a test case or editing the project. If the request rolls back, so
    does the increment; the number was never visible, so nothing is lost.
  - Bulk imports can reserve a block of numbers in one statement (`+ n`).
- **No moving items between containers (v1):** `project_id` is immutable on requirements,
  tasks, and test cases, and `task_id` is immutable on subtasks. Moving would change the ID and
  break every existing reference; if moves are ever needed, the old ID is kept as an alias (same
  approach as project key renames, §16).
- **Project key rules:** entered by the user at project creation; **3–6** uppercase
  letters/digits, starting with a letter (`^[A-Z][A-Z0-9]{2,5}$`); unique within the
  **workspace** (§4), so an ID like `ERP-TA-45` means one item across every client the firm
  works for; **immutable** after creation (renaming would break every external reference).
  Because every entity prefix is two letters, a 3-character minimum means no project key can
  ever collide with a current or future prefix — no reserved-word list is needed.
- **URLs and identifiers:** project items are addressed by project key and number; API URLs
  identify a project by its key alone (`/api/projects/{key}/…`). Entities with no permanent
  human-readable identifier (orgs, users, workspaces) are addressed by UUID in API URLs, and
  request bodies always reference other entities by UUID (build plan, "API conventions").
  Browser URLs also show the org for readability (`/{org_slug}/projects/{key}/tasks/45`), but
  the slug only decorates: the key identifies the project, and a stale or wrong slug (e.g.
  after an org is renamed) redirects to the current one, so old links keep working. The
  redirect happens only after the project is authorized; for a project the user can't see
  it's a 404, so the redirect never reveals an org.
- **Reserved slugs:** org slugs sit at the root of browser URLs, so they can't use a reserved list
  of top-level routes (`workspace`, `account`, `sign-in`, …). Workspace slugs follow the same list
  only to keep root-level workspace URLs possible later; in v1 workspace pages are `/workspace/…`.
  The system-status page (the API and database health check) is at `/status`, which is on the list;
  My work is the root route (`/`, §11), and the Documentation page's `docs` joins the list in
  S2-C21d (DL-238); an org or workspace already using `docs` keeps it, since `/docs` matches
  only itself, but no new one or rename can take it (DL-309). The list lives in `rules/identifiers.py` and is exported
  through the OpenAPI schema (an enum), so a frontend test checks every top-level route in the
  router against the generated list.
- **Timestamps:** `timestamptz` everywhere. Every table has `created_at`/`updated_at`, with
  `updated_at` maintained by the ORM, never set by hand.
- **Enums:** stored as `VARCHAR` + `CHECK` constraint (`Enum(..., native_enum=False)`), not
  native Postgres enums — values can be added, renamed, or removed with ordinary migrations,
  which matters for the planned move to configurable workflows. Typos are caught in Python
  (enum members) and at the API boundary (Pydantic returns 422). **Rule:** queries always filter
  with enum members, never string literals — a literal typo silently returns zero rows.
- **Soft delete:** `deleted_at` on requirement, task, test case, and comment; `archived_at` on
  project and workstream. A global SQLAlchemy loader criterion (`with_loader_criteria`) excludes
  deleted rows from every query unless a query explicitly opts in (trash/restore screens).
- **Optimistic locking:** `version` column on requirement, task, and test case
  (`version_id_col`). A save based on a stale version returns **409 Conflict**; the UI prompts a
  reload instead of silently overwriting someone else's edit. If the item is **gone** instead
  (deleted, or soft-deleted since the user loaded it), the save returns **404**: there is
  nothing to reload. An item that was already soft-deleted when loaded (e.g. one being
  restored) isn't "gone", so a conflict there is still 409. Rank (§6), the subtask counter
  (§3), an item's restriction (DL-168), and a requirement's parent change (a move, a delete's
  promote, a restore at the top level; DL-214, DL-215) don't bump `version`, so none of them
  causes a 409 for someone editing the item's content. A new item starts at `version` 1: setting its first
  revision pointer in the creating transaction doesn't bump it either (DL-207).
- **Manual ordering:** `rank` (sortable string, fractional indexing) on task, requirement, and
  subtask; phases and workstreams use `rank` for display order. Moving an item rewrites only
  that row, except a drop past the length cap or between tied neighbors, which rewrites that
  gap's siblings (requirements, DL-204, DL-213, and a delete's promote or a restore at the top
  level the same way, DL-218; for tasks, the project's whole task order, DL-345). See §6.
- **Markdown** (DL-140): descriptions and comments are stored as markdown (`description_md`)
  and rendered in the browser, never on the server, with `markdown-it` (raw HTML off) and then
  DOMPurify on its output, so stored XSS can't run. Supported: CommonMark plus tables, task-list
  syntax, strikethrough, and autolinks. **No remote images**: image syntax renders as a link,
  since a remote image tracks who opens the page and leaks that a Confidential item was opened
  (uploads are v2). Links only `http`, `https`, and `mailto`, with `rel="noopener noreferrer"`,
  plus item-ID links: in stored content shown on an org's page, a requirement's or task's ID
  (`WTL-RQ-12`, `WTL-TA-4`; a subtask's `WTL-TA-4.2` to its task) outside a code span or a link
  becomes a link to `/{the page's org slug}/projects/{key}/…/{number}`, the project page swapping
  a wrong slug for its own (the URL rule above); the sanitizer allows exactly that path and
  nothing else of ours, and the guide's pages never get them (DL-144).
  Headings in stored content shift below the heading they sit under: the content's highest
  heading becomes the next level down and the rest keep their distance from it, capped at `h6`,
  so a description never adds a second `h1` nor skips a level under its section (DL-382; the bundled guide's pages on `/docs/<page>` are rendered at their own levels, DL-310; only they get
  docs mode's callouts, keys, heading anchors, links to our own pages, and bundled images, DL-341). Code blocks are
  monospace, with no syntax highlighting. A server-side renderer (`markdown-it-py` and `nh3`)
  is added only when something server-side shows content (v1.5 notifications, exports). A
  Content-Security-Policy is the second layer (§4).
- **Logging** (S4-C6, DL-473): every request has an ID, returned in `X-Request-ID` on every
  response and as `request_id` in every error body, and written on every log line, a job's
  included (§13). An inbound `X-Request-ID` is kept when it is 8 to 64 letters, digits, or
  hyphens; otherwise the API makes a UUIDv7. It is a label for finding log lines: nothing is
  authorized or looked up by it.
  - A log line is an **event name with fields** (`error.unhandled`, with `method` and `route`),
    never a sentence with values written into it. One `http.request` line per request: method,
    route, status, duration.
  - **No raw paths:** a line names the route's template (`/projects/{key}`), never the path,
    which holds keys and IDs. Request bodies are never logged.
  - **Redaction:** a field whose name contains `password`, `token`, `authorization`, `cookie`,
    `secret`, or `hash` is written as `[redacted]`. It defends against a secret logged as a
    field by mistake; one inside an event name or a traceback is out of scope.
  - JSON lines on stdout by default; readable text in development.

### 3.1 Data restriction

Owner decisions, Oct 5, 2026; renamed from "classification", with the Restricted level removed,
Oct 21, 2026 (DL-134). Restriction labels say how sensitive a project's content is and why. In
v1 they drive badges, logging, and the export-control access rules below. Columns:
`RestrictionMixin` (schema-doc, conventions).

- **Two parts:**
  - a **level**, one per entity: **None** (the default, stored as null) → **Internal** →
    **Confidential**;
  - **categories**, any number: `financial`, `proprietary`, `pii`, `export_controlled`.

  Categories say *why* something is sensitive; the level says *how* sensitive. They're
  independent (PII can be Internal or Confidential).
- **Levels.** The "Means" text is the UI's description beside each choice:

  | Level | Means | Examples |
  |---|---|---|
  | None | Not yet restricted; treated like Internal for every rule; no badge | — |
  | Internal | For the firm and the client's project team; not for the public. Disclosure is embarrassing, not damaging | plans, schedules, ordinary tasks |
  | Confidential | Disclosure outside the project team would harm the client or the firm, or break a confidentiality agreement | client financials, pricing, contract terms, proprietary process designs, PII |

- **What's restricted:**
  - The **project** sets the floor.
  - **Content items** (requirements, tasks, test cases; later RAID items, status reports, budget
    lines, attachments) can raise the level and add categories, never go below the project's
    (DL-208): an item's stored level is none (it inherits the project's) or at least the
    project's. A level below it, at creation or in a restriction change, is a 422
    `validation_error` of type `below_project` on the level field. Raising a project's level
    raises every live item stored below the new level to it, logged on each item
    (`restriction_level`, by the admin who raised the project), without moving the item's
    `updated_at` (nobody edited it); items in the trash are raised when restored instead
    (DL-209). A restriction change made on the item itself moves `updated_at` (DL-210).
  - **Effective restriction** = the stricter of the item's and the project's levels, plus
    the union of their categories. None with Internal is Internal (owner decision,
    Oct 12, 2026). An item's restriction badge shows its effective restriction; its
    item's read returns it (computed by `effective()` in `rules/`, never in the browser), and its
    restriction dialog edits the item's own setting, where None reads as the project's level
    ("Same as the project (Confidential)", or "(no level)") (DL-265).
  - **Everything else inherits:** phases, milestones, workstreams, sprints, and test runs from
    the project; subtasks, comments, and links from their parent; approval requests from what
    they approve; a test result from its test case.
- **`export_controlled` is project-only in v1.** Its protection comes from access control,
  which is project-level in v1. Item-level `export_controlled` arrives with v2 per-person
  visibility (§16).
- **The UI hides export control** (DL-133): the create-project dialog and project settings
  don't offer `export_controlled`. The API still accepts it, and every rule below holds for a
  project made export-controlled through the API, including the member-add confirmations and,
  from Slice 2, the export-control gate.
- **Who sets it:**
  - A project's level and categories start empty (no seeding by project type). The creator
    (any org member who may create projects, §5) can set them when creating the project,
    `export_controlled` included (through the API, DL-133), or project admins later.
  - Project admins (including inherited) set and raise them.
  - Members can raise an item's level and add categories.
  - Lowering a level or removing a category is project-admin only.
  - **Removing `export_controlled` from a project requires an explicit project admin** (a
    `project_membership` with role admin). Inherited admins can't remove it.
  - **On an export-controlled project, inherited admins without an explicit membership may only
    raise:** lowering the level or removing any category needs an explicit project admin, since
    they can't see the content they'd be judging.
- **Export-controlled projects (who sees content).** When a project has `export_controlled`:
  - **Content needs explicit membership.** Inherited admins (system admins, workspace
    owners/admins, org owners/admins) keep **management** access: the project in lists, its
    settings, members, archive and unarchive, and raising its restriction. They lose
    **content** access unless they hold an explicit `project_membership`. Content means
    requirements, tasks, test cases, subtasks, comments, links, approvals, test runs, the
    activity feed, and anything else inside the project. Every content action denied to them,
    read or mutation, is a 404, as elsewhere. `authorize()` applies this as the export-control
    gate (§5), built in Slice 2 with the first content (requirements); the project's own record
    (`project.view`: name, key, settings, members, restriction) is management.
  - **Adding a member needs a confirmation.** Adding anyone to the project (picker, email-first
    add, or creating a user for it) requires the admin to confirm the person is authorized for
    export-controlled data (a required field in the request; 422 without it). The confirmation
    is recorded in that membership's audit event (§10.1).
  - **Inherited admins can add themselves** the same way, so the project can always be
    administered. The confirmation and the audit event are the control.
  - **Marking a project export-controlled** requires the admin to confirm that the current
    explicit members are authorized (one confirmation, listing them), recorded in the audit
    event. From then on, inherited admins lose content access. This applies at creation too:
    the only explicit member is then its first admin (§5, "Org roles"), and the confirmation is
    recorded in `project_created`.
  - **Approvers on an export-controlled project** must be explicit members; an approver who
    loses that (including when the project is marked export-controlled) is replaced (§6.2; an
    archived project has no pending requests, DL-194).
    Approver replacement goes to the requester only if they're an explicit project admin;
    otherwise the request is flagged.
- **What the labels control:**

  | Rule | Arrives |
  |---|---|
  | A badge in the project header and on items: the level, and `export_controlled` when set, as text, never color alone (DL-137, DL-485) | v1 |
  | The categories but `export_controlled` restrict nothing, so no screen shows or edits them (History and Activity say only "changed the restriction"); the API and stored values stay, and a form that saves a restriction sends them back (DL-485, S5-C0k) | Slice 5 |
  | Changes logged: `audit_event` for projects (§10.1), `activity_log` for items (§10) | v1 |
  | The export-controlled rules above | v1 |
  | Notifications show no content for Confidential and above, only a link | v1.5 |
  | Exports carry the strictest restriction among the project and the exported rows: the level (and `export-controlled`) in the file name, the level and categories in an HTTP response header (`Waterline-Restriction`), never a line inside the file, which would break a spreadsheet import (DL-481, DL-488) | Slice 5 |
  | AI features: never `export_controlled`; Confidential only through a workspace-approved provider | v2 |
  | Retention rules per level or category | v2+ |

- **Not in v1** (§16): per-person visibility of items (v2, a separate access table); item-level
  `export_controlled` (v2); configurable levels and categories per workspace (v2+, reference
  tables on top of the columns). The budget financial-visibility flag (§15) is separate and
  unchanged.
- **Deployment:** Waterline's controls are app-level only; export-controlled data also needs a
  compliant deployment (§4, "Before the first non-local deployment").

## 4. Tenancy, Users & Authentication

### Tenancy
Decided Sept 28, 2026; `screen-inventory.md` ("Tenancy & access model") has the reasoning and
the people it serves.

```
Workspace (the firm: tenant boundary)
├── Internal staff: workspace members
└── Organization (normally one per client)
    ├── Client users: org members
    └── Project
        └── Project members (admin / member / viewer)
```

- **`Workspace`** is the tenant boundary: the firm running the projects. The schema supports
  many; v1 deploys with **one**, created by the seed CLI alongside the first system admin, who
  also becomes its owner. There is no UI to create workspaces; workspace owners can change the
  workspace's name and slug.
- **`Organization`** belongs to exactly one workspace (`organization.workspace_id`). An org is
  normally one client; a software-only setup is one workspace with one internal org. Its
  `slug` (unique in the workspace, renameable) appears in browser URLs (§3).
- **`Project`** belongs to **exactly one** `Organization`.
- **Three membership levels**, each with its own role, so one person can hold different roles
  in different places:

  | Level | Table | Roles | Who |
  |---|---|---|---|
  | Workspace | `workspace_membership` | owner / admin / member | Internal staff |
  | Organization | `membership` | owner / admin / member | Users of that org (client users) |
  | Project | `project_membership` | admin / member / viewer | The project's team |

- **Project access is always explicit project membership.** There is no "visible to the whole
  org" flag. System admins, workspace owners/admins, and owners/admins of the project's org
  **inherit project admin** on every project they can see, without a `project_membership` row
  (on an export-controlled project, management only: content needs an explicit membership,
  §3.1).
- **Visibility:** internal staff (workspace members) see only the orgs and projects they are
  assigned to; workspace owners/admins see every org and project in the workspace.
  "Assigned" means a membership:
  - a user sees a **project** they hold a `project_membership` on, or inherit admin on;
  - a user sees an **org** they hold a `membership` in or a project membership on one of its
    projects. An org membership alone (role member) shows the org, not its projects;
  - only workspace owners/admins (and system admins) see the **workspace pages** (staff, org
    list, users). Workspace members and client users see only their orgs and projects, through
    the org menu (DL-137).
- **Client users normally belong to one org.** This is typical, not enforced.
- **One workspace for the foreseeable future.** It exists mainly to roll up dashboards and
  statistics across clients. Rules that only matter with several workspaces (e.g. users in more
  than one) are decided if a second workspace is ever needed. No new workspace-level screens,
  roles or actions until a second workspace exists, except the two already planned: the audit
  log page (Slice 8) and the operations screen (Slice 9) (DL-394). New item types still carry
  `workspace_id` and use the existing list scoping (DL-393).
- **Staff may also hold org memberships**, e.g. a workspace member who is an admin of a client
  org to manage that client's users.

### Users
- `email` — stored lowercase and compared case-insensitively (a CHECK enforces lowercase). Admins
  change it under the rank rule for account actions ("Account management"); the new email is
  lowercased and must be unique (the standard uniqueness error, `taken`), and the change signs the
  user out everywhere (owner decision, Oct 7, 2026). Users can't change their own email in v1: that
  needs a verification email, which waits for email sending.
- `username` — unique across the app (users can belong to several orgs); the same format as
  slugs (§3): lowercase letters, digits, and hyphens, 2–40 characters, starting with a letter.
  Unlike slugs, the reserved-route list doesn't apply. Set at account creation, changeable by
  the user and, under the rank rule, by admins. Exists now so @mentions can be added with
  notifications (v1.5); mentions will store user IDs, so renames break nothing.
- `name` — the display name; changeable by the user and, under the rank rule, by admins.
- `is_active` — an inactive user **cannot sign in at all**; deactivation deletes their sessions
  immediately. Their past work (tasks, comments, log entries) still references them and is shown
  with a "deactivated" badge. Their open tasks stay assigned; the UI highlights them for manual
  reassignment. Their pending approvals are replaced (§6.2; an archived project has none,
  DL-194). They're left out of every picker (assignee, reviewer, approver, lead, member) and of
  the member and user lists (org members, project members, workspace staff and users), which
  show active people only; that scope's admins get a "Show deactivated" filter on those lists
  (`include_deactivated`, refused to anyone else; DL-293, DL-294), which is how they find
  someone to reactivate, and no one else sees deactivated people listed (DL-200). A lead who has
  been deactivated stays in the lead field, whose help says so, until replaced (§1.1, DL-493);
  the access reviews keep listing deactivated people (DL-296).
- `is_system_admin` — may perform any action in any workspace, org, or project, except
  personal actions such as deciding another person's approval (§5) and the content of an
  export-controlled project they aren't an explicit member of (§3.1). Workspaces and orgs
  still have their own owners/admins with full control within them. The first system admin is created by the seed command; afterwards
  the flag is granted and revoked only through app CLI commands (`grant-system-admin`,
  `revoke-system-admin`), never through the UI or API. The workspace users page shows which
  users hold it, read-only. The last active system admin cannot be deactivated or demoted
  (lockout safeguard).
- `must_change_password` — set when an admin creates an account or resets a password; the user
  is prompted to choose their own on next sign-in.

### Account management (no invitations in v1)
- **System admins** create accounts anywhere.
- **Workspace owners/admins** create accounts and add existing users for any org in their
  workspace, and manage the workspace's staff (workspace memberships).
- **Org owners/admins** (including client admins) create accounts in their org and add existing
  users to it. Creating an account creates the user *and* their membership in that org in one
  step.
- **The add-person form asks for the email first.** If the email already has an account, the
  admin is asked to confirm adding that person, by the email alone ("An account already exists
  for jane@acme.com. Add them?"; no name or password is asked for, and no duplicate is created);
  otherwise the form continues to full account creation (name, username, temporary password).
  The username is pre-filled with a suggestion from the name (first and last word joined by a
  hyphen, e.g. `jane-doe`, made available by the server), which the admin may change (DL-66).
  The form therefore shows whether an email has an account, never which org it belongs to or
  whose it is; invitations (v2+) would hide even that. An org's form also refuses, at this first
  step, someone already in that org and a deactivated account (`member-check`, for whoever may
  add the org's members, who would learn both from the add itself), and then offers only the
  projects the person isn't on yet.
- **Temporary passwords** (account creation and admin password reset): the form generates one
  that meets the policy and shows it to the admin once, to pass on; it can't be retrieved
  afterwards. The admin may replace it with their own before saving. Either way the user must
  change it at next sign-in (`must_change_password`).
- **Project admins** add people to their project from the project org's members and the
  workspace's staff; the picker lists only those, never other clients' users, and adding by
  user ID rejects anyone else with a 404. They can also add by email, with the same email-first
  form:
  - a **new** email creates the user, an org membership (role member) in the project's org, and
    the project membership;
  - an org member's or workspace staff member's email adds only the project membership (staff
    never get an org membership this way);
  - any **other** existing account (e.g. a user in another client org) is added to the project's
    org as a member and to the project, after the admin confirms (`join_org`; without it the
    add is refused with `outside_org`, DL-78). The rank rule then keeps
    both orgs' admins from deactivating or resetting them.
- **Removing a member with their projects.** Removing someone from an org offers to also
  remove their project memberships on that org's projects; removing staff from the
  workspace offers the same for the workspace's projects. The option is checked by default.
  Left unchecked, the person keeps those projects as a project-only user (which lowers their
  rank for account actions).
- **Account actions follow rank.** Deactivating, resetting the password of, or signing out
  everywhere another user, reactivating them, or changing their email, name, or username, is allowed
  only when the target holds at least one membership in the actor's scope, and for **every**
  membership the target holds, the actor has a role covering it (the same workspace, org, or
  project, or one above it) at an equal or higher rank. The system-admin flag counts as a membership
  at the top rank. A user with no memberships left is managed by the workspace's owners/admins and
  system admins, until an org admin adds them to their org, which brings them into that admin's
  scope (an accepted risk, DL-69). The ranking, highest first:

  ```
  system admin
    > workspace owner > workspace admin > workspace member
      > org owner > org admin > org member
        > project-only user (project roles only)
  ```

  So an org admin can manage other admins and members of their own org and project-only users
  on its projects, but not a workspace member or admin, nor anyone who also belongs to another
  org or to a project outside it; otherwise one org's admin could lock someone out of, or take
  over, their access elsewhere. A workspace admin can't manage the workspace owner or a system
  admin (users in several workspaces: see "One workspace" above). Project admins
  have no account actions. Admins may take these actions on their own account through the
  admin path, under the same rule and the last-owner and last-system-admin guards, with two
  exceptions (owner decisions, Oct 7, 2026): changing their own email, which waits for
  verification emails like everyone else's; and resetting their own password, since an admin
  reset asks for no current password and would let anyone holding the admin's session take
  the account (they use change password, which does). A better path may come later.

### Sign-in
- **Email + password** is primary (`user.hashed_password`, required).
- **GitHub sign-in** is optional: a user links their GitHub account from account settings
  ("Connect GitHub" OAuth flow → `user_identity` row) and can unlink it later. "Sign in with
  GitHub" **only works for accounts that already have GitHub linked** — it never creates
  accounts, keeping admins in control of who gets in. A GitHub account can link to only one
  user. (Account-level; independent of whether any project enables the `github` module.)
- **Change password** from account settings: requires the current password; signs out the
  user's other sessions.
- **Forgot password:** admin reset in v1 (no email infrastructure yet); self-service email reset
  later.
- **Sign-in responses:** an unknown email and a wrong password return the same
  `invalid_credentials` error in the same time (an unknown email still verifies against a
  dummy hash). A deactivated account gets `account_inactive`, but only after its password is
  verified. Emails are lowercased before lookup. After a successful sign-in, a hash made with
  older Argon2 parameters is re-hashed with the current ones. A password longer than the
  policy's 256 characters is refused (422) before any verification, so an oversized one never
  costs a hash (DL-49). Change password refuses a current password over 256 characters the
  same way (DL-52).
- **Password policy:** 8–256 characters, no composition rules, not equal to the account's
  email or username (ignoring case). The same rule applies to changes, admin resets, and new
  accounts. When users change their own password, the new one must also differ from the
  current one; an admin reset doesn't check that (owner decision, Oct 7, 2026: not needed in
  v1). The minimum rises to 12 before the first non-local deployment. The policy's requirements,
  with a label for each, are published to anyone at `GET /api/auth/password-policy`, so the web
  app lists them under a new-password field and ticks them off as the user types; the server
  still decides on submit (DL-91).
- **Forced change:** while `must_change_password` is set, every endpoint except `/me`,
  change-password, sign-out, and the password policy returns 403 (`password_change_required`).

### Sessions
- Server-side sessions in a `session` table, referenced by an httpOnly cookie (not JWTs), so
  deactivation, password changes and resets, "sign out everywhere", and an admin changing a user's
  email take effect immediately by deleting session rows. **Removing a membership doesn't touch
  sessions:** every request re-checks memberships, so the lost access ends at once; a user with no
  memberships left can still sign in and sees a "no access" page. Deactivation is how someone is cut
  off.
- **Content-Security-Policy** (Slice 2, DL-142): every page is served with a CSP that allows
  scripts only from our own origin, a second layer behind the markdown sanitizer (§3). Styles
  are `style-src 'self' 'unsafe-inline'` (DL-246): PrimeVue and the Vite dev server inject
  `<style>` tags, and a nonce needs a server that mints one per response, which comes with the
  first deployment (TD-87). The build never inlines an asset (`assetsInlineLimit: 0`), so a
  bundled image stays a file on our own origin, not a `data:` URI the policy would block, and no
  `img-src` widening is needed (DL-370).
- **Slice 1 security checklist** (standard practice, built with auth):
  - Token: 32 random bytes (`secrets.token_urlsafe(32)`); only its SHA-256 hash is stored.
  - Cookie: `__Host-session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`.
  - A fresh token at every sign-in (never reuse an existing session), and on a successful
    sign-in the session the browser signed in with, if it sent one, is deleted, so signing in
    again cuts off a copy of the old token (DL-53); a password change replaces the current session's token and deletes
    the user's other sessions.
  - CSRF: `SameSite=Lax`, plus an `Origin` check on every mutating request, plus JSON-only
    request bodies, plus no `GET` ever changing state (so links from other sites, which only
    ever `GET`, are always safe to follow). Owner decisions after S0-C7:
    - **No API `GET` changes state.** Session bookkeeping on any request (writing
      `last_seen_at`, expiring a session) isn't "state" for this rule. A redirect from an
      outside service (GitHub's OAuth callback and App setup redirect) lands on a frontend
      route, which `POST`s what it received (`code`, `state`, `installation_id`) to the API,
      so the `Origin` check applies to it like any other change.
    - **Order and errors:** the `Origin` check runs first, then the JSON-only check, both
      before authentication, the `must_change_password` check, and body parsing, so a
      rejected request never touches a session. Every `Origin` rejection is 403 with code
      `origin_rejected`. JSON-only applies to requests that have a body: its `Content-Type`
      must be `application/json` (parameters such as `; charset=utf-8` allowed), otherwise
      415 with code `unsupported_media_type`; a mutating request with no body (e.g. sign-out,
      a delete) passes.

    The `Origin` check:
    - applies to every `POST`, `PUT`, `PATCH`, and `DELETE`, except the endpoints on a short
      exemption list, each of which authenticates its caller another way and carries no
      browser session. The list is the GitHub webhook (Slice 9; its
      `X-Hub-Signature-256`, §12) and one kind of request rather than an endpoint: an API
      token's, with exactly one `Authorization: Bearer` header and no `Cookie` header
      (DL-471, the owner's approval for it; "API tokens" below). A browser never adds a bearer
      header by itself, so no cross-site page can send one; the JSON-only check still applies.
      Adding an endpoint needs the owner's approval, recorded by
      adding it to this list; the security reviewer checks that it authenticates another way,
      carries no browser session, and has a test that its own authentication rejects an
      unauthenticated request;
    - compares the `Origin` header with the request's own `Host` header: the hosts must be
      equal, and so must the ports, where a side with no port has the default port of the
      `Origin`'s scheme (80 for `http`, 443 for `https`). So `Host: x` matches `https://x`
      and `http://x`, `Host: x:443` matches `https://x`, and `Host: x:8000` matches only an
      `Origin` on port 8000. The request's own scheme is never used (behind a proxy that
      terminates TLS the app sees plain `http`), and there is no allowed-origins setting. The
      Vite proxy forwards the browser's `Host` unchanged, so this holds through the proxy;
    - rejects a missing `Origin`, and `Origin: null`: browsers always send `Origin`
      on these methods, so only non-browser clients omit it, and they must send one (the test
      client does by default);
    - fails closed on anything else it can't compare: an `Origin` whose scheme isn't `http` or
      `https`, an `Origin` that can't be parsed, and a request with no `Host` are all
      rejected (never a 500). Hostnames are compared ignoring letter case.
  - Passwords hashed with Argon2id.
  - Idle timeout and absolute lifetime as configuration (defaults 7 and 30 days);
    `last_seen_at` written at most every 5 minutes.
  - The same cookie settings in every environment, dev and test included (build plan,
    implementation decision 9).
- **API tokens** (S4-C4, DL-460, DL-471): for scripts and agents (the first: agents reading
  and updating Waterline's own tasks), each acting as its user, so `authorize()` is unchanged.
  - Format `wlt_<6 hex>_<43 URL-safe base64>`; its first 10 characters are its prefix, which
    names it in lists and in revocation. Only the whole token's SHA-256 hash is stored, as for a
    session, and the token is shown once, at creation.
  - Made, listed, and revoked only with the app CLI (`wl admin token create|list|revoke`; no
    screen, DL-393), each creation and revocation an audit event with no actor. A token lives 1
    to 90 days (a CHECK holds the 90) and stops working once revoked or expired, or while its
    user is deactivated. Every action that ends all of a user's sessions also revokes their
    tokens, so a later reactivation brings none back: deactivation, an admin password reset,
    "sign out everywhere", and an email change (owner, S4-C4's review). Changing your own
    password, which keeps your current session, keeps your tokens.
  - Sent as `Authorization: Bearer <token>`. It authenticates on every route a session does,
    then the same checks run (`must_change_password`, authorization). On every route that
    accepts a token, a request with both a bearer and a session cookie is refused (401
    `ambiguous_credentials`); the cookie-only routes below ignore the header. A token can't change
    its user's password or reach the session list or "sign out other sessions", which take the
    cookie only. `last_used_at` is written at most once a minute.
  - Not yet: scopes, keys and a public API for outside callers (Slice 9), rate limiting
    (Slice 8). CI will use a dedicated bot user.
- **Active sessions in Account settings** (v1, DL-197; S2-C21b, DL-238): the
  user sees their active sessions, each with its device and browser (from its user agent),
  when it signed in, and when it was last active, and signs out of the others at once, recorded
  as `signed_out_other_sessions` (adds `user_agent` to `session`; no IP address or location is
  kept, DL-242; DL-298 to DL-301). (Admin "sign out everywhere" is built in Slice 1, under the rank
  rule in "Account management".)
- **Before the first non-local deployment** (features, not design questions):
  - Sign-in throttling per account and per IP, with progressive delays and no permanent
    lockout (`login_attempt` table).
  - Password re-entry for sensitive actions (an admin changing a user's email;
    linking/unlinking GitHub; admin password resets).
  - Nightly worker job deleting expired sessions.
  - Per-org session-length settings, if any org needs shorter limits.
  - The reverse proxy in front of the app forwards the original `Host` header (e.g. nginx
    `proxy_set_header Host $host`), which the `Origin` check depends on; a proxy that rewrites
    it makes every mutating request fail with 403.
  - Re-evaluate the `Origin` check's `Host` comparison against an allowed-origins setting,
    once the application and API are more mature (owner decision, Slice 1 planning: the
    `Host` comparison stays for now).
  - Raise the password minimum to 12 characters (existing shorter passwords are flagged for
    change at their next sign-in).
  - Local HTTPS for the dev server, and end-to-end tests beyond Chromium.
  - Replace the CSP's `style-src 'unsafe-inline'` with a per-response nonce, if the
    deployment's server can mint one (DL-246, TD-87).
  - A screen for the admin audit events (§10.1).
  - Separate database roles: migrations run as the owner; the app runs as a role with only data
    rights (no `ALTER`, `DROP`, or `TRUNCATE`), so the `audit_event` and `activity_log`
    append-only triggers can't be disabled from the app's own connection (§10, §10.1).
  - General API rate limiting, beyond sign-in throttling: per IP at the reverse proxy, and per
    user in the app for expensive endpoints (search, exports, later AI features). A limited
    request gets 429 with a `Retry-After` header and the standard error body (code
    `rate_limited`).
  - Export-controlled data (§3.1) also needs a compliant deployment: hosting location, and
    infrastructure, database, and backup access limited to authorized people. Waterline's
    controls are app-level only; anyone with database access bypasses them.
  - Migrations that rename, drop, or retype a column in use follow expand → migrate →
    contract, written into the `migration` skill then (DL-461).
  - Operation metrics (the first option: derived from the access log, S4-C6); log shipping, a
    metrics backend, tracing, and error tracking decided together once hosting is known
    (DL-461).
- GitHub OAuth `state` + PKCE are part of the GitHub slice. The OAuth callback is a frontend
  route that `POST`s `code` and `state` to the API (see CSRF above).

## 5. Authorization

### The choke point
- No permission table in v1. Every check goes through one service-layer function,
  `authorize(user, action, entity)`, which **fails closed** (unrecognized action → deny) and has
  one unit test per action/role combination. Its internals can later be swapped for a
  data-driven `Permission`/`RolePermission` table without touching endpoints.
- `authorize()` checks, in order:
  1. **Archived project:** every mutation on the project or anything inside it is denied, for
     every role including system admins. Two exceptions: unarchive, and removing someone's
     project memberships when they're removed from an org or the workspace "with their
     projects" (§4), since taking access away is always allowed.
  2. **Export-control gate** (built in Slice 2, with the first content): a content action on
     an export-controlled project needs an explicit `project_membership`; without one it is
     denied (404) whatever the user's admin level (§3.1). Management actions pass through.
  3. **Personal actions** (below): the relationship rule decides, for a user with content
     access to the project.
  4. **Visible actions:** an action marked `visible` (e.g. `org.view`, `project.favorite`, DL-303) is granted to anyone
     who can see the target (§4, "Visibility"). It comes after the export-control gate and is
     never used for a project content action, so it can't take an inherited admin past the
     gate (DL-58).
  5. `user.is_system_admin`.
  6. A workspace owner/admin role in the entity's workspace.
  7. A role in the entity's org (the project's org for a project or anything in it): owner
     or admin grants inherited project admin; member grants only creating a project in the
     org (`project.create`, "Org roles" below).
  8. The user's project role.
  9. The targeted field-based rules below.

  Anything not granted along the way is denied. The action registry marks every action as
  **content** or **management** (§3.1; from Slice 1, Checkpoint 13), and marks the personal
  actions.
- **Personal actions** are actions whose right comes from the user's relationship to the item,
  not from a role. A personal action is allowed only when the relationship holds **and** the
  user has content access to the project (any `project_membership` or inherited project admin;
  on an export-controlled project, an explicit membership, §3.1). The admin levels and project
  roles never grant it, and nothing later in the order overrides it. The archived
  check and the export-control gate still come first, so a personal action inside an archived
  project is denied like any other mutation. Known personal actions:
  - `approval.decide`: only the approval row's named approver, while that row is still pending
    (§6.2; Slice 2): one who has decided is refused (403, before any 422 `not_pending`; one whose
    row was replaced has lost access, so a 404; DL-234);
  - editing one's own comment: only its author (§11; Slice 7). Deleting any comment stays a
    project-admin action.
- **Reads are authorized too**, not just mutations:
  - Single-entity reads call `authorize(user, "view", entity)`.
  - List endpoints can't check row by row, so their queries are **scoped at the query level to
    the user's accessible projects (and orgs)** (§4, "Visibility").
  - Both are enforced through a FastAPI dependency so an endpoint can't obtain an entity without
    the check.
  - Failures on entities the user can't see return **404, not 403**, so existence isn't leaked.
- **Module gating** is part of the load-and-authorize dependency (an option on it, DL-47): a
  request to a module that is disabled for the project returns 404 before `authorize()` runs.
- **The UI asks the server.** Single-entity responses include `allowed_actions`, evaluated through
  `authorize()` (`/me` carries the workspace-level actions and each org's), so the frontend never
  re-implements role rules; it hides what the user can't do (build plan, "API conventions").

### Role capabilities

Roles at each level include the capabilities of the roles listed above them at that level.
"Project admin" below always includes **inherited** project admin (system admins, workspace
owners/admins, and owners/admins of the project's org). On an export-controlled project,
inherited admin covers management only; content needs an explicit membership (§3.1).

**Project roles** (`project_membership`)

| Role | Capabilities |
|---|---|
| viewer | View the project and everything in it; comment on tasks and requirements; edit/delete own comments; decide approvals they are named on |
| member | Viewer + create and edit requirements, tasks, subtasks, test cases; record test results; manage sprints, phases, milestones, workstreams, dependencies, links; create and apply tags |
| admin | Member + create and cancel approval requests; edit the project's name, description, type, status, lead, and enabled modules (§1.1); manage the project's members and their roles, and create users for it (§4); map GitHub repositories to the project; every targeted-rule override below |

**Org roles** (`membership`)

| Role | Capabilities |
|---|---|
| member | Belongs to the org; can be added to its projects; creates projects in the org, becoming each one's first project admin (an explicit `project_membership` row) and its lead. No access to the org's other projects by itself. Users whose only link to an org is a project membership (staff or client) can't create projects in it |
| admin | Member + archive and unarchive the org's projects; when creating a project, may name someone else as its first admin (from the org's members and the workspace's staff; anyone else is a 404, as in the member picker, §4) instead of themself, the default (a separate action, `project.assign_first_admin`, returned in the org's `allowed_actions` on that org's entry in `/me` so the create dialog shows the field only to those who may use it; a plain org member sending it gets 403); the first admin always gets the explicit `project_membership` row, even if they also inherit admin, and becomes the lead; project admin on every project in the org (on an export-controlled project, management only without an explicit membership, §3.1); create users in the org, add existing users as members, and remove members; rename and delete the org's tags and set their type; connect GitHub installations; account actions by rank (§4) |
| owner | Admin + manage the org itself and grant, change, or remove its owner and admin roles |

**Workspace roles** (`workspace_membership`)

| Role | Capabilities |
|---|---|
| member | Internal staff: sees only the orgs and projects they are assigned to, with no inherited access and no workspace pages |
| admin | Manage the workspace's staff; create orgs and assign their first owner; org owner capabilities in every org of the workspace, and so project admin on every project (on an export-controlled project, management only without an explicit membership, §3.1); account actions by rank (§4) on users in the workspace |
| owner | Admin + manage the workspace itself (its name and slug) and grant, change, or remove its owner and admin roles |

**System admin:** anything, in any workspace, org, or project, except personal actions (such as
deciding someone else's approval) and the content of an export-controlled project without an
explicit membership (§3.1).

### Targeted rules — Task status transitions

| Transition | Allowed |
|---|---|
| `in_review → done` | assignee or reviewer; always project admin |
| `in_review →` any other status | reviewer; if no reviewer, the assignee; always project admin |
| `→ done` from any other status | assignee; if unassigned, the reviewer; always project admin |
| Assignee is also the reviewer | allowed |
| No assignee and no reviewer | whoever may update the task (members and up), for both rows above (DL-408) |

Every other transition is anyone's who may update the task (`task.update`). Review is therefore *supported but not enforced* (consistent with §1). Enforced review and
blocking self-review are candidates for per-org settings later. Sending a task back from
review (`in_review →` any status but `done`) prompts for a comment but doesn't require one
(comments arrive in Slice 7; until then there is no prompt).

### Other targeted rules
- **Deletion** (soft delete; whoever may delete an item may also restore it):

  | Item | Who can delete |
  |---|---|
  | Task | reporter, as a project member (member role or above; DL-219, DL-223), or project admin |
  | Requirement | reporter, as a project member (member role or above; DL-219), while it has never been approved (`approved_revision_id IS NULL`); once approved, project admin only |
  | Test case | reporter, as a project member (member role or above; DL-219, DL-223), or project admin |
  | Subtask (hard delete) | any project member (member role or above) |
  | Phase, milestone (hard delete) | any project member (member role or above), only while nothing references them |

  An approved requirement is a signed-off artifact, which is why it needs a project admin.
- **Task assignee and reviewer** (DL-347): an active user who may update tasks in the project
  (members and up with content access; inherited admins on a project that isn't
  export-controlled, or on one that is with an explicit membership of any role, DL-417), checked by the same person check as a requirement's reporter and an
  approver (`docs/reviews/s3/S3-plan.md`, C5). A deactivated assignee or reviewer
  stays on existing tasks, with the "Deactivated" badge, until someone reassigns the task (§4).
- **The project activity feed is content** (from Slice 3; `docs/reviews/s3/S3-plan.md`, Q10):
  the whole feed is read through one content action, `project.view_activity`, so on an
  export-controlled project an inherited admin without an explicit membership doesn't see it
  (§3.1), project entries included.
- **Gate sign-off status:** only a project admin moves a gate into `approved` by hand or moves
  it out of `approved` to any other status; completing the gate's approval request sets it as
  a system effect. Members change other milestone statuses as usual. `approved` is refused on
  non-gate milestones.
- **Requirement status** (DL-148): there is no transition table. Members move a requirement
  from any status to any other, `rejected` and `deferred` included, **except into `approved`**.
  New requirements always start as `draft`. There are no parent/child status rules.
- **Requirement approval by hand:** only a project admin (including inherited) moves a
  requirement into `approved` by hand, through its own action, `requirement.approve_manually`,
  which `allowed_actions` carries so the Approval section offers **Approve by hand** only to
  those who may use it (DL-148); the status menu never offers Approved, and says it's set by an
  approval (DL-388); members get 403 for that transition. Doing so sets
  `approved_revision_id` to the current revision, `approved_by` to that admin, and
  `approved_at` to now, and cancels any pending approval request on the requirement (§6.2).
  That action is the only path: a `PATCH` setting `status` to `approved` answers admins 422
  `validation_error`, type `use_approve` (DL-161). It takes the `version` the admin saw, and a
  stale one is a 409, so the revision approved is the one on screen (DL-169).
  Moving a requirement *out* of `approved` (e.g. to `in_progress`) follows the normal edit
  rules; `approved_revision_id` stays set, so "Approved · modified" (§6.1) and the delete rule
  above still work. Logged like any change (`status` and `approved_revision_id`, §10).
- **Approvals (§6.2):** project admins create and cancel approval requests. Only the **named
  approver** can decide their own approval row. This is a personal action (see "The choke
  point"): nobody, including project, org, or workspace admins, or system admins, decides on
  another approver's behalf. A project admin can cancel the request instead.
- The **last owner** of an org, and the last owner of a workspace, cannot leave or be demoted,
  unless they name a replacement owner (an existing member there) in the same request: that
  person becomes owner as they step down or leave (DL-59). Nor can the last active owner be
  deactivated (DL-72). Every last-owner guard counts active owners: a change is refused when it
  would leave no active owner, so a deactivated owner never stands in for one (DL-74).
- **Stepping down:** a workspace or org admin may demote or remove themselves (taking access
  away is always allowed) without the owner-only right those roles otherwise need (DL-59).

### Access review

Who can reach what, and why, in v1 (journey decisions, Oct 6–7, 2026). Derived from the
memberships and the system-admin flag at read time, through the same rules as `authorize()`;
no schema change.

- **Per project:** everyone with access and why: an explicit project role, or inherited
  project admin and through which role (system admin, workspace owner/admin, owner/admin of
  the project's org). On an export-controlled project it separates **management** access from
  **content** access (§3.1), so inherited admins without an explicit membership show as
  management only.
- **Per person:** every org and project the person can reach, and through what (the same
  reasons). Each project says whether it's export-controlled, and only those rows show content
  or management access (DL-177, as the per-project view does, DL-133); the others' blank cell
  says "Not export-controlled" to a screen reader (DL-184).
- Both views are **management** actions (like the members list, §3.1), so inherited admins
  open them on an export-controlled project too.
- **Who opens them** (owner decision, Oct 7, 2026): the per-project view, project admins
  (including inherited); the per-person view, workspace owners/admins and system admins for
  anyone, org owners/admins for a person within their rank scope, and every user for
  themselves. "Within their rank scope" is the full rank rule ("Account management", §4): every
  membership the person holds is covered by the org admin's roles, so the view never shows one
  client's admin the person's access at another client. Anyone else gets a 404, as for the
  workspace pages, so the views don't reveal who exists.

### Request shape
Every protected mutation follows the same order, inside **one database transaction per
request**:

**`Origin` check → JSON-only check → authenticate → authorize() → apply the change →
log_change() (and `log_admin_event()` for admin and security actions, §10.1) → commit**

(The `Origin` and JSON-only checks, §4, run before anything else, so a rejected request never
touches a session.)

A failed authorization produces a clean 403/404 with no side effects. Because the change and
its log entry commit together, a change is never saved without its audit record (and vice
versa).

## 6. Core Entities

```
Workspace ─┬─ WorkspaceMembership (internal staff)
           └─ Organization ─┬─ Membership (org users)
                            └─ Project (below)

Project ─┬─ ProjectMembership (admin / member / viewer)
         ├─ Requirement (self-referencing tree) ─┬─ RequirementRevision
         │                                        └─ Task (optional link)
         ├─ Task (always) → Subtask
         ├─ TestCase (always) ⇄ Requirement (many-to-many)
         ├─ TestRun → TestResult
         ├─ Phase ── Milestone (optional phase)
         ├─ Workstream  (owner of requirements, tasks, test cases)
         └─ Sprint      (sprints module)

Task → Phase, Sprint, Milestone, Workstream: each optional and independent.
ApprovalRequest → Approval (one per approver), attached to a requirement, gate, or test run.
```

### Requirement
- Self-referencing (`parent_requirement_id`) for arbitrary nesting in one table; a top-level
  requirement stands in for an "epic." On ERP projects the tree naturally holds the
  business-process hierarchy (e.g. Procure-to-Pay → Invoice Processing → 3-way match). A parent
  must be in the same project; parent cycles are prevented by a service-layer check (same
  approach as task dependencies).
- `priority` (critical/high/medium/low), markdown `description_md`, `rank` among siblings.
- `reporter_id` (NOT NULL, set to the creator; project admins can reassign it). Drives delete
  permission (§5). A reassigned reporter is an active user who may create requirements in the
  project: a project member or admin, or an inherited project admin with content access (on an
  export-controlled project, an explicit membership). On `reporter_id`, a deactivated user is a
  422 `validation_error` of type `account_inactive`, anyone else outside that set `not_member`,
  and an unchanged `reporter_id` is no change, so a deactivated reporter never blocks a save,
  as for a project's lead (DL-211). Distinct from any ERP "business owner" role, which is covered by approvals
  (§6.2).
- `workstream_id` (nullable). A new child requirement defaults to its parent's workstream in the
  UI.
- **Acceptance criteria live in the description** (no separate field). New requirements are
  pre-filled from a template with a `## Acceptance Criteria` heading, so criteria are
  consistently placed and machine-findable for v2 AI features. One template per project type
  (DL-149), a frontend constant chosen by the project's type when the create form opens (the
  server injects nothing, and changing a project's type later changes no requirement):
  - Software and General: `## Context`, `## Acceptance Criteria`, `1.`
  - ERP: `## Business Process`, `## Current State`, `## Future State`, `## Acceptance Criteria`,
    `1.` (revisited when ERP is designed, v2).

  Criteria are a numbered list (Given/When/Then optional, never enforced), never checkboxes:
  ticking one would edit the description, create a revision, and flag "Approved · modified".
  Templates hold no placeholder comments (raw HTML is off, so they'd show); hints sit beside the
  editor. A requirement with no "Acceptance Criteria" heading (any level, ignoring case) shows a
  "No acceptance criteria" note on its detail page (one note, "No description: …", when the
  description is empty), and Request approval and Approve by hand warn of it (DL-384); nothing
  blocks it.
- Revision history and approval tracking — see §6.1 and §6.2.
- **Traceability in v1** is coverage columns on the requirement tree: task count and progress,
  test-case count, latest result, and approval state, filled in as Slices 3 and 6 ship. There is
  no separate requirement × test case matrix page (DL-199). The task count and progress leave
  cancelled tasks out (and the tree's "has tasks" filter with them); its approval-state filter
  takes independent facts (awaiting approval: a pending request; approved: an approved
  revision; not approved: never approved), so one requirement can match two (DL-414).

### 6.1 Requirement revisions
- **Creating a requirement creates revision 1**, in the same transaction, and sets
  `current_revision_id` to it, so after creation `current_revision_id` is never null. (The
  column stays nullable only because the requirement row is inserted before its first revision:
  the foreign keys are circular.) Later **explicit saves** that actually change `title` or
  `description_md` create the next `requirement_revision` (full snapshot + optional
  `change_note`). No-op saves and autosaves do not create revisions.
- `requirement.current_revision_id` points to the latest revision;
  `requirement.approved_revision_id` (+ `approved_by`, `approved_at`) records exactly which
  revision was approved, set when an approval request completes (§6.2) or when a project admin
  approves the requirement by hand (§5).
- **"Changed since approval"** is *derived*, never stored:
  `approved_revision_id IS NOT NULL AND approved_revision_id <> current_revision_id`.
  The status stays `approved`; the UI shows "Approved · modified" with a diff between the two
  revisions. Re-approval is a new approval request for the current revision.
- **Any two revisions can be compared**, not only the approved one against the current one:
  the history lets the user pick both sides of the diff (DL-145). The diff is computed in the
  browser with `jsdiff` on the **raw markdown**, never rendered HTML: line by line, then word by
  word within changed lines; inline, not side by side (side by side can't reflow to 320 px);
  unchanged runs over three lines collapse ("Show 12 unchanged lines"); a title change is shown
  as its own field; each side's change note and author are shown. The From and To pickers
  default to approved vs. current when the requirement is "Approved · modified", otherwise to
  the selected revision vs. the one before it; the older one is always From. The API serves the
  revision list (cursor-paged: revisions are append-only) and one revision's read; there is no
  compare endpoint.
- **History** (DL-147): the requirement's detail page has a History tab (its activity entries,
  §10, in plain language, the server resolving the names of the actor and of user fields, former
  members' included, with the "Deactivated" badge where it applies, DL-160; "System" for a change
  an app CLI command made, DL-274; a moved requirement's parent by its ID, with a "Deleted"
  badge while it's deleted, and no parent as "the top level"; an approval's revision by its
  number, DL-276; and, from S3-C0q, its approval requests' entries, each with its
  `entity_type`: requested, approved, rejected, cancelled, and an approver replaced, the
  request's approval kept since a re-open round's logs nothing on the requirement, DL-388,
  DL-395, DL-397) beside a Revisions
  tab (the list and the compare above), and a Tasks tab: the tasks linked to it, each with its
  status and assignee, and "2 of 5 done" (DL-440). The tabs sit below the requirement's details and
  description, on its page and in its side panel (DL-268), and open on History; the selected tab
  isn't in the URL (DL-269).
- Status and priority changes are *not* revisions — they go to `activity_log`.

### 6.2 Approvals
Formal sign-off, generalized beyond requirements. ERP implementations run on sign-offs
(design documents, gate reviews, UAT exit); software projects use the same mechanism for
requirement approval.

- **Approvable entities (v1):** requirements, gates (`milestone.kind = gate`), and test runs
  (e.g. UAT exit sign-off). The reference is polymorphic, so more entity types can be added
  without a migration.
- An **approval request** names one or more approvers; each gets one `approval` row. A
  requirement request is bound to a specific revision. At most one request per entity is
  pending at a time: another is a 422 `pending_exists` (DL-225), checked with the requirement
  locked, so two at once can't both pass (DL-229). A `rejected` requirement takes no new
  approval: a request or an approval by hand is a 422 `rejected`, checked with it locked; its
  read still offers both, since a status can change back (not ruled out for good, DL-232), and
  the Approval section shows them blocked with the reason (UI-TOK-10); a request already pending
  is still cancelled or decided (S4-C16, R16.7). Only a pending request can be cancelled or
  decided (otherwise a 422 `not_pending`; a request's read offers Cancel only while it's
  pending, and Decide only while the caller's own row is, DL-231, DL-233), and a deleted requirement's requests are a 404, as its history is (DL-228,
  DL-230).
- **Policy (v1): every named approver must approve.** Any rejection rejects the whole request;
  a further round is a new request. Rows marked `replaced` (below) don't count: a request is
  approved when every other row is approved. Other policies (any-one, quorum) are v2+.
- **Who does what:** project admins (including inherited, §5) create and cancel requests; each
  named approver decides only their own row, a personal action that no admin level grants (§5,
  "The choke point").
- **Who can be an approver.** Named approvers may hold any project role, viewers included, so
  stakeholders and (in v2) steering committees can sign off without edit rights. They must have
  access to the project when the request is created: a `project_membership` of any role, or
  inherited project admin (on an export-controlled project, only an explicit membership,
  §3.1). Naming anyone else is rejected the same way the project-member picker rejects a user
  outside its scope (404, §4); a deactivated user is a 422 `account_inactive`. A request names
  1 to 50 distinct approvers (a repeat is a 422 `duplicate`; DL-226). Each approver's name and
  email show to everyone who can see the requirement, an inherited admin's included: being named
  on the sign-off makes them one of its people (DL-401).
- **Replacing an approver who loses access.** When an approver loses the access needed to
  decide (content access to the project: any `project_membership` or inherited project admin;
  on an export-controlled project, an explicit membership, §3.1), each of their pending
  `approval` rows on its requests is replaced, in the same transaction as the change that took
  the access away. The rule is the loss of access, whatever the path; the paths today:
  - **Causes:** their project membership is removed (directly, or with an org or workspace
    removal, §4); the org or workspace membership or role that gave them inherited admin is
    removed or changed; their system-admin flag is revoked (`revoke-system-admin`); the project
    is marked export-controlled while they have no explicit membership, or their explicit
    membership on an export-controlled project is removed; they are deactivated.
  - **By whom:** the request's requester (`requested_by`), if they still hold project admin
    (explicit or inherited; on an export-controlled project, explicit only, §3.1). A project
    admin can then decide how to handle the request: approve, reject, or cancel and re-request.
  - **How:** the departed approver's row keeps its history, with `decision` set to `replaced`,
    and a new pending row is added for the requester. If the requester is already a named
    approver on that request, no new row is added. Rows already decided (approved or rejected)
    are never replaced.
  - **If the requester no longer holds project admin either,** the row stays pending and the
    request is flagged in the UI ("an approver no longer has access") for any project admin to
    cancel or re-request; the request's read carries `flagged`, computed when read (DL-279).
    Nothing else is reassigned automatically.
  - **Logged** on the request: `field_changed = approver_id`, old and new values the two user
    IDs (§10). `changed_by` is the user whose action took the access away; it is null only
    when an app CLI command caused it (as for `audit_event.actor_id`, §10.1).
  - **It can complete the request.** If every row that still counts is approved afterwards (the
    requester was already named and had approved), the request completes as a system effect
    in the same transaction: `approved_by` is the counted approver with the latest
    `decided_at`, the completion time is now, the request's `status` change is logged with the
    replacement's `changed_by`, and the entity's `on_approved` handler runs.
  - **Never in an archived project:** archiving cancels its pending requests (below), so the
    paths that can still take access away there (removal "with their projects", role changes,
    `revoke-system-admin`, deactivation) find no pending row to replace (DL-194).
  - It's a system effect, not an action anyone takes on the approver's behalf, so it doesn't
    conflict with `approval.decide` being a personal action.
  - **Approvals only.** Tasks keep their rule: a deactivated user's tasks stay assigned and are
    highlighted for manual reassignment (§4).
- **Approving a requirement by hand.** A project admin can move a requirement to `approved`
  without a request (§5, "Requirement approval by hand"), e.g. to record a sign-off made
  outside the app. A pending approval request on the requirement is then moot, so it is
  cancelled, logged on the request (`status`, §10).
- **Archiving a project cancels all its pending approval requests** (DL-194), each logged on the
  request (`status`, §10), in the archive's transaction. Unarchiving doesn't reopen them; a
  project admin re-requests.
- **v2:** the RAID module adds change requests and decisions as approvable entities, so the
  steering committee (project viewers named as approvers) can sign them off.
- **Completing a requirement request** sets `approved_revision_id` to the request's revision,
  `approved_at` to the completion time, and `approved_by` to the approver whose decision
  completed it, or, when a replacement completed it, the counted approver with the latest
  `decided_at` (the full list lives in the `approval` rows). A `draft` requirement moves to
  `approved`.
- **Completing a gate request** moves the milestone to `approved`. Only gates use `approved`;
  a project admin can also set it or move it out of `approved` by hand (§5; logged like any
  status change), so a gate signed off outside the app can still be recorded; by hand only through its
  approve endpoint, as a requirement (DL-490). Approving by hand, cancelling, or releasing a gate
  cancels its pending request, logged; a cancelled or released gate takes no new one, and `kind` can't
  change while it's approved or has any request (DL-490). **Completing a test-run
  request** moves the run to `completed` (if it isn't already).
- **A rejected request changes nothing** on the entity, for every entity type, except a
  re-open round (below); the request's status and the `approval` rows record the rejection, and
  a new round is a new request.
- **Decisions are final** (no "unapprove", DL-195). A project admin **re-opens** an approved
  item by starting a new request on it: a requirement whose status is `approved` and that isn't
  "Approved · modified" (the request is bound to its approved revision), or a gate whose
  milestone is `approved`. The item's status doesn't change while the request is pending. If
  it's approved, the approval is updated as usual; if it's rejected, the item moves off
  approved, logged like any status change (§10): a requirement back to `draft`, a gate's
  milestone back to `in_progress`. Re-approving an "Approved · modified" requirement isn't a
  re-open: its rejection changes nothing. A `released` milestone can't be re-opened. What a
  rejected re-open round does to a completed test run's exit sign-off is decided before Slice 6.
- **Deciding, in the UI** (DL-196): the approver's review shows, besides the bound revision (or
  the gate's milestone, or the run's results) and the other approvers' decisions and comments,
  the item's associated tasks and subtasks with their statuses (from Slice 3) and its comments
  (from Slice 7). Rejecting prompts for a comment; it isn't required, but submitting without one
  asks the approver to confirm. There's no project-level approvals page in v1: the project
  home's pending-approvals number and each list's filter bar cover it. Delegating one's
  approvals is v2 (§16).
- **Cancelling a test run** (status `cancelled`) cancels any pending exit sign-off request on
  it, logged on the request (§10). Cancelled runs are left out of metrics and default lists.
- **Stale requests:** because a request is bound to its revision, approving it after a newer
  revision was saved still records exactly what was approved; the requirement then shows
  "Approved · modified" (§6.1). The UI warns approvers when a newer revision exists.
- Approval requests are never deleted; they are cancelled.

### Task (the "story")
- Always belongs to a project (`project_id` NOT NULL). `requirement_id` is **optional** — bugs,
  chores, and spikes often have no parent requirement. Tasks without a requirement are flagged
  in the UI, not blocked.
- `type`: feature / bug / chore / spike / config / data / training. (Displayed per project type,
  e.g. `bug` → "Defect" on ERP projects.) Software projects offer feature, bug, chore, and spike;
  ERP and general projects offer all seven (DL-352: a rule in `rules/`, the project's allowed
  types exposed by the API, the labels a frontend constant). An
  existing task's type is always shown, even after its project's type changes.
- `severity` (s1 / s2 / s3 / s4, nullable): defect severity, shown for bugs. Separate from
  priority — severity is the impact, priority is the order work is done in.
- Title, markdown description, **manually set** `status` (not derived from subtasks; a
  "3 of 5 subtasks done" indicator may be shown alongside later).
- `priority` (critical/high/medium/low), nullable `start_date` and `due_date`, `rank`.
- People (all single FKs to `user`): `assignee_id` (nullable), `reporter_id` (NOT NULL, set to
  creator), `reviewer_id` (nullable, single reviewer).
- Placement, each optional and independent: `phase_id`, `sprint_id` (one sprint at a time),
  `milestone_id` (independent of requirement), `workstream_id`.
- `time_estimate` / `time_taken`: numeric and unit-agnostic (points or hours by project
  convention).
- Its phase, sprint, milestone, workstream, and requirement must belong to the same project
  (service-layer check).
- **Branch name:** the API gives each task a branch name (`branch_name`; its **Copy branch
  name** button was removed in S4-C16, and Slice 9 brings it back with the repository link,
  DL-469): the lowercase task ID plus a
  slug of the title (e.g. `wtl-ta-45-sign-in-throttling`), which branch auto-detection (§12)
  matches. The slug is the title lowercased, accents removed (é → e), and every run of other
  characters one hyphen, cut to 50 characters with no hyphen at either end; a title with
  nothing left (all emoji, say, or another script) gives the ID alone, `wtl-ta-45` (DL-408).

### Subtask
- Separate table (not self-referencing) — no multi-level nesting to guard against.
- Title, plain-text description, `is_done`, `rank`, and a number within its task, displayed as
  `{KEY}-TA-{n}.{m}` (e.g. `PMT-TA-45.2`). A subtask cannot move to another task.
- No `assignee_id`, phase, or workstream — always resolved through the parent task.
- Hard-deleted (it's a checklist item inside its task).

### Phase
- A span of the project's timeline — e.g. Discover, Design, Build, Test, Deploy, Hypercare on
  an ERP project. Project-scoped, ordered by `rank`, with `start_date`/`end_date` and
  `baseline_start`/`baseline_end`.
- **Phases may overlap** (Build and Test usually do), so several can be `active` at once; unlike
  sprints, there is no one-active rule.
- **Task → Phase:** `task.phase_id` (nullable). A task belongs to at most one phase,
  independently of its sprint and milestone — one task can be in the Build phase, Sprint 4, and
  the Release 1 milestone at once.
- **Milestone → Phase:** `milestone.phase_id` (nullable). A gate usually closes its phase
  ("Design sign-off" belongs to Design); a release milestone that spans phases leaves it null.
- **TestRun → Phase:** `test_run.phase_id` (nullable) places a run such as "UAT cycle 2" in the
  Test phase.
- A mismatch between a task's phase and its milestone's phase is flagged in the UI, not blocked.
- Schedule slippage = current dates vs. baseline dates. Re-baselining is logged (§10).
- Part of the core: available on every project type (a software project can use one phase or
  none).

### Workstream
- A functional area of the project with its own lead — the ownership dimension. ERP examples:
  Finance (GL, AP, AR, fixed assets), Procure-to-Pay, Order-to-Cash, Inventory & Warehouse,
  Manufacturing, Data Migration, Integrations, Reporting, Training & Change Management. On
  software projects the same table serves as components (API, frontend, infrastructure).
- Workstreams cut across phases: each goes through design, build, and test. Phase × workstream
  is the grid status reporting rolls up on.
- **Not the same as the requirement tree:** the tree is the business process (what the business
  does); the workstream is who owns it. They usually line up but don't have to — e.g.
  vendor-master conversion sits under Procure-to-Pay in the tree but belongs to the Data
  Migration workstream.
- Requirements, tasks, and test cases carry a nullable `workstream_id` (one per item); ERP
  module entities will too. Items without one appear as "Unassigned" in rollups.
- `lead_id` (nullable user), `rank` for display order, and `archived_at` instead of deletion.
- **The lead follows the project lead's rule** (DL-409): newly named, an active project member;
  removing that member from the project clears every workstream they lead on it.
- **Archived workstreams** are hidden from pickers and can't be newly given to an item (a 422
  `archived`); an item keeps one it already has (DL-409).

### Sprint
- Part of the `sprints` module (on by default for software projects).
- Belongs to one project (multi-project sprints are a contained v2 migration).
- `goal` text field. **At most one `active` sprint per project** (partial unique index — a data
  integrity rule, not a workflow rule).
- **Completing a sprint with unfinished tasks** (any status but `done` or `cancelled`) asks
  where they go: the next planned sprint (the `planned` sprint with the earliest
  `start_date`, then the lowest `id`), or the backlog (`sprint_id` cleared). It is one
  request; each task's `sprint_id` change is logged as usual (§10).
- **The Sprints page** (Slice 5, DL-199) lists planned, active, and completed sprints; a
  completed sprint's summary (what finished, what rolled over) is reconstructed from
  `activity_log` until sprint snapshots exist: a rollover is a task moved out at the sprint's
  `completed_at`. A completed sprint takes no new task, but its tasks may still change or move out, so
  the summary shows them as they are now and says so (DL-487). A `planned` sprint can be hard deleted, its
  tasks returning to the backlog; active and completed sprints can't be deleted (§9).

### Milestone
- Flat, separate from the requirement tree; a point in time for cross-cutting groupings.
- `kind`: **milestone** (a general checkpoint), **gate** (a formal checkpoint, usually closing a
  phase and needing sign-off via §6.2), or **release** (a delivery grouping).
- `target_date` and `baseline_date`; slippage is target vs. baseline. Re-baselining is logged.
- Optional `phase_id` (see Phase above).
- Task links to a milestone independently of its requirement. Test runs can reference a
  milestone (§8); test cases do not.
- **Releases** have no page of their own in v1: lists and the board filter by milestone, and
  each milestone shows a progress bar (DL-199).
- **The Timeline page** is a dated table of phases and milestones, baseline vs. current dates
  and slippage: a basic version holding phases in Slice 3, milestones and slippage in Slice 5.
  From S5-C14 a read-only picture stands above the tables: phases as bars and milestones as
  markers on one date axis (DL-484). The Gantt chart is v2 (DL-199).

### Manual ordering (rank)
- One rank per task (not per view). The backlog shows tasks in rank order; a board column shows
  its status's tasks in the same relative order. Dragging within a column updates rank;
  dragging to another column changes status and places the card among that column's cards.
- **The backlog and board before sprints** (DL-346): the backlog lists every task not `done` or
  `cancelled` (a **Show done and cancelled** toggle in the filter bar shows the rest, DL-425);
  the board has five columns, To do, In progress, Blocked, In review, and Done, with Cancelled
  left off (filterable in the backlog). Slice 5 narrows the backlog to tasks without a sprint
  (Sprint planning, below); the board still shows every task, with Sprint as a
  filter, until a later slice opens it on the active sprint (DL-487).
- Rank is the default **manual** sort. Users can switch a view to sort by priority, due date,
  etc. (display-only); drag-to-reorder is available only in manual sort.
- New items go to the bottom by default. Requirement and subtask ranks are meaningful among
  siblings only.
- **Mechanics:**
  - **The server computes rank.** The client sends the neighbors ("after X, before Y" as IDs);
    the server derives the new fractional-index value. Clients never write rank strings.
  - **Rank strings** (`rules/rank.py`) use only digits and lowercase letters, the characters
    the database's `en_US.utf8` collation sorts in the same order as Python's string
    comparison (it doesn't for mixed case: `'aB' < 'ab'` is false in the database). A rank sorts
    strictly between its neighbors; with no neighbor on one side it sorts before or after the
    other, and with neither it's the first rank. Ranks stay short however many items are added
    at the top or bottom: 10,000 in a row stay under 10 characters. Neighbors that aren't in
    strictly increasing order, equal ones included, raise `ValueError`: no rank sorts between
    two equal ones. A drop between two equal neighbors (a tie, below) rewrites that gap's
    siblings as the length cap does (DL-213); any other out-of-order pair is a programming
    error. An
    integration test pins the collation: generated ranks sorted by the database's `ORDER BY`
    come back in Python's order (DL-205; S2-C7).
  - **Rank length is capped at 255 characters** (DL-204). Drops into one gap lengthen a rank
    (about one character every six drops), so a drop whose new rank would exceed the cap
    rewrites the ranks of that gap's siblings in one transaction, the drop's, instead of
    failing; the order is unchanged.
  - **Rank writes bypass optimistic locking.** Rank is updated with a direct `UPDATE` that does
    not bump `version`, so reordering never causes a 409 for someone editing the item's content
    (same approach as the subtask counter, §3). A rank write also leaves `updated_at` alone: a
    display-order change isn't an edit (the subtask counter does move it).
  - **Ties:** every ordered query sorts by `(rank, id)`, so two items that receive the same rank
    still order deterministically. No periodic rebalancing in v1: the only rewrites are a drop
    past the length cap and a drop between tied neighbors (above, DL-213), and the same for a
    delete's promoted children and a restore at the top level (§9, DL-218). A task's rewrite
    covers the project's whole task order, in one statement (DL-345; the tree's rewrite becomes
    one statement too, TD-73).
  - **Requirement moves run one at a time per project** (DL-214; every requirement parent
    change, a delete's promote and a restore at the top level included, DL-215): a move takes
    the project's tree lock
    first (`FOR NO KEY UPDATE` on the project row, which doesn't block creates), so two moves
    at once can't make a parent cycle that neither saw. A reorder leaves `updated_at` alone; a
    parent change is logged and moves it. Neither bumps `version`. **Task moves** take the same
    lock, one at a time per project (DL-345).
  - **A requirement move names where the tree showed it** (DL-453): `seen`, its parent and the
    sibling just before it (null when first). Under the tree lock, a requirement no longer
    there is a 409 (`stale_version`), nothing moves, and the tree reloads, so a move made on an
    old tree never undoes someone else's. A request without `seen` isn't checked.
  - **A task move names where the list showed it** (DL-456): `seen`, the tasks just before and
    just after it in the backlog or its board column (null at an end) and that column's status.
    A list is a filtered view of the project's one order (DL-345), so only the neighbors it
    showed are checked: under the lock, a changed status, or a named neighbor no longer live or
    now on the other side of the task, is a 409 (`stale_version`); nothing moves, and the list
    reloads, saying it changed. A request without `seen` isn't checked.
  - **Cross-column drop** on a board changes status and rank in one request. The status change
    goes through the transition rules in `authorize()` (§5); if denied, the card snaps back with
    a short message and nothing is saved.
- **Requirement tree:** no drag (PrimeVue TreeTable, DL-174): its menu (`MoveToMenu`) reorders
  among siblings with the non-drag set below (DL-243). Changing a requirement's parent uses a
  "Move to…" action, which runs the same-project and cycle checks and shows the result clearly.
  Parent changes are logged (§10). **Filtering the tree** (from Slice 3, DL-351): the tree takes
  declared filters and returns the matches with their ancestors, marked as context; the page shows
  the matches only, as a flat list in the tree's order, each with its parent path set apart from
  its own ID and title, and while it's filtered the move menu is off, with a polite note saying
  so (DL-442); clearing the filters with a match selected reveals it in the whole tree, selected
  and focused, ready to move (DL-443).
- **Sprint planning** (`sprints` module): the backlog shows sprint sections; dragging a task into
  a section sets its `sprint_id` and rank in one request.
- **Non-drag alternatives:** every draggable list offers "Move to top" / "Move to bottom",
  "Move up" / "Move down", and "Move after…" (place the item after one the user picks) menu
  actions, so every drag has a single-pointer alternative (WCAG 2.5.7, §1) and keyboard users
  and long lists are served. On the board, the open task's status (its **Change status** button, DL-489) is the
  alternative to a cross-column drop, and the backlog's Move menu to a drop within a column, the
  two sharing one order (DL-345; S4-C18).

## 7. Status Model

v1 uses **fixed status values per entity** (stored as varchar + CHECK).

| Entity | Values |
|---|---|
| Project | `planning` / `active` / `on_hold` / `completed` / `cancelled` (informational: gates nothing; separate from archiving, §1.1) |
| Requirement | `draft` / `approved` / `in_progress` / `done` / `rejected` / `deferred` (any to any, except `approved`: set by completing an approval request, or by hand by a project admin only, §5, §6.2; DL-148) |
| Task | `todo` / `in_progress` / `blocked` / `in_review` / `done` / `cancelled` |
| Test run | `planned` / `in_progress` / `completed` / `cancelled` |
| Test result | `not_run` / `passed` / `failed` / `blocked` / `skipped` |
| Sprint | `planned` / `active` / `completed` |
| Phase | `planned` / `active` / `completed` |
| Milestone | `planned` / `in_progress` / `approved` / `released` / `cancelled` (`approved`: gates only, set by the gate's approval request or by a project admin, §6.2) |
| Approval request | `pending` / `approved` / `rejected` / `cancelled` |
| Approval (per approver) | `pending` / `approved` / `rejected` / `replaced` (`replaced`: the approver lost project access, §6.2) |

- `blocked` is a real task status, not a flag. "All active work" = `status IN ('in_progress',
  'blocked')`.
- `cancelled` keeps abandoned work out of completion metrics.
- **Priority** (requirement and task): `critical` / `high` / `medium` / `low`.
- **Severity** (task, for defects): `s1` / `s2` / `s3` / `s4`, most to least severe.

> **Flagged for v2+:** configurable per-project workflows (custom statuses and ordering) with a
> generic `category` (todo / in_progress / done) so cross-project logic still works.

## 8. Testing Model

The original single `testcase.status` could not answer "what passed in v1.0?", "when did this
start failing?", or "against which commit?". Definition and execution are now separate:

- **`testcase`** — the definition: title, description (steps folded in), `test_type`,
  `expected_result`, `automation_ref` (e.g. `tests/api/test_auth.py::test_login`, for future CI
  ingestion), optional `workstream_id`, and `reporter_id` (set to the creator; drives delete
  permission, §5). **No status column.**
  `test_type`: unit / integration / e2e / manual / sit / uat / parallel / regression. ERP
  projects mostly use `sit`, `uat`, and `parallel` (running the old and new systems side by side
  and comparing results).
- **`test_run`** — one test cycle ("v1.0 regression", "UAT cycle 2"), optionally tied to a
  phase, milestone, and/or sprint, with optional `environment` and `commit_sha`. Exit sign-off
  for a run uses an approval request (§6.2).
- **`test_result`** — one test case's outcome in one run (`UNIQUE(run, testcase)`): status,
  `actual_result`, notes, executor, time, and an optional `bug_task_id` linking a failure to the
  bug task it produced. A case planned into a run can be assigned to someone ahead of execution
  (`assignee_id`, optional); the assignee sees it in My work (§11) while the run is open.

**Re-running failed cases** creates a new test run containing the failed cases (status
`failed`; the dialog can also include `blocked` ones) of an existing run, as `not_run` rows,
and records the run it came from (`test_run.source_run_id`). A retest never overwrites the
earlier result: each run keeps its own.

**Correcting a result** while its run is open (`planned` or `in_progress`) is allowed. Every
change to a result's `status` or `actual_result` is logged (§10), so the earlier outcome is
kept. What a completed or cancelled run allows is a Slice 6 lifecycle detail (§15).

**Every result belongs to a run**, but manual recording stays quick: the "record result" action
on a test case finds or creates an **ad-hoc run** (`is_adhoc = true`) for that project and day
("Ad-hoc — 2026-09-23"). Planned runs remain deliberate and separate. When CI integration
arrives, each workflow run becomes its own run with `commit_sha` set — no schema change.

**Current test status** = the most recent result by `executed_at`, **ignoring `not_run`** (so
adding a case to a new planned run doesn't make it look untested). Computed, not cached; cache
later only if list views get slow.

**Requirement ↔ TestCase is many-to-many** (`requirement_testcase`) — one test often verifies
several requirements. A test case may exist with no linked requirement (e.g. a regression test
written after a bug); it is flagged in the UI, not blocked.

## 9. Deletion Behavior

| Entity | Behavior |
|---|---|
| Project | `archived_at`: read-only, hidden from default lists, still browsable |
| Requirement, Task, TestCase, Comment | `deleted_at`: hidden everywhere, restorable |
| Workstream | `archived_at`: hidden from pickers, still shown on existing items and in reports |
| Phase, Milestone | hard delete, only while nothing references them (references must be cleared or moved first; an approval request on a gate counts and can't be cleared) |
| Approval request | never deleted; cancelled instead |
| Test run, recorded test result | not deleted in v1: a run is completed or cancelled, never removed; a result with an outcome is permanent. A result still `not_run` (a case only planned into a run) can be removed from the run |
| Subtask | hard delete |
| Sprint | hard delete while `planned`, its tasks returning to the backlog; active and completed sprints can't be deleted (DL-199) |

**Deleting a task:** its subtasks, comments, tags, attachments, and GitHub links are left in
place and hidden with it — restoring the task restores everything. Dependencies involving it are
ignored while it's deleted. Webhook updates to its GitHub links continue, so a restore shows
accurate PR status.

**Deleting a test case:** its requirement links and recorded results remain for history; its
`not_run` rows are removed from open runs.

**Deleting a requirement** (Delete… in its header's ⋯ More actions, on the page and in the side panel,
DL-287) opens a dialog listing what's affected, with a choice per category:
- **Linked tasks and test cases:** *detach* them (they remain, now without a requirement, and
  are flagged in the UI) **or** soft-delete them too.
- **Child requirements:** *promote* them to the deleted requirement's parent (or top level)
  **or** soft-delete them too: the whole subtree, grandchildren included, with the one
  `deleted_at` that restoring brings back together (DL-221). Offered only when the requirement
  has children (the requirement read's `has_children`, DL-288).

The dialog always says a pending approval request on the requirement is cancelled, adding "and
on its children" once their deletion is chosen (DL-289). After a delete, the requirements tree
opens (the side panel closed), focus on its `h1`, with a status naming the item and linking to
Trash (DL-287).

Every unlink is recorded in `activity_log` (`action = unlinked`), on both sides: on the task or
test case and on the requirement, each naming the other (DL-413). Restoring a requirement does
not re-link anything automatically, nor does it restore the tasks or test cases deleted with it;
the log shows what was attached, and re-linking is manual. A deleted task keeps its link: one
already in the trash isn't detached, and a restored task keeps its requirement whether or not
that requirement is in the trash (DL-413).

**Permissions in the delete dialog:** "soft-delete them too" applies only to items the user
could delete directly (§5). For linked items they can't delete, or children whose subtree holds a
requirement they can't delete, only *detach* or *promote* is offered, with a note explaining why;
the server says which (the requirement read's `can_delete_children`, DL-222, and
`can_delete_tasks`, over the tasks linked to the requirement and every live descendant, DL-413),
so the dialog never works the rule out itself. It asks about linked tasks only when the delete
would touch some, naming how many: the read's `linked_task_count` (its own) or
`subtree_linked_task_count` (with its live descendants', once its children are deleted too;
cancelled ones counted, unlike the tree's coverage; DL-440). The dialog never lets someone delete
indirectly what they couldn't delete directly: a delete of the subtree with any descendant the
user couldn't delete directly is a 403, and nothing is deleted (DL-221). Every requirement in a
deleted subtree is treated as deleted: each one's pending approval request is cancelled and
logged, and the linked-items choice covers the whole subtree's links (DL-224).

**Restore** follows delete: whoever may delete an item may restore it. A restore that would
bring back a descendant deleted with it that the user couldn't restore directly is a 403, and
nothing is restored (DL-221). The trash view shows each user what they can restore, each item by
its own rule (so an item whose restore would be refused for a descendant is still listed), with
Restore in its `allowed_actions` only when the whole restore would pass (DL-222); project admins
see everything in the project. An archived project's trash lists the same items, with no Restore
(DL-220).

**Trash** (DL-146): a project Trash page, for those who read the project's content
(`requirement.view`, DL-291), lists deleted items by type (requirements from Slice 2; tasks and
test cases join in Slices 3 and 6): the item, who deleted it, when, and Restore where
`allowed_actions` allows it. It's a tab of Project settings (DL-470), not its own entry in the
project's navigation (DL-350). The Requirements page has a **Trash** link in its header (from
S3-C0l; Test cases' in Slice 6), shown under the same check, opening this page filtered to that
page's type (`?type=requirement`), the filter removable; the Tasks page's went in S4-C18 (R18.7),
and a task deleted there says where it went with an **Open Trash** link filtered to tasks; the route `…/:key/trash` stays, and its
breadcrumb leads back through Settings. Nothing is purged automatically in v1. After a restore the list
reloads, so the descendants restored with it leave too, with a status linking to the restored
item and focus on the row now in its place (DL-290). **Restoring a tree:**
restoring a requirement also restores the descendants deleted in the same action, identified by
the same `deleted_at` (one transaction's `now()`); children deleted separately stay in the trash.
A requirement whose parent is still deleted is restored at the top level, with the parent change
logged (§10). A restored item whose stored restriction level is below its project's (the project
was raised while it was in the trash, which the raise skips) is raised to the project's level,
logged (DL-209). Promoting children on delete and restoring at the top level change a parent as
a move does (§6, DL-215): the project's tree lock first, no `version` bump, `updated_at` moved,
the parent change logged. Promoted children take the deleted requirement's place among its
siblings, in their own order; a requirement restored at the top level goes to the bottom of the
top level (DL-217); when their ranks don't fit (a tie, or past the length cap), the new
parent's children are rewritten in order, as for a drop (§6, DL-218).

**Pending approvals:** deleting a requirement cancels any pending approval request on it (and on
each requirement deleted with it, DL-224),
logged on the request (§10). Restoring the item does not reopen the request. A gate
with any approval request (pending or past) can't be deleted: its sign-off history must keep
pointing at a real milestone. Cancel the gate instead (status `cancelled`).

**Comments** are soft-deleted and shown as "comment deleted" so threads stay readable.

**A link to a deleted item** (from a comment, history, or a bookmark) is the standard 404 for
everyone, as for an item that doesn't exist (§5); Trash is the way back (DL-200). **A deleted
requirement's history** (§6.1) is a 404 too: there is no history from Trash in v1, which shows
what was deleted, by whom, and when, and restoring the item brings its history back (DL-206).

## 10. Audit — ActivityLog

- One generic table records **created / updated / deleted / restored / linked / unlinked**
  events for requirements, tasks, test cases, **phases, milestones, approval requests, test
  results, and the project itself** (status and lead only).
  Sprint changes are not logged. Phase and milestone date and status changes are, so baselines and re-baselining are
  auditable.
- `field_changed` is required for `updated` events. Logged fields:
  - **Requirement / task / test case:** `status`, `assignee_id`, `reporter_id`, `reviewer_id`,
    `sprint_id`, `milestone_id`, `phase_id`, `workstream_id`, `priority`, `severity`,
    `start_date`, `due_date`, `requirement_id`, `parent_requirement_id`, `time_estimate`,
    `approved_revision_id`, `restriction_level`, `restriction_categories` (§3.1).
  - **Approval request:** `created` when it is made, `status` for every change (`pending`
    → `approved` / `rejected` / `cancelled`, whether cancelled by a project admin, by deleting a
    requirement, by a project admin approving the requirement by hand, or by cancelling a test
    run; approved also when a replacement completes it), and `approver_id` when an approver
    who lost the access needed to decide is replaced (old and new values: the two user IDs, §6.2). For
    changes caused by an app CLI command (e.g. `revoke-system-admin`), `changed_by` is null,
    and every screen that shows the entry names its actor "System" (DL-274, DL-275).
    Individual decisions stay in the `approval` rows.
  - **Phase / milestone:** `status`, `start_date`, `end_date`, `baseline_start`,
    `baseline_end`, `target_date`, `baseline_date`.
  - **Project** (from Slice 2; owner decision, Oct 7, 2026): `status` and `lead_id`, so they
    appear in the project activity feed. Other project changes are admin audit events only
    (§10.1).
  - **Test result** (Slice 6): `status` and `actual_result`, so a corrected result keeps its
    earlier outcome (§8).
  - `rank` is deliberately excluded — drag-and-drop would flood the log.
- `old_value` / `new_value` are text (the table is generic across types). For link events they
  hold the other entity's ID.
- `project_id` on every row makes the project activity feed a single indexed query. The feed's
  API and page arrive in Slice 3, with the filter bar; Slice 2 logs to the table and shows each
  requirement's own entries on its History tab (§6.1; DL-147), with its approval requests'
  entries from S3-C0q (DL-388). Each entry names its item, resolved at read time: a
  requirement or task by its display ID, an approval request by its requirement's, a phase or
  the project by its name (DL-416).
- **Implementation rules:**
  - Only the shared helper `log_change(...)` writes to `activity_log` — never an endpoint
    directly. Endpoints pass enum members; the helper serializes them.
  - `log_change()` does **not** commit; it adds the row to the request's session, so the change
    and its log entry commit (or roll back) together.
  - Append-only, in the database (DL-193): a trigger rejects every `UPDATE` and `DELETE` on
    `activity_log`, as on `audit_event` (§10.1), since the log is the record behind sign-offs.
- Content history for requirements lives in `requirement_revision`, not the log (§6.1).
  Approval decisions live in the `approval` rows (§6.2); their effect on a requirement is logged
  through `approved_revision_id`.
- Logging `time_estimate` changes, plus a future nightly snapshot job, is what makes a real
  burndown chart possible later.

### 10.1 Admin audit events

`activity_log` is work history for project members. Administrative and security events are a
different kind of record, with different readers, scope, and shape, so they live in their own
table, `audit_event` (schema-doc, "Audit").

- **What's recorded:** account actions (created, deactivated, reactivated, password reset, password
  changed, signed out everywhere, signed out of their other sessions, profile edits), system-admin
  grants and revocations, workspace creation (by the seed command) and changes (name, slug),
  workspace/org/project membership changes (added, role changed, removed), org creation and changes, and project creation, changes (name,
  description, type, status, lead, modules), archiving, unarchiving, and restriction changes
  (§3.1). A project member added to an export-controlled project, a project marked
  export-controlled, and a project created export-controlled (in `project_created`, with its initial
  level and categories) record the admin's export-control confirmation in the event's details.
- **Scope:** every event has its workspace (none for instance-level events such as system-admin
  grants) and, where it applies, its org and project. A user-level event (e.g. a password
  reset or username change) has the workspace it happened in, and the org when the actor acted
  as that org's owner or admin, which is what lets that org's admins see it.
- **Readers:** system admins see everything; workspace owners/admins see their workspace's
  events; org owners/admins see their org's events; project admins (including inherited) see
  their project's events (owner decision, Oct 7, 2026). Other project members never see them.
- **Profile edits** (owner decision, Oct 7, 2026): a change to a user's name, username, or
  email, by the user or by an admin, is one `user_updated` event per request, carrying the old
  and new value of every field it changed: one per org when an admin acts through the owner/admin
  roles of several orgs, so each org's admins see it (DL-75).
- **Content:** the actor (none for app CLI commands, shown as "System", DL-275), the target user, the entity, and
  action-specific details (e.g. old and new role). Never passwords, hashes, or tokens.
- **Write path:** only `log_admin_event()`, in the same transaction as the change (the same
  rule as `log_change()`).
- **Append-only, in the database** (owner decision, Oct 7, 2026): no one can edit or delete an
  event. A trigger rejects every `UPDATE` and `DELETE` on `audit_event` (schema-doc), so the
  record holds against an ORM bug or an ordinary hand-written query. It doesn't hold against
  schema changes: a role that may alter the table can disable or drop the trigger first, and
  today the app connects as the table's owner (in Compose, a superuser). Running the app as a
  role without schema rights closes that gap before the first non-local deployment (§4).
- **Not yet:** a screen (before the first non-local deployment, §4), and sign-in successes and
  failures (recorded with sign-in throttling, `login_attempt`).

## 11. Collaboration Features

### Comments
- Flat list (threading is v2), on **tasks and requirements**. Markdown body.
- Viewers can comment. Authors edit their own comments (a personal action, §5) and delete
  them; project admins can delete any. An edited comment shows an "edited" marker
  (`comment.edited_at`, DL-197).
- Soft-deleted.

### Tags
- Org-scoped vocabulary (`UNIQUE(organization_id, name)`), applied to tasks, requirements, and
  test cases through a polymorphic `entity_tag` table. Tags are free-form labels; structured
  rollups use workstreams (§6).
- **Defaults:** Waterline ships a built-in default set per project type (e.g. software:
  tech-debt, security, ux, performance; erp: fit-gap, customization, data-quality, regulatory),
  copied into each org when it is created (orgs that exist before tags ship get them then). A
  seeded tag keeps its project type (`tag.project_type`), so a project's picker offers the
  general tags plus its own type's. A name in several types' default sets is seeded once, as a
  general tag.
- **Who:** project members and admins create new tags (always general) and apply them;
  renaming, deleting, or setting a tag's type, which affects every project in the org, is for
  org owners/admins (including inherited).
- The picker doesn't offer another type's tags, but the server doesn't reject them (workflow
  over enforcement). Changing a project's type changes what the picker offers; tags already
  applied stay.

### Task dependencies
- `blocks` (directional) or `related_to` (symmetric; stored in canonical order so A↔B is saved
  once). A task can't depend on itself.
- `blocks` doubles as the finish-to-start link for a timeline view (tasks now have
  `start_date`).
- Circular-dependency protection for `blocks` via a service-layer graph traversal at creation
  time (a DB constraint can't detect transitive cycles).

### Link attachments
- URL + label on tasks, requirements, and test cases. Real file uploads are v2+ (§16; needs a storage
  backend decision, e.g. MinIO → S3/R2).
- Not edited: a wrong link is removed and added again (DL-200).

### Lists: saved filters and CSV export
- **Saved filters** (DL-197): a user saves a filter-bar setup by name, per list, and reapplies,
  renames, or deletes it. Personal only in v1 (sharing is v2, §16). The filters also live in the
  URL, so a filtered list can be bookmarked or shared. Slice 3 (DL-239), last, as a nice-to-have
  (S3-C32), on project lists only. A saved filter belongs to one list in one project (`docs/reviews/s3/S3-plan.md`, Q8;
  the `saved_filter` table, schema-doc), so its project's values (a workstream, an assignee) keep
  matching; its query is checked against the list's declared filters when it's applied, not when
  it's saved. It holds what the filter bar shows (the search, each filter's values, the list's
  toggle), and applying it replaces the bar's setup. The bar's **Saved filters** menu applies and
  saves; Account settings renames and deletes (DL-450). A filter may be saved on an archived
  project: it's the user's own view, not a change to the project.
- **CSV export** (DL-197) of the current list, with its filters and columns as shown, for tasks,
  requirements, test cases, and test results: requirements and tasks in Slice 3, test cases and
  test results in Slice 6 (DL-239). Exporting a whole project stays v2 (§16).
  Its cells read as on screen: labels, names, and display IDs, with `columns=` choosing the
  columns; every cell is formula-escaped (DL-418).

### Polymorphic tables
`comment`, `entity_tag`, `link_attachment`, and `approval_request` reference their parent by
`(entity_type, entity_id)` with no FK. This keeps adding a new entity type migration-free. With
soft delete, parents are never physically removed, so orphaning isn't a practical risk; the
service layer verifies the parent exists when a row is created, and a composite index on
`(entity_type, entity_id)` keeps lookups fast.

### My work (home page)
Journey decisions, Oct 6–7, 2026. **My work is the home page after sign-in for every user**:
- the projects they can open;
- their outstanding work across projects: tasks assigned to them (any status but `done` or
  `cancelled`), tasks awaiting their review (`in_review` with them as reviewer), approvals
  pending their decision (and, below them, their past decisions, DL-286), and test cases assigned to them in open runs (`not_run` results in
  runs that are `planned` or `in_progress`, §8).

Each project shows its org, status, lead, and the user's access (their explicit project role,
or inherited admin; DL-153). It is scoped like every list endpoint (§5, "Reads are authorized
too"), leaves out the
content of export-controlled projects where the user has no explicit membership (§3.1), and
leaves out every item in archived projects (tasks, reviews, test cases; archiving cancels their
approval requests, §6.2; DL-200), which stay visible inside the project, and, until S3-C0f, the
archived projects themselves (DL-330). Until
notifications (v1.5), it's how people learn that something is waiting for them. **Favorite
projects** (DL-197): a star on a My work project row keeps it at the top, per user: a Favorite
projects section first, by name, archived ones left out, every favorite shown (no cap, DL-369; S2-C21c, DL-238, DL-302 to DL-305); favoriting items is v1.5 or later, and there's no "recently viewed".
From S3-C0f (DL-329, DL-330, DL-332 to DL-334, DL-349, DL-359), My work opens with Favorites,
then a section per organization you can open a project in (by name; its heading left out when
there's one), in compact rows: its first 5 open projects (Active, Planning, On hold, each by
name; DL-368), or "No open projects"; then, on one line, "Showing 5 of N projects" past 5 and
**All N projects**, N being what the org's own list shows (all but the archived; no link when
that's none); the heading's count is its open projects. From S4-C14 (DL-475) the
completed, cancelled and archived ones are only on the org's project list, which orders by
status, then name, and shows the archived ones, marked, with **Show archived**. Then the approvals waiting for you; the past-decisions section is removed
(DL-333). Summary tiles open the page (DL-349): Approvals waiting, Assigned to you, Waiting for
your review, and Overdue or due this week (the user's open assigned tasks due before today plus 7
days, with how many are overdue), each a link to its section in full words, its count after them ("Approvals
waiting, 2"), a zero shown as such. The two task sections follow Approvals: **Assigned to you** and
**Waiting for your review**, priority first, then the earliest due (DL-415), each row opening the
task, a task due before today marked **Overdue**; a review row also names the task's assignee, or
says Unassigned (DL-448). Approvals and the two task sections show their
first 10, and past that say how many and offer **Show all**, which shows the rest in place
(DL-447).
My work is the cross-project view in v1; a portfolio view comes when it outgrows the page
(§16). It lives at the root route (`/`), so it adds nothing to the reserved-slug
list (§3); a top-level route of its own would have to join it. Each section arrives with its
feature: projects in Slice 1, approvals in Slice 2, tasks in Slice 3, test cases in Slice 6.
Schema: the assignee and reviewer indexes on `task` and `test_result` (schema-doc).

**Backend: the `my_work` read area** (owner decision, Oct 7, 2026). Project lists are per
project, so My work needs cross-project queries either way; one read-only area (no tables,
like `search`) writes the cross-project scoping once instead of in every area. It reads
through the other areas' repositories and calls no service (build plan, "Feature map").
- `GET /api/me/work`: every section in one response, each with its first items and a total,
  read in one transaction, so the home page is one request with one consistent snapshot. Each
  section's query runs in a savepoint, so one that fails is returned as unavailable and the
  rest still show. Its `summary` holds the one count no section's total gives (DL-349): the
  user's open assigned tasks due before today plus 7 days, overdue included, and the overdue
  part, as of `?today=`, the browser's date (the server's UTC date without one; DL-415).
- `GET /api/me/work/{section}`: one section as an ordinary offset-paged list (build plan,
  "API conventions"), for "see all" (shown in place, DL-447): approvals, tasks, and reviews,
  since favorites are shown in full (DL-371) and each organization links to its own list. Tasks and reviews come priority
  first, then the earliest due, undated last (DL-415).

### Project home: Get started checklist
DL-201. A new project's home page shows three items, each linking to where it's done and ticked
automatically from the project's data: **Invite your team** (ticked once the project has a
member besides its first admin, DL-421), **Compile your plan** (once it has a phase or milestone with a
date; shown from S3-C27, when phases ship, a dated milestone counting too from Slice 5, DL-354), and **Start your project** (a
requirement, a test case, and a task, each part shown once its feature ships). The ticks are
loose: a step started counts. It's shown only to the project's admins, disappears when all three
are ticked, and a project admin can hide it sooner (`project.get_started_hidden`, schema-doc). It
ships in Slice 3 (DL-239).
GitHub is not part of it.

**The project home's numbers and status** (from Slice 3; `docs/reviews/s3/S3-plan.md`, Q11,
Q12f, DL-449, and from S5-C13 a third number, gates awaiting approval, DL-491): the home shows the project's current phase, the first active phase in the
Timeline's order (or that none is in progress), and two headline numbers, blocked tasks and
pending approvals (untested requirements join in Slice 6), each a link to its list filtered to
them (the backlog to Blocked, the requirement tree to Awaiting approval); whoever may update the
project changes its status from a status menu in the home's header as well as in Settings. A
hidden Get started checklist is shown again from Settings.

### Documentation
The user menu's **Documentation** item opens the guide inside the app (DL-197; S2-C21d,
DL-238; `docs` is a reserved slug, §3). The guide is one markdown page per topic under
`docs/user-guide/`, with front matter (`title`, `group`, `order`, `description`), in four groups
(DL-337), bundled into the web app at build time with its images, the same for every signed-in
user, with no endpoint (DL-308, DL-335). `/docs` is a landing page (DL-339) and `/docs/<page>`
an article, a section's anchor `/docs/<page>#<section>` (DL-338, DL-340); on a docs route the
sidebar shows the guide's groups and pages. It's written for readers, task by task, leaving out
what the screen already says (DL-342). What no test asserts (flows that cross screens, the
reasons behind a behaviour, what no screen states) is in `docs/behavior-reference.md`, which the
app never shows (DL-393): the reference changes with behavior; the
guide only when what a user does or sees changes (DL-335). Docs-only search is deferred to Slice 7's
site-wide search (TD-104). Its screenshots are generated by `wl docs-screenshots`, from the manual pass's demo data, in light and dark, each shown in its theme (DL-343, DL-361).

### Not in v1
- Watchers/subscribers and notifications → notifications planned for **v1.5** (§16).

## 12. GitHub Integration

**Framing:** GitHub integration is the `github` module (§1.1), on by default for software
projects and off for ERP projects. Integration is passive (read and mirror repo state); the tool
does not write code or push to repos.

1. **Connection** — a GitHub App. Installations are stored in `github_installation` (an org may
   have several, e.g. a personal account and a company org), connected by org owners/admins
   (including inherited). API tokens are fetched short-lived per request from the installation
   ID. GitHub's setup redirect after installing lands on a frontend route, which `POST`s the
   `installation_id` to the API (§4, CSRF). **Open, for the Slice 9 design pass:** how the
   API verifies that the posted `installation_id` belongs to the requesting user and org
   before storing it (anyone can put any ID in that URL); until then, never store an ID from
   the redirect unverified. A project needs no installation: it links to repos
   only through optional `project_repository` rows, which project admins manage.
2. **Repo ↔ Project mapping** — `project_repository`, linked to its installation. A repo may map
   to **multiple projects** (e.g. a monorepo); this is unambiguous because every ID carries its
   project key.
3. **Task ↔ GitHub linking** — `task_github_link` references a specific
   `project_repository` (so "PR #42" means *that* repo's #42). Link types: **pr / commit /
   branch**. `link_source` records whether a link was pasted manually or detected
   automatically. One PR may link to several tasks.
   - **Auto-detection (v1):** task IDs in **PR titles and branch names only**, case-insensitive
     (branches are usually lowercase, e.g. `pmt-ta-45-fix-login`), matched against the project
     keys mapped to that repo. **Tasks only** — requirement IDs are not linked in v1. A subtask
     ID (e.g. `pmt-ta-45.2-add-validation`) links its parent task, TA-45. A task's "copy branch
     name" (§6, Task) produces a name this matches.
   - **Commits** can be linked manually by pasting a URL; they are not auto-detected.
   - If an ID is later removed from a PR title, the existing link stays; removal is manual.
4. **Webhooks** — each delivery is recorded in `github_webhook_delivery`:
   - Reject any request whose `X-Hub-Signature-256` doesn't verify. The signature is the
     endpoint's authentication; it is exempt from the `Origin` check (§4), since GitHub sends
     no `Origin`.
   - `delivery_id` is unique, so GitHub redeliveries are processed once.
   - The endpoint stores the delivery, enqueues a job in the same transaction, and responds
     immediately; the worker does the matching and updates `github_status` (PRs only:
     open / draft / merged / closed). Failures are recorded on the delivery row.
   - `processed_at IS NULL` doubles as an outbox: a periodic sweeper re-enqueues unprocessed
     deliveries.
   - Deliveries for repos mapped only to projects with the module disabled are recorded but not
     matched.

**Deferred to v2 — automatic `Task.status` changes from GitHub events.** A webhook has no human
actor to run through `authorize()`. Linked GitHub accounts (§4) provide one path to
attribution; a scoped "system actor" is the alternative. Left as a v2 design question.

## 13. Background Jobs

- **Library:** procrastinate, with jobs stored in Postgres. Runs as the `worker` service.
- **v1 uses:** the nightly expired-session cleanup (Slice 8, the first real job, DL-393), webhook
  processing, the webhook sweeper. **Later:** notifications (v1.5), nightly
  sprint/burndown snapshots, CI result ingestion, ERP module jobs (e.g. cost imports), v2 AI
  jobs.
- **Why not FastAPI `BackgroundTasks`:** in-process, no retries, lost on restart.
- **Portability conventions** (keep a future switch to ARQ/Celery + Redis to a day or two):
  1. All enqueueing goes through one module (e.g. `app/jobs/enqueue.py`,
     `enqueue_webhook_processing(session, delivery_id)`); endpoints never call the queue library
     directly.
  2. Job arguments are IDs and plain values, never ORM objects. Every task also accepts
     `request_id`, which the enqueue module fills from the request that enqueued it (§3,
     "Logging").
  3. Jobs are idempotent (every queue retries).
  4. Work whose loss matters is also tracked in the app's own tables (outbox pattern), not only
     in the queue.
  5. Library-specific features used in business logic are wrapped in our own helpers.

### Operations screen (system admins)

Journey decisions, Oct 6–7, 2026. System admins see an indicator when background jobs or GitHub
webhook deliveries have failed, leading to a read-only list of the failures: failed jobs (from
the queue's own tables) and deliveries whose processing recorded an `error`
(`github_webhook_delivery`, §12). Retrying stays in the CLI (a `wl admin` command). Failed jobs
are read through a wrapped helper in `app/jobs/` over procrastinate's tables (convention 5),
with no ORM models for them (schema-doc, "Infrastructure tables"). If the screen gets a
top-level route of its own, the path joins the reserved-slug list (§3). Built with the webhooks
(Slice 9); the job queue's first real job is the nightly session cleanup (Slice 8, DL-393). Email notification of failures waits for email sending (§16).

### Transactional enqueue (S0-C3 spike result)

**Question:** can a job be enqueued inside the request's own `AsyncSession` transaction, so it
commits or rolls back with the data? **Answer: yes**, with one condition: the job must be
deferred on the request's database connection. procrastinate (3.10) accepts an external
connection: `task.configure(connection=<psycopg AsyncConnection>).defer_async(...)`. The
request's psycopg connection comes from the session
(`(await (await session.connection()).get_raw_connection()).driver_connection`). procrastinate's
default `defer_async()` does **not** share the transaction: it uses its own connection pool.

Evidence (`docs/spikes/S0-C3-transactional-enqueue.py`, run through the real `SessionDep`
dependency; procrastinate 3.10.0, SQLAlchemy 2.1.1, psycopg 3.3.6, Postgres 18.6):

| # | Scenario | Observed |
|---|---|---|
| A | Default `defer_async()` in a request that then fails | Data rolled back, **job kept** |
| B | Defer on the request's connection; request succeeds | Data and job both committed |
| C | Defer on the request's connection; request fails | Data and job both rolled back |
| D | Another connection looks for the job before the request commits | Not visible until commit |
| E | Worker wake-up (procrastinate's `NOTIFY`) | Sent only on commit, never for a rolled-back job |
| F | Worker runs the committed job | Succeeds and reads the row the request wrote. The orphan job from A also ran, against a row that never existed |
| G | Same `queueing_lock` deferred twice in one request | `AlreadyEnqueued`, after which the request's transaction is aborted (`InFailedSqlTransaction`); inside a savepoint (`begin_nested()`) the conflict raises there and the request's transaction stays usable |
| H | Test harness (outer transaction, `join_transaction_mode="create_savepoint"`) | Job visible inside the test; gone after its rollback |
| I | Defer **by task name** (`App.configure_task(name, connection=...)`) from an app where the task isn't registered | Committed with the data; a worker that registers the task runs it |
| J | Same, from a procrastinate app that was **never opened** | Works: deferring on the request's connection doesn't use procrastinate's pool |

**Consequences:**
1. **`app/jobs/enqueue.py` defers on the caller's session.** Every enqueue function takes the
   `AsyncSession` (e.g. `enqueue_webhook_processing(session, delivery_id)`) and defers on its
   connection, so the job commits or rolls back with the data (convention 1). Nothing calls
   procrastinate's pool-based `defer_async()` from request or service code: an orphan job would
   run against data that was never committed (scenario A/F).
2. **No race with the worker.** A job is invisible, and the worker isn't woken, until the
   request commits, so a job never runs before its data exists.
3. **Getting the driver connection is library-specific**, so it lives only in `enqueue.py`
   (convention 5).
4. **A failed enqueue fails the request.** The defer runs in the request's transaction, so an
   error there aborts it. Work that needs at most one pending job adds a `queueing_lock` inside
   a savepoint then (scenario G).
5. **Convention 4 (outbox) still applies.** Transactional enqueue makes the job itself
   reliable, but a later move to a Redis-backed queue couldn't be transactional, so work whose
   loss matters (webhook deliveries) keeps its own row (`github_webhook_delivery`) as the
   source of truth; the job carries only its ID.
6. **Tests:** the rolled-back per-test transaction covers enqueueing (assert the job row inside
   the test). A test in which a worker processes a job needs real commits, so it uses the
   `concurrency` fixture.
7. **`enqueue.py` defers by task name and never imports job modules.** Job functions call
   services, often in higher layers (webhook processing calls the `webhook` service, layer 6),
   so importing them into `enqueue.py`, which services at every layer use, would break the
   service layers contract. Only the worker imports the job modules. Scenario I shows deferring
   by name works on the request's connection. The API process doesn't need to open
   procrastinate's app or pool at all: every defer runs on the request's connection
   (scenario J). Only the worker opens it.
8. **Schema:** procrastinate ships `schema.sql` plus versioned migration files (38 at 3.10,
   in `procrastinate/sql/migrations/`; since 3.0 a change can come as a `_pre_` file, applied
   before deploying the new code, and a `_post_` file, applied after), and one pending file in
   `future_migrations/`. They are applied through Alembic; a procrastinate upgrade gets an
   Alembic migration applying its new files in their order; procrastinate's tables are
   excluded from autogenerate. *Decided in S0-C4:* a version's `_pre_` and `_post_` files go in
   the same migration, applied with the workers stopped (v1 accepts a brief job-processing
   pause during deploys, so there is no mixed-version window to split them across).

## 14. Search

- Postgres full-text search over title + description of requirements, tasks, and test cases:
  a generated `search_vector` (`tsvector`) column with a GIN index on each table.
- Typing an exact ID (`PMT-TA-45`, or `PMT-TA-45.2` for a subtask) jumps directly to that item.
- A **search bar in the header**, with a results page, limited to what the user can see (§5;
  DL-197).
- Saved filters are a list feature (§11).

## 15. Open Implementation Decisions

These were deliberately left for implementation time; none changes table shapes significantly.
All earlier core items (number allocation, rank UI, delete permissions, session handling) are
now settled in their sections; what remains is tied to the ERP modules and the test-run
lifecycle.

- **ERP permissions** (decided with the ERP modules):
  - a financial-visibility flag on a membership, checked in `authorize()`, for budget data;
  - a targeted rule letting business-user testers record results on runs assigned to them;
  - how outside consultants and integrator staff are onboarded.
- **Test-run lifecycle details** (decided when Slice 6 is designed): removing a planned case
  from a run, and what happens to a deleted test case's planned slots; who may cancel a run;
  what a cancelled run allows (reopening, results, requests); whether results in a cancelled
  run count toward a test case's current status; whether results in a completed run can still be
corrected. *Decided Oct 6–7, 2026:* a planned case can
  be assigned (`test_result.assignee_id`); re-running failed cases creates a new run, never
  overwriting a result, and records its source run; a result can be corrected while its run is
  open, with every change logged (§8).
- **ERP modules:** each needs its own design pass (§16).
- **Reporting:** which reports and dashboards define a usable ERP version, and which numbers get
  frozen in published snapshots.

## 16. Roadmap

### v1.5
- **In-app notifications** (`notification` table, bell icon, polling): assigned to you, review
  requested, approval requested, status changes on tasks you're involved in, @mentions (via
  `username`). Generated by a worker job queued from `log_change()`.
- **Status reports, simplified** (DL-198): a published status report summarizes a finished
  period (a sprint, phase, or iteration). The full version comes by v2, with the PMO dashboard
  and ERP (below).
- **Export to a slide deck or document** (a candidate, DL-198; v1 if it's cheap): a
  stakeholder-ready summary of a view or period.
- **Favoriting items** (requirements, tasks, test cases), beside v1's favorite projects
  (DL-197).
- **My work as a fuller dashboard** (v1.5 or v2, DL-349): summarizing everything for the user
  across Waterline, beyond v1's summary tiles.

### v2 — ERP implementations
v1 is built for software projects (§1); v2 adds what ERP implementations need. Each item needs
its own design pass.

**ERP modules** (design pending). Proposed order, adjustable once priorities are clear:
1. **RAID & change requests** (`raid`) — one table typed risk / assumption / issue / decision /
   change; owner, workstream, due date; probability × impact scoring; mitigation/resolution;
   cost and schedule impact for change requests; a generic `entity_link` to connect items to
   requirements, tasks, and defects.
2. **Status reports** (`status_reports`) — per-period overall and per-workstream RAG, narrative,
   frozen key metrics; immutable once published (the full version of v1.5's, DL-198).
3. **Budget & actuals** (`budget`) — budget lines (category, workstream, planned, forecast),
   cost entries (vendor, invoice/PO reference), money as `numeric(14,2)` with a project
   currency; approved change requests draw down contingency; possible import of actuals from
   the ERP's own AP data; possibly `time_entry` for internal labor.
4. **Data migration** (`data_migration`) — data objects, load cycles (Mock 1, Mock 2, Cutover),
   per-object per-cycle loads with counts, source vs. target totals, variance, and
   reconciliation sign-off. Mirrors the testcase / run / result pattern.
5. **Cutover** (`cutover`) — runbook steps (sequence, planned duration, owner, dependencies)
   executed and timed in each rehearsal. Same definition/execution pattern.

**Workspace and steering views:**
- **PMO dashboard** at workspace level. The first version rolls up **published status reports**
  only, with no live drill-down. Needs comparable portfolio fields on every project (client,
  PM, go-live date, current phase, health) and project templates, so phase and workstream names
  line up across clients. It leaves out export-controlled content for anyone without an
  explicit membership on that project (§3.1).
- **Steering committee landing page:** RAG status, change requests and decisions awaiting their
  sign-off (§6.2), and escalated risks and issues. RAID items need an escalation level. Like the
  PMO dashboard, it leaves out export-controlled content for anyone without an explicit
  membership (§3.1).
- **Per-person visibility of items** (a separate access table), and with it item-level
  `export_controlled` (§3.1).
- **Resourcing and resource management:** workspace-level internal teams (e.g. Finance,
  Operations, Data Migration) that project workstreams link to, giving cross-client views of
  each team's work and load. Needs its own design pass (v2+).
- **Workstream members**, for a client core team's "my team's work" view (a department maps to
  a workstream; today a workstream has only a lead). Decided in the ERP design pass.

**Planning and setup** (journey decisions, Oct 6–7, 2026):
- **Project templates** and **bulk import/export** (requirements, tasks, test cases).
- **Approval delegation** (DL-196): an approver hands their pending approvals to someone else
  while away.
- **Shared saved filters** (DL-197).
- A **needs-attention view**; in v1 the filter bar covers it.
- **Sprint load views**.

### Deferred until first need
- **CI test results** — likely via the GitHub App instead of tokens: on workflow completion,
  the worker downloads the JUnit XML artifact and records a `test_run` matched by
  `automation_ref`.
- **Comparing two test runs** side by side (journey decisions, Oct 6–7, 2026).
- **Creating a linked follow-up task from inside a task.** Linking existing tasks (§11, "Task
  dependencies") is v1.
- **Archiving an organization.** In v1, archiving its projects is enough.
- **Email notification of failed jobs and webhook deliveries** (§13, "Operations screen"),
  once email sending exists.

### v2+
- Bulk edit of tasks (on the bulk-selection pattern, ui-design-guide UI-TBL-6 to UI-TBL-8)
- Configurable per-project workflows (replacing fixed statuses)
- User-configurable display labels (beyond the per-type mapping)
- Multi-project sprints (`sprint_project` join table)
- `time_entry` table for time-series tracking; true burndown (may move up with the budget module)
- Multiple reviewers per task
- Watchers/subscribers; email notifications
- `project.estimation_unit` (points vs. hours) for display
- Comment threading
- Real file uploads (storage backend decision). Requirements recorded for when uploads are
  designed:
  - every file is scanned for malware before it's stored anywhere it can be served from:
    upload to quarantine, scan in a worker job (e.g. ClamAV), and only then move it to storage;
  - a file that fails the scan is rejected and recorded;
  - size limits and content-type checks (by content, not just extension);
  - files are served as downloads (`Content-Disposition: attachment`), never rendered inline
    from the app's origin.
- Configurable restriction levels and categories per workspace (reference tables on top of
  the columns, §3.1)
- Automatic `Task.status` changes from GitHub events
- Approval policies beyond all-must-approve (any-one, quorum); per-org settings for enforced
  review / no self-review
- Invitations and self-service email password reset
- Commit-message ID detection; requirement (`RQ`) linking from PRs
- Project key rename with old key kept as an alias; moving items between projects (or subtasks
  between tasks) with old IDs kept as aliases
- Redis, if caching / rate limiting / real-time needs appear
- AI-assisted features (requirements drafting, task breakdown, test-case generation)
