"""Start an owned Uvicorn process and check real HTTP routing without database writes."""

import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

with socket.socket() as listener:
    listener.bind(("127.0.0.1", 0))
    port = listener.getsockname()[1]
base = f"http://127.0.0.1:{port}"
environment = dict(os.environ, APP_ORIGIN=base)
process = subprocess.Popen(
    [
        sys.executable,
        "-m",
        "uvicorn",
        "backend.main:app",
        "--no-proxy-headers",
        "--http",
        "h11",
        "--limit-concurrency",
        "64",
        "--host",
        "127.0.0.1",
        "--port",
        str(port),
    ],
    env=environment,
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
)
try:
    for _ in range(100):
        if process.poll() is not None:
            raise RuntimeError("Uvicorn exited before becoming ready")
        try:
            with urllib.request.urlopen(base + "/", timeout=1) as response:
                assert response.status == 200
            break
        except urllib.error.URLError:
            time.sleep(0.1)
    else:
        raise RuntimeError("Uvicorn readiness timed out")
    results = {}
    for path in ("/", "/styles.css", "/app.js", "/api.js", "/docs", "/openapi.json", "/api/tasks"):
        try:
            with urllib.request.urlopen(base + path, timeout=3) as response:
                status = response.status
        except urllib.error.HTTPError as error:
            status = error.code
        expected = 401 if path == "/api/tasks" else 200
        assert status == expected, (path, status, expected)
        results[path] = status
    print(
        json.dumps(
            {"http_checks": results, "database_verified": False, "browser_verified": False},
            indent=2,
        )
    )
finally:
    process.terminate()
    try:
        output, _ = process.communicate(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()
        output, _ = process.communicate()
    print(output)
