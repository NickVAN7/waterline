"""The overdue tech-debt check behind `wl check --closing <ID>` (S4-C2, H2): an open entry in
`docs/tech-debt.md` whose "Fix by" names the checkpoint being closed blocks its commit (the
`checkpoint` skill's "Tech debt due now")."""

import re

TECH_DEBT = "docs/tech-debt.md"
_FIX_BY = re.compile(r"^- \*\*Fix by:\*\*(.*?)(?=^- \*\*|\Z)", re.M | re.S)
_OPEN = re.compile(r"^- \*\*Status:\*\* open\b", re.M)


def overdue(text: str, checkpoint: str) -> list[str]:
    """The open entries whose "Fix by" starts with `checkpoint`, so `S4-C1` matches `S4-C1;` but
    not `S4-C13`, `S4-C1a`, or a re-target's `S4-C9; was S4-C1` (the owner, S4-C2 review; the
    docs tests' `fix_by_deadline` reads the same leading ID)."""
    leading = re.compile(rf"\s*{re.escape(checkpoint)}(?![\w-])")
    found: list[str] = []
    for entry in text.split("\n### TD-")[1:]:
        fix_by = _FIX_BY.search(entry)
        if _OPEN.search(entry) and fix_by and leading.match(fix_by[1]):
            found.append(f"TD-{entry.split(':', 1)[0]}")
    return found
