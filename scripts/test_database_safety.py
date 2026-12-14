"""Validate explicit disposable test targets without loading local .env files."""

import os
import re

from sqlalchemy.engine import make_url


def require_test_database(value=None):
    value = os.environ.get("TEST_DATABASE_URL") if value is None else value
    if not value:
        raise ValueError("Set TEST_DATABASE_URL explicitly to an authorized CYKEEN test database")
    try:
        url = make_url(value)
        valid = (
            url.drivername == "postgresql+psycopg"
            and url.database
            and url.database.startswith("cykeen_")
            and url.database.endswith("_test")
            and url.host in {"127.0.0.1", "localhost", "::1"}
            and url.port != 55432
            # libpq query parameters must not override the validated target.
            and set(url.query) <= {"options", "sslmode"}
            and (
                "options" not in url.query
                or re.fullmatch(
                    r"-csearch_path=(?:test|browser|sql)_[a-f0-9]+", url.query["options"]
                )
            )
        )
    except Exception:
        raise ValueError("Invalid TEST_DATABASE_URL; credentials are not displayed") from None
    if not valid:
        raise ValueError(
            "Only an explicit loopback cykeen_*_test target outside port 55432 is allowed"
        )
    return url
