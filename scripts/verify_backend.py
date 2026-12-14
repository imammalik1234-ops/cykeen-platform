"""Run backend tests without any configured user database URLs.

Default: SQLite behavior plus explicitly disposable foundation PostgreSQL tests.
--postgres: all shared database fixtures use a newly created PostgreSQL cluster.
Neither mode reads .env to select a test database.
"""

import os
import sys
from pathlib import Path

import pytest


def main():
    arguments = sys.argv[1:]
    postgres = "--postgres" in arguments
    if postgres:
        arguments.remove("--postgres")
    for key in ("TEST_DATABASE_URL", "TEST_USE_POSTGRES"):
        os.environ.pop(key, None)
    os.environ["DATABASE_URL"] = "sqlite://"
    os.environ["ENVIRONMENT"] = "test"
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))
    plugins = []
    if postgres:
        import disposable_database_plugin

        plugins.append(disposable_database_plugin)
    return pytest.main(arguments, plugins=plugins)


if __name__ == "__main__":
    raise SystemExit(main())
