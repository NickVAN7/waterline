"""`saved_filter` (schema-doc "saved_filter"; design-doc §11, "Lists"): a user's named filter-bar
setup for one list in one project (Q8)."""

import uuid

from sqlalchemy import ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base_model import BaseModel
from app.core.constraint_errors import user_error
from app.core.enums import enum_type
from app.enums import SavedFilterList
from app.models.project import Project
from app.models.user import User


class SavedFilter(BaseModel):
    __tablename__ = "saved_filter"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "project_id",
            "list",
            "name",
            info=user_error("name", "taken", "You already have a saved filter with this name."),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey(User.id))
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey(Project.id))
    list: Mapped[SavedFilterList] = mapped_column(enum_type(SavedFilterList, "list"))
    name: Mapped[str]
    # The list's query string as the filter bar puts it in the URL; checked when applied.
    query: Mapped[str] = mapped_column(Text)

    user: Mapped[User] = relationship(lazy="raise")
    project: Mapped[Project] = relationship(lazy="raise")
