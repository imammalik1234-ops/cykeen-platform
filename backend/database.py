"""Session lifecycle and explicit, idempotent initial schema setup."""

from fastapi import Request
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from backend.migrations import upgrade_schema


def make_engine(url):
    # libpq otherwise waits for the OS connection/handshake timeout. Keep an
    # unavailable development database from leaving API requests pending.
    connect_args = {"connect_timeout": 5} if str(url).startswith("postgresql") else {}
    engine = create_engine(url, pool_pre_ping=True, connect_args=connect_args)
    if engine.dialect.name == "sqlite":

        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _record):
            connection.execute("PRAGMA foreign_keys=ON")
            connection.execute("PRAGMA recursive_triggers=ON")

    return engine


def get_db(request: Request):
    """Yield a session, rolling back any uncommitted work on close."""
    with Session(request.app.state.engine) as session:
        yield session


def initialize(
    engine,
    legacy_workspace_owner_id: int | None = None,
    *,
    target_version,
    foundation_backfill=None,
):
    """Apply committed migrations without creating unscoped tenant data."""
    return upgrade_schema(
        engine,
        legacy_workspace_owner_id,
        target_version=target_version,
        foundation_backfill=foundation_backfill,
    )
