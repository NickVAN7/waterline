"""drop trash saved filter list

Revision ID: 7caa4c15dbf5
Revises: 9daa6602b39b
Create Date: 2026-12-18 10:21:25.068031

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "7caa4c15dbf5"
down_revision: str | Sequence[str] | None = "9daa6602b39b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# S4-C15 drops `trash` (TD-149, S4 plan Q17): Trash has no filter bar, so nothing saves one.
_LISTS = ("requirements", "tasks", "activity", "project_members")


def _set_lists(lists: tuple[str, ...]) -> None:
    op.drop_constraint(op.f("ck_saved_filter_list"), "saved_filter", type_="check")
    values = ", ".join(f"'{value}'" for value in lists)
    op.create_check_constraint(op.f("ck_saved_filter_list"), "saved_filter", f"list IN ({values})")


def upgrade() -> None:
    """Upgrade schema."""
    # Data first: a saved filter on the dropped list (only the API could make one) goes.
    op.execute(sa.text("DELETE FROM saved_filter WHERE list = 'trash'"))
    _set_lists(_LISTS)


def downgrade() -> None:
    """Downgrade schema: the value comes back; the deleted filters don't."""
    _set_lists(("requirements", "tasks", "activity", "trash", "project_members"))
