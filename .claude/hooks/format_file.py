"""PostToolUse hook: format a file after Claude edits it.

Backend Python files are formatted with the backend's ruff; the developer CLI's and the hooks'
Python with the CLI's ruff, from `tools/cli` (as `wl lint` checks them); frontend files with the
frontend's Prettier. Then the edited file alone is linted (ruff check, or ESLint for `.ts` and
`.vue`), and anything the linter reports is handed to Claude as `additionalContext` (S4-C2, H2).
Formatting and lint problems never block work: the pre-commit hooks and `wl check` are the gate.
"""

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

from hook_paths import repo_root

PRETTIER_SUFFIXES = {
    ".ts",
    ".tsx",
    ".js",
    ".mjs",
    ".cjs",
    ".vue",
    ".json",
    ".css",
    ".scss",
    ".html",
}
SKIP = {"backend/openapi.json", "frontend/src/api/schema.d.ts"}
CLI_PYTHON = ("tools/cli/", ".claude/hooks/")
ESLINT_SUFFIXES = {".ts", ".vue"}
REPORT_LINES = 40

type Command = tuple[list[str], Path]


def run(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    # Only the fixed formatter and linter commands built in main(), never a shell.
    return subprocess.run(  # noqa: S603
        cmd, cwd=cwd, capture_output=True, text=True, check=False, timeout=50
    )


def report(rel: str, output: str) -> None:
    """Hand the linter's output to Claude: a PostToolUse hook's stderr reaches it only on exit 2,
    which would block, so the text goes in the JSON's `additionalContext`."""
    lines = output.strip().splitlines()[:REPORT_LINES]
    text = "\n".join([f"Lint errors in {rel} (not blocking; fix before the commit):", *lines])
    output_json = {
        "hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": text}
    }
    print(json.dumps(output_json))


def main() -> int:
    try:
        data: dict[str, Any] = json.load(sys.stdin)
    except json.JSONDecodeError:
        return 0

    tool_input: dict[str, Any] = data.get("tool_input") or {}
    file_path = tool_input.get("file_path")
    if not file_path:
        return 0
    path = Path(file_path)
    if not path.is_absolute():
        path = Path(data.get("cwd") or ".") / path
    path = path.resolve()
    if not path.is_file():
        return 0

    root = repo_root(path)
    if root is None:
        return 0
    try:
        rel = path.relative_to(root.resolve()).as_posix()
    except ValueError:
        return 0
    if rel in SKIP:
        return 0

    ruff = ["uv", "run", "--quiet", "ruff"]
    lint: Command | None = None
    try:
        if rel.startswith("backend/") and path.suffix == ".py":
            run([*ruff, "format", str(path)], cwd=root / "backend")
            lint = ([*ruff, "check", "--quiet", str(path)], root / "backend")
        elif rel.startswith(CLI_PYTHON) and path.suffix == ".py":
            run([*ruff, "format", str(path)], cwd=root / "tools/cli")
            lint = ([*ruff, "check", "--quiet", str(path)], root / "tools/cli")
        elif (
            rel.startswith("frontend/")
            and path.suffix in PRETTIER_SUFFIXES
            and (root / "frontend" / "node_modules").is_dir()
        ):
            frontend = root / "frontend"
            run(["npx", "--no-install", "prettier", "--write", str(path)], cwd=frontend)
            if path.suffix in ESLINT_SUFFIXES and (frontend / "node_modules/.bin/eslint").is_file():
                lint = (["npx", "--no-install", "eslint", str(path)], frontend)
        if lint is not None:
            result = run(*lint)
            if (result.stdout + result.stderr).strip():
                report(rel, result.stdout + result.stderr)
    except (OSError, subprocess.TimeoutExpired):
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
