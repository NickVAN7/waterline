"""Saved filters (design-doc §11, "Lists"; schema-doc "saved_filter"): a user's own, named
filter-bar setups, one list in one project each."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.enums import SavedFilterList
from app.schemas.limits import NAME_MAX, SAVED_FILTER_QUERY_MAX


class SavedFilterCreate(BaseModel):
    """A filter-bar setup saved by name. `query` is the list's query string as in its URL,
    without the `?`; it's checked against the list's filters when applied, not here."""

    project_id: uuid.UUID
    list: SavedFilterList
    name: str = Field(max_length=NAME_MAX)
    query: str = Field(max_length=SAVED_FILTER_QUERY_MAX)


class SavedFilterUpdate(BaseModel):
    """A rename."""

    name: str = Field(max_length=NAME_MAX)


class SavedFilterRead(BaseModel):
    """One of the caller's saved filters, with its project's key and name."""

    id: uuid.UUID
    project_id: uuid.UUID
    project_key: str
    project_name: str
    list: SavedFilterList
    name: str
    query: str
    created_at: datetime
    updated_at: datetime
