"""The format hook (.claude/hooks/format_file.py): after Claude edits a file, it runs the formatter
that `wl lint` checks that file with, then lints that file alone and hands Claude what the linter
reports, and never blocks the edit (build plan, "Claude configuration": Hooks; S4-C2)."""

import io
import json
import os
import runpy
import subprocess
import sys
from pathlib import Path

import format_file
import pytest

type Call = tuple[tuple[str, ...], Path]

RUFF = ("uv", "run", "--quiet", "ruff", "format")
RUFF_CHECK = ("uv", "run", "--quiet", "ruff", "check", "--quiet")
PRETTIER = ("npx", "--no-install", "prettier", "--write")
ESLINT = ("npx", "--no-install", "eslint")


@pytest.fixture
def repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """An empty git repository; global and system git config ignored."""
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", "/dev/null")
    monkeypatch.setenv("GIT_CONFIG_NOSYSTEM", "1")
    root = tmp_path / "repo"
    subprocess.run(["git", "init", "--quiet", str(root)], capture_output=True, check=True)
    return root.resolve()


@pytest.fixture
def calls(monkeypatch: pytest.MonkeyPatch) -> list[Call]:
    """The formatter and linter commands the hook runs, recorded instead of run; each reports
    nothing."""
    recorded: list[Call] = []

    def record(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
        recorded.append((tuple(cmd), cwd))
        return subprocess.CompletedProcess(cmd, 0, "", "")

    monkeypatch.setattr(format_file, "run", record)
    return recorded


def make(repo: Path, rel: str) -> Path:
    path = repo / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("x = 1\n")
    return path


def run_hook(monkeypatch: pytest.MonkeyPatch, stdin: str) -> int:
    monkeypatch.setattr("sys.stdin", io.StringIO(stdin))
    return format_file.main()


def edit(file_path: str | Path, cwd: Path | None = None) -> str:
    data: dict[str, object] = {"tool_name": "Edit", "tool_input": {"file_path": str(file_path)}}
    if cwd is not None:
        data["cwd"] = str(cwd)
    return json.dumps(data)


def test_backend_python_is_formatted_with_the_backends_ruff(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    path = make(repo, "backend/app/main.py")

    assert run_hook(monkeypatch, edit(path)) == 0
    assert calls == [
        ((*RUFF, str(path)), repo / "backend"),
        ((*RUFF_CHECK, str(path)), repo / "backend"),
    ]


@pytest.mark.parametrize(
    "rel", ["tools/cli/src/waterline_cli/main.py", ".claude/hooks/guard_git.py"]
)
def test_cli_and_hook_python_is_formatted_with_the_clis_ruff(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch, rel: str
) -> None:
    path = make(repo, rel)

    assert run_hook(monkeypatch, edit(path)) == 0
    assert calls == [
        ((*RUFF, str(path)), repo / "tools/cli"),
        ((*RUFF_CHECK, str(path)), repo / "tools/cli"),
    ]


@pytest.mark.parametrize("rel", ["setup.py", "docs/spikes/probe.py", ".claude/skills/x/run.py"])
def test_python_outside_the_three_projects_is_left_alone(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch, rel: str
) -> None:
    assert run_hook(monkeypatch, edit(make(repo, rel))) == 0
    assert calls == []


@pytest.mark.parametrize("rel", ["tools/cli/README.md", ".claude/hooks/notes.txt"])
def test_non_python_files_in_the_cli_and_hooks_are_left_alone(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch, rel: str
) -> None:
    assert run_hook(monkeypatch, edit(make(repo, rel))) == 0
    assert calls == []


def test_frontend_files_are_formatted_with_prettier_once_installed(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    (repo / "frontend/node_modules").mkdir(parents=True)
    path = make(repo, "frontend/src/main.ts")

    assert run_hook(monkeypatch, edit(path)) == 0
    assert calls == [((*PRETTIER, str(path)), repo / "frontend")]


def test_frontend_code_is_linted_with_eslint_once_installed(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    make(repo, "frontend/node_modules/.bin/eslint")
    path = make(repo, "frontend/src/App.vue")

    assert run_hook(monkeypatch, edit(path)) == 0
    assert calls == [
        ((*PRETTIER, str(path)), repo / "frontend"),
        ((*ESLINT, str(path)), repo / "frontend"),
    ]


def test_eslint_is_skipped_without_its_binary(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    (repo / "frontend/node_modules").mkdir(parents=True)

    assert run_hook(monkeypatch, edit(make(repo, "frontend/src/App.vue"))) == 0
    assert [cmd[:3] for cmd, _ in calls] == [PRETTIER[:3]]


def test_frontend_files_eslint_does_not_lint_are_only_formatted(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    make(repo, "frontend/node_modules/.bin/eslint")
    path = make(repo, "frontend/src/styles/app.css")

    assert run_hook(monkeypatch, edit(path)) == 0
    assert calls == [((*PRETTIER, str(path)), repo / "frontend")]


def lint_output(output: str) -> object:
    """A `run` whose linter call prints `output`; the formatter prints nothing."""

    def fake(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
        linting = "check" in cmd or "eslint" in cmd
        return subprocess.CompletedProcess(cmd, 1 if linting else 0, output if linting else "", "")

    return fake


def test_what_the_linter_reports_is_handed_to_claude_without_blocking(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(
        format_file, "run", lint_output("app/x.py:1:8: F401 `os` imported but unused\n")
    )

    assert run_hook(monkeypatch, edit(make(repo, "backend/app/x.py"))) == 0
    hook_output = json.loads(capsys.readouterr().out)["hookSpecificOutput"]
    assert hook_output["hookEventName"] == "PostToolUse"
    assert hook_output["additionalContext"].splitlines() == [
        "Lint errors in backend/app/x.py (not blocking; fix before the commit):",
        "app/x.py:1:8: F401 `os` imported but unused",
    ]


def test_a_long_lint_report_is_cut_to_its_first_40_lines(
    repo: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    errors = "".join(f"line {n}\n" for n in range(1, 61))
    monkeypatch.setattr(format_file, "run", lint_output(errors))

    assert run_hook(monkeypatch, edit(make(repo, "tools/cli/x.py"))) == 0
    context = json.loads(capsys.readouterr().out)["hookSpecificOutput"]["additionalContext"]
    assert context.splitlines()[1:] == [f"line {n}" for n in range(1, 41)]


def test_a_clean_file_prints_nothing(
    repo: Path,
    calls: list[Call],
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    assert run_hook(monkeypatch, edit(make(repo, "backend/app/x.py"))) == 0
    assert capsys.readouterr() == ("", "")


def test_frontend_files_are_left_alone_without_node_modules(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    assert run_hook(monkeypatch, edit(make(repo, "frontend/src/main.ts"))) == 0
    assert calls == []


def test_frontend_files_prettier_does_not_format_are_left_alone(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    (repo / "frontend/node_modules").mkdir(parents=True)

    assert run_hook(monkeypatch, edit(make(repo, "frontend/README.md"))) == 0
    assert calls == []


def test_the_generated_client_types_are_never_formatted(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    # backend/openapi.json is in SKIP too, but no branch formats backend JSON to test it against.
    (repo / "frontend/node_modules").mkdir(parents=True)

    assert run_hook(monkeypatch, edit(make(repo, "frontend/src/api/schema.d.ts"))) == 0
    assert calls == []


def test_a_relative_path_is_read_from_the_sessions_directory(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    path = make(repo, ".claude/hooks/protect_files.py")

    assert run_hook(monkeypatch, edit("hooks/protect_files.py", cwd=repo / ".claude")) == 0
    assert calls[0] == ((*RUFF, str(path)), repo / "tools/cli")


def test_a_file_outside_any_repository_is_left_alone(
    tmp_path: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GIT_CEILING_DIRECTORIES", str(tmp_path))
    path = tmp_path / "loose" / "tools/cli/x.py"
    path.parent.mkdir(parents=True)
    path.write_text("x = 1\n")

    assert run_hook(monkeypatch, edit(path)) == 0
    assert calls == []


def test_a_missing_file_is_left_alone(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    assert run_hook(monkeypatch, edit(repo / "backend/gone.py")) == 0
    assert calls == []


@pytest.mark.parametrize(
    "stdin", ["not json", json.dumps({"tool_input": {}}), json.dumps({"tool_input": None})]
)
def test_input_without_a_file_is_ignored(
    calls: list[Call], monkeypatch: pytest.MonkeyPatch, stdin: str
) -> None:
    assert run_hook(monkeypatch, stdin) == 0
    assert calls == []


@pytest.mark.parametrize("error", [OSError("uv not found"), subprocess.TimeoutExpired(["uv"], 50)])
def test_a_formatter_that_fails_never_blocks_the_edit(
    repo: Path, monkeypatch: pytest.MonkeyPatch, error: Exception
) -> None:
    def fail(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
        raise error

    monkeypatch.setattr(format_file, "run", fail)

    assert run_hook(monkeypatch, edit(make(repo, "tools/cli/src/x.py"))) == 0


def test_a_path_resolved_outside_its_repository_root_is_left_alone(
    repo: Path, calls: list[Call], monkeypatch: pytest.MonkeyPatch
) -> None:
    # git reports a root the path isn't under (e.g. a worktree's root on another mount).
    def elsewhere(_path: Path) -> Path:
        return repo / "elsewhere"

    monkeypatch.setattr(format_file, "repo_root", elsewhere)

    assert run_hook(monkeypatch, edit(make(repo, "tools/cli/x.py"))) == 0
    assert calls == []


def test_the_script_runs_main(repo: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(edit(repo / "missing.py")))

    with pytest.raises(SystemExit) as exit_info:
        runpy.run_path(format_file.__file__, run_name="__main__")

    assert exit_info.value.code == 0


def test_the_hook_runs_as_claude_code_runs_it(repo: Path, tmp_path: Path) -> None:
    # A separate interpreter with no PYTHONPATH, from another directory: `hook_paths` imports only
    # because Python puts the script's own directory on the path.
    env = {key: value for key, value in os.environ.items() if key != "PYTHONPATH"}
    result = subprocess.run(
        [sys.executable, format_file.__file__],
        input=edit(repo / "missing.py"),
        capture_output=True,
        text=True,
        cwd=tmp_path,
        env=env,
        check=False,
    )

    assert (result.returncode, result.stderr) == (0, "")


def test_run_calls_the_formatter_in_the_given_directory(tmp_path: Path) -> None:
    result = format_file.run(["sh", "-c", "touch ran; echo out"], cwd=tmp_path)

    assert (tmp_path / "ran").is_file()
    assert result.stdout == "out\n"
