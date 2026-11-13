from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models import (
    Category,
    Task,
    TaskActivity,
    TaskComment,
    User,
    Workspace,
    WorkspaceMembership,
)


def create_second_workspace(engine, member_ids=()):
    with Session(engine) as db, db.begin():
        owner = User(email="second-owner@example.test", password_hash="fixture-only", role="admin")
        db.add(owner)
        db.flush()
        workspace = Workspace(
            name="Second Workspace",
            slug="second-workspace",
            owner_user_id=owner.id,
            created_by_id=owner.id,
        )
        db.add(workspace)
        db.flush()
        db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=owner.id, role="admin"))
        for user_id in member_ids:
            db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=user_id, role="member"))
        category = Category(workspace_id=workspace.id, name="Second category")
        db.add(category)
        db.flush()
        return workspace.id, owner.id, category.id


def test_workspace_header_validation_and_membership_fallback(api_client, actor, engine):
    with Session(engine) as db:
        workspace_id = db.scalar(select(Workspace.id).order_by(Workspace.id).limit(1))
    assert api_client.get("/api/tasks").status_code == 200
    discovery = api_client.get("/api/workspaces")
    assert discovery.status_code == 200
    assert len(discovery.json()) == 1
    assert discovery.json()[0] == {
        "id": workspace_id,
        "name": "Test Workspace",
        "slug": "test-workspace",
        "role": "member",
        "is_owner": False,
    }
    assert api_client.get("/api/tasks", headers={"X-Workspace-ID": "abc"}).status_code == 400
    assert api_client.get("/api/tasks", headers={"X-Workspace-ID": "0"}).status_code == 400
    assert api_client.get("/api/tasks", headers={"X-Workspace-ID": "999999"}).json() == {
        "detail": "Workspace not found"
    }

    other_workspace_id, _, _ = create_second_workspace(engine)
    denied = api_client.get("/api/tasks", headers={"X-Workspace-ID": str(other_workspace_id)})
    assert denied.status_code == 404
    with Session(engine) as db, db.begin():
        db.add(
            WorkspaceMembership(workspace_id=other_workspace_id, user_id=actor.id, role="member")
        )
    assert api_client.get("/api/tasks").status_code == 409
    assert (
        api_client.get("/api/tasks", headers={"X-Workspace-ID": str(workspace_id)}).status_code
        == 200
    )
    assert (
        api_client.get(
            "/api/tasks", headers={"X-Workspace-ID": str(other_workspace_id)}
        ).status_code
        == 200
    )


def test_no_membership_and_global_admin_do_not_grant_access(api_client, actor, engine):
    with Session(engine) as db, db.begin():
        user = db.get(User, actor.id)
        user.role = "admin"
        db.query(WorkspaceMembership).filter_by(user_id=actor.id).delete()
    response = api_client.get("/api/tasks")
    assert response.status_code == 403
    assert response.json() == {"detail": "No active workspace membership"}
    assert api_client.get("/api/workspaces").json() == []
    assert api_client.get("/api/admin/users").status_code == 403


def test_workspace_owner_permissions_derive_from_owner_reference(api_client, actor, engine):
    with Session(engine) as db, db.begin():
        workspace = db.scalar(select(Workspace).order_by(Workspace.id).limit(1))
        private_user = User(email="owner-visible@example.test", password_hash="fixture-only")
        db.add(private_user)
        db.flush()
        db.add(
            WorkspaceMembership(workspace_id=workspace.id, user_id=private_user.id, role="member")
        )
        db.flush()
        private_task = Task(
            workspace_id=workspace.id, owner_id=private_user.id, title="Owner-visible task"
        )
        db.add(private_task)
        db.flush()
        private_task_id = private_task.id
        workspace.owner_user_id = actor.id
        membership = db.scalar(
            select(WorkspaceMembership).where(
                WorkspaceMembership.workspace_id == workspace.id,
                WorkspaceMembership.user_id == actor.id,
            )
        )
        assert membership.role == "member"
    assert api_client.post("/api/categories", json={"name": "Owner category"}).status_code == 201
    assert api_client.get("/api/admin/users").status_code == 200
    assert api_client.get(f"/api/tasks/{private_task_id}").status_code == 200


