import pytest
from sqlalchemy import select


def test_crud(api_client):
    assert api_client.get("/api/tasks").json() == []
    response = api_client.post("/api/tasks", json={"title": "  Ship project  ", "category_id": 1})
    assert response.status_code == 201
    task_id = response.json()["id"]
    assert response.json()["title"] == "Ship project"
    assert api_client.get(f"/api/tasks/{task_id}").json()["id"] == task_id
    updated = api_client.put(f"/api/tasks/{task_id}", json={"title": "Revised", "status": "done"})
    assert updated.status_code == 200
    assert updated.json()["status"] == "done"
    assert len(api_client.get("/api/tasks").json()) == 1
    assert api_client.delete(f"/api/tasks/{task_id}").status_code == 204
    assert api_client.get(f"/api/tasks/{task_id}").status_code == 404


@pytest.mark.parametrize(
    "data",
    [
        {},
        {"title": " "},
        {"title": "a" * 201},
        {"title": "x", "status": "invalid"},
        {"title": "x", "owner_id": 123},
        {"title": "x", "description": "a" * 4001},
        {"title": "x", "category_id": -1},
    ],
)
def test_validation(api_client, data):
    assert api_client.post("/api/tasks", json=data).status_code == 422


def test_category_validation(api_client):
    assert (
        api_client.post("/api/tasks", json={"title": "x", "category_id": 9999}).status_code == 400
    )
    assert len(api_client.get("/api/categories").json()) == 3


def test_missing_and_bad_path(api_client):
    assert api_client.get("/api/tasks/9999").status_code == 404
    assert api_client.get("/api/tasks/not-an-id").status_code == 422
    assert api_client.get("/api/tasks?limit=101").status_code == 422
    assert api_client.get("/api/tasks?offset=-1").status_code == 422


def test_protected(client):
    assert client.get("/api/tasks").status_code == 401


def test_other_owner_forbidden(api_client, engine):
    from sqlalchemy.orm import Session

    from backend.models import Task, User, Workspace, WorkspaceMembership

    with Session(engine) as db:
        other = User(email="other@example.test", password_hash="fixture-only")
        db.add(other)
        db.flush()
        workspace = db.scalar(select(Workspace))
        db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=other.id, role="member"))
        db.flush()
        task = Task(workspace_id=workspace.id, title="Private", owner_id=other.id)
        db.add(task)
        db.commit()
        task_id = task.id
    assert api_client.get("/api/tasks").json() == []
    assert api_client.get(f"/api/tasks/{task_id}").status_code == 403
    assert api_client.put(f"/api/tasks/{task_id}", json={"title": "attack"}).status_code == 403
    assert api_client.delete(f"/api/tasks/{task_id}").status_code == 403


def test_openapi(client):
    schema = client.get("/openapi.json").json()
    assert set(schema["paths"]["/api/tasks"]) == {"get", "post"}
    assert set(schema["paths"]["/api/tasks/{task_id}"]) == {"get", "put", "delete"}
