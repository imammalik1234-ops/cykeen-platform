from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models import LoginSession, User, Workspace, WorkspaceMembership, utcnow
from backend.security import COOKIE_NAME, PASSWORD_HASHER, token_hash

PASSWORD = "local-test-password-123"


def register(client, email="intern@example.test", password=PASSWORD):
    return client.post("/api/auth/register", json={"email": email, "password": password})


def sign_in(client, email="intern@example.test", password=PASSWORD):
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200
    client.headers["X-CSRF-Token"] = response.json()["csrf_token"]
    return response


def join_test_workspace(engine, email, role=None):
    with Session(engine) as db, db.begin():
        user = db.scalar(select(User).where(User.email == email))
        workspace = db.scalar(select(Workspace).order_by(Workspace.id).limit(1))
        if workspace is None:
            workspace = Workspace(
                name="Auth Test Workspace",
                slug="auth-test-workspace",
                owner_user_id=user.id,
                created_by_id=user.id,
            )
            db.add(workspace)
            db.flush()
            membership_role = "admin"
        else:
            membership_role = role or "member"
        membership = db.scalar(
            select(WorkspaceMembership).where(
                WorkspaceMembership.workspace_id == workspace.id,
                WorkspaceMembership.user_id == user.id,
            )
        )
        if membership is None:
            db.add(
                WorkspaceMembership(
                    workspace_id=workspace.id,
                    user_id=user.id,
                    role=role or membership_role,
                )
            )
        elif role:
            membership.role = role
        return workspace.id


def test_register_login_logout(client, engine):
    response = register(client)
    assert response.status_code == 201
    assert response.json()["role"] == "user"
    assert "password" not in response.text
    join_test_workspace(engine, "intern@example.test")
    with Session(engine) as db:
        user = db.scalar(select(User))
        assert user.password_hash.startswith("$argon2id$")
        assert user.password_hash != PASSWORD
        assert PASSWORD_HASHER.verify(user.password_hash, PASSWORD)
    login = sign_in(client)
    cookie = login.headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=strict" in cookie
    assert "Max-Age=28800" in cookie
    raw_token = client.cookies.get(COOKIE_NAME)
    with Session(engine) as db:
        session = db.scalar(select(LoginSession))
        assert session.token_hash == token_hash(raw_token)
        assert session.token_hash != raw_token
    assert client.get("/api/auth/me").json()["user"]["email"] == "intern@example.test"
    assert client.post("/api/tasks", json={"title": "Authenticated task"}).status_code == 201
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/tasks").status_code == 401
    client.cookies.set(COOKIE_NAME, raw_token)
    assert client.get("/api/auth/me").status_code == 401


def test_duplicate_email_case_normalization(client):
    assert register(client, " Intern@Example.Test ").status_code == 201
    assert register(client, "intern@example.test").status_code == 409


def test_registration_does_not_create_a_workspace_membership(client, engine):
    assert register(client).status_code == 201
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.email == "intern@example.test"))
        assert (
            db.scalar(select(WorkspaceMembership.id).where(WorkspaceMembership.user_id == user.id))
            is None
        )
    sign_in(client)
    assert client.get("/api/tasks").status_code == 403


@pytest.mark.parametrize(
    "data",
    [
        {"email": "bad", "password": PASSWORD},
        {"email": "a@example.test", "password": "short"},
        {"email": "a@example.test", "password": "x" * 129},
        {"email": "a@example.test", "password": PASSWORD, "role": "admin"},
        {"email": "a@example.test", "password": 123456789012},
    ],
)
def test_registration_validation_and_no_input_echo(client, data):
    response = client.post("/api/auth/register", json=data)
    assert response.status_code == 422
    assert PASSWORD not in response.text
    assert '"input"' not in response.text


def test_password_whitespace_is_preserved(client):
    password = "  exact password  "
    assert register(client, password=password).status_code == 201
    assert (
        client.post(
            "/api/auth/login", json={"email": "intern@example.test", "password": password.strip()}
        ).status_code
        == 401
    )
    sign_in(client, password=password)


def test_invalid_credentials_are_generic(client):
    register(client)
    unknown = client.post(
        "/api/auth/login", json={"email": "missing@example.test", "password": PASSWORD}
    )
    wrong = client.post(
        "/api/auth/login",
        json={"email": "intern@example.test", "password": "another-invalid-password"},
    )
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json() == {"detail": "Invalid email or password"}


def test_expiration_and_rotation(client, engine):
    register(client)
    sign_in(client)
    old = client.cookies.get(COOKIE_NAME)
    sign_in(client)
    assert client.cookies.get(COOKIE_NAME) != old
    with Session(engine) as db:
        assert db.get(LoginSession, token_hash(old)) is None
        session = db.scalar(select(LoginSession))
        session.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
    assert client.get("/api/auth/me").status_code == 401


