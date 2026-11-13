"""Notification transactions, authorization and migration parity on disposable storage."""

# ruff: noqa: F811 -- Imported fixtures provide fresh databases for both dialects.

from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_project_api import create_project_as, login, project_environment  # noqa: F401
from test_project_foundation import disposable_pg_url, foundation_engine  # noqa: F401

from backend.database import initialize
from backend.migration_safety import plan_migrations
from backend.models import CommentMention, Notification, Task, TaskActivity, TaskComment
from backend.notifications import emit_notification, notify_assignment


def task_for(environment, recipient="member", **fields):
    client, _, users, _, _ = environment
    login(environment, "owner")
    response = client.post(
        "/api/tasks",
        json={
            "title": "Notification planning",
            "assignee_id": users[recipient],
            **fields,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def inbox(environment, label="member", **params):
    return login(environment, label).get("/api/notifications", params=params)


def test_migration_010_fresh_upgrade_and_idempotence(foundation_engine):
    engine = foundation_engine
    assert initialize(engine, target_version=9) == list(range(1, 10))
    assert plan_migrations(engine, target_version=10).migrations == (10,)
    assert initialize(engine, target_version=10) == [10]
    assert initialize(engine, target_version=10) == []
    assert not plan_migrations(engine, target_version=10).incompatibilities
    assert "downgrades" in " ".join(plan_migrations(engine, target_version=9).incompatibilities)


def test_fresh_010_checkpoint(foundation_engine):
    assert initialize(foundation_engine, target_version=10) == list(range(1, 11))
    assert not plan_migrations(foundation_engine, target_version=10).incompatibilities


def test_assign_reassign_self_exclusion_and_noop(project_environment):
    client, _, users, _, _ = project_environment
    task = task_for(project_environment)
    notices = inbox(project_environment).json()
    assert len(notices) == 1
    assert notices[0]["kind"] == "task_assigned" and notices[0]["task_id"] == task["id"]
    assert inbox(project_environment, "owner").json() == []
    owner = login(project_environment, "owner")
    body = {"title": task["title"], "assignee_id": users["member"]}
    assert owner.put(f"/api/tasks/{task['id']}", json=body).status_code == 200
    assert len(inbox(project_environment).json()) == 1
    owner = login(project_environment, "owner")
    body["assignee_id"] = users["viewer"]
    assert owner.put(f"/api/tasks/{task['id']}", json=body).status_code == 200
    assert len(inbox(project_environment, "viewer").json()) == 1
    # Former assignee loses task access: even the old preview/count is suppressed.
    assert inbox(project_environment).json() == []
    own = task_for(project_environment, "owner")
    assert own["assignee_id"] == users["owner"]
    assert inbox(project_environment, "owner").json() == []


def test_comment_participants_mentions_persist_and_coalesce(project_environment):
    client, _, users, _, _ = project_environment
    project = create_project_as(project_environment)["id"]
    task = task_for(project_environment, project_id=project)
    member = login(project_environment, "member")
    response = member.post(f"/api/tasks/{task['id']}/comments", json={"body": "A first thought"})
    assert response.status_code == 201
    owner_notices = inbox(project_environment, "owner").json()
    assert [n["kind"] for n in owner_notices] == ["task_comment"]
    owner = login(project_environment, "owner")
    body = "Thanks @project-member@example.test and @project-viewer@example.test"
    response = owner.post(
        f"/api/tasks/{task['id']}/comments",
        json={
            "body": body,
            "mentioned_user_ids": [users["member"], users["member"], users["viewer"]],
        },
    )
    assert response.status_code == 201, response.text
    assert {m["user_id"] for m in response.json()["mentions"]} == {users["member"], users["viewer"]}
    mentions = inbox(project_environment).json()
    assert [n["kind"] for n in mentions] == ["task_mentioned", "task_assigned"]
    assert mentions[0]["comment_id"] == response.json()["id"]
    assert [n["kind"] for n in inbox(project_environment, "viewer").json()] == ["task_mentioned"]
    comments = login(project_environment, "owner").get(f"/api/tasks/{task['id']}/comments").json()
    assert comments[-1]["mentions"] == response.json()["mentions"]


def test_mentions_require_current_access_and_selected_reference(project_environment):
    client, engine, users, _, _ = project_environment
    restricted = create_project_as(project_environment, access_mode="restricted")["id"]
    task = task_for(project_environment, "owner", project_id=restricted)
    path = f"/api/tasks/{task['id']}"
    candidates = client.get(path + "/mention-candidates").json()
    assert {u["id"] for u in candidates} == {users["owner"], users["admin"]}
    for target in (users["member"], users["outsider"], 999999):
        response = client.post(
            path + "/comments",
            json={
                "body": "@project-member@example.test",
                "mentioned_user_ids": [target],
            },
        )
        assert response.status_code == 400
    assert (
        client.post(
            path + "/comments",
            json={
                "body": "No selected text",
                "mentioned_user_ids": [users["admin"]],
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            path + "/comments",
            json={
                "body": "Bad ID",
                "mentioned_user_ids": [-1],
            },
        ).status_code
        == 422
    )
    with Session(engine) as db:
        assert db.scalar(select(func.count(TaskComment.id))) == 0
        assert db.scalar(select(func.count(Notification.id))) == 0
    assert login(project_environment, "member").get(path + "/mention-candidates").status_code == 404


def test_workspace_task_suggestions_do_not_grant_access(project_environment):
    client, _, users, _, _ = project_environment
    task = task_for(project_environment)
    candidates = client.get(f"/api/tasks/{task['id']}/mention-candidates").json()
    assert {u["id"] for u in candidates} == {users["owner"], users["admin"], users["member"]}
    assert (
        client.get(f"/api/tasks/{task['id']}/mention-candidates", params={"q": "admin"}).json()[0][
            "id"
        ]
        == users["admin"]
    )
    assert (
        client.post(
            f"/api/tasks/{task['id']}/comments",
            json={
                "body": "@project-viewer@example.test",
                "mentioned_user_ids": [users["viewer"]],
            },
        ).status_code
        == 400
    )


def test_membership_roles_notifications_and_revocation(project_environment):
    client, _, users, _, _ = project_environment
    pid = create_project_as(project_environment, access_mode="restricted")["id"]
    assert (
        client.post(f"/api/projects/{pid}/members", json={"user_id": users["viewer"]}).status_code
        == 201
    )
    notices = inbox(project_environment, "viewer").json()
    assert [n["kind"] for n in notices] == ["project_added"]
    owner = login(project_environment, "owner")
    role_path = f"/api/projects/{pid}/members/{users['viewer']}"
    assert owner.patch(role_path, json={"role": "manager"}).status_code == 200
    assert owner.patch(role_path, json={"role": "manager"}).status_code == 409
    assert [n["kind"] for n in inbox(project_environment, "viewer").json()] == [
        "project_role_changed",
        "project_added",
    ]
    owner = login(project_environment, "owner")
    assert owner.delete(role_path).status_code == 204
    viewer = login(project_environment, "viewer")
    assert viewer.get("/api/notifications").json() == []
    assert viewer.get("/api/notifications/unread-count").json() == {"count": 0}
    assert viewer.patch(f"/api/notifications/{notices[0]['id']}/read", json={}).status_code == 404


def test_read_ownership_csrf_count_and_workspace_scope(project_environment):
    client, _, _, _, other_workspace = project_environment
    task_for(project_environment)
    notice = inbox(project_environment).json()[0]
    owner = login(project_environment, "owner")
    assert owner.patch(f"/api/notifications/{notice['id']}/read", json={}).status_code == 404
    member = login(project_environment, "member")
    assert member.get("/api/notifications/unread-count").json() == {"count": 1}
    token = member.headers.pop("X-CSRF-Token")
    assert member.patch(f"/api/notifications/{notice['id']}/read", json={}).status_code == 403
    member.headers["X-CSRF-Token"] = token
    for _ in range(2):
        assert member.patch(f"/api/notifications/{notice['id']}/read", json={}).status_code == 204
    assert member.get("/api/notifications", params={"unread": True}).json() == []
    assert member.get("/api/notifications/unread-count").json() == {"count": 0}
    assert member.get("/api/notifications").json()[0]["read_at"]
    member.headers["X-Workspace-ID"] = str(other_workspace)
    assert member.get("/api/notifications").status_code == 404


def test_cursor_pagination_and_mark_all_snapshot(project_environment):
    for _ in range(4):
        task_for(project_environment)
    member = login(project_environment, "member")
    first = member.get("/api/notifications", params={"limit": 2}).json()
    task_for(project_environment)
    member = login(project_environment, "member")
    second = member.get("/api/notifications", params={"limit": 2, "before": first[-1]["id"]}).json()
    assert len({n["id"] for n in first + second}) == 4
    assert member.patch(
        "/api/notifications/read-all", params={"through_id": first[0]["id"]}, json={}
    ).json() == {"updated": 4}
    assert member.get("/api/notifications/unread-count").json() == {"count": 1}
    assert member.patch("/api/notifications/read-all", json={}).json() == {"updated": 1}
    assert member.patch("/api/notifications/read-all", json={}).json() == {"updated": 0}


@pytest.mark.parametrize(
    "path",
    [
        "/api/notifications?limit=0",
        "/api/notifications?before=-1",
        "/api/notifications?before=999999999999999999999999",
    ],
)
def test_invalid_notification_pagination(project_environment, path):
    assert login(project_environment, "owner").get(path).status_code == 422


def test_comment_rollback_includes_notifications_and_mentions(project_environment, monkeypatch):
    import backend.notifications as service

    client, engine, users, _, _ = project_environment
    task = task_for(project_environment)
    original = service.emit_notification

    def fail_after_insert(*args, **kwargs):
        original(*args, **kwargs)
        raise RuntimeError("synthetic delivery failure")

    monkeypatch.setattr(service, "emit_notification", fail_after_insert)
    with pytest.raises(RuntimeError, match="synthetic delivery failure"):
        client.post(
            f"/api/tasks/{task['id']}/comments",
            json={
                "body": "@project-member@example.test",
                "mentioned_user_ids": [users["member"]],
            },
        )
    with Session(engine) as db:
        assert db.scalar(select(func.count(TaskComment.id))) == 0
        assert db.scalar(select(func.count(CommentMention.comment_id))) == 0
        assert db.scalar(select(func.count(Notification.id))) == 1  # Prior assignment only.


def test_assignment_and_project_membership_rollback(project_environment, monkeypatch):
    import backend.notifications as service

    client, engine, users, _, _ = project_environment
    pid = create_project_as(project_environment)["id"]

    def fail(*args, **kwargs):
        raise RuntimeError("synthetic delivery failure")

    monkeypatch.setattr(service, "emit_notification", fail)
    with pytest.raises(RuntimeError):
        task_for(project_environment)
    with pytest.raises(RuntimeError):
        client.post(f"/api/projects/{pid}/members", json={"user_id": users["member"]})
    with Session(engine) as db:
        assert db.scalar(select(func.count(Task.id))) == 0
        assert db.scalar(select(func.count(Notification.id))) == 0
    assert users["member"] not in {
        u["user_id"] for u in client.get(f"/api/projects/{pid}/members").json()
    }


def test_duplicate_event_concurrent_insert_is_idempotent(project_environment):
    _, engine, users, workspace, _ = project_environment

    def insert_once(_):
        with Session(engine) as db, db.begin():
            emit_notification(
                db,
                recipient_id=users["member"],
                actor_id=users["owner"],
                workspace_id=workspace,
                kind="task_assigned",
                event_key="synthetic:1",
                content="Synthetic concurrent delivery",
            )

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(insert_once, range(2)))
    with Session(engine) as db:
        assert db.scalar(select(func.count(Notification.id))) == 1


def test_assignment_redelivery_after_timestamp_reload_is_idempotent(project_environment):
    _, engine, users, _, _ = project_environment
    task = task_for(project_environment)
    with Session(engine) as db, db.begin():
        persisted = db.get(Task, task["id"])
        event = db.scalar(select(TaskActivity).where(TaskActivity.kind == "assigned"))
        notify_assignment(db, persisted, users["owner"], event)
    with Session(engine) as db:
        assert db.scalar(select(func.count(Notification.id))) == 1


def test_deleted_task_notifications_do_not_leak_or_block_deletion(project_environment):
    client, _, _, _, _ = project_environment
    task = task_for(project_environment)
    assert client.delete(f"/api/tasks/{task['id']}").status_code == 204
    assert inbox(project_environment).json() == []


def test_deleted_history_ids_do_not_suppress_new_deliveries(project_environment):
    client, _, _, _, _ = project_environment
    old = task_for(project_environment)
    assert (
        client.post(f"/api/tasks/{old['id']}/comments", json={"body": "Old comment"}).status_code
        == 201
    )
    assert client.delete(f"/api/tasks/{old['id']}").status_code == 204
    new = task_for(project_environment)
    assert (
        client.post(f"/api/tasks/{new['id']}/comments", json={"body": "New comment"}).status_code
        == 201
    )
    notices = inbox(project_environment).json()
    assert {n["kind"] for n in notices} == {"task_assigned", "task_comment"}
    assert len(notices) == 2
