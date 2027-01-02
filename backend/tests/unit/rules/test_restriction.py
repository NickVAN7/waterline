"""Data restriction rules (design-doc §3.1, "Data restriction"; build plan, "Restriction &
export control"; DL-82; DL-134; testing-strategy, "Effective restriction"):

- `effective(item, project)`: the stricter of the item's and the project's levels, plus the union
  of their categories. Levels rank None (null) → Internal → Confidential, and None is treated
  like Internal for every rule.
- `strictest(project, items)`: the strictest effective restriction among the project and the
  exported rows, which marks a CSV export (§3.1, "What the labels control"; DL-488).
- `change(old, new)`: a higher level or an added category raises; a lower level or a removed
  category lowers; a change can do both, or neither. None ranks as Internal for these rules
  (DL-82), so a change between them is neither.
- `needed_rights(kind, raise_, lower)`: a raise needs the raise action, a lower the lower
  action, a change that does both needs both; one that does neither (the restriction already
  held included) needs either, so the raise action: lower is never granted without raise
  (§3.1, "Who sets it"; DL-82).
"""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.enums import RestrictionCategory, RestrictionLevel
from app.rules.restriction import (
    Change,
    Restriction,
    change,
    effective,
    needed_rights,
    strictest,
)

INTERNAL = RestrictionLevel.INTERNAL
CONFIDENTIAL = RestrictionLevel.CONFIDENTIAL

FINANCIAL = RestrictionCategory.FINANCIAL
PROPRIETARY = RestrictionCategory.PROPRIETARY
PII = RestrictionCategory.PII
EXPORT_CONTROLLED = RestrictionCategory.EXPORT_CONTROLLED

# The independent oracle: design-doc §3.1's level order, None treated like Internal.
RANK: dict[RestrictionLevel | None, int] = {
    None: 1,
    INTERNAL: 1,
    CONFIDENTIAL: 2,
}

# The exact effective level: the same order with None below Internal, so None wins only against
# None (§3.1: "None with Internal is Internal", owner, Oct 12, 2026).
STRICTNESS: dict[RestrictionLevel | None, int] = {
    None: 0,
    INTERNAL: 1,
    CONFIDENTIAL: 2,
}


def c(level: RestrictionLevel | None, *categories: RestrictionCategory) -> Restriction:
    return Restriction(level=level, categories=frozenset(categories))


levels = st.sampled_from([None, INTERNAL, CONFIDENTIAL])
category_sets = st.frozensets(st.sampled_from(list(RestrictionCategory)))
restrictions = st.builds(Restriction, level=levels, categories=category_sets)


# --- effective(item, project) -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("item_level", "project_level", "expected"),
    [
        (None, None, None),
        (INTERNAL, INTERNAL, INTERNAL),
        (CONFIDENTIAL, INTERNAL, CONFIDENTIAL),
        (INTERNAL, CONFIDENTIAL, CONFIDENTIAL),
        (CONFIDENTIAL, CONFIDENTIAL, CONFIDENTIAL),
        (CONFIDENTIAL, None, CONFIDENTIAL),
        (None, CONFIDENTIAL, CONFIDENTIAL),
        # §3.1: "None with Internal is Internal" (owner decision, Oct 12, 2026).
        (None, INTERNAL, INTERNAL),
        (INTERNAL, None, INTERNAL),
    ],
)
def test_the_effective_level_is_the_stricter_of_the_two(
    item_level: RestrictionLevel | None,
    project_level: RestrictionLevel | None,
    expected: RestrictionLevel | None,
) -> None:
    """§3.1: "the stricter of the item's and the project's levels"."""
    assert effective(c(item_level), c(project_level)).level == expected


@pytest.mark.parametrize(
    ("item", "project", "expected"),
    [
        (c(None), c(None), frozenset[RestrictionCategory]()),
        (c(None, PII), c(None), frozenset({PII})),
        (c(None), c(None, FINANCIAL), frozenset({FINANCIAL})),
        (c(None, PII), c(None, FINANCIAL), frozenset({PII, FINANCIAL})),
        (c(None, PII, PROPRIETARY), c(None, PII), frozenset({PII, PROPRIETARY})),
        (c(None, PII), c(None, EXPORT_CONTROLLED), frozenset({PII, EXPORT_CONTROLLED})),
    ],
)
def test_the_effective_categories_are_the_union_of_both(
    item: Restriction, project: Restriction, expected: frozenset[RestrictionCategory]
) -> None:
    """§3.1: "plus the union of their categories"."""
    assert effective(item, project).categories == expected


