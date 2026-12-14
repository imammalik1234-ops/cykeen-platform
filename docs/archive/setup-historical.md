# Historical setup guide

> Superseded; commands below are not current instructions and do not authorize legacy database operations. See [current documentation](../README.md).

# Setup and environment

Use Python 3.11+, pip, npm, PostgreSQL 16+, Git and VS Code. The React package declares Node `^22.22.2 || ^24.15.0 || >=26.0.0`; check `web/package.json` for the exact requirement. Install prerequisites from their official providers. Tool-version observations below belong to the 2 November 2026 historical setup record and were not reverified during repository-readiness correction.

From the repository root in PowerShell:

```powershell
python --version
python -m pip --version
node --version
npm.cmd --version
psql --version
git --version
code --version
python exercises/week01/hello.py
node exercises/week01/hello.js
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[dev]'
npm.cmd ci
```

The historical workstation had failing `python`/`py` aliases. If that occurs, locate your own installed Python interpreter and use its path; no personal workstation path is required in shared instructions. If PowerShell blocks `npm.ps1`, use `npm.cmd`. Activation is optional: invoke `.venv\Scripts\python.exe` directly. On macOS/Linux use `python3 -m venv .venv`, `.venv/bin/python` and `npm`.

Read the [README schema prerequisites](../../README.md) before any launch or database operation. Normal legacy database migration/init/seeding is not approved: owner selection, user inclusion, role mapping, identity transformations and a 005 checkpoint remain unresolved. Current runner requires an explicit target and supports versions through 009. Fresh-clone commands are in the README. See the [migration design](../phase-4b-migration-design.md). FastAPI serves the legacy client/API on 8000; React has separate Vite development/build tooling on 5173, proxying the existing API. Do not open HTML via `file://`.

The 2 November 2026 record reports portable PostgreSQL 17.11 under ignored `.tools/`, on `127.0.0.1:55432`, and generated ignored `.env`. It reports no global PATH or Windows-service installation. [Local tooling instructions](../local-postgres.md) are not approval to start, stop, configure or migrate that instance. The separate WSL port 5432 is not the audited Windows target. Historical browser acceptance used installed Chrome.

Verification commands are reproducible instructions; reviewed results are recorded in [verification.md](../verification.md); raw local `evidence/` is excluded from Git. No VS Code GUI actions, historical attendance, submissions, or supervisor signoffs are asserted.
