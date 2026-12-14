"""Configuration safety checks; no database connections or local .env reads."""

import pytest

from backend.config import Settings
from scripts.test_database_safety import require_test_database


def test_missing_database_requires_explicit_development_target(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    for environment in ("development", "production"):
        with pytest.raises(ValueError, match="DATABASE_URL is required"):
            Settings(_env_file=None, environment=environment)


def test_only_explicit_test_mode_allows_missing_database(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert Settings(_env_file=None, environment="test").database_url == "sqlite://"
    with pytest.raises(ValueError, match="PostgreSQL is required"):
        Settings(_env_file=None, environment="development", database_url="sqlite://")


def test_explicit_cykeen_database_configuration():
    settings = Settings(
        _env_file=None,
        environment="development",
        database_url="postgresql+psycopg://cykeen_app@127.0.0.1:55433/cykeen_dev",
    )
    assert settings.database_url.endswith("/cykeen_dev")


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+psycopg://localhost/apexium",
        "postgresql+psycopg://localhost/apexium_test",
        "postgresql+psycopg://localhost/cykeen_dev",
        "postgresql+psycopg://localhost:55432/cykeen_safe_test",
        "postgresql+psycopg://remote.example/cykeen_safe_test",
        "postgresql+psycopg://localhost/cykeen_safe_test?dbname=apexium_test",
        "postgresql+psycopg://localhost/cykeen_safe_test?host=remote.example",
        "postgresql+psycopg://localhost/cykeen_safe_test?service=legacy",
        "postgresql+psycopg://localhost/cykeen_safe_test?options=-csearch_path=public",
        "sqlite://",
        "not a url",
    ],
)
def test_test_helpers_reject_unapproved_targets_without_connecting(url):
    with pytest.raises(ValueError):
        require_test_database(url)


def test_helpers_never_fall_back_to_local_env(monkeypatch):
    monkeypatch.delenv("TEST_DATABASE_URL", raising=False)
    with pytest.raises(ValueError, match="Set TEST_DATABASE_URL explicitly"):
        require_test_database()
    assert (
        require_test_database(
            "postgresql+psycopg://cykeen_ci_disposable@127.0.0.1:5432/cykeen_ci_test"
        ).database
        == "cykeen_ci_test"
    )
