import os
import re
import subprocess
from pathlib import Path

import pytest
import typer
from typer.core import TyperGroup
from typer.testing import CliRunner

from waterline_cli import main, mutation, steps
from waterline_cli.main import app

runner = CliRunner()
_ANSI_ESCAPE = re.compile(r"\x1b\[[0-9;]*m")


def help_text(path: tuple[str, ...]) -> str:
    """`--help` output without ANSI styling: Typer forces a styled terminal when it sees
    GITHUB_ACTIONS (or FORCE_COLOR), which splits words like `--dry-run` with escape codes."""
    result = runner.invoke(app, [*path, "--help"])
    assert result.exit_code == 0, result.output
    return _ANSI_ESCAPE.sub("", result.output)


BACKEND_LINT = [
    "(cd backend && uv run ruff check .)",
    "(cd backend && uv run ruff format --check .)",
    "(cd backend && uv run pyright)",
    "(cd backend && uv run lint-imports)",
]
BACKEND_FMT = [
    "(cd backend && uv run ruff format .)",
    "(cd backend && uv run ruff check --fix .)",
]
BACKEND_TEST = ["(cd backend && uv run pytest)"]
BACKEND_MUTATE = [
    "(cd backend && uv run python -m tests.support.mutation_gate clean)",
    "(cd backend && uv run mutmut run)",
    "(cd backend && uv run mutmut export-cicd-stats)",
    "(cd backend && uv run python -m tests.support.mutation_gate check)",
]
BACKEND_CHECK = [
    "(cd backend && uv lock --check)",
    "(cd backend && uv run python -m app.openapi_export --check)",
    *BACKEND_LINT,
    *BACKEND_TEST,
    *BACKEND_MUTATE,
]
BACKEND_FUZZ = ["(cd backend && uv run pytest -m fuzz -n auto --no-cov)"]
FRONTEND_LINT = ["(cd frontend && npm run lint)", "(cd frontend && npm run typecheck)"]
FRONTEND_FMT = ["(cd frontend && npm run format)", "(cd frontend && npm run lint:fix)"]
FRONTEND_TEST = ["(cd frontend && npm run test)"]
FRONTEND_CHECK = ["(cd frontend && npm run check:client)", *FRONTEND_LINT, *FRONTEND_TEST]
UP = "docker compose up --detach --wait --build --renew-anon-volumes"
# Made before the stack starts, so Docker doesn't create the mount point as root (TD-11).
MKDIR_NODE_MODULES = "mkdir -p frontend/node_modules"
CLI_LINT = [
    "(cd tools/cli && uv run ruff check . ../../.claude/hooks)",
    "(cd tools/cli && uv run ruff format --check . ../../.claude/hooks)",
    "(cd tools/cli && uv run pyright)",
]
CLI_FMT = [
    "(cd tools/cli && uv run ruff format . ../../.claude/hooks)",
    "(cd tools/cli && uv run ruff check --fix . ../../.claude/hooks)",
]
CLI_TEST = ["(cd tools/cli && uv run pytest)"]
CLI_CHECK = [
    "uv run python -m waterline_cli.doctor repo-state",
    "uv lock --check",
    *CLI_LINT,
    *CLI_TEST,
]
E2E_COMPOSE = (
    "docker compose --project-name waterline-e2e --file docker-compose.yml"
    " --file docker-compose.e2e.yml"
)
E2E_DOWN = [f"{E2E_COMPOSE} down --volumes"]
# A leftover stack is cleared first, so the demo seed always meets an empty database.
E2E_RUN = [
    *E2E_DOWN,
    f"{E2E_COMPOSE} up --detach --wait --build",
    f"{E2E_COMPOSE} run --rm api python -m app.cli seed --demo",
    "(cd frontend && npx playwright test)",
]
E2E = [*E2E_RUN, *E2E_DOWN]
# The repository's audit-allowlist.toml names no Python advisory, so uv audit ignores nothing.
AUDIT = [
    "uv run python -m waterline_cli.audit network",
    "uv audit --frozen --preview-features audit-command",
    "(cd backend && uv audit --frozen --preview-features audit-command)",
    "uv run python -m waterline_cli.audit npm",
    "uv run pre-commit run gitleaks-history --hook-stage manual --all-files",
]


def command_tree() -> dict[tuple[str, ...], bool]:
    """Every command and group in the CLI, mapped to whether it is a leaf command."""
    tree: dict[tuple[str, ...], bool] = {}

    def walk(command: object, path: tuple[str, ...]) -> None:
        tree[path] = not isinstance(command, TyperGroup)
        if isinstance(command, TyperGroup):
            for name, sub in command.commands.items():
                walk(sub, (*path, name))

    walk(typer.main.get_command(app), ())
    return tree


