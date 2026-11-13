"""Authenticated project workflows against disposable SQLite and PostgreSQL."""

# ruff: noqa: F811 -- Imported parametrized pytest fixture is a test dependency.

import uuid
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session
from test_project_foundation import disposable_pg_url, foundation_engine  # noqa: F401

from backend.config import Settings
from backend.database import initialize
from backend.main import create_app
from backend.models import (
    LoginSession,
    Project,
    ProjectEvent,
    ProjectMembership,
    Task,
    User,
    Workspace,
    WorkspaceMembership,
    utcnow,
)
from backend.projects import change_metadata, project_context
from backend.schemas import ProjectSettingsInput
from backend.security import COOKIE_NAME, WorkspaceContext, token_hash

CSRF = "a" * 64


@pytest.fixture
def project_environment(foundation_engine, request):
    initialize(foundation_engine, target_version=getattr(request, "param", 10))
    with Session(foundation_engine) as db, db.begin():
        users = {}
        for label in ("owner", "admin", "manager", "member", "viewer", "outsider"):
            user = User(
                email=f"project-{label}@example.test",
                password_hash="synthetic-fixture-only",
                role="admin" if label == "outsider" else "user",
            )
            db.add(user)
            db.flush()
            users[label] = user.id
        primary = Workspace(
            name="Project tests",
            slug="project-tests",
            owner_user_id=users["owner"],
            created_by_id=users["owner"],
        )
        second = Workspace(
            name="Other project tests",
            slug="other-project-tests",
            owner_user_id=users["outsider"],
            created_by_id=users["outsider"],
        )
        db.add_all([primary, second])
        db.flush()
        for label in ("owner", "admin", "manager", "member", "viewer"):
            db.add(
                WorkspaceMembership(
                    workspace_id=primary.id,
                    user_id=users[label],
                    role="admin" if label == "admin" else "member",
                )
            )
        db.add(
            WorkspaceMembership(workspace_id=second.id, user_id=users["outsider"], role="member")
        )
        primary_id, second_id = primary.id, second.id
    app = create_app(
        Settings(environment="test", app_origin="http://testserver"), foundation_engine
    )
    with TestClient(app) as client:
        client.headers.update(
            {"Origin": "http://testserver", "X-CSRF-Token": CSRF, "X-Workspace-ID": str(primary_id)}
        )
        yield client, foundation_engine, users, primary_id, second_id


def login(environment, label):
    client, engine, users, _, _ = environment
    token = uuid.uuid4().hex
    with Session(engine) as db, db.begin():
        db.add(
            LoginSession(
                token_hash=token_hash(token),
                user_id=users[label],
                csrf_token=CSRF,
                expires_at=utcnow() + timedelta(hours=1),
            )
        )
    client.cookies.set(COOKIE_NAME, token)
    return client


def create_project_as(environment, label="owner", **overrides):
    client = login(environment, label)
    response = client.post("/api/projects", json={"name": "Delivery", **overrides})
    assert response.status_code == 201, response.text
    return response.json()


