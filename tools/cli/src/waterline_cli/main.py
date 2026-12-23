"""Entry point for the developer CLI (`waterline`, alias `wl`).

A thin orchestrator: every command runs existing tools as subprocesses in the right folder
(docs/build-plan.md, "Developer CLI"). No application logic lives here.
"""

import json
import shlex
import subprocess
from datetime import datetime
from pathlib import Path
from typing import Annotated, NoReturn

import typer

from waterline_cli import mutation, steps
from waterline_cli.audit import ALLOWLIST, AllowlistError, load_allowlist, uv_ignores
from waterline_cli.doctor import CHECKS, Status, run_checks
from waterline_cli.review_copy import CopyError, describe, discard, make_copy
from waterline_cli.runner import Step, find_repo_root, run_steps
from waterline_cli.spec_freeze import FREEZE_FILE, FreezeError
from waterline_cli.spec_freeze import content as spec_freeze_content
from waterline_cli.tech_debt import TECH_DEBT, overdue
from waterline_cli.tokens import count, parse_since, total, transcripts_dir

app = typer.Typer(
    help="Waterline developer CLI. Every command accepts --dry-run to print what it would run.",
    no_args_is_help=True,
    add_completion=False,
)
backend = typer.Typer(help="Commands for the backend only.", no_args_is_help=True)
app.add_typer(backend, name="backend")
frontend = typer.Typer(help="Commands for the frontend only.", no_args_is_help=True)
app.add_typer(frontend, name="frontend")
cli = typer.Typer(help="Commands for the developer CLI and the hooks only.", no_args_is_help=True)
app.add_typer(cli, name="cli")
own = typer.Typer(
    help="Waterline's own instance (DL-454): its own Compose project, never seeded with demo "
    "data, never wiped.",
    no_args_is_help=True,
)
app.add_typer(own, name="own")

DryRun = Annotated[
    bool, typer.Option("--dry-run", help="Print the underlying commands instead of running them.")
]
PASS_THROUGH = {"allow_extra_args": True, "ignore_unknown_options": True}

_SYMBOLS = {Status.OK: ("✓", typer.colors.GREEN), Status.WARN: ("!", typer.colors.YELLOW)}


@app.command()
def doctor(dry_run: DryRun = False) -> None:
    """Check the workstation toolchain: Git, Docker, uv, Python, Node 22, pre-commit hooks."""
    if dry_run:
        for check in CHECKS:
            typer.echo(shlex.join(check.cmd))
        return
    results = run_checks()
    width = max(len(r.name) for r in results)
    for r in results:
        symbol, colour = _SYMBOLS.get(r.status, ("✗", typer.colors.RED))
        line = f"{typer.style(symbol, fg=colour)} {r.name.ljust(width)}  {r.detail}"
        if r.hint:
            line += typer.style(f"  → {r.hint}", dim=True)
        typer.echo(line)
    failed = sum(r.status is Status.FAIL for r in results)
    if failed:
        typer.secho(f"\n{failed} check(s) failed.", fg=typer.colors.RED)
        raise typer.Exit(1)
    typer.secho("\nToolchain OK.", fg=typer.colors.GREEN)


def _audit_steps() -> list[Step]:
    try:
        allowlist = load_allowlist(find_repo_root() / ALLOWLIST)
    except AllowlistError as exc:
        typer.secho(str(exc), fg=typer.colors.RED, err=True)
        raise typer.Exit(1) from exc
    return steps.audit(uv_ignores(allowlist))


def _run_e2e(stack_steps: list[Step], *, dry_run: bool) -> None:
    try:
        run_steps(stack_steps, dry_run=dry_run)
    finally:
        run_steps(steps.e2e_down(), dry_run=dry_run)


def _mutate_steps(steps_to_run: list[Step], digest: str, *, dry_run: bool) -> None:
    """Run steps ending in mutation testing; once they pass, record its inputs as green."""
    run_steps(steps_to_run, dry_run=dry_run)
    if not dry_run:
        mutation.record(find_repo_root() / steps.BACKEND, digest)


def _check_tech_debt(checkpoint: str) -> None:
    """Fail when an open tech-debt entry's Fix by is `checkpoint` (it only reads, so it runs
    under --dry-run too)."""
    path = find_repo_root() / TECH_DEBT
    if not path.is_file():
        typer.secho(f"{TECH_DEBT} not found", fg=typer.colors.RED, err=True)
        raise typer.Exit(1)
    if due := overdue(path.read_text(), checkpoint):
        typer.secho(
            f"Overdue tech debt for {checkpoint}: {', '.join(due)} — resolve each or re-target it "
            "with the owner.",
            fg=typer.colors.RED,
            err=True,
        )
        raise typer.Exit(1)


