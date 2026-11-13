"""Version 009 preserves populated version 008 history on both engines."""

# ruff: noqa: F811 -- Imported fixtures expose disposable database dialects.

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from test_project_api import create_project_as, login, project_environment  # noqa: F401
from test_project_foundation import disposable_pg_url, foundation_engine  # noqa: F401

from backend.database import initialize
from backend.migration_safety import plan_migrations


@pytest.mark.parametrize("project_environment", [8], indirect=True)
def test_populated_v8_upgrade_preserves_retained_history(project_environment):
    client, engine, _, _, _ = project_environment
    pid = create_project_as(project_environment)["id"]
    task_id = client.post("/api/tasks", json={"title": "Keep", "project_id": pid}).json()["id"]
    with engine.connect() as connection:
        before = connection.execute(text("SELECT * FROM task_activity ORDER BY id")).all()
    assert plan_migrations(engine, target_version=9).migrations == (9,)
    assert initialize(engine, target_version=9) == [9]
    assert initialize(engine, target_version=9) == []
    assert not plan_migrations(engine, target_version=9).incompatibilities
    with engine.connect() as connection:
        assert connection.execute(text("SELECT * FROM task_activity ORDER BY id")).all() == before
        assert connection.scalar(
            text("SELECT ever_project_linked FROM tasks WHERE id=:id"), {"id": task_id}
        )
    assert (
        client.patch(f"/api/tasks/{task_id}/project", json={"project_id": None}).status_code == 200
    )
    with engine.connect() as connection:
        with pytest.raises(DBAPIError):
            connection.execute(text("DELETE FROM task_activity WHERE task_id=:id"), {"id": task_id})
        connection.rollback()
    assert client.delete(f"/api/tasks/{task_id}").status_code == 409


def test_fresh_v9_checkpoint(foundation_engine):
    assert initialize(foundation_engine, target_version=9) == list(range(1, 10))
    assert not plan_migrations(foundation_engine, target_version=9).incompatibilities
