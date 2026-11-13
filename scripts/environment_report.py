"""Report observed tools without pretending missing software was installed."""

import json
import os
import shutil
import socket
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path

report = {
    "timestamp_utc": datetime.now(UTC).isoformat(),
    "python_executable": sys.executable,
    "tools": {},
    "test_database_url_configured": bool(os.getenv("TEST_DATABASE_URL")),
}
for name, command in {
    "python": [sys.executable, "--version"],
    "pip": [sys.executable, "-m", "pip", "--version"],
    "node": ["node", "--version"],
    "npm": ["npm.cmd" if os.name == "nt" else "npm", "--version"],
    "git": ["git", "--version"],
    "psql": ["psql", "--version"],
    "vscode": ["code.cmd" if os.name == "nt" else "code", "--version"],
    "docker": ["docker", "--version"],
}.items():
    executable = shutil.which(command[0])
    if executable:
        result = subprocess.run(command, capture_output=True, text=True, timeout=15)
        report["tools"][name] = {
            "found": executable,
            "exit_code": result.returncode,
            "output": (result.stdout + result.stderr).strip(),
        }
    else:
        report["tools"][name] = {"found": False}
with socket.socket() as connection:
    connection.settimeout(1)
    report["localhost_5432_accepts_tcp"] = connection.connect_ex(("127.0.0.1", 5432)) == 0
Path("evidence/environment.json").write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=2))
