import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models import (
    Task,
    TaskActivity,
    TaskComment,
    User,
    Workspace,
    WorkspaceMembership,
)
from backend.seed_demo import ACCOUNTS, seed_demo


def test_demo_seed_is_idempotent_and_preserves_edits(engine):
    accounts, count = seed_demo(engine)
    assert len(accounts) == 4 and count == 12
    with Session(engine) as db:
        assert db.scalar(select(func.count(User.id))) == 4
        assert db.scalar(select(func.count(TaskComment.id))) == 12
        assert db.scalar(select(func.count(Workspace.id))) == 1
        assert db.scalar(select(func.count(WorkspaceMembership.id))) == 4
        assert db.scalar(select(func.count(Task.id)).where(Task.workspace_id.is_not(None))) == 12
        hashes = dict(db.execute(select(User.email, User.password_hash)).all())
        task = db.scalar(select(Task).order_by(Task.id))
        task.title = "Preserve this demo edit"
        db.commit()
    assert seed_demo(engine) == ([], 0)
    with Session(engine) as db:
        assert dict(db.execute(select(User.email, User.password_hash)).all()) == hashes
        assert db.scalar(select(func.count(Task.id))) == 12
        assert db.scalar(select(Task.title).order_by(Task.id)) == "Preserve this demo edit"
        assert db.scalar(select(func.count(TaskActivity.id))) == 33


def test_existing_email_collision_never_changes_credentials_or_role(engine):
    with Session(engine) as db:
        db.add(User(email=ACCOUNTS[0][0], password_hash="existing-password-hash", role="user"))
        db.commit()
    with pytest.raises(ValueError, match="collision"):
        seed_demo(engine)
    with Session(engine) as db:
        user = db.scalar(select(User))
        assert user.password_hash == "existing-password-hash" and user.role == "user"
        assert db.scalar(select(func.count(User.id))) == 1
        assert db.scalar(select(func.count(Task.id))) == 0
