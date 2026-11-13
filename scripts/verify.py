"""Run real checks and retain command output, exit status and current UTC times."""

import argparse
import json
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("label")
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    command = [sys.executable if item == "PYTHON" else item for item in args.command]
    start = datetime.now(UTC).isoformat()
    result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, errors="replace")
    output = result.stdout + result.stderr
    record = {
        "started_at": start,
        "finished_at": datetime.now(UTC).isoformat(),
        "command": command,
        "exit_code": result.returncode,
        "output": output,
    }
    (ROOT / "evidence").mkdir(exist_ok=True)
    (ROOT / "evidence" / f"{args.label}.json").write_text(json.dumps(record, indent=2))
    print(output)
    print(f"Exit code: {result.returncode}")
    return result.returncode


if __name__ == "__main__":
    sys.exit(main())