@pytest.mark.parametrize("path", command_tree(), ids=lambda p: " ".join(p) or "wl")
def test_help_works_for_every_command(path: tuple[str, ...]) -> None:
    assert "Usage:" in help_text(path)


@pytest.mark.parametrize("path", [p for p, leaf in command_tree().items() if leaf], ids=" ".join)
def test_every_command_accepts_dry_run(path: tuple[str, ...]) -> None:
    assert "--dry-run" in help_text(path)


@pytest.mark.parametrize(
    ("args", "expected"),
    [
        pytest.param(["e2e"], E2E, id="e2e"),
        pytest.param(
            ["e2e", "--project", "light"],
            [*E2E_RUN[:-1], "(cd frontend && npx playwright test --project light)", *E2E_DOWN],
            id="e2e-pass-through",
        ),
        pytest.param(
            ["docs-screenshots"],
            [
                *E2E_DOWN,
                f"{E2E_COMPOSE} up --detach --wait --build",
                f"{E2E_COMPOSE} run --rm api python -m app.cli seed --manual-pass",
                "(cd frontend && npx playwright test --config playwright.screenshots.config.ts)",
                *E2E_DOWN,
            ],
            id="docs-screenshots",
        ),
        pytest.param(["audit"], AUDIT, id="audit"),
        pytest.param(["test"], [*BACKEND_TEST, *FRONTEND_TEST, *CLI_TEST], id="test"),
        pytest.param(["lint"], [*BACKEND_LINT, *FRONTEND_LINT, *CLI_LINT], id="lint"),
        pytest.param(["fmt"], [*BACKEND_FMT, *FRONTEND_FMT, *CLI_FMT], id="fmt"),
        pytest.param(["backend", "check"], BACKEND_CHECK, id="backend-check"),
        pytest.param(["backend", "test"], BACKEND_TEST, id="backend-test"),
        pytest.param(["backend", "lint"], BACKEND_LINT, id="backend-lint"),
        pytest.param(["backend", "mutate"], BACKEND_MUTATE, id="backend-mutate"),
        pytest.param(["backend", "fmt"], BACKEND_FMT, id="backend-fmt"),
        pytest.param(
            ["backend", "test", "-k", "approval", "-x"],
            ["(cd backend && uv run pytest --no-cov -n 0 -k approval -x)"],
            id="backend-test-pass-through",
        ),
        pytest.param(["frontend", "check"], FRONTEND_CHECK, id="frontend-check"),
        pytest.param(["frontend", "test"], FRONTEND_TEST, id="frontend-test"),
        pytest.param(["frontend", "lint"], FRONTEND_LINT, id="frontend-lint"),
        pytest.param(["frontend", "fmt"], FRONTEND_FMT, id="frontend-fmt"),
        pytest.param(
            ["frontend", "test", "src/api", "-t", "network"],
            ["(cd frontend && npx vitest run src/api -t network)"],
            id="frontend-test-pass-through",
        ),
        pytest.param(["up"], [MKDIR_NODE_MODULES, UP], id="up"),
        pytest.param(["up", "postgres"], [MKDIR_NODE_MODULES, f"{UP} postgres"], id="up-service"),
        # Every profile: the `jobs` worker stops too (S3-C0u).
        pytest.param(["down"], ["docker compose --profile '*' down"], id="down"),
        pytest.param(["down", "-v"], ["docker compose --profile '*' down -v"], id="down-volumes"),
        pytest.param(["logs"], ["docker compose logs --follow"], id="logs"),
        pytest.param(["logs", "api"], ["docker compose logs --follow api"], id="logs-service"),
        pytest.param(["migrate"], ["docker compose run --rm --build migrate"], id="migrate"),
        pytest.param(
            ["seed"],
            [
                "docker compose run --rm -e SEED_WORKSPACE_NAME -e SEED_WORKSPACE_SLUG"
                " -e SEED_EMAIL -e SEED_USERNAME -e SEED_NAME -e SEED_PASSWORD"
                " api python -m app.cli seed"
            ],
            id="seed",
        ),
        pytest.param(
            ["seed", "--email", "ann@example.com"],
            [
                "docker compose run --rm -e SEED_WORKSPACE_NAME -e SEED_WORKSPACE_SLUG"
                " -e SEED_EMAIL -e SEED_USERNAME -e SEED_NAME -e SEED_PASSWORD"
                " api python -m app.cli seed --email ann@example.com"
            ],
            id="seed-flags",
        ),
        pytest.param(
            ["admin", "grant-system-admin", "ann@example.com"],
            ["docker compose run --rm api python -m app.cli grant-system-admin ann@example.com"],
            id="admin-grant",
        ),
        pytest.param(
            ["admin", "revoke-system-admin", "ann@example.com"],
            ["docker compose run --rm api python -m app.cli revoke-system-admin ann@example.com"],
            id="admin-revoke",
        ),
        pytest.param(
            ["gen-client"],
            [
                "(cd backend && uv run python -m app.openapi_export)",
                "(cd frontend && npm run gen:client)",
            ],
            id="gen-client",
        ),
        pytest.param(
            ["backend", "migration", "add phase"],
            ["(cd backend && uv run alembic revision --autogenerate -m 'add phase')"],
            id="backend-migration",
        ),
        pytest.param(
            ["doctor"],
            [
                "git --version",
                "docker --version",
                "docker info --format '{{.ServerVersion}}'",
                "docker compose version --short",
                "uv --version",
                "uv python find 3.14",
                "node --version",
                "npm --version",
                "git rev-parse --path-format=absolute --git-path hooks/pre-commit",
            ],
            id="doctor",
        ),
    ],
)
def test_dry_run_prints_underlying_commands(args: list[str], expected: list[str]) -> None:
    result = runner.invoke(app, [*args, "--dry-run"])

    assert result.exit_code == 0, result.output
    assert result.output.splitlines() == expected