@app.command()
def check(
    dry_run: DryRun = False,
    full: Annotated[
        bool,
        typer.Option(
            "--full",
            help="Also the fuzz tests, the supply-chain audit, the end-to-end tests, and mutation "
            "testing whatever changed. CI runs this.",
        ),
    ] = False,
    closing: Annotated[
        str | None,
        typer.Option(
            "--closing",
            metavar="ID",
            help="The checkpoint being closed: fail first if an open tech-debt entry is due at it.",
        ),
    ] = None,
) -> None:
    """Before every commit: lockfiles, client freshness, lint, types, import rules, tests,
    coverage gates, and mutation testing when anything it depends on changed since its last
    green run. With --full (CI), also the fuzz tests, the supply-chain audit and, last, the
    end-to-end tests (DL-99). With --closing <ID> (the `checkpoint` skill), first no open tech
    debt due at <ID>."""
    if closing:
        _check_tech_debt(closing)
    backend_dir = find_repo_root() / steps.BACKEND
    digest = mutation.inputs_hash(backend_dir)
    if full or not mutation.is_current(backend_dir, digest):
        _mutate_steps(steps.backend_check(), digest, dry_run=dry_run)
    else:
        run_steps(steps.backend_check(mutate=False), dry_run=dry_run)
        typer.secho(
            "Mutation testing skipped: nothing it depends on changed since its last green run.",
            fg=typer.colors.YELLOW,
            err=True,
        )
    if full:
        run_steps(steps.backend_fuzz(), dry_run=dry_run)
    run_steps(
        [*steps.frontend_check(), *steps.cli_check(), *(_audit_steps() if full else [])],
        dry_run=dry_run,
    )
    if full:
        _run_e2e(steps.e2e(), dry_run=dry_run)


@app.command(context_settings=PASS_THROUGH)
def e2e(ctx: typer.Context, dry_run: DryRun = False) -> None:
    """End-to-end tests: start an isolated stack seeded with the demo data, run Playwright
    (extra arguments go to it), and always tear the stack down."""
    _run_e2e(steps.e2e(ctx.args), dry_run=dry_run)


@app.command("docs-screenshots")
def docs_screenshots(dry_run: DryRun = False) -> None:
    """Regenerate the guide's screenshots, light and dark, in docs/user-guide/images/: start an
    isolated stack seeded with the manual pass's data, take each shot, and always tear the stack
    down."""
    _run_e2e(steps.docs_screenshots(), dry_run=dry_run)


@app.command("review-copy")
def review_copy(
    dest: Annotated[Path, typer.Argument(help="A new or empty directory for the copy.")],
    with_env: Annotated[
        bool,
        typer.Option(
            "--with-env", help="Also copy .env, with a test database of the copy's own (DL-392)."
        ),
    ] = False,
    dry_run: DryRun = False,
) -> None:
    """A throwaway copy of the repository as it is about to be committed: the committed state,
    the uncommitted changes, and the untracked files. Never changes the repository."""
    root = find_repo_root()
    if dry_run:
        for line in describe(root, dest, with_env=with_env):
            typer.echo(line)
        return
    try:
        untracked = make_copy(root, dest, with_env=with_env)
    except CopyError as exc:
        typer.secho(str(exc), fg=typer.colors.RED, err=True)
        raise typer.Exit(1) from exc
    typer.echo(f"Copy ready at {dest} ({len(untracked)} untracked files copied).")


@app.command("discard-copy")
def discard_copy(
    dest: Annotated[Path, typer.Argument(help="A copy made with `wl review-copy --with-env`.")],
    dry_run: DryRun = False,
) -> None:
    """Drop a review copy's own test databases, then delete the copy (DL-392)."""
    root = find_repo_root()
    if dry_run:
        drop = "uv run python -m tests.support.review_databases drop <the copy's>"
        typer.echo(f"(cd {root / 'backend'} && {drop})")
        typer.echo(f"delete {dest}")
        return
    try:
        name = discard(root, dest)
    except CopyError as exc:
        typer.secho(str(exc), fg=typer.colors.RED, err=True)
        raise typer.Exit(1) from exc
    typer.echo(f"Dropped {name} and every database named after it; deleted {dest}.")


