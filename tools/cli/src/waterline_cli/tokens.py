"""Token counts behind `wl tokens <since>` (S4-C5, R5.10): what the main sessions and each
subagent type used, read from Claude Code's transcripts for this repository."""

import json
from collections.abc import Iterable
from datetime import UTC, datetime
from pathlib import Path

_FIELDS = {
    "input": "input_tokens",
    "cache_creation": "cache_creation_input_tokens",
    "cache_read": "cache_read_input_tokens",
    "output": "output_tokens",
}
type Counts = dict[str, int]


def transcripts_dir(root: Path) -> Path:
    return Path.home() / ".claude" / "projects" / str(root).replace("/", "-")


def parse_since(text: str) -> datetime:
    """An ISO date (UTC midnight) or datetime (UTC unless it names an offset)."""
    since = datetime.fromisoformat(text)
    return since if since.tzinfo else since.replace(tzinfo=UTC)


def total(rows: Iterable[Counts]) -> Counts:
    rows = list(rows)
    return {name: sum(row[name] for row in rows) for name in _FIELDS}


def count(folder: Path, since: datetime) -> dict[str, Counts]:
    """The tokens of every message since `since`: `main`, then each agent type by name."""
    seen: set[str] = set()
    agents = {"main": total([])}
    for path in sorted(folder.glob("*.jsonl")):
        agents["main"] = total([agents["main"], *_messages(path, since, seen)])
    subagents: dict[str, Counts] = {}
    for path in sorted(folder.glob("*/subagents/agent-*.jsonl")):
        agent = json.loads(path.with_suffix(".meta.json").read_text())["agentType"]
        if messages := _messages(path, since, seen):
            subagents[agent] = total([subagents.get(agent, total([])), *messages])
    return agents | dict(sorted(subagents.items()))


def _messages(path: Path, since: datetime, seen: set[str]) -> list[Counts]:
    """A transcript's messages not in `seen` (a resumed session repeats them), which they join.
    A message's lines repeat its usage; the last is the complete one."""
    usages: dict[str, Counts] = {}
    with path.open("rb") as lines:
        for line in lines:
            try:
                record = json.loads(line)
            except ValueError:  # Cut off mid-write: a crash, or a session still running.
                continue
            if record["type"] != "assistant" or datetime.fromisoformat(record["timestamp"]) < since:
                continue
            message = record["message"]
            if message["id"] not in seen:
                usages[message["id"]] = {
                    name: message["usage"].get(field, 0) for name, field in _FIELDS.items()
                }
    seen.update(usages)
    return list(usages.values())
