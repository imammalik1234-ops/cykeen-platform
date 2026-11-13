"""Project task behavior on disposable SQLite and isolated PostgreSQL schemas."""

# ruff: noqa: F811 -- Re-exported fixture supplies both database dialects.

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session
from test_project_api import (  # noqa: F401
    create_project_as,
    login,
    project_environment,
)
from test_project_foundation import disposable_pg_url, foundation_engine  # noqa: F401

from backend.database import initialize
from backend.models import Task, TaskActivity, TaskComment, User, Workspace, WorkspaceMembership
from backend.schemas import TaskInput
from backend.security import WorkspaceContext
from backend.tasks import change_task_project, validate_assignment


@pytest.fixture(autouse=True)
def association_schema(project_environment):
    initialize(project_environment[1], target_version=10)


def test_move_attach_detach_retains_identity_history_and_deletion_guard(project_environment):
    client, engine, _, _, _ = project_environment
    first = create_project_as(project_environment)["id"]
    second = create_project_as(project_environment)["id"]
    created = client.post("/api/tasks", json={"title": "Survives moves"})
    assert created.status_code == 201, created.text
    task_id = created.json()["id"]
    path = f"/api/tasks/{task_id}"
    assert client.post(f"{path}/comments", json={"body": "Keep history"}).status_code == 201
    assert client.patch(f"{path}/project", json={}).status_code == 422
    for destination in (first, second, None):
        response = client.patch(f"{path}/project", json={"project_id": destination})
        assert response.status_code == 200, response.text
        assert response.json()["id"] == task_id
        assert response.json()["project_id"] == destination
        assert response.json()["ever_project_linked"] is True
        assert client.put(path, json={"title": "Preserved"}).json()["project_id"] == destination
    assert client.delete(path).status_code == 409
    assert client.get(f"{path}/comments").json()[0]["body"] == "Keep history"
    events = client.get(f"{path}/activity").json()
    assert sum(item["kind"] == "project_changed" for item in events) == 3
    with Session(engine) as db:
        assert db.get(Task, task_id).ever_project_linked is True


def test_move_checks_source_destination_archive_and_eligibility(project_environment):
    client, engine, users, _, second_workspace = project_environment
    source = create_project_as(project_environment)["id"]
    destination = create_project_as(project_environment, access_mode="restricted")["id"]
    created = login(project_environment, "member").post(
        "/api/tasks", json={"title": "Member owned", "project_id": source}
    )
    task_id = created.json()["id"]
    path = f"/api/tasks/{task_id}"
    assert client.patch(f"{path}/project", json={"project_id": None}).status_code == 403
    owner = login(project_environment, "owner")
    assert owner.patch(f"{path}/project", json={"project_id": destination}).status_code == 409
    assert owner.get(path).json()["project_id"] == source
    assert (
        owner.post(
            f"/api/projects/{destination}/members", json={"user_id": users["member"]}
        ).status_code
        == 201
    )
    assert owner.patch(f"{path}/project", json={"project_id": destination}).status_code == 200
    assert owner.post(f"/api/projects/{destination}/archive", json={}).status_code == 200
    assert owner.patch(f"{path}/project", json={"project_id": None}).status_code == 409
    assert owner.post(f"/api/projects/{destination}/restore", json={}).status_code == 200
    assert owner.post(f"/api/projects/{source}/archive", json={}).status_code == 200
    assert owner.patch(f"{path}/project", json={"project_id": source}).status_code == 409
    owner.headers["X-Workspace-ID"] = str(second_workspace)
    assert owner.patch(f"{path}/project", json={"project_id": None}).status_code == 404
    with Session(engine) as db:
        assert db.get(Task, task_id).project_id == destination


