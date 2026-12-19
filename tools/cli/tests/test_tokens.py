"""`wl tokens` (S4-C5, R5.10): the session transcripts' token counts, each message once, per
agent type, from a point in time."""

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest
from typer.testing import CliRunner

from waterline_cli import main
from waterline_cli.tokens import count, parse_since, transcripts_dir

START = datetime(2026, 12, 15, tzinfo=UTC)


def line(message_id: str, timestamp: str, usage: tuple[int, int, int, int]) -> str:
    keys = (
        "input_tokens",
        "cache_creation_input_tokens",
        "cache_read_input_tokens",
        "output_tokens",
    )
    message = {"id": message_id, "usage": dict(zip(keys, usage, strict=True))}
    return json.dumps({"type": "assistant", "timestamp": timestamp, "message": message})


def write_subagent(folder: Path, name: str, agent_type: str, lines: list[str]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"agent-{name}.jsonl").write_text("\n".join(lines) + "\n")
    (folder / f"agent-{name}.meta.json").write_text(json.dumps({"agentType": agent_type}))


@pytest.fixture
def transcripts(tmp_path: Path) -> Path:
    user = json.dumps({"type": "user", "timestamp": "2026-12-15T09:00:00.000Z", "message": {}})
    main_lines = [
        line("old", "2026-12-14T23:59:59.999Z", (1000, 1000, 1000, 1000)),
        user,
        line("a", "2026-12-15T00:00:00.000Z", (1, 20, 300, 4)),
        line("a", "2026-12-15T00:00:01.000Z", (1, 20, 300, 5)),
        line("b", "2026-12-15T10:00:00.000Z", (2, 30, 400, 6)),
    ]
    (tmp_path / "s1.jsonl").write_text("\n".join(main_lines) + "\n")
    # A resumed session's transcript repeats the earlier one's messages.
    (tmp_path / "s2.jsonl").write_text(main_lines[-1] + "\n")
    subagents = tmp_path / "s1" / "subagents"
    late = "2026-12-15T11:00:00.000Z"
    write_subagent(subagents, "x", "ui-reviewer", [line("c", late, (7, 0, 0, 1))])
    write_subagent(subagents, "y", "builder", [line("d", late, (10, 0, 0, 2))])
    write_subagent(subagents, "z", "builder", [line("e", late, (20, 0, 0, 3))])
    return tmp_path


def test_counts_each_message_once_by_agent_type(transcripts: Path) -> None:
    assert count(transcripts, START) == {
        # Message a's last line is the complete one.
        "main": {"input": 3, "cache_creation": 50, "cache_read": 700, "output": 11},
        "builder": {"input": 30, "cache_creation": 0, "cache_read": 0, "output": 5},
        "ui-reviewer": {"input": 7, "cache_creation": 0, "cache_read": 0, "output": 1},
    }


def test_an_agent_with_nothing_since_the_start_is_left_out(transcripts: Path) -> None:
    assert count(transcripts, datetime(2026, 12, 15, 11, 0, 1, tzinfo=UTC)) == {
        "main": {"input": 0, "cache_creation": 0, "cache_read": 0, "output": 0}
    }


# The last: cut inside a character of several bytes.
@pytest.mark.parametrize("cut_off", [b"\0" * 20, b'{"type": "assis', "{…".encode()[:-1]])
def test_a_line_cut_off_mid_write_is_skipped(transcripts: Path, cut_off: bytes) -> None:
    whole = count(transcripts, START)
    with (transcripts / "s1.jsonl").open("ab") as transcript:
        transcript.write(cut_off)

    assert count(transcripts, START) == whole


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("2026-12-15", START),
        ("2026-12-15T08:30", datetime(2026, 12, 15, 8, 30, tzinfo=UTC)),
        ("2026-12-15T08:30:00-05:00", datetime(2026, 12, 15, 13, 30, tzinfo=UTC)),
    ],
)
def test_since_is_utc_unless_it_names_an_offset(text: str, expected: datetime) -> None:
    assert parse_since(text) == expected


def test_the_transcripts_folder_is_named_after_the_repo_path() -> None:
    expected = Path.home() / ".claude/projects/-home-ella-code-waterline"
    assert transcripts_dir(Path("/home/ella/code/waterline")) == expected


def use_folder(monkeypatch: pytest.MonkeyPatch, transcripts: Path) -> None:
    def folder(_root: Path) -> Path:
        return transcripts

    monkeypatch.setattr(main, "transcripts_dir", folder)


def test_json_prints_the_rows_and_their_total(
    transcripts: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    use_folder(monkeypatch, transcripts)

    result = CliRunner().invoke(main.app, ["tokens", "2026-12-15", "--json"])

    assert result.exit_code == 0, result.output
    printed = json.loads(result.output)
    assert printed["since"] == "2026-12-15T00:00:00+00:00"
    assert [row["agent"] for row in printed["rows"]] == ["main", "builder", "ui-reviewer"]
    assert printed["total"] == {
        "input": 40,
        "cache_creation": 50,
        "cache_read": 700,
        "output": 17,
    }


def test_the_table_ends_with_the_total(transcripts: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    use_folder(monkeypatch, transcripts)

    result = CliRunner().invoke(main.app, ["tokens", "2026-12-15"])

    rows = [text.split() for text in result.output.splitlines()]
    assert rows[0] == ["input", "cache_creation", "cache_read", "output"]
    assert rows[1] == ["main", "3", "50", "700", "11"]
    assert rows[-1] == ["total", "40", "50", "700", "17"]


def test_a_since_that_is_no_date_is_refused() -> None:
    result = CliRunner().invoke(main.app, ["tokens", "yesterday"])

    assert result.exit_code == 1
    assert "yesterday" in result.output


def test_dry_run_names_the_folder_and_reads_nothing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    use_folder(monkeypatch, tmp_path / "missing")

    result = CliRunner().invoke(main.app, ["tokens", "2026-12-15", "--dry-run"])

    assert result.output == f"read {tmp_path / 'missing'}\n"


def test_a_missing_transcripts_folder_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    use_folder(monkeypatch, tmp_path / "missing")

    result = CliRunner().invoke(main.app, ["tokens", "2026-12-15"])

    assert result.exit_code == 1
    assert "No transcripts in" in result.output
