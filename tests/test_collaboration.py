import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models import TaskActivity, TaskComment, User
from backend.security import current_user


def test_comments_activity_permissions_and_atomic_history(api_client, app, actor, engine):
    task = api_client.post("/api/tasks", json={"title": "Discussion"}).json()
    path = f"/api/tasks/{task['id']}"
    response = api_client.post(path + "/comments", json={"body": "  First comment  "})
    assert response.status_code == 201 and response.json()["body"] == "First comment"
    assert api_client.get(path + "/comments").json()[0]["author_email"] == actor.email
    api_client.patch(path + "/status", json={"status": "review"})
    api_client.patch(path + "/status", json={"status": "review"})  # idempotent transition
    history = api_client.get(path + "/activity").json()
    assert [item["kind"] for item in history] == ["status_changed", "created"]
    assert api_client.post(path + "/comments", json={"body": " "}).status_code == 422
    assert api_client.post(path + "/comments", json={"body": "x" * 2001}).status_code == 422
    with Session(engine) as db:
        outsider = User(email="outsider@example.test", password_hash="fixture-only")
        db.add(outsider)
        db.commit()
        db.refresh(outsider)
        db.expunge(outsider)
    app.dependency_overrides[current_user] = lambda: outsider
    assert api_client.get(path + "/comments").status_code == 403
    assert api_client.post(path + "/comments", json={"body": "Attack"}).status_code == 403
    assert api_client.get(path + "/activity").status_code == 403
    app.dependency_overrides[current_user] = lambda: actor
    assert api_client.delete(path).status_code == 204
    with Session(engine) as db:
        assert db.scalar(select(func.count(TaskComment.id))) == 0
        assert db.scalar(select(func.count(TaskActivity.id))) == 0


@pytest.mark.parametrize(
    "path", ["/api/analytics", "/api/team", "/api/tasks/1/comments", "/api/tasks/1/activity"]
)
def test_new_routes_require_session(client, path):
    assert client.get(path).status_code == 401