def changed_files() -> list[str]:
    """Tracked files changed since HEAD and untracked ones git doesn't ignore, deleted ones
    dropped, as repo-relative paths."""
    root = find_repo_root()
    listed: set[str] = set()
    for cmd in (
        ["git", "diff", "--name-only", "HEAD"],
        ["git", "ls-files", "--others", "--exclude-standard"],
    ):
        # Fixed git commands, never a shell.
        out = subprocess.run(cmd, cwd=root, capture_output=True, text=True, check=True).stdout
        listed.update(out.splitlines())
    return sorted(p for p in listed if (root / p).is_file())


@app.command()
def fast(dry_run: DryRun = False) -> None:
    """The inner loop: lint the changed Python, the backend's unit tier without the database,
    and the frontend tests related to the changed files. Not a gate: `wl check` is."""
    run_steps(steps.fast(changed_files()), dry_run=dry_run)


@app.command("spec-freeze")
def spec_freeze(
    paths: Annotated[
        list[Path] | None, typer.Argument(help="Spec test files or folders under backend/tests/.")
    ] = None,
    clear: Annotated[bool, typer.Option("--clear", help="Empty the list.")] = False,
    dry_run: DryRun = False,
) -> None:
    """Freeze spec tests against edits by Claude's file tools for this checkpoint (DL-459), or
    empty the list with --clear before the checkpoint's commit."""
    root = find_repo_root()
    try:
        text = spec_freeze_content(root, paths or [], clear=clear)
    except FreezeError as exc:
        typer.secho(str(exc), fg=typer.colors.RED, err=True)
        raise typer.Exit(1) from exc
    if dry_run:
        typer.echo(text, nl=False)
        return
    (root / FREEZE_FILE).write_text(text)
    typer.echo(f"{FREEZE_FILE} lists {len(text.splitlines()) - 1} path(s).")


@app.command()
def tokens(
    since: Annotated[str, typer.Argument(help="An ISO date or datetime, UTC without an offset.")],
    as_json: Annotated[bool, typer.Option("--json", help="Print JSON instead of a table.")] = False,
    dry_run: DryRun = False,
) -> None:
    """The tokens Claude Code's sessions in this repository used since then: the main session,
    then each subagent type (a review record's "Cost" line)."""
    folder = transcripts_dir(find_repo_root())
    if dry_run:
        typer.echo(f"read {folder}")
        return
    try:
        start = parse_since(since)
    except ValueError:
        _refuse(f"Not an ISO date or datetime: {since}")
    if not folder.is_dir():
        _refuse(f"No transcripts in {folder}")
    agents = count(folder, start)
    everything = total(agents.values())
    if as_json:
        rows = [{"agent": agent, **counts} for agent, counts in agents.items()]
        output = {"since": start.isoformat(), "rows": rows, "total": everything}
        typer.echo(json.dumps(output, indent=2))
        return
    table = {**agents, "total": everything}
    width = max(map(len, table))
    typer.echo(" " * width + "".join(f"{name:>16}" for name in everything))
    for agent, counts in table.items():
        typer.echo(agent.ljust(width) + "".join(f"{n:>16,}" for n in counts.values()))


@app.command()
def audit(dry_run: DryRun = False) -> None:
    """Known vulnerabilities in the Python and npm dependencies, and secrets in the git
    history. Needs the network."""
    run_steps(_audit_steps(), dry_run=dry_run)


@app.command("test")
def run_tests(dry_run: DryRun = False) -> None:
    """Run all tests (with coverage gates)."""
    run_steps([*steps.backend_test(), *steps.frontend_test(), *steps.cli_test()], dry_run=dry_run)


@app.command()
def lint(dry_run: DryRun = False) -> None:
    """Lint, format check, type check, and import rules."""
    run_steps([*steps.backend_lint(), *steps.frontend_lint(), *steps.cli_lint()], dry_run=dry_run)


@app.command()
def fmt(dry_run: DryRun = False) -> None:
    """Format code and apply safe lint fixes."""
    run_steps([*steps.backend_fmt(), *steps.frontend_fmt(), *steps.cli_fmt()], dry_run=dry_run)


@app.command(context_settings=PASS_THROUGH)
def up(ctx: typer.Context, dry_run: DryRun = False) -> None:
    """Start the Docker Compose stack and wait until it's healthy. Extra args go to compose. With
    no `.env` yet, first makes one from `.env.example` (DL-480)."""
    if not dry_run:
        _env_from_example(find_repo_root())
    run_steps(steps.up(ctx.args), dry_run=dry_run)


