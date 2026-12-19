"""The overdue tech-debt check (`wl check --closing`, S4-C2): an open entry due at the checkpoint
being closed is found, and nothing else is."""

import pytest

from waterline_cli.tech_debt import overdue


def entry(number: int, fix_by: str, status: str = "open") -> str:
    return (
        f"\n### TD-{number}: A shortcut\n- **Added:** S3-C1\n- **What:** something\n"
        f"- **Fix by:** {fix_by}\n- **Status:** {status}\n"
    )


def test_an_open_entry_due_now_is_overdue() -> None:
    text = "# Tech debt\n" + entry(1, "S4-C2; was Slice 4 (owner, Dec 9)")

    assert overdue(text, "S4-C2") == ["TD-1"]


@pytest.mark.parametrize("fix_by", ["S4-C2", "S4-C2 (the e2e split)", "S4-C2/S4-C3"])
def test_the_leading_id_matches(fix_by: str) -> None:
    assert overdue(entry(7, fix_by), "S4-C2") == ["TD-7"]


@pytest.mark.parametrize(
    ("fix_by", "checkpoint"),
    [
        ("S4-C2; was …", "S4-C21"),
        ("S4-C13", "S4-C1"),
        ("S4-C2a", "S4-C2"),
        ("Slice 4", "S4"),
        # A re-target keeps the old ID after `was`: it is no longer due there.
        ("S4-C9; was S4-C2 (owner, Dec 14)", "S4-C2"),
        ("S4-C16a (C16 split at S4-C0, owner)", "S4-C0"),
    ],
)
def test_a_longer_or_shorter_id_does_not_match(fix_by: str, checkpoint: str) -> None:
    assert overdue(entry(1, fix_by), checkpoint) == []


def test_a_resolved_entry_is_never_overdue() -> None:
    assert overdue(entry(1, "S4-C2", status="resolved in S4-C2"), "S4-C2") == []


def test_the_id_elsewhere_in_the_entry_does_not_count() -> None:
    text = (
        "\n### TD-3: S4-C2 named in the title\n- **What:** see S4-C2\n"
        "- **Fix by:** S4-C9\n- **Status:** open\n"
    )

    assert overdue(text, "S4-C2") == []


def test_every_overdue_entry_is_listed_in_order() -> None:
    text = entry(4, "S4-C2") + entry(5, "S4-C3") + entry(6, "S4-C2")

    assert overdue(text, "S4-C2") == ["TD-4", "TD-6"]
