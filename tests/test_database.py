import pytest
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.database import initialize
from backend.models import Category, Task, User


def test_schema_and_idempotent_init(engine):
    initialize(engine, target_version=8)
    schema = inspect(engine)
    assert {"users", "tasks", "categories", "sessions"} <= set(schema.get_table_names())
    assert len(schema.get_foreign_keys("tasks")) >= 7
    assert "ix_tasks_owner_created" in {i["name"] for i in schema.get_indexes("tasks")}
    with Session(engine) as db:
        assert len(db.query(Category).all()) == 0


def test_constraints_and_rollback(engine, actor):
    with Session(engine) as db:
        db.add(Task(owner_id=actor.id, title="valid"))
        db.commit()
        db.add(Task(owner_id=actor.id, title="", status="nonsense"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        assert db.query(Task).count() == 1
        db.add(Task(owner_id=99999, title="orphan"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        db.add(User(email=actor.email, password_hash="fixture"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_persistence_across_sessions(engine, actor):
    with Session(engine) as db:
        task = Task(title="Persisted", owner_id=actor.id)
        db.add(task)
        db.commit()
        task_id = task.id
    with Session(engine) as db:
        assert db.get(Task, task_id).title == "Persisted"
