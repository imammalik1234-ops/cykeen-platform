import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from backend.models import (
    Category,
    MembershipEvent,
    Task,
    TaskActivity,
    TaskComment,
    User,
    Workspace,
    WorkspaceMembership,
)
from backend.workspaces import remove_workspace_member, transfer_workspace_ownership


def setup_workspace(engine):
    with Session(engine) as db, db.begin():
        owner = User(email="owner@workspace.test", password_hash="x", role="admin")
        member = User(email="member@workspace.test", password_hash="x")
        db.add_all([owner, member])
        db.flush()
        workspace = Workspace(
            id=20,
            name="Test",
            slug="test-workspace",
            owner_user_id=owner.id,
            created_by_id=owner.id,
        )
        db.add(workspace)
        db.flush()
        db.add_all(
            [
                WorkspaceMembership(workspace_id=20, user_id=owner.id, role="admin"),
                WorkspaceMembership(workspace_id=20, user_id=member.id, role="member"),
            ]
        )
        db.flush()
        return owner.id, member.id


def test_deferred_owner_membership_is_required(engine):
    with Session(engine) as db:
        user = User(email="deferred@workspace.test", password_hash="x")
        db.add(user)
        db.flush()
        db.add(
            Workspace(
                id=30,
                name="Deferred",
                slug="deferred",
                owner_user_id=user.id,
                created_by_id=user.id,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()


def test_owner_transfer_and_member_removal_preserve_history(engine):
    owner_id, member_id = setup_workspace(engine)
    with Session(engine) as db, db.begin():
        task = Task(workspace_id=20, owner_id=owner_id, assignee_id=owner_id, title="Owned")
        db.add(task)
        db.flush()
        db.add_all(
            [
                TaskComment(workspace_id=20, task_id=task.id, author_id=member_id, body="history"),
                TaskActivity(
                    workspace_id=20,
                    task_id=task.id,
                    actor_id=member_id,
                    kind="created",
                    detail="history",
                ),
            ]
        )
    with Session(engine) as db, db.begin():
        with pytest.raises(ValueError, match="transfer workspace ownership"):
            remove_workspace_member(db, 20, owner_id, owner_id)
    with Session(engine) as db, db.begin():
        with pytest.raises(ValueError, match="active workspace member"):
            transfer_workspace_ownership(db, 20, 99999, owner_id)
        transfer_workspace_ownership(db, 20, member_id, owner_id)
    with Session(engine) as db, db.begin():
        # The old owner has a task; task ownership must move before membership removal.
        task = db.scalar(select(Task).where(Task.workspace_id == 20))
        with pytest.raises(ValueError, match="owned tasks"):
            remove_workspace_member(db, 20, owner_id, member_id)
        task.owner_id = member_id
    with Session(engine) as db, db.begin():
        remove_workspace_member(db, 20, owner_id, member_id)
    with Session(engine) as db:
        assert db.scalar(select(Task.assignee_id)) is None
        assert db.scalar(select(TaskComment.body)) == "history"
        assert db.scalar(select(TaskActivity.detail)) == "history"
        assert (
            db.scalar(select(MembershipEvent.kind).where(MembershipEvent.kind == "removed"))
            == "removed"
        )
        assert db.scalar(select(Workspace.owner_user_id)) == member_id
        assert (
            db.scalar(
                select(func.count(MembershipEvent.id)).where(
                    MembershipEvent.kind == "owner_transferred"
                )
            )
            == 2
        )


def test_membership_events_are_append_only(engine):
    owner_id, member_id = setup_workspace(engine)
    with Session(engine) as db, db.begin():
        event = MembershipEvent(
            workspace_id=20, user_id=member_id, actor_id=owner_id, kind="added", new_role="member"
        )
        db.add(event)
    with Session(engine) as db:
        with pytest.raises(DBAPIError):
            db.execute(text("DELETE FROM membership_events"))
            db.commit()


def test_composite_workspace_foreign_keys_reject_cross_tenant_rows(engine):
    owner_id, member_id = setup_workspace(engine)
    with Session(engine) as db, db.begin():
        other = User(email="other-owner@workspace.test", password_hash="x")
        db.add(other)
        db.flush()
        other_id = other.id
        db.add(
            Workspace(
                id=21,
                name="Other",
                slug="other-workspace",
                owner_user_id=other.id,
                created_by_id=other.id,
            )
        )
        db.flush()
        db.add(WorkspaceMembership(workspace_id=21, user_id=other.id, role="member"))
    with Session(engine) as db, db.begin():
        category = Category(workspace_id=20, name="Scoped")
        db.add(category)
        db.flush()
        category_id = category.id
    with Session(engine) as db:
        with pytest.raises(IntegrityError):
            db.add(WorkspaceMembership(workspace_id=20, user_id=owner_id, role="admin"))
            db.commit()
        db.rollback()
    with Session(engine) as db:
        with pytest.raises(IntegrityError):
            db.add(Task(workspace_id=21, owner_id=owner_id, title="wrong owner"))
            db.commit()
        db.rollback()
        with pytest.raises(IntegrityError):
            db.add(
                Task(
                    workspace_id=21,
                    owner_id=other_id,
                    assignee_id=member_id,
                    category_id=category_id,
                    title="wrong assignee/category",
                )
            )
            db.commit()
        db.rollback()
        task = Task(workspace_id=21, owner_id=other_id, title="Other task")
        db.add(task)
        db.commit()
        db.refresh(task)
        with pytest.raises(IntegrityError):
            db.add(
                TaskComment(
                    workspace_id=20, task_id=task.id, author_id=owner_id, body="cross workspace"
                )
            )
            db.commit()
        db.rollback()
        with pytest.raises(IntegrityError):
            db.add(
                TaskActivity(
                    workspace_id=20,
                    task_id=task.id,
                    actor_id=owner_id,
                    kind="created",
                    detail="cross workspace",
                )
            )
            db.commit()
