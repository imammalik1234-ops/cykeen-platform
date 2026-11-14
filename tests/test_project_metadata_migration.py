"""Forward-only metadata audit migration on isolated SQLite and PostgreSQL."""

# ruff: noqa: F811 -- Imported parametrized fixture is a pytest dependency.

import pytest
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session
from test_project_foundation import disposable_pg_url, foundation_engine  # noqa: F401

from backend.database import initialize
from backend.migration_safety import MigrationSafetyError, plan_migrations
from backend.migrations import upgrade_schema
from backend.models import (
    Project,
    ProjectEvent,
    ProjectMembership,
    User,
    Workspace,
    WorkspaceMembership,
)


@pytest.fixture
def version7_engine(foundation_engine):
    initialize(foundation_engine, target_version=7)
    return foundation_engine


def populate_v7_event(engine):
    with Session(engine) as db, db.begin():
        user = User(email="v8-owner@example.test", password_hash="synthetic-fixture-only")
        db.add(user)
        db.flush()
        workspace = Workspace(
            name="Metadata migration",
            slug="metadata-migration",
            owner_user_id=user.id,
            created_by_id=user.id,
        )
        db.add(workspace)
        db.flush()
        db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=user.id, role="member"))
        db.flush()
        project = Project(
            workspace_id=workspace.id,
            name="Original",
            created_by_id=user.id,
            owner_user_id=user.id,
        )
        db.add(project)
        db.flush()
        db.add(
            ProjectMembership(
                workspace_id=workspace.id, project_id=project.id, user_id=user.id, role="member"
            )
        )
        project_id, user_id, workspace_id = project.id, user.id, workspace.id
    with engine.connect() as connection:
        created = connection.execute(
            text("SELECT id, actor_id, kind FROM project_events WHERE project_id=:id"),
            {"id": project_id},
        ).one()
    return workspace_id, project_id, user_id, created


def test_v7_to_v8_preserves_history_and_guards(version7_engine):
    engine = version7_engine
    workspace_id, project_id, actor_id, old_event = populate_v7_event(engine)
    before = plan_migrations(engine, target_version=8)
    assert before.current_version == 7 and before.migrations == (8,)
    assert not before.incompatibilities
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT max(version) FROM schema_migrations")) == 7
        assert "metadata_payload" not in {
            c["name"] for c in inspect(connection).get_columns("project_events")
        }
    assert upgrade_schema(engine, target_version=8) == [8]
    assert upgrade_schema(engine, target_version=8) == []
    after = plan_migrations(engine, target_version=8)
    assert after.current_version == 8 and not after.migrations and not after.incompatibilities
    with Session(engine) as db:
        saved = db.get(ProjectEvent, old_event.id)
        assert saved.project_id == project_id
        assert saved.actor_id == actor_id
        assert saved.kind == old_event.kind == "created"
        assert saved.metadata_payload is None
        db.add(
            ProjectEvent(
                workspace_id=workspace_id,
                project_id=project_id,
                actor_id=actor_id,
                kind="metadata_changed",
                metadata_payload={"description": {"before": "", "after": "x" * 4000}},
            )
        )
        db.commit()
        stored = db.scalar(select(ProjectEvent).where(ProjectEvent.kind == "metadata_changed"))
        assert stored.metadata_payload["description"]["after"] == "x" * 4000
    with engine.connect() as connection:
        assert "ix_project_events_history" in {
            item["name"] for item in inspect(connection).get_indexes("project_events")
        }
        assert connection.scalar(text("SELECT max(version) FROM schema_migrations")) == 8
    for statement, params in (
        ("UPDATE project_events SET kind='created' WHERE id=:id", {"id": old_event.id}),
        ("DELETE FROM project_events WHERE id=:id", {"id": old_event.id}),
        (
            "INSERT INTO project_events(workspace_id,project_id,actor_id,kind,metadata_payload) "
            "VALUES (:ws,:project,:actor,'metadata_changed',:payload)",
            {"ws": workspace_id, "project": project_id, "actor": actor_id, "payload": "[]"},
        ),
        (
            "INSERT INTO project_events(workspace_id,project_id,actor_id,kind,metadata_payload) "
            "VALUES (:ws,:project,:actor,'metadata_changed',:payload)",
            {"ws": workspace_id, "project": project_id, "actor": actor_id, "payload": "{invalid"},
        ),
    ):
        with pytest.raises(DBAPIError):
            with engine.begin() as connection:
                connection.execute(text(statement), params)


def test_fresh_v8_and_explicit_targets(foundation_engine):
    engine = foundation_engine
    assert initialize(engine, target_version=8) == list(range(1, 9))
    assert not plan_migrations(engine, target_version=8).incompatibilities
    assert "metadata_payload" in {c["name"] for c in inspect(engine).get_columns("project_events")}
    assert "downgrades" in " ".join(plan_migrations(engine, target_version=7).incompatibilities)
    with pytest.raises(MigrationSafetyError):
        upgrade_schema(engine, target_version=7)
    with pytest.raises(MigrationSafetyError):
        upgrade_schema(engine, target_version=12)


def test_incompatible_v7_fails_before_writes(version7_engine):
    engine = version7_engine
    if engine.dialect.name == "sqlite":
        statement = "DROP TRIGGER trg7_project_events_update"
    else:
        statement = "DROP TRIGGER trg7_project_events_immutable ON project_events"
    with engine.begin() as connection:
        connection.exec_driver_sql(statement)
    problems = plan_migrations(engine, target_version=8).incompatibilities
    assert any("trigger guards" in problem for problem in problems)
    with pytest.raises(MigrationSafetyError):
        upgrade_schema(engine, target_version=8)
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT max(version) FROM schema_migrations")) == 7
        assert "metadata_payload" not in {
            c["name"] for c in inspect(connection).get_columns("project_events")
        }
