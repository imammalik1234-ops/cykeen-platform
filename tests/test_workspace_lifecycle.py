from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.models import (
    MembershipEvent,
    Task,
    TaskActivity,
    TaskComment,
    User,
    Workspace,
    WorkspaceInvitation,
    WorkspaceMembership,
    utcnow,
)


def test_create_workspace_and_slug_collision(api_client, actor, engine):
    first = api_client.post("/api/workspaces", json={"name": "Planning & Delivery"})
    second = api_client.post("/api/workspaces", json={"name": "Planning & Delivery"})
    assert first.status_code == second.status_code == 201
    assert first.json()["slug"] == "planning-delivery"
    assert second.json()["slug"] == "planning-delivery-2"
    for response in (first, second):
        item = response.json()
        assert item["is_owner"] is True
        assert item["role"] == "member"
        with Session(engine) as db:
            workspace = db.get(Workspace, item["id"])
            membership = db.scalar(
                select(WorkspaceMembership).where(
                    WorkspaceMembership.workspace_id == item["id"],
                    WorkspaceMembership.user_id == actor.id,
                )
            )
            assert workspace.owner_user_id == actor.id
            assert membership.role in {"admin", "member"}


def test_workspace_creation_rolls_back_if_membership_insert_fails(api_client, engine):
    from sqlalchemy import event

    def reject_membership(_mapper, _connection, membership):
        if membership.workspace_id is not None:
            raise IntegrityError("injected failure", {}, RuntimeError("fixture"))

    event.listen(WorkspaceMembership, "before_insert", reject_membership)
    try:
        response = api_client.post("/api/workspaces", json={"name": "Must Roll Back"})
    finally:
        event.remove(WorkspaceMembership, "before_insert", reject_membership)
    assert response.status_code == 409
    with Session(engine) as db:
        assert (
            db.scalar(select(func.count(Workspace.id)).where(Workspace.name == "Must Roll Back"))
            == 0
        )


def test_invitation_acceptance_and_single_use(api_client, actor, engine):
    workspace = api_client.post("/api/workspaces", json={"name": "Invitations"}).json()
    invite = api_client.post(
        f"/api/workspaces/{workspace['id']}/invitations",
        json={"email": "joiner@example.test", "role": "member"},
    )
    assert invite.status_code == 201
    raw_token = invite.json()["invitation_token"]
    assert raw_token and "token_hash" not in invite.json()
    with Session(engine) as db:
        saved = db.get(WorkspaceInvitation, invite.json()["id"])
        assert saved.token_hash != raw_token
        assert saved.invitee_email == "joiner@example.test"
        assert (
            "invitation_token"
            not in api_client.get(f"/api/workspaces/{workspace['id']}/invitations").text
        )

    joiner = User(email="joiner@example.test", password_hash="fixture-only")
    with Session(engine) as db, db.begin():
        db.add(joiner)
        db.flush()
        joiner_id = joiner.id
    api_client.app.dependency_overrides.clear()
    from backend.security import current_user

    api_client.app.dependency_overrides[current_user] = lambda: _user(engine, joiner_id)
    accepted = api_client.post("/api/invitations/accept", json={"token": raw_token})
    assert accepted.status_code == 200
    assert accepted.json()["id"] == workspace["id"]
    assert api_client.post("/api/invitations/accept", json={"token": raw_token}).status_code == 404
    with Session(engine) as db:
        assert (
            db.scalar(
                select(func.count(WorkspaceMembership.id)).where(
                    WorkspaceMembership.workspace_id == workspace["id"],
                    WorkspaceMembership.user_id == joiner_id,
                )
            )
            == 1
        )
        assert (
            db.scalar(
                select(func.count(MembershipEvent.id)).where(
                    MembershipEvent.workspace_id == workspace["id"],
                    MembershipEvent.user_id == joiner_id,
                    MembershipEvent.kind == "added",
                )
            )
            == 1
        )