def test_move_service_rolls_back_association_retention_and_activity(project_environment):
    client, engine, users, workspace_id, _ = project_environment
    pid = create_project_as(project_environment)["id"]
    task_id = client.post("/api/tasks", json={"title": "Atomic"}).json()["id"]
    with Session(engine) as db:
        context = WorkspaceContext(
            db.get(Workspace, workspace_id),
            db.scalar(
                select(WorkspaceMembership).where(
                    WorkspaceMembership.workspace_id == workspace_id,
                    WorkspaceMembership.user_id == users["owner"],
                )
            ),
            db.get(User, users["owner"]),
        )
        change_task_project(db, task_id, pid, context)
        db.rollback()  # Simulate a later failure before the single commit.
    with Session(engine) as db:
        task = db.get(Task, task_id)
        assert task.project_id is None and not task.ever_project_linked
        assert (
            db.scalar(
                select(func.count(TaskActivity.id)).where(
                    TaskActivity.task_id == task_id, TaskActivity.kind == "project_changed"
                )
            )
            == 0
        )


def test_move_api_failure_rolls_back_and_manager_needs_both_projects(
    project_environment, monkeypatch
):
    import backend.tasks as tasks

    client, engine, users, _, _ = project_environment
    source = create_project_as(project_environment)["id"]
    target = create_project_as(project_environment)["id"]
    task_id = client.post("/api/tasks", json={"title": "Atomic API", "project_id": source}).json()[
        "id"
    ]
    path = f"/api/tasks/{task_id}"
    assert (
        client.post(
            f"/api/projects/{source}/members",
            json={"user_id": users["manager"], "role": "manager"},
        ).status_code
        == 201
    )
    manager = login(project_environment, "manager")
    assert manager.patch(f"{path}/project", json={"project_id": target}).status_code == 403
    owner = login(project_environment, "owner")
    assert (
        owner.post(
            f"/api/projects/{target}/members",
            json={"user_id": users["manager"], "role": "manager"},
        ).status_code
        == 201
    )
    manager = login(project_environment, "manager")
    assert manager.patch(f"{path}/project", json={"project_id": target}).status_code == 200
    assert manager.patch(f"{path}/project", json={"project_id": target}).status_code == 409
    before = len(manager.get(f"{path}/activity").json())
    original = tasks.record_activity

    def fail_after_recording(*args):
        original(*args)
        args[0].flush()
        raise HTTPException(409, "Synthetic failure after activity flush")

    monkeypatch.setattr(tasks, "record_activity", fail_after_recording)
    assert manager.patch(f"{path}/project", json={"project_id": None}).status_code == 409
    assert manager.get(path).json()["project_id"] == target
    assert len(manager.get(f"{path}/activity").json()) == before
    with Session(engine) as db:
        assert db.get(Task, task_id).ever_project_linked


def test_restricted_move_validates_assignee_and_admin_cannot_bypass(project_environment):
    client, _, users, _, _ = project_environment
    source = create_project_as(project_environment)["id"]
    target = create_project_as(project_environment, access_mode="restricted")["id"]
    task_id = client.post(
        "/api/tasks",
        json={"title": "Assigned", "project_id": source, "assignee_id": users["viewer"]},
    ).json()["id"]
    path = f"/api/tasks/{task_id}"
    admin = login(project_environment, "admin")
    assert admin.patch(f"{path}/project", json={"project_id": target}).status_code == 409
    owner = login(project_environment, "owner")
    assert (
        owner.post(f"/api/projects/{target}/members", json={"user_id": users["viewer"]}).status_code
        == 201
    )
    admin = login(project_environment, "admin")
    assert admin.patch(f"{path}/project", json={"project_id": target}).status_code == 200
    response = admin.patch(f"{path}/project", json={"project_id": None})
    assert response.status_code == 200
    assert response.json()["assignee_id"] == users["viewer"]


