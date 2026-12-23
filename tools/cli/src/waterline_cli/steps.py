"""The commands behind each `wl` command, per half of the repo.

Tool configuration lives with each project (`backend/pyproject.toml`,
`tools/cli/pyproject.toml`); these functions only choose which tools to run and where.
"""

import os
import shlex
import subprocess
from collections.abc import Sequence
from pathlib import Path

from waterline_cli.runner import Step, step

BACKEND = "backend"
FRONTEND = "frontend"
CLI = "tools/cli"


def backend_lint() -> list[Step]:
    return [
        step("uv", "run", "ruff", "check", ".", cwd=BACKEND),
        step("uv", "run", "ruff", "format", "--check", ".", cwd=BACKEND),
        step("uv", "run", "pyright", cwd=BACKEND),
        step("uv", "run", "lint-imports", cwd=BACKEND),
    ]


def backend_fmt() -> list[Step]:
    return [
        step("uv", "run", "ruff", "format", ".", cwd=BACKEND),
        step("uv", "run", "ruff", "check", "--fix", ".", cwd=BACKEND),
    ]


def backend_test(extra: Sequence[str] = ()) -> list[Step]:
    """The full suite with coverage gates, or a filtered run (no coverage) when given arguments.
    pytest enforces both gates itself: coverage's fail_under, and 100% for app/authz and
    app/rules (a hook in backend/tests/conftest.py)."""
    if extra:
        # In one process (DL-100): faster for a few tests, and breakpoints work. A `-n` in
        # `extra` comes later, so it wins.
        return [step("uv", "run", "pytest", "--no-cov", "-n", "0", *extra, cwd=BACKEND)]
    return [step("uv", "run", "pytest", cwd=BACKEND)]


def backend_fuzz() -> list[Step]:
    """The tests that send generated request bodies to the API (S4-C10), which pytest otherwise
    leaves out (`addopts` in backend/pyproject.toml)."""
    return [step("uv", "run", "pytest", "-m", "fuzz", "-n", "auto", "--no-cov", cwd=BACKEND)]


def backend_mutate() -> list[Step]:
    """Mutation testing over app/rules and app/authz ([tool.mutmut] in backend/pyproject.toml),
    from a clean slate; fails on any mutant not killed (mutmut itself always exits 0)."""
    gate = ("uv", "run", "python", "-m", "tests.support.mutation_gate")
    return [
        step(*gate, "clean", cwd=BACKEND),
        step("uv", "run", "mutmut", "run", cwd=BACKEND),
        step("uv", "run", "mutmut", "export-cicd-stats", cwd=BACKEND),
        step(*gate, "check", cwd=BACKEND),
    ]


def backend_check(*, mutate: bool = True) -> list[Step]:
    return [
        step("uv", "lock", "--check", cwd=BACKEND),
        # backend/openapi.json matches the code (client freshness, first half).
        step("uv", "run", "python", "-m", "app.openapi_export", "--check", cwd=BACKEND),
        *backend_lint(),
        *backend_test(),
        *(backend_mutate() if mutate else []),
    ]


def backend_migration(message: str) -> list[Step]:
    return [step("uv", "run", "alembic", "revision", "--autogenerate", "-m", message, cwd=BACKEND)]


def migrate() -> list[Step]:
    """Apply migrations to the dev database with the Compose migrate service (its image rebuilt
    first, so a dependency change since the last `wl up` is included)."""
    return [step("docker", "compose", "run", "--rm", "--build", "migrate")]


# The seed command's environment variables (backend/app/cli.py), passed into the container
# when they're set, so `wl seed` runs non-interactively from them (CI).
SEED_ENV = (
    "SEED_WORKSPACE_NAME",
    "SEED_WORKSPACE_SLUG",
    "SEED_EMAIL",
    "SEED_USERNAME",
    "SEED_NAME",
    "SEED_PASSWORD",
)


def app_cli(
    args: Sequence[str], env: Sequence[str] = (), compose: Sequence[str] = ("docker", "compose")
) -> list[Step]:
    """Run an app admin command (`python -m app.cli`) in a one-off container from the api
    service's image; Compose runs the migrations first (the api service depends on them)."""
    passed = [flag for name in env for flag in ("-e", name)]
    return [step(*compose, "run", "--rm", *passed, "api", "python", "-m", "app.cli", *args)]


def seed(extra: Sequence[str] = ()) -> list[Step]:
    return app_cli(["seed", *extra], env=SEED_ENV)


def admin(extra: Sequence[str] = ()) -> list[Step]:
    return app_cli(extra)


def up(extra: Sequence[str] = ()) -> list[Step]:
    """Build the images, start the stack in the background, and wait until every service is up.
    `--renew-anon-volumes` refreshes the web container's node_modules from its image. The host's
    `frontend/node_modules` is made first: Docker, as root, would create that mount point owned by
    root, and a later host `npm ci` couldn't write it (TD-11)."""
    return [
        step("mkdir", "-p", "frontend/node_modules"),
        step(
            "docker",
            "compose",
            "up",
            "--detach",
            "--wait",
            "--build",
            "--renew-anon-volumes",
            *extra,
        ),
    ]


