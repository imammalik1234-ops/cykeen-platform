"""Registration against a new disposable PostgreSQL cluster; no migrations."""

# ruff: noqa: F811 -- imported session fixture is a pytest dependency.
import time

from fastapi.testclient import TestClient
from sqlalchemy import create_mock_engine, select, text
from sqlalchemy.orm import Session
from test_project_foundation import disposable_pg_url  # noqa: F401

from backend.config import Settings
from backend.database import make_engine
from backend.main import create_app
from backend.migration_safety import checkpoint_metadata
from backend.models import User
from backend.security import PASSWORD_HASHER


def create_registration_schema(engine):
    # The checked checkpoint is a clone. PostgreSQL's cyclic-FK DDL must not
    # install compiler rules on the shared ORM metadata used by other tests.
    checkpoint_metadata(11).create_all(engine)


def test_registration_schema_creation_preserves_shared_contract():
    checkpoint_metadata(11)
    engine = create_mock_engine("postgresql+psycopg://", lambda *args, **kwargs: None)
    create_registration_schema(engine)
    # PostgreSQL emits cyclic foreign keys separately. That must not alter the
    # global ORM used by later migration contract checks in the same process.
    checkpoint_metadata(11)


def test_registration_and_login_on_responsive_postgres(disposable_pg_url):
    engine = make_engine(disposable_pg_url)
    try:
        # This server was created by the disposable fixture. Never use .env URLs.
        create_registration_schema(engine)
        started = time.monotonic()
        with engine.connect() as connection:
            assert connection.scalar(text("SELECT 1")) == 1
        assert time.monotonic() - started < 5
        app = create_app(
            Settings(
                _env_file=None,
                environment="test",
                database_url=disposable_pg_url,
                app_origin="http://testserver",
            ),
            engine,
        )
        credentials = {"email": "postgres@example.test", "password": "synthetic-password-123"}
        with TestClient(app) as client:
            client.headers["Origin"] = "http://testserver"
            response = client.post("/api/auth/register", json=credentials)
            assert response.status_code == 201
            with Session(engine) as db:
                user = db.scalar(select(User).where(User.email == credentials["email"]))
                assert PASSWORD_HASHER.verify(user.password_hash, credentials["password"])
            assert client.post("/api/auth/register", json=credentials).status_code == 409
            assert (
                client.post(
                    "/api/auth/register", json={**credentials, "email": "invalid"}
                ).status_code
                == 422
            )
            # A duplicate transaction must not poison subsequent sessions.
            login = client.post("/api/auth/login", json=credentials)
            assert login.status_code == 200
            client.headers["X-CSRF-Token"] = login.json()["csrf_token"]
            assert client.get("/api/auth/me").status_code == 200
            assert client.post("/api/auth/logout").status_code == 204
    finally:
        engine.dispose()