def test_complete_project_acceptance(project_environment):
    client, engine, users, workspace_id, _ = project_environment
    assert client.get("/api/projects").status_code == 401
    project = create_project_as(project_environment)
    pid = project["id"]
    root = f"/api/projects/{pid}"
    assert project["owner_user_id"] == users["owner"]
    assert project["effective_role"] == "owner"
    assert project["is_explicit_member"] is True
    with Session(engine) as db:
        owner_record = db.get(ProjectMembership, (workspace_id, pid, users["owner"]))
        assert owner_record.role == "member"
        assert (
            db.scalar(select(func.count(ProjectEvent.id)).where(ProjectEvent.project_id == pid))
            == 1
        )
    assert (
        client.post(
            f"{root}/members", json={"user_id": users["manager"], "role": "manager"}
        ).status_code
        == 201
    )
    assert client.post(f"{root}/members", json={"user_id": users["member"]}).status_code == 201
    assert client.post(f"{root}/members", json={"user_id": users["member"]}).status_code == 409
    assert client.post(f"{root}/members", json={"user_id": users["outsider"]}).status_code == 400
    assert client.delete(f"{root}/members/{users['owner']}").status_code == 400
    assert (
        client.patch(f"{root}/members/{users['owner']}", json={"role": "manager"}).status_code
        == 400
    )
    assert client.get("/api/projects").json()[0]["id"] == pid
    assert client.get(root).status_code == 200
    assert client.get(f"{root}/members").json()[0]["role"] in {"owner", "manager", "member"}

    assert login(project_environment, "viewer").get(root).status_code == 200
    assert (
        login(project_environment, "owner")
        .patch(f"{root}/access-mode", json={"access_mode": "restricted"})
        .status_code
        == 200
    )
    assert login(project_environment, "viewer").get(root).status_code == 404
    assert login(project_environment, "viewer").get("/api/projects").json() == []
    assert login(project_environment, "admin").get(root).status_code == 200
    assert login(project_environment, "manager").get(root).status_code == 200
    assert login(project_environment, "member").get(root).status_code == 200
    assert client.post(f"{root}/members", json={"user_id": users["viewer"]}).status_code == 403
    assert (
        login(project_environment, "manager")
        .post(f"{root}/members", json={"user_id": users["viewer"]})
        .status_code
        == 201
    )
    assert (
        login(project_environment, "manager")
        .patch(f"{root}/members/{users['member']}", json={"role": "manager"})
        .status_code
        == 403
    )
    assert (
        login(project_environment, "owner")
        .patch(f"{root}/members/{users['member']}", json={"role": "manager"})
        .status_code
        == 200
    )
    assert (
        login(project_environment, "manager")
        .delete(f"{root}/members/{users['member']}")
        .status_code
        == 403
    )
    assert (
        login(project_environment, "owner").delete(f"{root}/members/{users['viewer']}").status_code
        == 204
    )
    assert login(project_environment, "viewer").get(root).status_code == 404
    assert login(project_environment, "admin").post(f"{root}/archive", json={}).status_code == 200
    assert (
        login(project_environment, "manager")
        .post(f"{root}/members", json={"user_id": users["viewer"]})
        .status_code
        == 409
    )
    assert (
        login(project_environment, "owner")
        .patch(f"{root}/access-mode", json={"access_mode": "workspace"})
        .status_code
        == 409
    )
    assert login(project_environment, "owner").post(f"{root}/restore", json={}).status_code == 200
    assert (
        login(project_environment, "owner")
        .patch(f"{root}/access-mode", json={"access_mode": "workspace"})
        .status_code
        == 200
    )
    assert login(project_environment, "viewer").get(root).status_code == 200
    assert login(project_environment, "owner").get(f"{root}/members").status_code == 200
    members = login(project_environment, "owner").get(f"{root}/members").json()
    assert {item["user_id"]: item["role"] for item in members} == {
        users["owner"]: "owner",
        users["manager"]: "manager",
        users["member"]: "manager",
    }
    events = client.get(f"{root}/activity").json()
    assert {event["kind"] for event in events} >= {
        "created",
        "member_added",
        "member_removed",
        "member_role_changed",
        "access_mode_changed",
        "archived",
        "restored",
    }
    assert all(
        event["project_id"] == pid and event["actor_id"] in users.values() for event in events
    )
    assert client.get(f"{root}/activity", params={"limit": 1}).status_code == 200
    assert len(client.get(f"{root}/activity", params={"limit": 1}).json()) == 1
    with Session(engine) as db:
        assert db.get(Project, pid).owner_user_id == users["owner"]