def test_task_visibility_and_cross_workspace_ids_are_isolated(api_client, actor, engine):
    with Session(engine) as db, db.begin():
        workspace = db.scalar(select(Workspace).order_by(Workspace.id).limit(1))
        private_owner = User(email="private-owner@example.test", password_hash="fixture-only")
        db.add(private_owner)
        db.flush()
        db.add(
            WorkspaceMembership(workspace_id=workspace.id, user_id=private_owner.id, role="member")
        )
        db.flush()
        private_task = Task(
            workspace_id=workspace.id, owner_id=private_owner.id, title="Private task"
        )
        db.add(private_task)
        db.flush()
        private_task_id = private_task.id
    other_workspace_id, other_owner_id, _ = create_second_workspace(engine)
    with Session(engine) as db, db.begin():
        other_task = Task(
            workspace_id=other_workspace_id, owner_id=other_owner_id, title="Other tenant task"
        )
        db.add(other_task)
        db.flush()
        other_task_id = other_task.id

    assert api_client.get("/api/tasks").json() == []
    assert api_client.get(f"/api/tasks/{private_task_id}").status_code == 403
    assert (
        api_client.put(f"/api/tasks/{private_task_id}", json={"title": "Steal"}).status_code == 403
    )
    assert api_client.delete(f"/api/tasks/{private_task_id}").status_code == 403
    other_headers = {"X-Workspace-ID": str(other_workspace_id)}
    assert api_client.get(f"/api/tasks/{other_task_id}", headers=other_headers).status_code == 404
    assert (
        api_client.put(
            f"/api/tasks/{other_task_id}", json={"title": "Steal"}, headers=other_headers
        ).status_code
        == 404
    )
    assert (
        api_client.delete(f"/api/tasks/{other_task_id}", headers=other_headers).status_code == 404
    )
    assert (
        api_client.post(
            f"/api/tasks/{other_task_id}/comments",
            headers=other_headers,
            json={"body": "Cross-workspace comment"},
        ).status_code
        == 404
    )
    with Session(engine) as db, db.begin():
        db.get(User, actor.id).role = "admin"
    assert api_client.get(f"/api/tasks/{other_task_id}", headers=other_headers).status_code == 404


def test_scoped_categories_assignments_comments_and_activity(api_client, actor, engine):
    other_workspace_id, other_owner_id, other_category_id = create_second_workspace(engine)
    with Session(engine) as db, db.begin():
        workspace = db.scalar(select(Workspace).order_by(Workspace.id).limit(1))
        membership = db.scalar(
            select(WorkspaceMembership).where(
                WorkspaceMembership.workspace_id == workspace.id,
                WorkspaceMembership.user_id == actor.id,
            )
        )
        membership.role = "admin"
        workspace_id = workspace.id
        own_category_id = db.scalar(
            select(Category.id).where(
                Category.workspace_id == workspace.id, Category.name == "Work"
            )
        )
    assert api_client.get("/api/categories").status_code == 200
    assert all(item["id"] != other_category_id for item in api_client.get("/api/categories").json())
    assert api_client.post("/api/categories", json={"name": "Scoped"}).status_code == 201
    assert api_client.post("/api/categories", json={"name": "Scoped"}).status_code == 409

    wrong_assignee = api_client.post(
        "/api/tasks", json={"title": "Bad assignee", "assignee_id": other_owner_id}
    )
    assert wrong_assignee.status_code == 400
    wrong_category = api_client.post(
        "/api/tasks", json={"title": "Bad category", "category_id": other_category_id}
    )
    assert wrong_category.status_code == 400
    assert (
        api_client.post(
            "/api/tasks", json={"title": "Forged", "owner_id": other_owner_id}
        ).status_code
        == 422
    )

    created = api_client.post(
        "/api/tasks", json={"title": "Scoped task", "category_id": own_category_id}
    )
    assert created.status_code == 201
    task_id = created.json()["id"]
    assert (
        api_client.post(
            f"/api/tasks/{task_id}/comments", json={"body": "Scoped comment"}
        ).status_code
        == 201
    )
    assert (
        api_client.patch(f"/api/tasks/{task_id}/status", json={"status": "done"}).status_code == 200
    )
    assert (
        api_client.patch(
            f"/api/tasks/{task_id}/status",
            json={"status": "todo", "workspace_id": other_workspace_id},
        ).status_code
        == 422
    )
    assert len(api_client.get(f"/api/tasks/{task_id}/activity").json()) == 2
    foreign_task_id = api_client.post(
        "/api/tasks",
        headers={"X-Workspace-ID": str(other_workspace_id)},
        json={"title": "Other task"},
    ).status_code
    assert foreign_task_id == 404

    with Session(engine) as db:
        assert db.scalar(select(Task.workspace_id).where(Task.id == task_id)) == workspace_id
        assert (
            db.scalar(select(TaskComment.workspace_id).where(TaskComment.task_id == task_id))
            == workspace_id
        )
        assert (
            db.scalar(select(TaskActivity.workspace_id).where(TaskActivity.task_id == task_id))
            == workspace_id
        )
        assert (
            db.scalar(select(func.count(Category.id)).where(Category.workspace_id.is_(None))) == 0
        )
        assert db.scalar(select(func.count(Task.id)).where(Task.workspace_id.is_(None))) == 0
        assert (
            db.scalar(select(func.count(TaskComment.id)).where(TaskComment.workspace_id.is_(None)))
            == 0
        )
        assert (
            db.scalar(
                select(func.count(TaskActivity.id)).where(TaskActivity.workspace_id.is_(None))
            )
            == 0
        )