def test_assignment_service_distinguishes_create_from_noop_update(project_environment):
    _, engine, users, workspace_id, _ = project_environment
    pid = create_project_as(project_environment)["id"]
    with Session(engine) as db:
        context = WorkspaceContext(
            db.get(Workspace, workspace_id),
            db.scalar(
                select(WorkspaceMembership).where(
                    WorkspaceMembership.workspace_id == workspace_id,
                    WorkspaceMembership.user_id == users["member"],
                )
            ),
            db.get(User, users["member"]),
        )
        task = Task(
            workspace_id=workspace_id,
            project_id=pid,
            owner_id=users["member"],
            assignee_id=users["viewer"],
            ever_project_linked=True,
            title="Service check",
        )
        data = TaskInput(title="Service check", assignee_id=users["viewer"])
        validate_assignment(db, data, context, task)
        with pytest.raises(HTTPException) as error:
            validate_assignment(db, data, context, task, creating=True)
        assert error.value.status_code == 403
        task.assignee_id = None
        with pytest.raises(HTTPException) as error:
            validate_assignment(db, data, context, task)
        assert error.value.status_code == 403


def test_project_task_creation_listing_filters_and_visibility(project_environment):
    client, engine, users, workspace_id, _ = project_environment
    project = create_project_as(project_environment, "owner")
    pid = project["id"]
    first = login(project_environment, "member").post(
        "/api/tasks", json={"title": "Alpha", "project_id": pid, "priority": "high"}
    )
    assert first.status_code == 201, first.text
    second = login(project_environment, "member").post(
        "/api/tasks", json={"title": "Beta", "project_id": pid, "priority": "low"}
    )
    assert second.status_code == 201, second.text
    first_id = first.json()["id"]
    assert first.json()["owner_id"] == users["member"]
    assert login(project_environment, "viewer").get(f"/api/tasks/{first_id}").status_code == 200
    assert len(client.get("/api/tasks", params={"project_id": pid}).json()) == 2
    assert len(client.get("/api/tasks", params={"project_id": pid, "limit": 1}).json()) == 1
    assert len(client.get("/api/tasks", params={"project_id": pid, "offset": 1}).json()) == 1
    assert [
        item["id"]
        for item in client.get("/api/tasks", params={"project_id": pid, "priority": "high"}).json()
    ] == [first_id]
    assert (
        client.get("/api/tasks", params={"project_id": pid, "q": "Alpha"}).json()[0]["id"]
        == first_id
    )
    with Session(engine) as db:
        stored = db.get(Task, first_id)
        assert stored.workspace_id == workspace_id
        assert stored.project_id == pid and stored.ever_project_linked is True

    assert (
        login(project_environment, "owner")
        .post(f"/api/projects/{pid}/members", json={"user_id": users["member"]})
        .status_code
        == 201
    )
    assert (
        login(project_environment, "owner")
        .patch(f"/api/projects/{pid}/access-mode", json={"access_mode": "restricted"})
        .status_code
        == 200
    )
    viewer = login(project_environment, "viewer")
    assert viewer.get(f"/api/tasks/{first_id}").status_code == 404
    assert viewer.get("/api/tasks", params={"project_id": pid}).json() == []
    assert viewer.post("/api/tasks", json={"title": "Denied", "project_id": pid}).status_code == 404
    assert login(project_environment, "admin").get(f"/api/tasks/{first_id}").status_code == 200
    with Session(engine) as db, db.begin():
        db.execute(
            text("DELETE FROM workspace_memberships WHERE workspace_id=:w AND user_id=:u"),
            {"w": workspace_id, "u": users["viewer"]},
        )
    assert login(project_environment, "viewer").get(f"/api/tasks/{first_id}").status_code == 404