def _current(_backend: Path, _digest: str) -> bool:
    return True


def _changed(_backend: Path, _digest: str) -> bool:
    return False


def test_check_full_runs_everything_ci_runs(monkeypatch: pytest.MonkeyPatch) -> None:
    """--full runs mutation testing even when nothing it depends on changed (DL-99)."""
    monkeypatch.setattr(mutation, "is_current", _current)

    result = runner.invoke(app, ["check", "--full", "--dry-run"])

    assert result.exit_code == 0, result.output
    assert result.stdout.splitlines() == [
        *BACKEND_CHECK,
        *BACKEND_FUZZ,
        *FRONTEND_CHECK,
        *CLI_CHECK,
        *AUDIT,
        *E2E,
    ]


CI = Path(__file__).parents[3] / ".github/workflows/ci.yml"


def test_ci_jobs_run_exactly_what_check_full_runs(monkeypatch: pytest.MonkeyPatch) -> None:
    """CI's parallel jobs (DL-392) together are `wl check --full`: no step dropped or added, so
    a green `wl check --full` locally still means a green CI (DL-99)."""
    monkeypatch.setattr(mutation, "is_current", _current)
    *commands, timing = re.findall(r"^\s+run: uv run wl (.+)$", CI.read_text(), re.M)
    assert commands == [
        "backend check",
        "backend fuzz",
        "frontend check",
        "cli check",
        "audit",
        "e2e",
    ]
    assert timing == "e2e --grep @timing"  # outside the gate (DL-403)

    results = [runner.invoke(app, [*command.split(), "--dry-run"]) for command in commands]
    assert [result.exit_code for result in results] == [0] * len(commands)
    ci_steps = [line for result in results for line in result.stdout.splitlines()]

    full = runner.invoke(app, ["check", "--full", "--dry-run"]).stdout.splitlines()
    assert ci_steps == full


def test_the_timing_job_is_reported_but_never_required() -> None:
    """DL-403: the tree's timing test runs in its own job that can't fail the run, and the
    required check doesn't wait on it. Bug: a slow runner turning the gate red again."""
    timing = re.search(r"^  timing:\n(?:    .*\n|\n)*", CI.read_text(), re.M)
    assert timing is not None
    assert "    continue-on-error: true\n" in timing[0]
    assert '          WL_TIMING_TEST: "1"\n' in timing[0]


def test_wl_e2e_leaves_the_timing_test_out() -> None:
    """DL-403: Playwright skips `@timing` unless `WL_TIMING_TEST` is set, and the tree's test is
    the one so tagged. Bug: the filter or the tag dropped, putting it back in the gate."""
    frontend = CI.parents[2] / "frontend"
    config = (frontend / "playwright.config.ts").read_text()
    assert "  grepInvert: process.env.WL_TIMING_TEST ? undefined : /@timing/,\n" in config
    specs = "".join(p.read_text() for p in sorted((frontend / "e2e").glob("*.spec.ts")))
    assert re.findall(r"^test\('(.+ @timing)'", specs, re.M) == [
        "Expand requirement stops at 500 rows without freezing the page @timing"
    ]


def test_the_required_ci_check_fails_when_any_job_does() -> None:
    """The ruleset's required check (DL-27) waits for every job and runs whatever they did:
    without `if: always()` a failed job leaves it skipped, which GitHub counts as passed."""
    check = re.search(r"^  check:\n(?:    .*\n|\n)*", CI.read_text(), re.M)
    assert check is not None
    assert "    name: wl check\n" in check[0]
    assert "    needs: [backend, frontend, cli, audit, e2e]\n    if: always()\n" in check[0]
    assert 'test "$RESULTS" = "success success success success success"' in check[0]