def test_analytics_team_search_and_activity_respect_workspace_and_visibility(
    api_client, actor, engine
):
    with Session(engine) as db, db.begin():
        workspace = db.scalar(select(Workspace).order_by(Workspace.id).limit(1))
        peer = User(email="peer@example.test", password_hash="fixture-only")
        historical_actor = User(email="former-member@example.test", password_hash="fixture-only")
        db.add_all([peer, historical_actor])
        db.flush()
        db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=peer.id, role="member"))
        historical_membership = WorkspaceMembership(
            workspace_id=workspace.id, user_id=historical_actor.id, role="member"
        )
        db.add(historical_membership)
        db.flush()
        db.delete(historical_membership)
        own_task = Task(workspace_id=workspace.id, owner_id=actor.id, title="shared marker")
        private_task = Task(workspace_id=workspace.id, owner_id=peer.id, title="secret marker")
        db.add_all([own_task, private_task])
        db.flush()
        own_task_id = own_task.id
        private_task_id = private_task.id
        db.add_all(
            [
                TaskActivity(
                    workspace_id=workspace.id,
                    task_id=own_task.id,
                    actor_id=historical_actor.id,
                    kind="created",
                    detail="historical actor",
                ),
                TaskComment(
                    workspace_id=workspace.id,
                    task_id=own_task.id,
                    author_id=historical_actor.id,
                    body="Comment by former member",
                ),
                TaskActivity(
                    workspace_id=workspace.id,
                    task_id=private_task.id,
                    actor_id=peer.id,
                    kind="created",
                    detail="private feed",
                ),
            ]
        )
    other_workspace_id, other_owner_id, _ = create_second_workspace(engine)
    with Session(engine) as db, db.begin():
        db.add(
            Task(workspace_id=other_workspace_id, owner_id=other_owner_id, title="shared marker")
        )

    assert [item["title"] for item in api_client.get("/api/tasks?q=marker").json()] == [
        "shared marker"
    ]
    assert api_client.get("/api/analytics").json()["total"] == 1
    team = api_client.get("/api/team").json()
    assert {item["email"] for item in team} == {
        actor.email,
        "owner-fixture@example.test",
        "peer@example.test",
    }
    assert api_client.get(f"/api/tasks/{private_task_id}/activity").status_code == 403
    own_activity = api_client.get(f"/api/tasks/{own_task_id}/activity")
    assert own_activity.status_code == 200
    assert own_activity.json()[0]["detail"] == "historical actor"
    comments = api_client.get(f"/api/tasks/{own_task_id}/comments").json()
    assert comments[0]["author_email"] == "former-member@example.test"
