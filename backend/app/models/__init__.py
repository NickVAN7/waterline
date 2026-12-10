"""SQLAlchemy models (the domain entities). One file per aggregate.

Import every model module here: Alembic (migrations/env.py) imports this package so that
autogenerate sees every table on `Base.metadata`.
"""

from app.models import (
    approval,
    audit,
    audit_event,
    auth,
    numbering,
    org,
    phase,
    project,
    requirement,
    saved_filter,
    task,
    user,
    workspace,
    workstream,
)

__all__ = [
    "approval",
    "audit",
    "audit_event",
    "auth",
    "numbering",
    "org",
    "phase",
    "project",
    "requirement",
    "saved_filter",
    "task",
    "user",
    "workspace",
    "workstream",
]