def test_cross_workspace_inactive_and_validation(project_environment):
    client, engine, users, workspace_id, other_id = project_environment
    project = create_project_as(project_environment)
    pid = project["id"]
    root = f"/api/projects/{pid}"
    assert client.get("/api/projects/999999").status_code == 404
    assert client.post("/api/projects", json={"name": "  "}).status_code == 422
    assert (
        client.post(
            "/api/projects", json={"name": "X", "owner_user_id": users["member"]}
        ).status_code
        == 422
    )
    assert client.patch(root, json={"owner_user_id": users["member"]}).status_code == 422
    assert client.patch(root, json={"name": "Changed"}).status_code == 200
    assert client.get(root).json()["name"] == "Changed"
    assert login(project_environment, "outsider").get(root).status_code == 404
    assert client.get("/api/projects").status_code == 404
    client.headers["X-Workspace-ID"] = str(other_id)
    assert client.get("/api/projects").json() == []
    client.headers["X-Workspace-ID"] = str(workspace_id)
    with Session(engine) as db, db.begin():
        db.execute(
            text("DELETE FROM workspace_memberships WHERE workspace_id=:wid AND user_id=:uid"),
            {"wid": workspace_id, "uid": users["viewer"]},
        )
    assert login(project_environment, "viewer").get(root).status_code == 404


def test_events_are_atomic_and_immutable(project_environment):
    from sqlalchemy import event

    client, engine, _, _, _ = project_environment
    project = create_project_as(project_environment)
    root = f"/api/projects/{project['id']}"
    before = client.get(f"{root}/activity").json()

    def reject_event(_mapper, _connection, item):
        if item.kind == "access_mode_changed":
            raise IntegrityError("injected event failure", {}, RuntimeError("fixture"))

    event.listen(ProjectEvent, "before_insert", reject_event)
    try:
        response = client.patch(f"{root}/access-mode", json={"access_mode": "restricted"})
    finally:
        event.remove(ProjectEvent, "before_insert", reject_event)
    assert response.status_code == 409
    assert client.get(root).json()["access_mode"] == "workspace"
    assert client.get(f"{root}/activity").json() == before
    event_id = before[0]["id"]
    for statement in (
        "UPDATE project_events SET kind='archived' WHERE id=:id",
        "DELETE FROM project_events WHERE id=:id",
    ):
        with Session(engine) as db:
            with pytest.raises(DBAPIError):
                db.execute(text(statement), {"id": event_id})
                db.commit()
            db.rollback()
    assert client.get(f"{root}/activity").json() == before


def test_member_creation_and_failed_membership_rollback(project_environment):
    from sqlalchemy import event

    client, engine, users, workspace_id, _ = project_environment
    project = create_project_as(project_environment, "viewer", access_mode="restricted")
    assert project["owner_user_id"] == users["viewer"]
    assert project["effective_role"] == "owner"
    assert client.get(f"/api/projects/{project['id']}").status_code == 200

    def reject_membership(_mapper, _connection, member):
        if member.user_id == users["viewer"] and member.project_id != project["id"]:
            raise IntegrityError("synthetic failure", {}, RuntimeError("fixture"))

    event.listen(ProjectMembership, "before_insert", reject_membership)
    try:
        response = client.post("/api/projects", json={"name": "Must roll back"})
    finally:
        event.remove(ProjectMembership, "before_insert", reject_membership)
    assert response.status_code == 409
    with Session(engine) as db:
        assert (
            db.scalar(
                select(func.count(Project.id)).where(
                    Project.workspace_id == workspace_id, Project.name == "Must roll back"
                )
            )
            == 0
        )
        assert db.scalar(select(func.count(ProjectEvent.id))) == 1


def test_workspace_departure_cleans_project_membership(project_environment):
    client, engine, users, workspace_id, _ = project_environment
    project = create_project_as(project_environment)
    root = f"/api/projects/{project['id']}"
    assert client.post(f"{root}/members", json={"user_id": users["member"]}).status_code == 201
    assert (
        login(project_environment, "owner")
        .post(f"/api/workspaces/{workspace_id}/leave", json={})
        .status_code
        == 400
    )
    assert (
        login(project_environment, "member")
        .post(f"/api/workspaces/{workspace_id}/leave", json={})
        .status_code
        == 204
    )
    with Session(engine) as db:
        assert db.get(ProjectMembership, (workspace_id, project["id"], users["member"])) is None
        assert (
            db.scalar(
                select(func.count(ProjectEvent.id)).where(
                    ProjectEvent.project_id == project["id"],
                    ProjectEvent.kind == "member_removed",
                    ProjectEvent.subject_user_id == users["member"],
                )
            )
            == 1
        )
    assert login(project_environment, "member").get(root).status_code == 404