@pytest.mark.parametrize(
    ("item", "project", "expected"),
    [
        (c(None, PII), c(INTERNAL, FINANCIAL), c(INTERNAL, PII, FINANCIAL)),
        (
            c(INTERNAL, PROPRIETARY),
            c(None, EXPORT_CONTROLLED),
            c(INTERNAL, PROPRIETARY, EXPORT_CONTROLLED),
        ),
    ],
)
def test_none_with_internal_is_internal_with_both_categories(
    item: Restriction, project: Restriction, expected: Restriction
) -> None:
    """§3.1: "None with Internal is Internal" (owner decision, Oct 12, 2026), in both
    orders, with the union of the categories."""
    assert effective(item, project) == expected


def test_an_item_cannot_go_below_its_projects_restriction() -> None:
    """§3.1: content items "can raise the level and add categories, never go below the
    project's"."""
    assert effective(c(INTERNAL), c(CONFIDENTIAL, PII, FINANCIAL)) == c(
        CONFIDENTIAL, PII, FINANCIAL
    )


@given(item=restrictions, project=restrictions)
def test_effective_is_never_lower_than_the_project_and_keeps_its_categories(
    item: Restriction, project: Restriction
) -> None:
    """testing-strategy, "Effective restriction" (Hypothesis property): never lower than the
    project's level, and its categories are always a superset of the project's."""
    result = effective(item, project)

    assert RANK[result.level] >= RANK[project.level]
    assert result.categories >= project.categories


@given(item=restrictions, project=restrictions)
def test_effective_is_exactly_the_stricter_level_with_exactly_the_union(
    item: Restriction, project: Restriction
) -> None:
    """§3.1: exactly the stricter level (None only with None; with Internal it is Internal,
    owner decision Oct 12, 2026), and exactly the union of the categories."""
    result = effective(item, project)

    assert result.level == max(item.level, project.level, key=STRICTNESS.__getitem__)
    assert result.categories == item.categories | project.categories


# --- strictest(project, items) ------------------------------------------------------------------


@pytest.mark.parametrize(
    "project",
    [
        c(None),
        c(INTERNAL),
        c(CONFIDENTIAL),
        c(None, EXPORT_CONTROLLED),
        c(CONFIDENTIAL, PII, FINANCIAL),
    ],
)
def test_strictest_is_the_projects_alone_with_no_items(project: Restriction) -> None:
    """DL-488: the project counts itself, so an export with no rows carries its restriction."""
    assert strictest(project, []) == project


@pytest.mark.parametrize(
    ("project_level", "item_levels", "expected"),
    [
        # The strictest item wins, wherever it is among the rows.
        (None, [CONFIDENTIAL, INTERNAL, None], CONFIDENTIAL),
        (None, [INTERNAL, CONFIDENTIAL, None], CONFIDENTIAL),
        (None, [None, INTERNAL, CONFIDENTIAL], CONFIDENTIAL),
        (INTERNAL, [INTERNAL, CONFIDENTIAL], CONFIDENTIAL),
        # No item is Confidential: neither is the result.
        (INTERNAL, [INTERNAL, INTERNAL], INTERNAL),
        # §3.1: "None with Internal is Internal", from either side.
        (None, [None, INTERNAL, None], INTERNAL),
        (INTERNAL, [None, None], INTERNAL),
        # The project is stricter than every item.
        (CONFIDENTIAL, [None, INTERNAL], CONFIDENTIAL),
    ],
)
def test_the_strictest_level_among_the_project_and_the_items_wins(
    project_level: RestrictionLevel | None,
    item_levels: list[RestrictionLevel | None],
    expected: RestrictionLevel | None,
) -> None:
    """DL-488: "the strictest effective restriction among the project and the exported rows"."""
    assert strictest(c(project_level), [c(level) for level in item_levels]).level == expected


