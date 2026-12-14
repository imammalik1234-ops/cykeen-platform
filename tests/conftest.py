"""Fresh SQLite databases by default; opt-in PostgreSQL schemas for acceptance."""

import os
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from backend.config import Settings
from backend.database import initialize, make_engine
from backend.main import create_app
from backend.models import Category, User, Workspace, WorkspaceMembership
from backend.security import current_user
from scripts.test_database_safety import require_test_database


@pytest.fixture(scope="session")
def owned_postgres_url():
    """One newly owned cluster, shared even by imported fixture definitions."""
    from test_project_foundation import disposable_postgres

    with disposable_postgres() as url:
        yield url


@pytest.fixture
def postgres_engine(request):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("PostgreSQL verification blocked: configure a separate *_test database")
    try:
        parsed = require_test_database(url)
    except ValueError as error:
        pytest.fail(str(error))
    schema = "test_" + uuid.uuid4().hex
    control = create_engine(url)
    created = False
    engine = None
    try:
        with control.connect() as conn:
            actual_database = conn.scalar(text("SELECT current_database()"))
        if actual_database != parsed.database or actual_database == "apexium":
            pytest.fail("TEST_DATABASE_URL connected to an unexpected PostgreSQL database")
        with control.begin() as conn:
            conn.execute(text(f'CREATE SCHEMA "{schema}"'))  # generated identifier only
        created = True
        engine = create_engine(url, connect_args={"options": f"-csearch_path={schema}"})
        initialize(engine, target_version=getattr(request, "param", 8))
        yield engine
    finally:
        if engine is not None:
            engine.dispose()
        if created:
            with control.begin() as conn:
                conn.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        control.dispose()


@pytest.fixture
def engine(tmp_path, request):
    if os.getenv("TEST_USE_POSTGRES") == "1":
        yield request.getfixturevalue("postgres_engine")
        return
    engine = make_engine(f"sqlite:///{tmp_path / 'test.db'}")
    initialize(engine, target_version=8)
    yield engine
    engine.dispose()


@pytest.fixture
def app(engine):
    initialize(engine, target_version=11)
    return create_app(Settings(environment="test", app_origin="http://testserver"), engine)


@pytest.fixture
def client(app):
    with TestClient(app) as client:
        client.headers["Origin"] = "http://testserver"
        yield client


@pytest.fixture
def actor(engine):
    with Session(engine) as db:
        owner = User(email="owner-fixture@example.test", password_hash="fixture-only")
        user = User(email="actor@example.test", password_hash="fixture-not-a-real-password")
        db.add_all([owner, user])
        db.flush()
        workspace = Workspace(
            name="Test Workspace",
            slug="test-workspace",
            owner_user_id=owner.id,
            created_by_id=owner.id,
        )
        db.add(workspace)
        db.flush()
        db.add_all(
            [
                WorkspaceMembership(workspace_id=workspace.id, user_id=owner.id, role="admin"),
                WorkspaceMembership(workspace_id=workspace.id, user_id=user.id, role="member"),
            ]
        )
        db.add_all(
            [
                Category(workspace_id=workspace.id, name=name)
                for name in ("Work", "Personal", "Learning")
            ]
        )
        db.commit()
        db.refresh(user)
        db.expunge(user)
        return user


@pytest.fixture
def api_client(app, client, actor):
    # Milestone 5 tests isolate CRUD from authentication; Week 8 tests use real sessions.
    app.dependency_overrides[current_user] = lambda: actor
    yield client
    app.dependency_overrides.clear()