def _env_from_example(root: Path) -> None:
    """A fresh clone's `.env`, a copy of the committed template; an existing one is never
    touched, so the owner's values stay as they are."""
    template = (root / ".env.example").read_text()
    try:
        with (root / ".env").open("x") as env:
            env.write(template)
    except FileExistsError:
        return
    typer.echo("Made .env from .env.example (developer guide, section 2).", err=True)


@app.command(context_settings=PASS_THROUGH)
def down(ctx: typer.Context, dry_run: DryRun = False) -> None:
    """Stop the stack (`wl down -v` also deletes the database volume). Extra args go to compose."""
    run_steps(steps.down(ctx.args), dry_run=dry_run)


@app.command(context_settings=PASS_THROUGH)
def logs(ctx: typer.Context, dry_run: DryRun = False) -> None:
    """Follow the stack's logs (`wl logs api` for one service). Extra args go to compose."""
    run_steps(steps.logs(ctx.args), dry_run=dry_run)


@app.command()
def migrate(dry_run: DryRun = False) -> None:
    """Apply all migrations to the dev database (alembic upgrade head, in the migrate service)."""
    run_steps(steps.migrate(), dry_run=dry_run)


@app.command(context_settings=PASS_THROUGH)
def seed(ctx: typer.Context, dry_run: DryRun = False) -> None:
    """Create the workspace and its first system admin (its owner). Prompts for each value, or
    takes it from a flag (`wl seed --email ...`) or a SEED_* variable (developer guide)."""
    if "--manual-pass" in ctx.args:
        _refuse("The manual pass's data goes on its own stack: `uv run wl manual-pass`.")
    run_steps(steps.seed(ctx.args), dry_run=dry_run)


@app.command("manual-pass")
def manual_pass(
    down: Annotated[bool, typer.Option("--down", help="Remove the stack instead.")] = False,
    dry_run: DryRun = False,
) -> None:
    """Start the end-to-end stack seeded with the manual pass's data and leave it running for
    the owner (DL-454); --down removes it."""
    if down:
        run_steps(steps.e2e_down(), dry_run=dry_run)
        return
    run_steps(steps.e2e_stack("--manual-pass"), dry_run=dry_run)
    if not dry_run:
        typer.echo(
            "The manual pass's stack is at http://manual-pass.localhost:5174. "
            "Remove it with `uv run wl manual-pass --down`."
        )


@app.command(context_settings=PASS_THROUGH)
def admin(ctx: typer.Context, dry_run: DryRun = False) -> None:
    """Run an app admin command, e.g. `wl admin grant-system-admin <email>` or
    `wl admin revoke-system-admin <email>`."""
    run_steps(steps.admin(ctx.args), dry_run=dry_run)


def _refuse(message: str) -> NoReturn:
    typer.secho(message, fg=typer.colors.RED, err=True)
    raise typer.Exit(1)


@own.command("up")
def own_up(dry_run: DryRun = False) -> None:
    """Build and start the own instance from the working tree (API on 8100, web on 5273,
    Postgres on 5532), migrating it; backs its database up first when it already exists."""
    backup = _backup_name() if steps.own_volume_exists() else None
    run_steps(steps.own_up(backup), dry_run=dry_run)


@own.command("down")
def own_down(dry_run: DryRun = False) -> None:
    """Stop the own instance. Its data stays: there is no way to remove its volume here."""
    run_steps(steps.own_down(), dry_run=dry_run)


def _backup_name() -> str:
    return f"own-{datetime.now():%Y%m%d-%H%M%S}.dump"


@own.command("backup")
def own_backup(dry_run: DryRun = False) -> None:
    """Back the own database up to ~/.waterline/backups/own-<YYYYMMDD-HHMMSS>.dump."""
    run_steps(steps.own_backup(_backup_name()), dry_run=dry_run)


@own.command("restore")
def own_restore(
    name: Annotated[str, typer.Argument(help="A file name in ~/.waterline/backups.")],
    yes: Annotated[bool, typer.Option("--yes", help="Skip the question (for tests only).")] = False,
    dry_run: DryRun = False,
) -> None:
    """Replace the own database with a backup, the api and web stopped meanwhile; backs the
    current one up first."""
    if "/" in name or not (steps.OWN_BACKUPS / name).is_file():
        _refuse(f"No backup {name} in ~/.waterline/backups.")
    question = f"Restore {name} into the own instance? Its current data is replaced."
    if not (dry_run or yes or typer.confirm(question)):
        raise typer.Exit(1)
    run_steps(steps.own_restore(name, _backup_name()), dry_run=dry_run)


