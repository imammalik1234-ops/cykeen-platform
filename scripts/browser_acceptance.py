"""Run real Chrome against Uvicorn/PostgreSQL in a disposable test schema."""

import argparse
import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from backend.database import initialize
from backend.seed_demo import seed_demo


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed-demo", action="store_true")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    test_url = os.getenv("TEST_DATABASE_URL") or dotenv_values(root / ".env").get(
        "TEST_DATABASE_URL"
    )
    if not test_url:
        raise SystemExit("Configure TEST_DATABASE_URL first; no application database will be used.")
    url = make_url(test_url)
    if not url.database or not url.database.endswith("_test"):
        raise SystemExit("Browser acceptance requires a separate *_test database.")
    schema = "browser_" + uuid.uuid4().hex
    control = create_engine(url)
    with control.begin() as conn:
        conn.execute(text(f'CREATE SCHEMA "{schema}"'))
    scoped_url = url.update_query_dict({"options": f"-csearch_path={schema}"})
    engine = create_engine(scoped_url)
    process = None
    credential_path = root / ".tools" / f"{schema}-accounts.json"
    try:
        initialize(engine, target_version=8)
        if args.seed_demo:
            accounts, _ = seed_demo(engine)
            credential_path.parent.mkdir(exist_ok=True)
            credential_path.write_text(json.dumps(accounts))
        initialize(engine, target_version=10)
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        environment = dict(
            os.environ,
            DATABASE_URL=scoped_url.render_as_string(hide_password=False),
            APP_ORIGIN=base,
            ENVIRONMENT="development",
            SECURE_COOKIES="false",
            ACCEPTANCE_BASE_URL=base,
            ACCEPTANCE_PYTHON=sys.executable,
            ACCEPTANCE_DEMO_FILE=str(credential_path) if args.seed_demo else "",
            ACCEPTANCE_REPORT="evidence/upgrade-browser-results.json"
            if args.seed_demo
            else "evidence/acceptance-browser-results.json",
            ACCEPTANCE_SCREENSHOT_PREFIX="upgrade" if args.seed_demo else "acceptance",
        )
        log_path = root / ".tools" / "browser-uvicorn.log"
        log_path.parent.mkdir(exist_ok=True)
        with log_path.open("w") as server_log:
            process = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "backend.main:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(port),
                ],
                cwd=root,
                env=environment,
                stdout=server_log,
                stderr=subprocess.STDOUT,
            )
            for _ in range(150):
                if process.poll() is not None:
                    raise RuntimeError("Uvicorn exited; inspect ignored browser-uvicorn.log")
                try:
                    with urllib.request.urlopen(base, timeout=1) as response:
                        assert response.status == 200
                    break
                except urllib.error.URLError:
                    time.sleep(0.1)
            else:
                raise RuntimeError("Application startup timed out")
            result = subprocess.run(
                ["node", "node_modules/@playwright/test/cli.js", "test"],
                cwd=root,
                env=environment,
            )
            return result.returncode
    finally:
        if process is not None:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        engine.dispose()
        with control.begin() as conn:
            conn.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        control.dispose()
        credential_path.unlink(missing_ok=True)
        print(json.dumps({"owned_server_stopped": True, "disposable_schema_removed": True}))


if __name__ == "__main__":
    raise SystemExit(main())