def test_check_leaves_the_audit_and_end_to_end_tests_to_full(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mutation, "is_current", _changed)

    result = runner.invoke(app, ["check", "--dry-run"])

    assert result.exit_code == 0, result.output
    assert result.stdout.splitlines() == [*BACKEND_CHECK, *FRONTEND_CHECK, *CLI_CHECK]


def test_check_skips_mutation_testing_when_nothing_it_depends_on_changed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mutation, "is_current", _current)

    result = runner.invoke(app, ["check", "--dry-run"])

    assert result.exit_code == 0, result.output
    without_mutation = [s for s in BACKEND_CHECK if s not in BACKEND_MUTATE]
    assert result.stdout.splitlines() == [*without_mutation, *FRONTEND_CHECK, *CLI_CHECK]
    assert "Mutation testing skipped" in result.stderr


def fake_repo(tmp_path: Path) -> Path:
    """A repository with the backend files mutation testing depends on."""
    (tmp_path / "tools" / "cli").mkdir(parents=True)
    (tmp_path / "tools" / "cli" / "pyproject.toml").write_text("")
    backend = tmp_path / "backend"
    for name in ("app/rules", "tests/unit", "tests/factories", "mutants"):
        (backend / name).mkdir(parents=True)
    for name in ("app/rules/rule.py", "tests/factories/user.py", "pyproject.toml", "uv.lock"):
        (backend / name).write_text("x = 1\n")
    return backend