def test_project_task_access_and_archive(project_environment):
    client, engine, users, workspace_id, _ = project_environment
    project = create_project_as(project_environment)
    pid = project["id"]
    with Session(engine) as db, db.begin():
        task = Task(
            workspace_id=workspace_id,
            project_id=pid,
            ever_project_linked=True,
            owner_id=users["viewer"],
            title="Project task",
        )
        db.add(task)
        db.flush()
        task_id = task.id
    root = f"/api/projects/{pid}"
    assert login(project_environment, "member").get(f"/api/tasks/{task_id}").status_code == 200
    created = login(project_environment, "viewer").post(
        "/api/tasks", json={"title": "New project task", "project_id": pid}
    )
    assert created.status_code == 201
    new_task_id = created.json()["id"]
    with Session(engine) as db:
        assert db.get(Task, new_task_id).ever_project_linked is True
    updated = login(project_environment, "viewer").put(
        f"/api/tasks/{new_task_id}", json={"title": "Updated project task"}
    )
    assert updated.status_code == 200
    assert updated.json()["project_id"] == pid
    assert (
        login(project_environment, "viewer")
        .put(f"/api/tasks/{new_task_id}", json={"title": "Illegal move", "project_id": None})
        .status_code
        == 400
    )
    assert (
        login(project_environment, "owner")
        .patch(f"{root}/access-mode", json={"access_mode": "restricted"})
        .status_code
        == 409
    )
    assert (
        login(project_environment, "member")
        .post(f"{root}/members", json={"user_id": users["viewer"]})
        .status_code
        == 403
    )
    assert (
        login(project_environment, "owner")
        .post(f"{root}/members", json={"user_id": users["viewer"]})
        .status_code
        == 201
    )
    assert (
        client.patch(f"{root}/access-mode", json={"access_mode": "restricted"}).status_code == 200
    )
    assert login(project_environment, "member").get(f"/api/tasks/{task_id}").status_code == 404
    assert login(project_environment, "member").get("/api/tasks").json() == []
    assert login(project_environment, "viewer").get(f"/api/tasks/{task_id}").status_code == 200
    assert (
        login(project_environment, "owner").delete(f"{root}/members/{users['viewer']}").status_code
        == 409
    )
    assert login(project_environment, "owner").post(f"{root}/archive", json={}).status_code == 200
    assert (
        login(project_environment, "viewer")
        .post("/api/tasks", json={"title": "Blocked", "project_id": pid})
        .status_code
        == 409
    )
    assert (
        login(project_environment, "viewer")
        .patch(f"/api/tasks/{task_id}/status", json={"status": "done"})
        .status_code
        == 409
    )
    assert (
        login(project_environment, "viewer")
        .post(f"/api/tasks/{task_id}/comments", json={"body": "Cannot change archived work"})
        .status_code
        == 409
    )
    assert login(project_environment, "viewer").get(f"/api/tasks/{task_id}").status_code == 200


