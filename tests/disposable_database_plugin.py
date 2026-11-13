"""Opt-in full-suite PostgreSQL isolation: never consult .env or existing servers.

Run: python -m scripts.verify_backend --postgres
The sole server is created by the foundation fixture and stopped at session end.
"""

# ruff: noqa: F811 -- Imported session fixture is a pytest dependency.

import os

import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from test_project_foundation import disposable_pg_url  # noqa: F401


@pytest.fixture(scope="session", autouse=True)
def disposable_suite_database(disposable_pg_url):
    control = create_engine(disposable_pg_url, isolation_level="AUTOCOMMIT")
    try:
        with control.connect() as connection:
            connection.exec_driver_sql("CREATE DATABASE cykeen_suite_test")
    finally:
        control.dispose()
    url = make_url(disposable_pg_url).set(database="cykeen_suite_test")
    previous = {key: os.environ.get(key) for key in ("TEST_DATABASE_URL", "TEST_USE_POSTGRES")}
    os.environ["TEST_DATABASE_URL"] = url.render_as_string(hide_password=False)
    os.environ["TEST_USE_POSTGRES"] = "1"
    try:
        yield
    finally:
        for key, value in previous.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