def test_project_task_edit_assignment_status_and_comments(project_environment):
    client, engine, users, _, _ = project_environment
    project = create_project_as(project_environment)
    pid = project["id"]
    assert (
        login(project_environment, "owner")
        .post(
            f"/api/projects/{pid}/members",
            json={"user_id": users["manager"], "role": "manager"},
        )
        .status_code
        == 201
    )
    created = login(project_environment, "member").post(
        "/api/tasks", json={"title": "Owned", "project_id": pid, "assignee_id": None}
    )
    assert created.status_code == 201, created.text
    task_id = created.json()["id"]
    path = f"/api/tasks/{task_id}"
    assert login(project_environment, "viewer").put(path, json={"title": "No"}).status_code == 403
    assert (
        login(project_environment, "member")
        .put(path, json={"title": "Own edit", "project_id": pid})
        .status_code
        == 200
    )
    assert (
        login(project_environment, "member")
        .put(path, json={"title": "No assignment", "assignee_id": users["viewer"]})
        .status_code
        == 403
    )
    assert (
        login(project_environment, "member")
        .put(path, json={"title": "No move", "project_id": None})
        .status_code
        == 400
    )
    assert (
        login(project_environment, "viewer")
        .patch(f"{path}/status", json={"status": "review"})
        .status_code
        == 200
    )
    assert (
        login(project_environment, "viewer")
        .post(f"{path}/comments", json={"body": "Reviewed"})
        .status_code
        == 201
    )
    assert client.get(f"{path}/comments").json()[0]["body"] == "Reviewed"
    assert "status_changed" in {item["kind"] for item in client.get(f"{path}/activity").json()}

    assigned = login(project_environment, "manager").put(
        path, json={"title": "Managed", "assignee_id": users["viewer"]}
    )
    assert assigned.status_code == 200, assigned.text
    assert assigned.json()["assignee_id"] == users["viewer"]
    assert (
        login(project_environment, "member")
        .put(path, json={"title": "Still owned", "assignee_id": users["viewer"]})
        .status_code
        == 200
    )
    assert (
        login(project_environment, "admin")
        .put(path, json={"title": "Admin edit", "assignee_id": users["member"]})
        .status_code
        == 200
    )
    assert (
        login(project_environment, "manager")
        .put(path, json={"title": "Bad", "assignee_id": users["outsider"]})
        .status_code
        == 400
    )
    with Session(engine) as db:
        assert db.get(Task, task_id).assignee_id == users["member"]
        assert (
            db.scalar(select(func.count(TaskComment.id)).where(TaskComment.task_id == task_id)) == 1
        )

    assert (
        login(project_environment, "owner")
        .post(f"/api/projects/{pid}/members", json={"user_id": users["member"]})
        .status_code
        == 201
    )
    assert (
        login(project_environment, "owner")
        .patch(f"/api/projects/{pid}/access-mode", json={"access_mode": "restricted"})
        .status_code
        == 200
    )
    assert (
        login(project_environment, "manager")
        .put(path, json={"title": "Ineligible", "assignee_id": users["viewer"]})
        .status_code
        == 400
    )


def test_project_task_archive_and_permanent_retention(project_environment):
    client, engine, _, _, _ = project_environment
    pid = create_project_as(project_environment)["id"]
    created = client.post("/api/tasks", json={"title": "Retained", "project_id": pid})
    assert created.status_code == 201, created.text
    task_id = created.json()["id"]
    path = f"/api/tasks/{task_id}"
    assert client.delete(path).status_code == 409
    assert client.post(f"/api/projects/{pid}/archive", json={}).status_code == 200
    assert client.get(path).status_code == 200
    assert client.get(f"{path}/activity").status_code == 200
    assert (
        client.post("/api/tasks", json={"title": "Blocked", "project_id": pid}).status_code == 409
    )
    assert client.put(path, json={"title": "Blocked"}).status_code == 409
    assert client.patch(f"{path}/status", json={"status": "done"}).status_code == 409
    assert client.post(f"{path}/comments", json={"body": "Blocked"}).status_code == 409
    assert client.delete(path).status_code == 409
    with Session(engine) as db:
        task = db.get(Task, task_id)
        assert task.ever_project_linked is True
        assert (
            db.scalar(select(func.count(TaskActivity.id)).where(TaskActivity.task_id == task_id))
            == 1
        )
    with Session(engine) as db:
        with pytest.raises(DBAPIError):
            db.execute(
                text("UPDATE tasks SET ever_project_linked=false WHERE id=:id"), {"id": task_id}
            )
            db.commit()
        db.rollback()
    assert client.post(f"/api/projects/{pid}/restore", json={}).status_code == 200
    assert client.get(path).json()["project_id"] == pid
