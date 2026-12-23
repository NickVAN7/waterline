"""PreToolUse hook: block Claude's file tools from editing generated files, committed migrations,
the pre-commit configuration (DL-30), git's own files (DL-31), the lockfiles, env files, Claude's
settings and hooks, the spec-test freeze list, and the spec tests it lists (DL-459, DL-465).

Reads the hook input (JSON) on stdin. Exit code 2 blocks the tool call and shows stderr to Claude;
exit code 0 lets the normal permission flow continue. With `WATERLINE_GUARDRAIL_EDIT=1` in the
session's environment, which only the owner can set, the settings and hooks may be edited.

Defends against an accidental edit by Claude's file tools; a `Bash` write is out of scope (the git
guard's model, DL-391).
"""

import json
import os
import sys
from itertools import pairwise
from pathlib import Path
from typing import Any

from hook_paths import git, repo_root

GENERATED_FILES = {
    "backend/openapi.json": "Change the backend API and run `uv run wl gen-client` instead.",
    "frontend/src/api/schema.d.ts": (
        "Change the backend API and run `uv run wl gen-client` instead."
    ),
}
MIGRATIONS_DIR = "backend/migrations/versions/"
OWNER_FILES = {
    ".pre-commit-config.yaml": (
        "It decides which checks run before each commit, so only the owner edits it (DL-30). "
        "Propose the change to the owner."
    ),
}
_LOCKFILE = (
    "Lockfiles change only through `uv lock`/`uv add` or `npm install`, which ask first (CODE-4)."
)
PROTECTED = {
    "uv.lock": _LOCKFILE,
    "backend/uv.lock": _LOCKFILE,
    "tools/cli/uv.lock": _LOCKFILE,
    "frontend/package-lock.json": _LOCKFILE,
    ".claude/spec-freeze.txt": "The spec-test freeze changes only through `uv run wl spec-freeze`.",
}
# Claude's guardrails (AGT-3): open only under the owner's override (DL-465).
GUARDRAILS = {
    ".claude/settings.json": (
        "Claude's permissions and hooks are the owner's (AGT-3). Propose the change to the owner."
    ),
}
HOOKS_DIR = ".claude/hooks/"
FREEZE_FILE = ".claude/spec-freeze.txt"
OVERRIDE = "WATERLINE_GUARDRAIL_EDIT"


def is_env_file(rel: str) -> bool:
    """`.env`, or `.env.<anything>` but the committed `.env.example`, at any depth (SEC-2)."""
    name = rel.rsplit("/", 1)[-1]
    return name == ".env" or (name.startswith(".env.") and name != ".env.example")


def frozen(root: Path) -> set[str]:
    """The freeze list's entries: its non-blank, non-comment lines; none without the file."""
    try:
        lines = (root / FREEZE_FILE).read_text().splitlines()
    except FileNotFoundError:
        return set()
    return {line.strip() for line in lines if line.strip() and not line.strip().startswith("#")}


def is_frozen(rel: str, entries: set[str]) -> bool:
    """`rel` is a listed file, or under a listed directory."""
    return any(rel == entry or rel.startswith(entry.rstrip("/") + "/") for entry in entries)


def is_git_internal(path: Path) -> bool:
    """Inside a `.git` directory (config, hooks, refs, everything), or a git config file
    outside it: `~/.gitconfig`, or one under a `.config/git` directory (DL-31)."""
    parts = path.parts
    under_config_git = any(a == ".config" and b == "git" for a, b in pairwise(parts))
    return ".git" in parts or ".gitconfig" in parts or under_config_git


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

    if is_git_internal(path):
        print(
            f"Blocked: {path} is git's own configuration, hooks, or data, which Claude never "
            "edits (DL-31). Use a git command the git guard allows, or ask the owner.",
            file=sys.stderr,
        )
        return 2

    root = repo_root(path)
    if root is None:
        return 0
    try:
        rel = path.relative_to(root.resolve()).as_posix()
    except ValueError:
        return 0

    if rel in OWNER_FILES:
        print(f"Blocked: {rel} is the owner's to edit. {OWNER_FILES[rel]}", file=sys.stderr)
        return 2

    if rel in PROTECTED:
        print(f"Blocked: {rel}. {PROTECTED[rel]}", file=sys.stderr)
        return 2

    if is_env_file(rel):
        print(
            f"Blocked: {rel}. Env files hold secrets; Claude never reads or edits them (SEC-2). "
            "Edit `.env.example` instead.",
            file=sys.stderr,
        )
        return 2

    if os.environ.get(OVERRIDE) != "1":
        if rel in GUARDRAILS:
            print(f"Blocked: {rel}. {GUARDRAILS[rel]}", file=sys.stderr)
            return 2
        if rel.startswith(HOOKS_DIR):
            print(
                f"Blocked: {rel}. The hooks are Claude's guardrails (AGT-3). "
                "Propose the change to the owner.",
                file=sys.stderr,
            )
            return 2

    if is_frozen(rel, frozen(root)):
        print(
            f"Blocked: {rel} is a frozen spec test for this checkpoint; changing it needs the "
            "owner's approval (CLAUDE.md, Always).",
            file=sys.stderr,
        )
        return 2

    if rel in GENERATED_FILES:
        # stderr is how a blocking hook tells Claude why.
        print(f"Blocked: {rel} is a generated file. {GENERATED_FILES[rel]}", file=sys.stderr)
        return 2

    if (
        rel.startswith(MIGRATIONS_DIR)
        and rel.endswith(".py")
        and git(root, "cat-file", "-e", f"HEAD:{rel}").returncode == 0
    ):
        print(
            f"Blocked: {rel} is a committed migration and must never be edited. "
            'Fix forward with a new migration: uv run wl backend migration "<message>".',
            file=sys.stderr,
        )
        return 2

    return 0


if __name__ == "__main__":
    sys.exit(main())