def test_csrf_and_origin_checks(client, engine):
    register(client)
    join_test_workspace(engine, "intern@example.test")
    sign_in(client)
    token = client.headers.pop("X-CSRF-Token")
    assert client.post("/api/tasks", json={"title": "x"}).status_code == 403
    assert client.post("/api/auth/logout").status_code == 403
    client.headers["X-CSRF-Token"] = "wrong"
    assert client.post("/api/tasks", json={"title": "x"}).status_code == 403
    client.headers["X-CSRF-Token"] = token
    assert client.post("/api/tasks", json={"title": "x"}).status_code == 201
    assert (
        client.post(
            "/api/tasks", json={"title": "x"}, headers={"Origin": "https://evil.example"}
        ).status_code
        == 403
    )
    client.headers.pop("Origin")
    assert (
        client.post(
            "/api/auth/login", json={"email": "intern@example.test", "password": PASSWORD}
        ).status_code
        == 403
    )


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("GET", "/api/tasks", None),
        ("GET", "/api/tasks/1", None),
        ("POST", "/api/tasks", {"title": "x"}),
        ("PUT", "/api/tasks/1", {"title": "x"}),
        ("DELETE", "/api/tasks/1", None),
        ("GET", "/api/categories", None),
        ("GET", "/api/admin/users", None),
    ],
)
def test_all_protected_routes(client, method, path, body):
    assert client.request(method, path, json=body).status_code == 401


def test_real_user_boundaries_and_admin(app, client, engine):
    register(client)
    join_test_workspace(engine, "intern@example.test")
    sign_in(client)
    created = client.post("/api/tasks", json={"title": "Private"}).json()
    task_id = created["id"]
    with TestClient(app) as other:
        other.headers["Origin"] = "http://testserver"
        register(other, "other@example.test")
        join_test_workspace(engine, "other@example.test")
        sign_in(other, "other@example.test")
        assert other.get("/api/tasks").json() == []
        assert other.get(f"/api/tasks/{task_id}").status_code == 403
        assert other.put(f"/api/tasks/{task_id}", json={"title": "Steal"}).status_code == 403
        assert other.delete(f"/api/tasks/{task_id}").status_code == 403
        assert other.get("/api/admin/users").status_code == 403
        assert other.post("/api/categories", json={"name": "Restricted"}).status_code == 403
        with Session(engine) as db:
            admin = db.scalar(select(User).where(User.email == "other@example.test"))
            admin.role = "admin"
            db.commit()
        assert other.get("/api/admin/users").status_code == 403
        assert other.get("/api/tasks").json() == []
        join_test_workspace(engine, "other@example.test", role="admin")
        assert other.get("/api/admin/users").status_code == 200
        assert len(other.get("/api/tasks").json()) == 1
        assert other.get(f"/api/tasks/{task_id}").status_code == 200
        result = other.put(f"/api/tasks/{task_id}", json={"title": "Admin updated"})
        assert result.status_code == 200
        assert result.json()["owner_id"] == created["owner_id"]
        assert other.post("/api/categories", json={"name": "Shared"}).status_code == 201
        assert other.post("/api/categories", json={"name": "Shared"}).status_code == 409
        assert other.delete(f"/api/tasks/{task_id}").status_code == 204


def test_throttle(client):
    for _ in range(10):
        assert (
            client.post(
                "/api/auth/login", json={"email": "missing@example.test", "password": PASSWORD}
            ).status_code
            == 401
        )
    response = client.post(
        "/api/auth/login", json={"email": "missing@example.test", "password": PASSWORD}
    )
    assert response.status_code == 429
    assert response.headers["retry-after"] == "60"


def test_limiter_does_not_grow_past_capacity():
    import time

    from fastapi import HTTPException

    from backend.auth import LoginLimiter

    limiter = LoginLimiter()
    now = time.monotonic()
    limiter.entries = {str(index): [now] for index in range(4000)}
    with pytest.raises(HTTPException) as error:
        limiter.check("new-address")
    assert error.value.status_code == 429
    assert len(limiter.entries) == 4000


def test_security_headers_and_content_type(client):
    response = client.get("/")
    assert "script-src 'self'" in response.headers["content-security-policy"]
    assert response.headers["x-content-type-options"] == "nosniff"
    assert client.get("/api/auth/me").headers["cache-control"] == "no-store"
    assert client.post("/api/auth/login", content="email=x").status_code == 415
    assert (
        client.post(
            "/api/auth/login", json={}, headers={"Sec-Fetch-Site": "cross-site"}
        ).status_code
        == 403
    )


def test_production_settings_require_https():
    from backend.config import Settings

    with pytest.raises(ValueError):
        Settings(environment="production", secure_cookies=False)
    with pytest.raises(ValueError):
        Settings(database_url="sqlite:///unsafe.db", environment="development")
    assert Settings(
        environment="production",
        secure_cookies=True,
        app_origin="https://example.test",
        database_url="postgresql+psycopg://cykeen_app@127.0.0.1:55433/cykeen_dev",
    )


def test_cookie_secure_in_production(engine):
    from backend.config import Settings
    from backend.main import create_app

    app = create_app(
        Settings(
            environment="production",
            app_origin="https://testserver",
            secure_cookies=True,
            database_url="postgresql+psycopg://cykeen_app@127.0.0.1:55433/cykeen_dev",
        ),
        engine,
    )
    with TestClient(app, base_url="https://testserver") as client:
        client.headers["Origin"] = "https://testserver"
        register(client)
        assert "Secure" in sign_in(client).headers["set-cookie"]


def test_sql_metacharacters_are_data(client, engine):
    register(client)
    join_test_workspace(engine, "intern@example.test")
    sign_in(client)
    title = "'; DROP TABLE tasks; --"
    response = client.post("/api/tasks", json={"title": title})
    assert response.status_code == 201
    assert client.get("/api/tasks").json()[0]["title"] == title