def test_metadata_updates_and_full_audit_payload(project_environment):
    client, engine, users, _, _ = project_environment
    project = create_project_as(project_environment)
    root = f"/api/projects/{project['id']}"
    initial_events = client.get(f"{root}/activity").json()
    renamed = client.patch(root, json={"name": "  New   Name  "})
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "New Name"
    assert renamed.json()["description"] == ""
    events = client.get(f"{root}/activity").json()
    assert len(events) == len(initial_events) + 1
    assert events[0]["kind"] == "metadata_changed"
    assert events[0]["actor_id"] == users["owner"]
    assert events[0]["metadata_payload"] == {"name": {"before": "Delivery", "after": "New Name"}}
    assert events[0]["old_value"] is None and events[0]["new_value"] is None

    full_description = " " + "x" * 3998 + " "
    described = client.patch(root, json={"description": full_description})
    assert described.status_code == 200
    assert described.json()["description"] == full_description
    events = client.get(f"{root}/activity").json()
    assert events[0]["metadata_payload"] == {
        "description": {"before": "", "after": full_description}
    }
    assert len(events[0]["metadata_payload"]["description"]["after"]) == 4000
    with Session(engine) as db:
        stored = db.scalar(
            select(ProjectEvent)
            .where(
                ProjectEvent.project_id == project["id"], ProjectEvent.kind == "metadata_changed"
            )
            .order_by(ProjectEvent.id.desc())
        )
        assert stored.metadata_payload["description"]["after"] == full_description

    before_noop = client.get(f"{root}/activity").json()
    unchanged = client.patch(root, json={"name": "New Name", "description": full_description})
    assert unchanged.status_code == 200
    assert unchanged.json()["updated_at"] == described.json()["updated_at"]
    assert client.get(f"{root}/activity").json() == before_noop
    both = client.patch(root, json={"name": "Final", "description": "Short"})
    assert both.status_code == 200
    assert set(client.get(f"{root}/activity").json()[0]["metadata_payload"]) == {
        "name",
        "description",
    }


def test_metadata_validation_authorization_and_archive(project_environment):
    client, _, users, _, _ = project_environment
    project = create_project_as(project_environment)
    root = f"/api/projects/{project['id']}"
    for body in (
        {},
        {"name": "  "},
        {"description": "x" * 4001},
        {"owner_user_id": users["member"]},
        {"name": None},
    ):
        assert client.patch(root, json=body).status_code == 422
    assert client.patch(root, json={"description": None}).status_code == 422
    assert (
        login(project_environment, "member").patch(root, json={"name": "Denied"}).status_code == 403
    )
    assert (
        login(project_environment, "owner")
        .post(f"{root}/members", json={"user_id": users["manager"], "role": "manager"})
        .status_code
        == 201
    )
    assert (
        login(project_environment, "manager").patch(root, json={"name": "Denied"}).status_code
        == 403
    )
    assert (
        login(project_environment, "admin")
        .patch(root, json={"description": "Admin edit"})
        .status_code
        == 200
    )
    assert login(project_environment, "owner").post(f"{root}/archive", json={}).status_code == 200
    before = client.get(f"{root}/activity").json()
    assert (
        login(project_environment, "owner").patch(root, json={"name": "Blocked"}).status_code == 409
    )
    assert client.get(f"{root}/activity").json() == before
    assert client.get(root).json()["name"] == "Delivery"


def test_metadata_service_and_atomic_event_failure(project_environment):
    from sqlalchemy import event

    client, engine, users, workspace_id, _ = project_environment
    project = create_project_as(project_environment)
    root = f"/api/projects/{project['id']}"
    with Session(engine) as db:
        user = db.get(User, users["owner"])
        workspace = db.get(Workspace, workspace_id)
        membership = db.scalar(
            select(WorkspaceMembership).where(
                WorkspaceMembership.workspace_id == workspace_id,
                WorkspaceMembership.user_id == user.id,
            )
        )
        context = project_context(db, WorkspaceContext(workspace, membership, user), project["id"])
        assert change_metadata(db, context, ProjectSettingsInput(name="Service edit")) is True
        db.commit()
    assert client.get(root).json()["name"] == "Service edit"
    before = client.get(f"{root}/activity").json()

    def reject_metadata_event(_mapper, _connection, item):
        if item.kind == "metadata_changed":
            raise IntegrityError("injected event failure", {}, RuntimeError("fixture"))

    event.listen(ProjectEvent, "before_insert", reject_metadata_event)
    try:
        failed = client.patch(root, json={"name": "Must roll back"})
    finally:
        event.remove(ProjectEvent, "before_insert", reject_metadata_event)
    assert failed.status_code == 409
    assert client.get(root).json()["name"] == "Service edit"
    assert client.get(f"{root}/activity").json() == before