@pytest.mark.parametrize(("fails", "recorded"), [(False, True), (True, False)])
def test_check_records_mutation_testing_as_green_only_when_it_passes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, fails: bool, recorded: bool
) -> None:
    backend = fake_repo(tmp_path)
    monkeypatch.chdir(tmp_path)

    def fake_run(cmd: tuple[str, ...], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        failed = fails and "tests.support.mutation_gate" in cmd and "check" in cmd
        return subprocess.CompletedProcess(cmd, 1 if failed else 0)

    monkeypatch.setattr(subprocess, "run", fake_run)

    runner.invoke(app, ["check"])

    digest = mutation.inputs_hash(backend)
    assert mutation.is_current(backend, digest) is recorded


@pytest.mark.parametrize(
    "changed", ["app/rules/rule.py", "tests/factories/user.py", "pyproject.toml", "uv.lock"]
)
def test_a_change_to_any_input_makes_mutation_testing_run_again(
    tmp_path: Path, changed: str
) -> None:
    backend = fake_repo(tmp_path)
    mutation.record(backend, mutation.inputs_hash(backend))

    (backend / changed).write_text("x = 2\n")

    assert not mutation.is_current(backend, mutation.inputs_hash(backend))


def test_a_new_file_makes_mutation_testing_run_again(tmp_path: Path) -> None:
    backend = fake_repo(tmp_path)
    mutation.record(backend, mutation.inputs_hash(backend))

    (backend / "app" / "new.py").write_text("")

    assert not mutation.is_current(backend, mutation.inputs_hash(backend))


def test_a_data_file_counts_but_python_bytecode_does_not(tmp_path: Path) -> None:
    backend = fake_repo(tmp_path)
    digest = mutation.inputs_hash(backend)
    (backend / "app" / "__pycache__").mkdir()
    (backend / "app" / "__pycache__" / "rule.cpython-314.pyc").write_bytes(b"\0")
    assert mutation.inputs_hash(backend) == digest

    (backend / "tests" / "unit" / "cases.json").write_text("[]")

    assert mutation.inputs_hash(backend) != digest


def test_e2e_tears_the_stack_down_when_a_step_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    """The stack and its volume go even when Playwright (or anything before it) fails."""
    ran: list[list[str]] = []

    def fake_run(cmd: tuple[str, ...], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        ran.append(list(cmd))
        return subprocess.CompletedProcess(cmd, 1 if "playwright" in cmd else 0)

    monkeypatch.setattr(subprocess, "run", fake_run)

    result = runner.invoke(app, ["e2e"])

    assert result.exit_code == 1
    assert [" ".join(cmd) for cmd in ran] == [
        *E2E_DOWN,
        f"{E2E_COMPOSE} up --detach --wait --build",
        f"{E2E_COMPOSE} run --rm api python -m app.cli seed --demo",
        "npx playwright test",
        *E2E_DOWN,
    ]


FREEZE_HEADER = "# Spec tests frozen for this checkpoint (DL-459 / S4-C1); emptied by its commit."


def spec_repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A repository with two spec tests and an app file, the current directory at its root."""
    (tmp_path / "tools" / "cli").mkdir(parents=True)
    (tmp_path / "tools" / "cli" / "pyproject.toml").write_text("")
    (tmp_path / ".claude").mkdir()
    rules = tmp_path / "backend" / "tests" / "unit" / "rules"
    rules.mkdir(parents=True)
    for name in ("test_b.py", "test_a.py"):
        (rules / name).write_text("")
    (tmp_path / "backend" / "app").mkdir()
    (tmp_path / "backend" / "app" / "rule.py").write_text("")
    monkeypatch.chdir(tmp_path)
    return tmp_path


def freeze_file(root: Path) -> list[str]:
    return (root / ".claude" / "spec-freeze.txt").read_text().splitlines()


def test_spec_freeze_lists_the_paths_sorted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = spec_repo(tmp_path, monkeypatch)
    rules = "backend/tests/unit/rules"

    result = runner.invoke(app, ["spec-freeze", f"{rules}/test_b.py", f"{rules}/test_a.py"])

    assert result.exit_code == 0, result.output
    assert freeze_file(root) == [FREEZE_HEADER, f"{rules}/test_a.py", f"{rules}/test_b.py"]


def test_spec_freeze_adds_to_the_list(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root = spec_repo(tmp_path, monkeypatch)
    rules = "backend/tests/unit/rules"
    runner.invoke(app, ["spec-freeze", f"{rules}/test_b.py"])

    result = runner.invoke(app, ["spec-freeze", f"{rules}/test_a.py"])

    assert result.exit_code == 0, result.output
    assert freeze_file(root) == [FREEZE_HEADER, f"{rules}/test_a.py", f"{rules}/test_b.py"]


def test_spec_freeze_takes_paths_from_the_current_directory(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = spec_repo(tmp_path, monkeypatch)
    monkeypatch.chdir(root / "backend")

    result = runner.invoke(app, ["spec-freeze", "tests/unit/rules"])

    assert result.exit_code == 0, result.output
    assert freeze_file(root) == [FREEZE_HEADER, "backend/tests/unit/rules"]


def test_spec_freeze_clear_leaves_the_header(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = spec_repo(tmp_path, monkeypatch)
    runner.invoke(app, ["spec-freeze", "backend/tests/unit/rules/test_a.py"])

    result = runner.invoke(app, ["spec-freeze", "--clear"])

    assert result.exit_code == 0, result.output
    assert freeze_file(root) == [FREEZE_HEADER]


def test_spec_freeze_dry_run_writes_nothing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = spec_repo(tmp_path, monkeypatch)

    result = runner.invoke(app, ["spec-freeze", "backend/tests/unit/rules/test_a.py", "--dry-run"])

    assert result.exit_code == 0, result.output
    assert result.output.splitlines() == [FREEZE_HEADER, "backend/tests/unit/rules/test_a.py"]
    assert not (root / ".claude" / "spec-freeze.txt").exists()


@pytest.mark.parametrize(
    ("args", "message"),
    [
        pytest.param(["backend/tests/unit/rules/test_c.py"], "Not a spec test path", id="missing"),
        pytest.param(["backend/app/rule.py"], "Not a spec test path", id="outside-tests"),
        pytest.param(["backend/tests"], "Not a spec test path", id="the-tests-folder"),
        pytest.param(["../outside.py"], "Not a spec test path", id="outside-the-repo"),
        pytest.param([], "Give paths or --clear.", id="neither"),
        pytest.param(
            ["--clear", "backend/tests/unit/rules/test_a.py"], "Give paths or --clear.", id="both"
        ),
    ],
)
def test_spec_freeze_refuses(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, args: list[str], message: str
) -> None:
    root = spec_repo(tmp_path, monkeypatch)

    result = runner.invoke(app, ["spec-freeze", *args])

    assert result.exit_code == 1
    assert message in result.stderr
    assert not (root / ".claude" / "spec-freeze.txt").exists()


def closing_repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, fix_by: str | None) -> None:
    """A repository whose tech-debt log has one open entry due at `fix_by` (none: no log)."""
    fake_repo(tmp_path)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(mutation, "is_current", _current)
    if fix_by is not None:
        (tmp_path / "docs").mkdir()
        (tmp_path / "docs/tech-debt.md").write_text(
            f"# Tech debt\n\n### TD-9: X\n- **Fix by:** {fix_by}\n- **Status:** open\n"
        )


def test_check_closing_fails_first_on_tech_debt_due_at_the_checkpoint(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    closing_repo(tmp_path, monkeypatch, "S4-C2; was Slice 4")

    result = runner.invoke(app, ["check", "--closing", "S4-C2", "--dry-run"])

    assert result.exit_code == 1
    assert result.stdout == ""
    assert "Overdue tech debt for S4-C2: TD-9 — resolve each or re-target it" in result.stderr


def test_check_closing_runs_the_gate_when_nothing_is_due(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    closing_repo(tmp_path, monkeypatch, "S4-C13")

    result = runner.invoke(app, ["check", "--closing", "S4-C1", "--dry-run"])

    assert result.exit_code == 0, result.output
    without_mutation = [s for s in BACKEND_CHECK if s not in BACKEND_MUTATE]
    assert result.stdout.splitlines() == [*without_mutation, *FRONTEND_CHECK, *CLI_CHECK]


def test_check_closing_needs_the_tech_debt_log(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    closing_repo(tmp_path, monkeypatch, None)

    result = runner.invoke(app, ["check", "--closing", "S4-C2", "--dry-run"])

    assert result.exit_code == 1
    assert "docs/tech-debt.md not found" in result.stderr


UNIT_TIER = "(cd backend && uv run pytest tests/unit -n 0 --no-cov -q)"


@pytest.mark.parametrize(
    ("changed", "expected"),
    [
        ([], [UNIT_TIER]),
        (
            ["backend/app/x.py", "frontend/src/A.vue", "docs/x.md", "backend/pyproject.toml"],
            [
                "(cd backend && uv run ruff check app/x.py)",
                UNIT_TIER,
                "(cd frontend && npx vitest related --run src/A.vue)",
            ],
        ),
        (["tools/cli/x.py", "frontend/e2e/a.spec.ts", "frontend/package.json"], [UNIT_TIER]),
    ],
)
def test_fast_lints_and_tests_what_changed(
    monkeypatch: pytest.MonkeyPatch, changed: list[str], expected: list[str]
) -> None:
    monkeypatch.setattr(main, "changed_files", lambda: changed)

    result = runner.invoke(app, ["fast", "--dry-run"])

    assert result.exit_code == 0, result.output
    assert result.stdout.splitlines() == expected


def git(root: Path, *args: str) -> None:
    # A fixed git command in a temporary repository, never a shell.
    subprocess.run(["git", "-C", str(root), *args], capture_output=True, check=True)  # noqa: S603, S607


def test_the_changed_files_are_the_edited_and_new_ones_not_the_deleted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", "/dev/null")
    monkeypatch.setenv("GIT_CONFIG_NOSYSTEM", "1")
    (tmp_path / "tools/cli").mkdir(parents=True)
    (tmp_path / "tools/cli/pyproject.toml").write_text("")
    for name in ("edited.py", "deleted.py", "same.py"):
        (tmp_path / name).write_text("x = 1\n")
    (tmp_path / ".gitignore").write_text("ignored.py\n")
    git(tmp_path, "init", "--quiet")
    git(tmp_path, "add", ".")
    git(tmp_path, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "x")
    (tmp_path / "edited.py").write_text("x = 2\n")
    (tmp_path / "deleted.py").unlink()
    (tmp_path / "new.py").write_text("x = 1\n")
    (tmp_path / "ignored.py").write_text("x = 1\n")
    monkeypatch.chdir(tmp_path)

    assert main.changed_files() == ["edited.py", "new.py"]


OWN_COMPOSE = (
    "docker compose --project-name waterline-own --file docker-compose.yml"
    " --file docker-compose.own.yml"
)
OWN_UP = f"{OWN_COMPOSE} up --detach --wait --build --renew-anon-volumes"
HOST_USER = f"{os.getuid()}:{os.getgid()}"
BACKUP = re.compile(
    rf"{re.escape(OWN_COMPOSE)} exec -T --user {HOST_USER} postgres sh -c "
    r"""'pg_dump -U "\$POSTGRES_USER" -d "\$POSTGRES_DB" -Fc -f """
    r"/backups/own-\d{8}-\d{6}\.dump'"
)
SEED_FLAGS = (
    "-e SEED_WORKSPACE_NAME -e SEED_WORKSPACE_SLUG -e SEED_EMAIL -e SEED_USERNAME -e SEED_NAME"
    " -e SEED_PASSWORD"
)


def dry_run(*args: str) -> list[str]:
    result = runner.invoke(app, [*args, "--dry-run"])
    assert result.exit_code == 0, result.output
    return result.output.splitlines()


OWN_MKDIRS = [f"mkdir -p {Path.home() / '.waterline/backups'}", "mkdir -p frontend/node_modules"]
OWN_FILE = Path(__file__).parents[3] / "docker-compose.own.yml"


def test_own_up_uses_its_own_project_on_first_start(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(steps, "own_volume_exists", lambda: False)

    assert dry_run("own", "up") == [*OWN_MKDIRS, OWN_UP]


def test_own_up_backs_the_database_up_first_when_it_exists(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(steps, "own_volume_exists", lambda: True)

    mkdir_backups, mkdir_modules, postgres, backup, full = dry_run("own", "up")

    assert [mkdir_backups, mkdir_modules] == OWN_MKDIRS
    assert postgres == f"{OWN_COMPOSE} up --detach --wait postgres"
    assert BACKUP.fullmatch(backup)
    assert full == OWN_UP


@pytest.mark.parametrize(
    "setting",
    [
        '- "127.0.0.1:8100:8000"',
        '- "127.0.0.1:5273:5173"',
        '- "127.0.0.1:5532:5432"',
        'DEMO_SEED_ENABLED: "false"',
        'API_DOCS_ENABLED: "false"',
        "- ${HOME}/.waterline/backups:/backups",
    ],
)
def test_the_own_compose_file_sets(setting: str) -> None:
    assert setting in OWN_FILE.read_text()


def test_the_own_api_migrate_and_worker_run_the_image_s_code_without_reload() -> None:
    lines = OWN_FILE.read_text().splitlines()
    text = "\n".join(line for line in lines if not line.lstrip().startswith("#"))

    assert "--reload" not in text
    assert text.count("volumes: !reset []") == 3  # api, migrate, worker


@pytest.mark.parametrize(("code", "exists"), [(0, True), (1, False), (None, False)])
def test_the_own_volume_is_found_by_docker(
    monkeypatch: pytest.MonkeyPatch, code: int | None, exists: bool
) -> None:
    asked: list[list[str]] = []

    def fake_run(cmd: list[str], **_kw: object) -> subprocess.CompletedProcess[bytes]:
        asked.append(cmd)
        if code is None:
            raise FileNotFoundError("docker")  # no docker installed
        return subprocess.CompletedProcess(cmd, code)

    monkeypatch.setattr(subprocess, "run", fake_run)

    assert steps.own_volume_exists() is exists
    assert asked == [["docker", "volume", "inspect", "waterline-own_postgres-data"]]


def test_own_down_stops_it_with_every_profile() -> None:
    assert dry_run("own", "down") == [f"{OWN_COMPOSE} --profile '*' down"]


@pytest.mark.parametrize("extra", ["-v", "--volumes", "postgres"])
def test_own_down_never_removes_volumes(extra: str) -> None:
    assert runner.invoke(app, ["own", "down", extra, "--dry-run"]).exit_code == 2


@pytest.mark.parametrize(
    "args",
    [
        ["up"],
        ["down", "-v"],
        ["seed"],
        ["admin", "token", "list"],
        ["migrate"],
        ["test"],
        ["e2e"],
        ["docs-screenshots"],
        ["manual-pass"],
    ],
    ids=" ".join,
)
def test_no_other_command_names_the_own_project(args: list[str]) -> None:
    assert "waterline-own" not in "\n".join(dry_run(*args))


def test_own_backup_writes_under_the_home_backups_dir() -> None:
    (line,) = dry_run("own", "backup")

    assert BACKUP.fullmatch(line)


def ran_steps(monkeypatch: pytest.MonkeyPatch) -> list[object]:
    ran: list[object] = []

    def record(steps_run: object, **_kw: object) -> None:
        ran.append(steps_run)

    monkeypatch.setattr(main, "run_steps", record)
    return ran


def test_up_makes_env_from_the_example_on_a_fresh_clone(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / ".env.example").write_text("POSTGRES_DB=waterline\n")
    monkeypatch.setattr(main, "find_repo_root", lambda: tmp_path)
    ran = ran_steps(monkeypatch)

    result = runner.invoke(app, ["up"])

    assert result.exit_code == 0, result.output
    assert (tmp_path / ".env").read_text() == "POSTGRES_DB=waterline\n"
    assert ran == [steps.up([])]


def test_up_leaves_an_existing_env_alone(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (tmp_path / ".env.example").write_text("POSTGRES_DB=waterline\n")
    (tmp_path / ".env").write_text("POSTGRES_DB=mine\n")
    monkeypatch.setattr(main, "find_repo_root", lambda: tmp_path)
    ran_steps(monkeypatch)

    result = runner.invoke(app, ["up"])

    assert result.exit_code == 0, result.output
    assert (tmp_path / ".env").read_text() == "POSTGRES_DB=mine\n"


def test_up_dry_run_makes_no_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (tmp_path / ".env.example").write_text("POSTGRES_DB=waterline\n")
    monkeypatch.setattr(main, "find_repo_root", lambda: tmp_path)

    dry_run("up")

    assert not (tmp_path / ".env").exists()


def test_own_restore_asks_first(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(steps, "OWN_BACKUPS", tmp_path)
    (tmp_path / "own-20261214-120000.dump").write_bytes(b"")
    monkeypatch.setattr(main, "_backup_name", lambda: "own-now.dump")
    ran = ran_steps(monkeypatch)

    result = runner.invoke(app, ["own", "restore", "own-20261214-120000.dump"], input="n\n")

    assert (
        "Restore own-20261214-120000.dump into the own instance? Its current data is replaced."
        in result.output
    )
    assert result.exit_code == 1
    assert ran == []

    result = runner.invoke(app, ["own", "restore", "own-20261214-120000.dump"], input="y\n")

    assert result.exit_code == 0, result.output
    assert ran == [steps.own_restore("own-20261214-120000.dump", "own-now.dump")]


def test_own_restore_stops_the_app_and_backs_up_before_it_restores(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(steps, "OWN_BACKUPS", tmp_path)
    (tmp_path / "own-1.dump").write_bytes(b"")

    stop, backup, *rest = dry_run("own", "restore", "own-1.dump")

    assert stop == f"{OWN_COMPOSE} stop api web"
    assert BACKUP.fullmatch(backup)
    assert rest == [
        f"{OWN_COMPOSE} exec -T --user {HOST_USER} postgres sh -c 'pg_restore --clean"
        """ --if-exists --create --exit-on-error --no-owner -U "$POSTGRES_USER" -d postgres"""
        " /backups/own-1.dump'",
        f"{OWN_COMPOSE} start api web",
    ]


def test_own_restore_quotes_the_file_name_for_the_container_shell() -> None:
    (_stop, _backup, restore, _start) = steps.own_restore("own copy;1.dump", "own-1.dump")
    (backup,) = steps.own_backup("own copy;1.dump")

    assert restore.cmd[-1].endswith(" /backups/'own copy;1.dump'")
    assert backup.cmd[-1].endswith(" -f /backups/'own copy;1.dump'")


@pytest.mark.parametrize("name", ["missing.dump", "../own-1.dump", "sub/own-1.dump"])
def test_own_restore_takes_only_a_backup_file_name(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, name: str
) -> None:
    monkeypatch.setattr(steps, "OWN_BACKUPS", tmp_path / "backups")
    (tmp_path / "backups/sub").mkdir(parents=True)
    (tmp_path / "own-1.dump").write_bytes(b"")
    (tmp_path / "backups/sub/own-1.dump").write_bytes(b"")
    ran = ran_steps(monkeypatch)

    result = runner.invoke(app, ["own", "restore", name, "--yes"])

    assert result.exit_code == 1
    assert f"No backup {name} in ~/.waterline/backups." in result.output
    assert ran == []


def test_seed_refuses_the_manual_pass(monkeypatch: pytest.MonkeyPatch) -> None:
    ran = ran_steps(monkeypatch)

    result = runner.invoke(app, ["seed", "--manual-pass"])

    assert result.exit_code == 1
    assert "The manual pass's data goes on its own stack: `uv run wl manual-pass`." in result.output
    assert ran == []


@pytest.mark.parametrize("flag", ["--demo", "--manual-pass"])
def test_own_seed_refuses_demo_and_manual_pass(monkeypatch: pytest.MonkeyPatch, flag: str) -> None:
    ran = ran_steps(monkeypatch)

    result = runner.invoke(app, ["own", "seed", flag])

    assert result.exit_code == 1
    assert "The own instance is never seeded with demo or manual-pass data." in result.output
    assert ran == []


def test_own_seed_creates_the_first_workspace_on_the_own_project() -> None:
    assert dry_run("own", "seed") == [
        f"{OWN_COMPOSE} run --rm {SEED_FLAGS} api python -m app.cli seed"
    ]


def test_own_admin_runs_the_cli_on_the_own_project() -> None:
    assert dry_run("own", "admin", "token", "list") == [
        f"{OWN_COMPOSE} run --rm api python -m app.cli token list"
    ]


def test_manual_pass_starts_and_seeds_the_e2e_stack(monkeypatch: pytest.MonkeyPatch) -> None:
    expected = [
        *E2E_DOWN,
        f"{E2E_COMPOSE} up --detach --wait --build",
        f"{E2E_COMPOSE} run --rm api python -m app.cli seed --manual-pass",
    ]
    assert dry_run("manual-pass") == expected

    def succeed(cmd: tuple[str, ...], **_kw: object) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(cmd, 0)

    monkeypatch.setattr(subprocess, "run", succeed)
    result = runner.invoke(app, ["manual-pass"])

    assert result.exit_code == 0, result.output
    assert result.stdout.splitlines() == [
        "The manual pass's stack is at http://manual-pass.localhost:5174. "
        "Remove it with `uv run wl manual-pass --down`."
    ]


def test_manual_pass_down_removes_the_e2e_stack() -> None:
    assert dry_run("manual-pass", "--down") == E2E_DOWN
