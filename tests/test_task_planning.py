"""Calendar filters and scheduling on fresh SQLite and disposable PostgreSQL."""

# ruff: noqa: F811 -- Imported parametrized fixtures supply both database dialects.

import pytest
from test_project_api import create_project_as, login, project_environment  # noqa: F401
from test_project_foundation import disposable_pg_url, foundation_engine  # noqa: F401

from backend.database import initialize


@pytest.fixture(autouse=True)
def planning_schema(project_environment):
    initialize(project_environment[1], target_version=10)


def create_task(client, title, due=None, **fields):
    response = client.post("/api/tasks", json={"title": title, "due_date": due, **fields})
    assert response.status_code == 201, response.text
    return response.json()


def test_inclusive_date_ranges_undated_and_composable_filters(project_environment):
    client = login(project_environment, "owner")
    first = create_task(client, "Boundary start", "2028-02-28", priority="high")
    leap = create_task(client, "Boundary leap", "2028-02-29", priority="high")
    create_task(client, "Outside", "2028-03-01")
    undated = create_task(client, "Unscheduled")
    params = {"due_from": "2028-02-28", "due_to": "2028-02-29", "priority": "high"}
    assert {t["id"] for t in client.get("/api/tasks", params=params).json()} == {
        first["id"],
        leap["id"],
    }
    assert client.get("/api/tasks", params={"undated": True}).json() == [undated]
    assert client.get("/api/tasks", params={**params, "q": "leap"}).json() == [leap]
    assert (
        client.get("/api/tasks", params={"due_from": "2028-03-01"}).json()[0]["title"] == "Outside"
    )
    assert len(client.get("/api/tasks", params={"due_to": "2028-02-29"}).json()) == 2
    assert len(client.get("/api/tasks").json()) == 4  # Existing unfiltered contract.


@pytest.mark.parametrize(
    "params",
    [
        {"due_from": "2027-02-29"},
        {"due_to": "yesterday"},
        {"due_from": "2028-03-01", "due_to": "2028-02-29"},
        {"undated": True, "due_from": "2028-01-01"},
        {"undated": True, "due_to": "2028-01-01"},
        {"workspace_only": True, "project_id": 1},
    ],
)
def test_rejects_invalid_planning_filters(project_environment, params):
    client = login(project_environment, "owner")
    assert client.get("/api/tasks", params=params).status_code == 422


def test_planning_filters_do_not_expand_visibility(project_environment):
    client, _, _, _, second_workspace = project_environment
    project = create_project_as(project_environment, access_mode="restricted")["id"]
    secret = create_task(client, "Restricted", "2028-02-29", project_id=project)
    workspace_task = create_task(client, "Owner private", "2028-02-29")
    member = login(project_environment, "member")
    own = create_task(member, "Member private", "2028-02-29")
    for params in ({"due_from": "2028-01-01"}, {"project_id": project}, {"undated": True}):
        rows = member.get("/api/tasks", params=params)
        assert rows.status_code == 200
        assert not {secret["id"], workspace_task["id"]} & {t["id"] for t in rows.json()}
    assert member.get("/api/tasks", params={"workspace_only": True}).json() == [own]
    admin = login(project_environment, "admin")
    assert admin.get("/api/tasks", params={"project_id": project}).json() == [secret]
    assert {t["id"] for t in admin.get("/api/tasks", params={"workspace_only": True}).json()} == {
        own["id"],
        workspace_task["id"],
    }
    admin.headers["X-Workspace-ID"] = str(second_workspace)
    assert admin.get("/api/tasks", params={"due_from": "2028-01-01"}).status_code == 404


def test_scheduling_preserves_metadata_history_association_and_archive_guards(project_environment):
    client, _, users, _, _ = project_environment
    project = create_project_as(project_environment)["id"]
    category_response = client.post("/api/categories", json={"name": "Planning"})
    assert category_response.status_code == 201, category_response.text
    category = category_response.json()
    task = create_task(
        client,
        "Keep context",
        None,
        project_id=project,
        description="Details",
        priority="critical",
        status="in_progress",
        category_id=category["id"],
        assignee_id=users["member"],
    )
    path = f"/api/tasks/{task['id']}"
    assert client.post(f"{path}/comments", json={"body": "Keep discussion"}).status_code == 201
    body = {
        k: task[k]
        for k in ("title", "description", "priority", "status", "category_id", "assignee_id")
    }
    history = client.get(f"{path}/activity").json()
    response = client.put(path, json={**body, "due_date": "2028-02-29"})
    assert response.status_code == 200, response.text
    scheduled = response.json()
    for key, value in body.items():
        assert scheduled[key] == value
    assert scheduled["project_id"] == project and scheduled["ever_project_linked"] is True
    assert scheduled["due_date"] == "2028-02-29"
    assert client.get(f"{path}/comments").json()[0]["body"] == "Keep discussion"
    assert client.get(f"{path}/activity").json() == history
    assert client.put(path, json={**body, "due_date": "2027-02-29"}).status_code == 422
    assert client.get(path).json()["due_date"] == "2028-02-29"
    assert client.put(path, json={**body, "due_date": None}).json()["due_date"] is None
    assert client.post(f"/api/projects/{project}/archive", json={}).status_code == 200
    assert (
        client.get("/api/tasks", params={"project_id": project, "undated": True}).json()[0]["id"]
        == task["id"]
    )
    assert client.put(path, json={**body, "due_date": "2028-03-01"}).status_code == 409
    assert client.delete(path).status_code == 409
    assert client.get(path).json()["due_date"] is None


def test_assignee_cannot_reschedule_someone_elses_task(project_environment):
    client, _, users, _, _ = project_environment
    login(project_environment, "owner")
    task = create_task(client, "Owner task", "2028-02-29", assignee_id=users["member"])
    member = login(project_environment, "member")
    path = f"/api/tasks/{task['id']}"
    assert member.get(path).status_code == 200
    assert (
        member.put(path, json={"title": task["title"], "due_date": "2028-03-01"}).status_code == 403
    )
    assert member.get(path).json()["due_date"] == "2028-02-29"