@pytest.mark.parametrize(
    ("project", "items", "expected"),
    [
        (c(None), [c(None, PII), c(None, FINANCIAL)], frozenset({PII, FINANCIAL})),
        (c(None, EXPORT_CONTROLLED), [c(None), c(None)], frozenset({EXPORT_CONTROLLED})),
        (
            c(None, EXPORT_CONTROLLED),
            [c(None, PII), c(None), c(None, PII, PROPRIETARY)],
            frozenset({EXPORT_CONTROLLED, PII, PROPRIETARY}),
        ),
    ],
)
def test_the_strictest_categories_are_the_union_of_the_projects_and_every_items(
    project: Restriction, items: list[Restriction], expected: frozenset[RestrictionCategory]
) -> None:
    """DL-488: the header carries "every category"; §3.1: "the union of their categories"."""
    assert strictest(project, items).categories == expected


def test_strictest_takes_the_level_and_the_categories_from_different_items() -> None:
    """§3.1: the level and the categories are independent, so a less strict item's category
    stays beside another's level."""
    assert strictest(c(None), [c(CONFIDENTIAL), c(INTERNAL, PII)]) == c(CONFIDENTIAL, PII)


def test_strictest_of_none_and_none_is_none() -> None:
    """R0k.3: with nothing restricted there is nothing to mark."""
    assert strictest(c(None), [c(None), c(None)]) == c(None)


@given(project=restrictions, items=st.lists(restrictions))
def test_strictest_is_exactly_the_highest_level_with_exactly_every_category(
    project: Restriction, items: list[Restriction]
) -> None:
    """DL-488, for any rows, read once (`items` is any iterable, so an iterator too)."""
    result = strictest(project, iter(items))

    everything = [project, *items]
    assert result.level == max((r.level for r in everything), key=STRICTNESS.__getitem__)
    assert result.categories == frozenset().union(*(r.categories for r in everything))


# --- change(old, new) ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("old", "new", "expected"),
    [
        # A higher level raises (§3.1, build plan: "a higher level").
        (c(INTERNAL), c(CONFIDENTIAL), Change(raises=True, lowers=False)),
        (c(None), c(CONFIDENTIAL), Change(raises=True, lowers=False)),
        # A lower level lowers.
        (c(CONFIDENTIAL), c(INTERNAL), Change(raises=False, lowers=True)),
        (c(CONFIDENTIAL), c(None), Change(raises=False, lowers=True)),
        # None ranks as Internal (DL-82): a change between them is neither.
        (c(None), c(INTERNAL), Change(raises=False, lowers=False)),
        (c(INTERNAL), c(None), Change(raises=False, lowers=False)),
        # The restriction already held is neither (DL-82).
        (c(None), c(None), Change(raises=False, lowers=False)),
        (c(INTERNAL), c(INTERNAL), Change(raises=False, lowers=False)),
        (c(CONFIDENTIAL), c(CONFIDENTIAL), Change(raises=False, lowers=False)),
    ],
)
def test_a_level_change_raises_or_lowers_by_rank(
    old: Restriction, new: Restriction, expected: Change
) -> None:
    assert change(old, new) == expected


@pytest.mark.parametrize(
    ("old", "new", "expected"),
    [
        # An added category raises.
        (c(INTERNAL), c(INTERNAL, PII), Change(raises=True, lowers=False)),
        (c(INTERNAL, PII), c(INTERNAL, PII, FINANCIAL), Change(raises=True, lowers=False)),
        (c(None), c(None, EXPORT_CONTROLLED), Change(raises=True, lowers=False)),
        # A removed category lowers.
        (c(INTERNAL, PII), c(INTERNAL), Change(raises=False, lowers=True)),
        (c(INTERNAL, PII, FINANCIAL), c(INTERNAL, FINANCIAL), Change(raises=False, lowers=True)),
        (c(None, EXPORT_CONTROLLED), c(None), Change(raises=False, lowers=True)),
        # One removed and another added: both.
        (c(INTERNAL, PII), c(INTERNAL, FINANCIAL), Change(raises=True, lowers=True)),
        # The same categories: neither.
        (c(INTERNAL, PII, PROPRIETARY), c(INTERNAL, PII, PROPRIETARY), Change(False, False)),
    ],
)
def test_a_category_change_raises_when_added_and_lowers_when_removed(
    old: Restriction, new: Restriction, expected: Change
) -> None:
    assert change(old, new) == expected