def test_invitation_email_match_revocation_and_expiration(api_client, engine):
    from backend.security import current_user

    workspace = api_client.post("/api/workspaces", json={"name": "Invite Policies"}).json()
    route = f"/api/workspaces/{workspace['id']}/invitations"
    wrong_invite = api_client.post(route, json={"email": "person@example.test"}).json()
    wrong = User(email="wrong@example.test", password_hash="fixture-only")
    with Session(engine) as db, db.begin():
        db.add(wrong)
        db.flush()
        wrong_id = wrong.id
    api_client.app.dependency_overrides[current_user] = lambda: _user(engine, wrong_id)
    assert (
        api_client.post(
            "/api/invitations/accept", json={"token": wrong_invite["invitation_token"]}
        ).status_code
        == 403
    )

    owner_id = workspace["id"]
    with Session(engine) as db:
        actual_owner_id = db.scalar(select(Workspace.owner_user_id).where(Workspace.id == owner_id))
    api_client.app.dependency_overrides[current_user] = lambda: _user(engine, actual_owner_id)
    revoked = api_client.post(route, json={"email": "revoked@example.test"}).json()
    assert api_client.delete(f"{route}/{revoked['id']}").status_code == 200
    api_client.app.dependency_overrides[current_user] = lambda: _user(
        engine, _email_user(engine, "revoked@example.test")
    )
    assert (
        api_client.post(
            "/api/invitations/accept", json={"token": revoked["invitation_token"]}
        ).status_code
        == 404
    )

    api_client.app.dependency_overrides[current_user] = lambda: _user(engine, actual_owner_id)
    expired = api_client.post(route, json={"email": "expired@example.test"}).json()
    with Session(engine) as db, db.begin():
        db.get(WorkspaceInvitation, expired["id"]).expires_at = utcnow() - timedelta(seconds=1)
    api_client.app.dependency_overrides[current_user] = lambda: _user(
        engine, _email_user(engine, "expired@example.test")
    )
    assert (
        api_client.post(
            "/api/invitations/accept", json={"token": expired["invitation_token"]}
        ).status_code
        == 410
    )


def _email_user(engine, email):
    with Session(engine) as db, db.begin():
        user = User(email=email, password_hash="fixture-only")
        db.add(user)
        db.flush()
        return user.id


def _user(engine, user_id):
    with Session(engine) as db:
        user = db.get(User, user_id)
        db.expunge(user)
        return user


def test_admin_cannot_invite_or_promote_admin(api_client, actor, engine):
    with Session(engine) as db, db.begin():
        workspace = db.scalar(select(Workspace).limit(1))
        membership = db.scalar(
            select(WorkspaceMembership).where(
                WorkspaceMembership.workspace_id == workspace.id,
                WorkspaceMembership.user_id == actor.id,
            )
        )
        membership.role = "admin"
        workspace_id = workspace.id
        target = User(email="target@example.test", password_hash="fixture-only")
        db.add(target)
        db.flush()
        db.add(WorkspaceMembership(workspace_id=workspace_id, user_id=target.id, role="member"))
        target_id = target.id
    assert (
        api_client.post(
            f"/api/workspaces/{workspace_id}/invitations",
            json={"email": "admin@example.test", "role": "admin"},
        ).status_code
        == 403
    )
    assert (
        api_client.patch(
            f"/api/workspaces/{workspace_id}/members/{target_id}", json={"role": "admin"}
        ).status_code
        == 403
    )


def test_owner_transfer_member_removal_preserves_history(api_client, actor, engine):
    workspace = api_client.post("/api/workspaces", json={"name": "Lifecycle"}).json()
    with Session(engine) as db, db.begin():
        target = User(email="new-owner@example.test", password_hash="fixture-only")
        db.add(target)
        db.flush()
        db.add(WorkspaceMembership(workspace_id=workspace["id"], user_id=target.id, role="member"))
        db.flush()
        task = Task(
            workspace_id=workspace["id"],
            owner_id=actor.id,
            title="handoff task",
            assignee_id=actor.id,
        )
        db.add(task)
        db.flush()
        task_id, target_id = task.id, target.id
        db.add(
            TaskComment(
                workspace_id=workspace["id"], task_id=task_id, author_id=actor.id, body="preserve"
            )
        )
        db.add(
            TaskActivity(
                workspace_id=workspace["id"],
                task_id=task_id,
                actor_id=actor.id,
                kind="created",
                detail="preserve",
            )
        )
    assert (
        api_client.post(
            f"/api/workspaces/{workspace['id']}/ownership-transfer",
            json={"new_owner_user_id": target_id},
        ).json()["is_owner"]
        is True
    )
    assert api_client.post(f"/api/workspaces/{workspace['id']}/leave", json={}).status_code == 400
    # Actor is now an ordinary member. Transfer owned work as part of leaving.
    assert (
        api_client.post(
            f"/api/workspaces/{workspace['id']}/leave",
            json={"transfer_owned_tasks_to": target_id},
        ).status_code
        == 204
    )
    with Session(engine) as db:
        task = db.get(Task, task_id)
        assert task.owner_id == target_id
        assert task.assignee_id is None
        assert (
            db.scalar(select(func.count(TaskComment.id)).where(TaskComment.task_id == task_id)) == 1
        )
        assert (
            db.scalar(select(func.count(TaskActivity.id)).where(TaskActivity.task_id == task_id))
            == 1
        )
        assert (
            db.scalar(
                select(func.count(WorkspaceMembership.id)).where(
                    WorkspaceMembership.workspace_id == workspace["id"],
                    WorkspaceMembership.user_id == actor.id,
                )
            )
            == 0
        )
