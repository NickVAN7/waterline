"""The caller's saved filters (design-doc §11, "Lists"; build plan, S3-C32)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.core.db import SessionDep
from app.core.lists import Page
from app.routers.deps import ERRORS, AuthzContextDep
from app.schemas.saved_filter import SavedFilterCreate, SavedFilterRead, SavedFilterUpdate
from app.services.saved_filter import SAVED_FILTERS, SavedFilterService

router = APIRouter(prefix="/me/saved-filters", tags=["saved_filter"])
SavedFilterQuery = Annotated[SAVED_FILTERS.query_model, Query()]  # pyright: ignore[reportInvalidTypeForm]


@router.get("", responses=ERRORS)
async def list_saved_filters(
    query: SavedFilterQuery, ctx: AuthzContextDep, session: SessionDep
) -> Page[SavedFilterRead]:
    """Your saved filters, of projects you can see, by project key, list, and name."""
    return await SavedFilterService(session).list(ctx, query)


@router.post("", status_code=status.HTTP_201_CREATED, responses=ERRORS)
async def create_saved_filter(
    body: SavedFilterCreate, ctx: AuthzContextDep, session: SessionDep
) -> SavedFilterRead:
    """Save a list's filter-bar setup by name. Its query is checked against the list's filters
    when it's applied, not now. 422 on `project_id` (`not_found`) and on `name` (`missing`,
    `taken` on the same list of the same project)."""
    return await SavedFilterService(session).create(ctx, body)


@router.patch("/{filter_id}", responses=ERRORS)
async def rename_saved_filter(
    filter_id: uuid.UUID, body: SavedFilterUpdate, ctx: AuthzContextDep, session: SessionDep
) -> SavedFilterRead:
    """Rename one of yours (404 otherwise). 422 on `name` (`missing`, `taken`)."""
    return await SavedFilterService(session).rename(ctx, filter_id, body)


@router.delete("/{filter_id}", status_code=status.HTTP_204_NO_CONTENT, responses=ERRORS)
async def delete_saved_filter(
    filter_id: uuid.UUID, ctx: AuthzContextDep, session: SessionDep
) -> None:
    """Delete one of yours for good (404 otherwise)."""
    await SavedFilterService(session).delete(ctx, filter_id)
