"""Run pytest with the ignored .env test URL, without printing its credentials."""

import os
import subprocess
import sys

from dotenv import dotenv_values

environment = os.environ.copy()
arguments = sys.argv[1:]
if "--postgres-all" in arguments:
    arguments.remove("--postgres-all")
    environment["TEST_USE_POSTGRES"] = "1"
if not environment.get("TEST_DATABASE_URL"):
    test_url = dotenv_values(".env").get("TEST_DATABASE_URL")
    if not test_url:
        raise SystemExit("Set TEST_DATABASE_URL in the environment or ignored .env first.")
    environment["TEST_DATABASE_URL"] = test_url
raise SystemExit(subprocess.call([sys.executable, "-m", "pytest", *arguments], env=environment))
