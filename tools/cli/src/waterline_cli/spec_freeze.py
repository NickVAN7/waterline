"""The spec-test freeze list, `.claude/spec-freeze.txt` (DL-459): the spec tests the file tools
may not edit during their checkpoint, which `.claude/hooks/protect_files.py` reads."""

from pathlib import Path

FREEZE_FILE = Path(".claude/spec-freeze.txt")
HEADER = "# Spec tests frozen for this checkpoint (DL-459 / S4-C1); emptied by its commit."
SPEC_TESTS = ("backend", "tests")


class FreezeError(Exception):
    """A refused request, its message for the user."""


def entries(root: Path) -> set[str]:
    """The paths the freeze file lists now: its non-blank, non-comment lines."""
    path = root / FREEZE_FILE
    if not path.is_file():
        return set()
    lines = (line.strip() for line in path.read_text().splitlines())
    return {line for line in lines if line and not line.startswith("#")}


def content(root: Path, paths: list[Path], *, clear: bool) -> str:
    """The freeze file's new text: the header, then the sorted paths, the given ones (relative
    to the current directory) added to those already listed; with `clear`, the header only."""
    if clear == bool(paths):
        raise FreezeError("Give paths or --clear.")
    listed: set[str] = set() if clear else entries(root)
    for path in paths:
        full = path.resolve()
        try:
            rel = full.relative_to(root)
        except ValueError:
            rel = None
        # Under `backend/tests/`, not the folder itself, and present.
        if rel is None or rel.parts[:2] != SPEC_TESTS or len(rel.parts) < 3 or not full.exists():
            raise FreezeError(f"Not a spec test path: {path}")
        listed.add(rel.as_posix())
    return "".join(f"{line}\n" for line in [HEADER, *sorted(listed)])
