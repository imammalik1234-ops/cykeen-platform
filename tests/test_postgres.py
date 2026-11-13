"""Opt-in real PostgreSQL checks; SQLite results never satisfy these checks."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.config import Settings
from backend.main import create_app
from backend.models import Category, Task, User, Workspace, WorkspaceMembership
from backend.security import current_user

pytestmark = pytest.mark.postgres


def test_postgres_constraints_and_persistence(postgres_engine):
    engine = postgres_engine
    with Session(engine) as db:
        owner = User(email="pg-owner@example.test", password_hash="fixture-only")
        user = User(email="pg@example.test", password_hash="fixture-only")
        db.add_all([owner, user])
        db.flush()
        workspace = Workspace(
            name="PostgreSQL test workspace",
            slug="postgres-test-workspace",
            owner_user_id=owner.id,
            created_by_id=owner.id,
        )
        db.add(workspace)
        db.flush()
        workspace_id = workspace.id
        db.add_all(
            [
                WorkspaceMembership(workspace_id=workspace_id, user_id=owner.id, role="admin"),
                WorkspaceMembership(workspace_id=workspace_id, user_id=user.id, role="member"),
            ]
        )
        db.flush()
        category = Category(workspace_id=workspace_id, name="Work")
        db.add(category)
        db.flush()
        task = Task(
            workspace_id=workspace_id,
            owner_id=user.id,
            title="Real PostgreSQL",
            category_id=category.id,
        )
        db.add(task)
        db.commit()
        task_id = task.id
        user_id = user.id
    engine.dispose()  # force a fresh connection
    with Session(engine) as db:
        assert db.get(Task, task_id).title == "Real PostgreSQL"
        db.add(Task(owner_id=999999, title="Orphan"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        # Exercise database-level guarantees independently of Pydantic validation.
        for invalid in (
            User(email="pg@example.test", password_hash="fixture-only"),
            User(email="role@example.test", password_hash="fixture-only", role="superuser"),
            Category(workspace_id=workspace_id, name="Work"),
            Category(name=""),
            Task(
                workspace_id=workspace_id,
                owner_id=user_id,
                title="bad category",
                category_id=999999,
            ),
        ):
            db.add(invalid)
            with pytest.raises(IntegrityError):
                db.commit()
            db.rollback()
        with pytest.raises(IntegrityError):
            db.execute(text("INSERT INTO categories (name) VALUES (NULL)"))
        db.rollback()
        rows = db.execute(
            text(
                "SELECT u.email, c.name FROM tasks t JOIN users u ON u.id=t.owner_id "
                "JOIN categories c ON c.id=t.category_id WHERE t.id=:id ORDER BY t.id"
            ),
            {"id": task_id},
        ).all()
        assert rows == [("pg@example.test", "Work")]
        assert db.execute(
            text("SELECT status, COUNT(*) FROM tasks GROUP BY status ORDER BY status")
        ).all() == [("todo", 1)]
        with pytest.raises(IntegrityError):
            db.execute(text("DELETE FROM categories WHERE id=1"))
        db.rollback()
        db.delete(db.get(Task, task_id))
        db.flush()
        membership = db.scalar(
            select(WorkspaceMembership).where(WorkspaceMembership.user_id == user_id)
        )
        db.delete(membership)
        db.flush()
        db.delete(db.get(User, user_id))
        db.commit()
        assert db.get(Task, task_id) is None
        db.add(Task(owner_id=user_id, title="bad", status="invalid"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
    assert {check["name"] for check in inspect(engine).get_check_constraints("tasks")} == {
        "ck_task_title",
        "ck_task_description",
        "ck_task_status",
        "ck_task_priority",
        "ck_task_project_workspace",
        "ck_task_project_retention",
        "ck_task_retention_boolean",
    }


def test_postgres_api_round_trip(postgres_engine):
    settings = Settings(environment="test", app_origin="http://testserver")
    app = create_app(settings, postgres_engine)
    with Session(postgres_engine) as db:
        user = User(email="api@example.test", password_hash="fixture-only")
        db.add(user)
        db.flush()
        workspace = Workspace(
            name="API test workspace",
            slug="api-test-workspace",
            owner_user_id=user.id,
            created_by_id=user.id,
        )
        db.add(workspace)
        db.flush()
        db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=user.id, role="admin"))
        db.commit()
        db.refresh(user)
        db.expunge(user)
    app.dependency_overrides[current_user] = lambda: user
    with TestClient(app) as client:
        client.headers["Origin"] = "http://testserver"
        response = client.post("/api/tasks", json={"title": "Persist through API"})
        assert response.status_code == 201
        task_id = response.json()["id"]
        assert client.get(f"/api/tasks/{task_id}").json()["title"] == "Persist through API"
        assert client.put(f"/api/tasks/{task_id}", json={"title": "Updated"}).status_code == 200
        assert client.delete(f"/api/tasks/{task_id}").status_code == 204