@own.command("admin", context_settings=PASS_THROUGH)
def own_admin(ctx: typer.Context, dry_run: DryRun = False) -> None:
    """Run an app admin command on the own instance, e.g. `wl own admin grant-system-admin
    <email>`."""
    run_steps(steps.own_admin(ctx.args), dry_run=dry_run)


@own.command("seed", context_settings=PASS_THROUGH)
def own_seed(ctx: typer.Context, dry_run: DryRun = False) -> None:
    """Create the own instance's workspace and its first system admin, as `wl seed` does."""
    if {"--demo", "--manual-pass"} & set(ctx.args):
        _refuse("The own instance is never seeded with demo or manual-pass data.")
    run_steps(steps.own_seed(ctx.args), dry_run=dry_run)


@app.command("gen-client")
def gen_client(dry_run: DryRun = False) -> None:
    """Regenerate the frontend's API types: export backend/openapi.json, then schema.d.ts."""
    run_steps(steps.gen_client(), dry_run=dry_run)


@backend.command("migration")
def backend_migration(
    message: Annotated[str, typer.Argument(help="What the migration does, e.g. 'add phase'.")],
    dry_run: DryRun = False,
) -> None:
    """Autogenerate a migration from the models. Review it by hand before committing."""
    run_steps(steps.backend_migration(message), dry_run=dry_run)


@backend.command("check")
def backend_check(dry_run: DryRun = False) -> None:
    """Everything CI runs, for the backend only, but the fuzz tests (`wl backend fuzz`)."""
    run_steps(steps.backend_check(), dry_run=dry_run)


@backend.command("test", context_settings=PASS_THROUGH)
def backend_test(ctx: typer.Context, dry_run: DryRun = False) -> None:
    """Run backend tests. Extra arguments go to pytest (and skip the coverage gates)."""
    run_steps(steps.backend_test(ctx.args), dry_run=dry_run)


@backend.command("fuzz")
def backend_fuzz(dry_run: DryRun = False) -> None:
    """Send generated request bodies to every endpoint that takes one; fails on any 500."""
    run_steps(steps.backend_fuzz(), dry_run=dry_run)


@backend.command("mutate")
def backend_mutate(dry_run: DryRun = False) -> None:
    """Mutation testing over app/rules and app/authz; fails on any surviving mutant."""
    digest = mutation.inputs_hash(find_repo_root() / steps.BACKEND)
    _mutate_steps(steps.backend_mutate(), digest, dry_run=dry_run)


@backend.command("lint")
def backend_lint(dry_run: DryRun = False) -> None:
    """Lint, format check, type check, and import rules for the backend."""
    run_steps(steps.backend_lint(), dry_run=dry_run)


@backend.command("fmt")
def backend_fmt(dry_run: DryRun = False) -> None:
    """Format backend code and apply safe lint fixes."""
    run_steps(steps.backend_fmt(), dry_run=dry_run)


@cli.command("check")
def cli_check(dry_run: DryRun = False) -> None:
    """The repository's state, then the developer CLI's and the hooks' gates (CI's `cli` job)."""
    run_steps(steps.cli_check(), dry_run=dry_run)


@frontend.command("check")
def frontend_check(dry_run: DryRun = False) -> None:
    """Everything CI runs, for the frontend only."""
    run_steps(steps.frontend_check(), dry_run=dry_run)


@frontend.command("test", context_settings=PASS_THROUGH)
def frontend_test(ctx: typer.Context, dry_run: DryRun = False) -> None:
    """Run frontend tests. Extra arguments go to vitest (and skip the coverage gates)."""
    run_steps(steps.frontend_test(ctx.args), dry_run=dry_run)


@frontend.command("lint")
def frontend_lint(dry_run: DryRun = False) -> None:
    """ESLint, Prettier check, and vue-tsc for the frontend."""
    run_steps(steps.frontend_lint(), dry_run=dry_run)


@frontend.command("fmt")
def frontend_fmt(dry_run: DryRun = False) -> None:
    """Format frontend code and apply safe ESLint fixes."""
    run_steps(steps.frontend_fmt(), dry_run=dry_run)