def down(extra: Sequence[str] = ()) -> list[Step]:
    """Stop the stack. Data survives in the named volume unless `-v` is passed. Every profile is
    on, so a worker started with `jobs` stops too (Compose's `down` skips an inactive one)."""
    return [step("docker", "compose", "--profile", "*", "down", *extra)]


def logs(extra: Sequence[str] = ()) -> list[Step]:
    """Follow the stack's logs (one service's, when named)."""
    return [step("docker", "compose", "logs", "--follow", *extra)]


# The isolated end-to-end stack (docker-compose.e2e.yml), under its own Compose project.
E2E_COMPOSE = (
    "docker",
    "compose",
    "--project-name",
    "waterline-e2e",
    "--file",
    "docker-compose.yml",
    "--file",
    "docker-compose.e2e.yml",
)


def e2e(extra: Sequence[str] = (), *, seed: str = "--demo") -> list[Step]:
    """Clear any stack an earlier run left behind (its database would refuse the demo seed),
    start the end-to-end stack, seed it with the demo data, and run Playwright (extra arguments
    go to Playwright). `e2e_down` always follows, pass or fail (DL-65)."""
    return [*e2e_stack(seed), step("npx", "playwright", "test", *extra, cwd=FRONTEND)]


def e2e_stack(seed: str) -> list[Step]:
    """The end-to-end stack, cleared of an earlier run, started, and seeded with `seed`."""
    return [
        *e2e_down(),
        step(*E2E_COMPOSE, "up", "--detach", "--wait", "--build"),
        step(*E2E_COMPOSE, "run", "--rm", "api", "python", "-m", "app.cli", "seed", seed),
    ]


def docs_screenshots() -> list[Step]:
    """The guide's screenshots (DL-343): the end-to-end stack with the manual pass's data, whose
    requirements, approvals, and Trash the demo alone lacks (DL-361), through the shots' own
    Playwright config, which saves each in light and dark under `docs/user-guide/images/`."""
    return e2e(["--config", "playwright.screenshots.config.ts"], seed="--manual-pass")


def e2e_down() -> list[Step]:
    """Remove the end-to-end stack and its volumes, so the next run starts from an empty
    database."""
    return [step(*E2E_COMPOSE, "down", "--volumes")]


# The own instance (docker-compose.own.yml, DL-454/S4-C3): Waterline's own data, under its own
# Compose project, so no other command's project or volume is ever its.
OWN_COMPOSE = (
    "docker",
    "compose",
    "--project-name",
    "waterline-own",
    "--file",
    "docker-compose.yml",
    "--file",
    "docker-compose.own.yml",
)
OWN_VOLUME = "waterline-own_postgres-data"
# On the host; the own postgres service mounts it at /backups.
OWN_BACKUPS = Path.home() / ".waterline" / "backups"


def own_volume_exists() -> bool:
    """Whether the own instance's database volume exists (it only reads, so --dry-run runs it)."""
    try:
        found = subprocess.run(
            ["docker", "volume", "inspect", OWN_VOLUME], capture_output=True, check=False
        )
    except OSError:  # no docker: there is no volume either
        return False
    return found.returncode == 0


def _own_postgres(command: str) -> Step:
    """`command` in the own postgres container as the host's user, so a backup file is the
    owner's; the container's shell expands its own variables."""
    user = f"{os.getuid()}:{os.getgid()}"
    return step(*OWN_COMPOSE, "exec", "-T", "--user", user, "postgres", "sh", "-c", command)


def own_backup(name: str) -> list[Step]:
    dump = f"/backups/{shlex.quote(name)}"
    return [_own_postgres(f'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f {dump}')]


def own_restore(name: str, backup: str) -> list[Step]:
    """Replace the own database with a backup, with nothing using it meanwhile, backing the current
    one up first (`backup` is its file name), so a wrong file can be undone. `--create`
    from the `postgres` database drops and recreates the whole database, so tables a later
    migration added go too (`--clean` alone drops only what the dump holds). `--exit-on-error`:
    the drop fails while another session is connected, and pg_restore would otherwise go on
    loading into the old database."""
    restore = "pg_restore --clean --if-exists --create --exit-on-error --no-owner"
    return [
        step(*OWN_COMPOSE, "stop", "api", "web"),
        *own_backup(backup),
        _own_postgres(f'{restore} -U "$POSTGRES_USER" -d postgres /backups/{shlex.quote(name)}'),
        step(*OWN_COMPOSE, "start", "api", "web"),
    ]


def own_up(backup: str | None) -> list[Step]:
    """Start the own instance from the working tree; when its database already exists, back it
    up first (`backup` is the file name), so a migration from a dropped branch can be undone."""
    before = (
        [step(*OWN_COMPOSE, "up", "--detach", "--wait", "postgres"), *own_backup(backup)]
        if backup
        else []
    )
    return [
        step("mkdir", "-p", str(OWN_BACKUPS)),
        step("mkdir", "-p", "frontend/node_modules"),  # as up(): not root's (TD-11)
        *before,
        step(*OWN_COMPOSE, "up", "--detach", "--wait", "--build", "--renew-anon-volumes"),
    ]


