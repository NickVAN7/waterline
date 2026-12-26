"""The overdue tech-debt check behind `wl check --closing <ID>` (S4-C2, H2): an open entry in
`docs/tech-debt.md` whose "Fix by" names the checkpoint being closed blocks its commit (the
`checkpoint` skill's "Tech debt due now")."""

import re

TECH_DEBT = "docs/tech-debt.md"
_FIELD = re.compile(
    r"^- \*\*(?P<name>[^*:]+):\*\*(?P<value>.*?)(?=^- \*\*|\Z)", re.MULTILINE | re.DOTALL
)


def overdue(text: str, checkpoint: str) -> list[str]:
    """The open entries whose "Fix by" starts with `checkpoint`, so `S4-C1` matches `S4-C1;` but
    not `S4-C13`, `S4-C1a`, or a re-target's `S4-C9; was S4-C1` (the owner, S4-C2 review; the
    docs tests' `fix_by_deadline` reads the same leading ID)."""
    leading = re.compile(rf"\s*{re.escape(checkpoint)}(?![\w-])")
    found: list[str] = []
    for entry in text.split("\n### TD-")[1:]:
        fields = {field["name"]: field["value"] for field in _FIELD.finditer(entry)}
        is_open = re.match(r" open\b", fields.get("Status", ""))
        if is_open and leading.match(fields.get("Fix by", "")):
            found.append(f"TD-{entry.split(':', 1)[0]}")
    return found