@pytest.mark.parametrize(
    ("old", "new", "expected"),
    [
        # A higher level with a category removed: both.
        (c(INTERNAL, PII), c(CONFIDENTIAL), Change(raises=True, lowers=True)),
        # A lower level with a category added: both.
        (c(CONFIDENTIAL), c(INTERNAL, PII), Change(raises=True, lowers=True)),
        # A higher level and an added category: raises only.
        (c(INTERNAL), c(CONFIDENTIAL, FINANCIAL), Change(raises=True, lowers=False)),
        # A lower level and a removed category: lowers only.
        (c(CONFIDENTIAL, EXPORT_CONTROLLED), c(INTERNAL), Change(raises=False, lowers=True)),
        # None to Internal with a category added: raises only (the level part is neither).
        (c(None), c(INTERNAL, PII), Change(raises=True, lowers=False)),
        # Internal to None with a category removed: lowers only.
        (c(INTERNAL, PII), c(None), Change(raises=False, lowers=True)),
    ],
)
def test_level_and_category_changes_combine(
    old: Restriction, new: Restriction, expected: Change
) -> None:
    assert change(old, new) == expected


@given(old=restrictions, new=restrictions)
def test_change_raises_and_lowers_exactly_as_the_level_rank_and_categories_say(
    old: Restriction, new: Restriction
) -> None:
    """Build plan, "The classification API": a higher level or an added category raises; a lower
    level or a removed category lowers; None ranks as Internal (DL-82)."""
    assert change(old, new) == Change(
        raises=RANK[new.level] > RANK[old.level] or bool(new.categories - old.categories),
        lowers=RANK[new.level] < RANK[old.level] or bool(old.categories - new.categories),
    )


# --- needed_rights(kind, raise_, lower) ---------------------------------------------------------

# Distinct stand-ins for the two actions; the function is generic over the action type.
RAISE = "raise-action"
LOWER = "lower-action"


def test_a_raise_needs_only_the_raise_action() -> None:
    """§3.1: members (and project admins) raise; DL-82: the raise action."""
    assert needed_rights(Change(raises=True, lowers=False), RAISE, LOWER) == [RAISE]


def test_a_lower_needs_only_the_lower_action() -> None:
    """§3.1: "Lowering a level or removing a category is project-admin only"; DL-82: the lower
    action, and not the raise action as well."""
    assert needed_rights(Change(raises=False, lowers=True), RAISE, LOWER) == [LOWER]


def test_a_change_that_raises_and_lowers_needs_both_actions() -> None:
    """§3.1 and DL-82: a change that both adds and removes needs both rights. The order is not
    specified, so only the set and its size are asserted."""
    result = needed_rights(Change(raises=True, lowers=True), RAISE, LOWER)

    assert set(result) == {RAISE, LOWER}
    assert len(result) == 2


def test_a_change_that_neither_raises_nor_lowers_needs_the_raise_action() -> None:
    """DL-82: neither needs either action; lower is never granted without raise, so the raise
    action alone."""
    assert needed_rights(Change(raises=False, lowers=False), RAISE, LOWER) == [RAISE]


@pytest.mark.parametrize(
    ("old", "new", "expected"),
    [
        # The restriction already held (DL-82).
        (c(CONFIDENTIAL, PII), c(CONFIDENTIAL, PII), [RAISE]),
        # None to Internal ranks the same (DL-82): neither.
        (c(None), c(INTERNAL), [RAISE]),
        # A higher level (§3.1: members can raise).
        (c(INTERNAL), c(CONFIDENTIAL), [RAISE]),
        # A removed category (§3.1: project-admin only).
        (c(INTERNAL, EXPORT_CONTROLLED), c(INTERNAL), [LOWER]),
    ],
)
def test_needed_rights_for_a_real_restriction_change(
    old: Restriction, new: Restriction, expected: list[str]
) -> None:
    assert needed_rights(change(old, new), RAISE, LOWER) == expected