def own_down() -> list[Step]:
    """Stop the own instance; never with its volume."""
    return [step(*OWN_COMPOSE, "--profile", "*", "down")]


def own_admin(extra: Sequence[str]) -> list[Step]:
    return app_cli(extra, compose=OWN_COMPOSE)


def own_seed(extra: Sequence[str]) -> list[Step]:
    return app_cli(["seed", *extra], env=SEED_ENV, compose=OWN_COMPOSE)


def gen_client() -> list[Step]:
    """Export the OpenAPI schema from the backend's code, then generate the frontend's types."""
    return [
        step("uv", "run", "python", "-m", "app.openapi_export", cwd=BACKEND),
        step("npm", "run", "gen:client", cwd=FRONTEND),
    ]


def frontend_lint() -> list[Step]:
    return [
        step("npm", "run", "lint", cwd=FRONTEND),
        step("npm", "run", "typecheck", cwd=FRONTEND),
    ]


def frontend_fmt() -> list[Step]:
    return [
        step("npm", "run", "format", cwd=FRONTEND),
        step("npm", "run", "lint:fix", cwd=FRONTEND),
    ]


def frontend_test(extra: Sequence[str] = ()) -> list[Step]:
    """All tests with the coverage gates, or a filtered run (no coverage) when given arguments."""
    if extra:
        return [step("npx", "vitest", "run", *extra, cwd=FRONTEND)]
    return [step("npm", "run", "test", cwd=FRONTEND)]


def frontend_check() -> list[Step]:
    return [
        # src/api/schema.d.ts matches backend/openapi.json (client freshness, second half).
        step("npm", "run", "check:client", cwd=FRONTEND),
        *frontend_lint(),
        *frontend_test(),
    ]


# The Claude Code hooks are linted, formatted, type-checked, and tested with the CLI
# (tools/cli/pyproject.toml).
HOOKS = "../../.claude/hooks"


def cli_lint() -> list[Step]:
    return [
        step("uv", "run", "ruff", "check", ".", HOOKS, cwd=CLI),
        step("uv", "run", "ruff", "format", "--check", ".", HOOKS, cwd=CLI),
        step("uv", "run", "pyright", cwd=CLI),
    ]


def cli_fmt() -> list[Step]:
    return [
        step("uv", "run", "ruff", "format", ".", HOOKS, cwd=CLI),
        step("uv", "run", "ruff", "check", "--fix", ".", HOOKS, cwd=CLI),
    ]


def cli_test() -> list[Step]:
    return [step("uv", "run", "pytest", cwd=CLI)]


def fast(changed: Sequence[str]) -> list[Step]:
    """The inner loop (S4-C2, H2), from the repo-relative paths changed: ruff on the changed
    backend Python, the backend's unit tier (no database, one process, no coverage), and the
    Vitest tests related to the changed frontend source."""
    python = [
        p.removeprefix("backend/")
        for p in changed
        if p.startswith("backend/") and p.endswith(".py")
    ]
    source = [p.removeprefix("frontend/") for p in changed if p.startswith("frontend/src/")]
    return [
        *([step("uv", "run", "ruff", "check", *python, cwd=BACKEND)] if python else []),
        step("uv", "run", "pytest", "tests/unit", "-n", "0", "--no-cov", "-q", cwd=BACKEND),
        *([step("npx", "vitest", "related", "--run", *source, cwd=FRONTEND)] if source else []),
    ]


def cli_check() -> list[Step]:
    # The repository's state first: the git guard's scope leaves its evasion to this (DL-391).
    repo_state = step("uv", "run", "python", "-m", "waterline_cli.doctor", "repo-state")
    return [repo_state, step("uv", "lock", "--check"), *cli_lint(), *cli_test()]


def audit(uv_ignores: Sequence[str] = ()) -> list[Step]:
    """Supply-chain gates (DL-13): known vulnerabilities in both Python lockfiles and the npm
    lockfile, dev dependencies included, and secrets anywhere in the git history. Needs the
    network. `uv_ignores` are the allowlisted Python advisories (`--ignore <id>` pairs); the npm
    gate reads the allowlist itself (waterline_cli/audit.py)."""
    uv_audit = ("uv", "audit", "--frozen", "--preview-features", "audit-command", *uv_ignores)
    helper = ("uv", "run", "python", "-m", "waterline_cli.audit")
    return [
        step(*helper, "network"),
        step(*uv_audit),
        step(*uv_audit, cwd=BACKEND),
        step(*helper, "npm"),
        step(
            "uv",
            "run",
            "pre-commit",
            "run",
            "gitleaks-history",
            "--hook-stage",
            "manual",
            "--all-files",
        ),
    ]
