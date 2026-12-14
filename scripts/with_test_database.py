"""Run pytest only with an explicit, validated disposable CYKEEN test URL."""

import os
import subprocess
import sys

from scripts.test_database_safety import require_test_database

environment = os.environ.copy()
environment["ENVIRONMENT"] = "test"
environment["DATABASE_URL"] = "sqlite://"
arguments = sys.argv[1:]
if "--postgres-all" in arguments:
    arguments.remove("--postgres-all")
    environment["TEST_USE_POSTGRES"] = "1"
try:
    require_test_database(environment.get("TEST_DATABASE_URL"))
except ValueError as error:
    raise SystemExit(str(error)) from None
raise SystemExit(subprocess.call([sys.executable, "-m", "pytest", *arguments], env=environment))
