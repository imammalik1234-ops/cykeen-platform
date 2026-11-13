from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models import Task, User, Workspace, WorkspaceMembership, utcnow
from backend.security import current_user


@pytest.fixture
def members(engine, actor):
    with Session(engine) as db:
        users = [
            User(email=f"member{i}@example.test", password_hash="fixture-only") for i in range(2)
        ]
        db.add_all(users)
        db.flush()
        workspace = db.scalar(select(Workspace).order_by(Workspace.id).limit(1))
        db.add_all(
            [
                WorkspaceMembership(workspace_id=workspace.id, user_id=user.id, role="member")
                for user in users
            ]
        )
        db.commit()
        for user in users:
            db.refresh(user)
            db.expunge(user)
    return users


def make_workspace_admin(engine, user_id):
    with Session(engine) as db, db.begin():
        workspace = db.scalar(select(Workspace).order_by(Workspace.id).limit(1))
        membership = db.scalar(
            select(WorkspaceMembership).where(
                WorkspaceMembership.workspace_id == workspace.id,
                WorkspaceMembership.user_id == user_id,
            )
        )
        membership.role = "admin"


def test_admin_assignment_and_assignee_boundaries(api_client, app, actor, members):
    make_workspace_admin(api_client.app.state.engine, actor.id)
    member, outsider = members
    created = api_client.post(
        "/api/tasks",
        json={
            "title": "Team task",
            "priority": "critical",
            "status": "review",
            "assignee_id": member.id,
            "due_date": "2026-01-01",
        },
    )
    assert created.status_code == 201
    task_id = created.json()["id"]
    assert created.json()["is_overdue"] is True
    app.dependency_overrides[current_user] = lambda: member
    assert api_client.get(f"/api/tasks/{task_id}").status_code == 200
    assert len(api_client.get("/api/tasks").json()) == 1
    assert (
        api_client.patch(f"/api/tasks/{task_id}/status", json={"status": "done"}).status_code == 200
    )
    assert api_client.get(f"/api/tasks/{task_id}").json()["is_overdue"] is False
    assert api_client.put(f"/api/tasks/{task_id}", json={"title": "Replace"}).status_code == 403
    assert api_client.delete(f"/api/tasks/{task_id}").status_code == 403
    assert (
        api_client.post(
            "/api/tasks", json={"title": "Unauthorized", "assignee_id": outsider.id}
        ).status_code
        == 403
    )
    app.dependency_overrides[current_user] = lambda: outsider
    assert api_client.get("/api/tasks").json() == []
    assert (
        api_client.patch(f"/api/tasks/{task_id}/status", json={"status": "todo"}).status_code == 403
    )


@pytest.mark.parametrize(
    "data",
    [
        {"priority": "urgent"},
        {"due_date": "tomorrow"},
        {"due_date": "2026-02-30"},
        {"assignee_id": -1},
        {"status": "completed"},
    ],
)
def test_planning_validation(api_client, data):
    assert api_client.post("/api/tasks", json={"title": "Validate", **data}).status_code == 422


def test_assignment_validation_preservation_and_unassign(api_client, actor, members):
    make_workspace_admin(api_client.app.state.engine, actor.id)
    assert (
        api_client.post("/api/tasks", json={"title": "Bad", "assignee_id": 99999}).status_code
        == 400
    )
    task = api_client.post(
        "/api/tasks", json={"title": "Assign", "assignee_id": members[0].id}
    ).json()
    path = f"/api/tasks/{task['id']}"
    assert api_client.put(path, json={"title": "Preserve"}).json()["assignee_id"] == members[0].id
    assert (
        api_client.put(path, json={"title": "Unassign", "assignee_id": None}).json()["assignee_id"]
        is None
    )


def test_filters_analytics_and_private_scope(api_client, engine, actor, members):
    today = utcnow().date()
    with Session(engine) as db:
        workspace = db.scalar(select(Workspace).order_by(Workspace.id).limit(1))
        workspace_id = workspace.id
        db.add_all(
            [
                Task(
                    workspace_id=workspace.id,
                    title="Design review",
                    owner_id=actor.id,
                    assignee_id=members[0].id,
                    status="review",
                    priority="high",
                    category_id=1,
                    due_date=today - timedelta(days=1),
                ),
                Task(
                    workspace_id=workspace.id,
                    title="Design complete",
                    owner_id=actor.id,
                    status="done",
                    due_date=today - timedelta(days=2),
                ),
                Task(
                    workspace_id=workspace.id,
                    title="Not due yet",
                    owner_id=actor.id,
                    priority="low",
                    due_date=today,
                ),
                Task(
                    workspace_id=workspace.id,
                    title="Private other user",
                    owner_id=members[1].id,
                    priority="critical",
                ),
            ]
        )
        db.commit()
    assert len(api_client.get("/api/tasks?q=design").json()) == 2
    assert (
        len(
            api_client.get(
                f"/api/tasks?status=review&priority=high&category_id=1&assignee_id={members[0].id}"
            ).json()
        )
        == 1
    )
    assert len(api_client.get("/api/tasks?assignee_id=unassigned").json()) == 2
    assert len(api_client.get("/api/tasks?overdue=true").json()) == 1
    assert api_client.get("/api/tasks?q=%25").json() == []  # literal percent, not wildcard
    stats = api_client.get("/api/analytics").json()
    assert stats["total"] == 3 and stats["overdue"] == 1 and stats["completion_rate"] == 33.3
    assert stats["by_status"]["review"] == 1
    with Session(engine) as db:
        expected_team_ids = set(
            db.scalars(
                select(WorkspaceMembership.user_id).where(
                    WorkspaceMembership.workspace_id == workspace_id
                )
            ).all()
        )
    assert {item["id"] for item in api_client.get("/api/team").json()} == expected_team_ids


@pytest.mark.parametrize(
    "query", ["priority=invalid", "status=invalid", "assignee_id=abc", "category_id=-1"]
)
def test_filter_validation(api_client, query):
    assert api_client.get(f"/api/tasks?{query}").status_code == 422


def test_long_registered_email_does_not_break_assignment_history(api_client, actor, engine):
    make_workspace_admin(engine, actor.id)
    email = "a" * 64 + "@" + "b" * 63 + "." + "c" * 63 + "." + "d" * 60
    with Session(engine) as db:
        member = User(email=email, password_hash="fixture-only")
        db.add(member)
        db.flush()
        workspace = db.scalar(select(Workspace).order_by(Workspace.id).limit(1))
        db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=member.id, role="member"))
        db.commit()
        member_id = member.id
    result = api_client.post("/api/tasks", json={"title": "Long address", "assignee_id": member_id})
    assert result.status_code == 201
    events = api_client.get(f"/api/tasks/{result.json()['id']}/activity").json()
    assert len(events[0]["detail"]) <= 250
    assert api_client.get("/api/tasks?assignee_id=" + "9" * 5000).status_code == 422
