# Local development setup

CYKEEN requires Python 3.11+, a supported Node runtime (`^22.22.2 || ^24.15.0 || >=26.0.0`), npm and PostgreSQL. Initialize a new dedicated database at schema **011**. CI verifies PostgreSQL 16; the recorded development workstation uses PostgreSQL 17.11. Use the Node version range in `web/package.json`. Use `127.0.0.1` consistently.

## Install dependencies

From the repository root on Windows:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[dev]'
npm.cmd ci
npm.cmd --prefix web ci
```

Root npm tooling covers retained JavaScript/exercises; `web/` is the React application. On other platforms activate the equivalent virtual environment and use `npm`.

## Configure a dedicated database

Provision a new PostgreSQL database and a dedicated application role with schema permissions. Set the host, port, database and role for that target explicitly. The [local PostgreSQL guide](local-postgres.md) records the existing owner workstation and its protected boundaries; other machines should use their own isolated target. Never reuse a protected database or assume an existing listener is suitable. On a new checkout only, copy `.env.example` to ignored `.env` and replace placeholders locally. Preserve an existing `.env`; do not overwrite it. Do not put credentials in shell history, screenshots or tracked files.

Required settings:

| Setting | Local development value |
|---|---|
| `DATABASE_URL` | Explicit `postgresql+psycopg://ROLE:PASSWORD@HOST:PORT/DATABASE` for the new dedicated database; supply the real value privately |
| `ENVIRONMENT` | `development` |
| `APP_ORIGIN` | `http://127.0.0.1:8000` |
| `SECURE_COOKIES` | `false` for local HTTP only |
| `ALLOWED_HOSTS` | `127.0.0.1,localhost` |

A missing/blank `DATABASE_URL` fails clearly outside explicit test mode. SQLite is for isolated tests only. `TEST_DATABASE_URL` is separate, optional and never a development fallback; the workstation's existing value targets a protected legacy test database and must not be used. Test helpers no longer load it from `.env`.

For a **new, explicitly authorized, verified empty CYKEEN database only**, inspect the plan before initialization:

```powershell
.\.venv\Scripts\python.exe -m backend.manage init-db --target-version 11 --plan
# Review the exact host, port, database and role separately: the JSON plan omits target identity.
# Proceed only after confirming the empty, dedicated target and migrations 001-011:
.\.venv\Scripts\python.exe -m backend.manage init-db --target-version 11
```

Do not repeat initialization against an unidentified or existing legacy database. Existing installations require reviewed migration rehearsal and separate approval; see [database safety](database.md). No seeding or invented user mappings are needed for a fresh install.

## Start the application

With the dedicated cluster already verified/running:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000 --no-proxy-headers --http h11 --limit-concurrency 64 --timeout-keep-alive 5
```

In another terminal:

```powershell
npm.cmd --prefix web run dev
```

Open **http://127.0.0.1:5173**. Vite proxies relative `/api` requests; it is not a production server. FastAPI's API docs are at `http://127.0.0.1:8000/docs`. Registration creates only an account; sign in and create a workspace or accept an invitation. There is no automatic demo membership. The retained vanilla client at port 8000 has fewer workflows than React.

AI is optional, disabled by default and configured only on the backend. See [Phase 7 configuration](phase-7-ai.md). Never place provider keys or database credentials in `VITE_*` variables.

See [testing](testing.md), [security](security.md) and [architecture](architecture.md) before contributing or preparing a deployment. No production deployment has been completed.

## Windows PostgreSQL driver troubleshooting

Some Windows application-control policies may block the native `psycopg-binary` DLL even when installation succeeds. The release reproduction used psycopg's supported Python implementation with an approved PostgreSQL runtime available on PATH:

```powershell
$env:PATH = 'C:\path\to\approved-postgresql\bin;' + $env:PATH
$env:PSYCOPG_IMPL = 'python'
```

Use your actual PostgreSQL `bin` directory containing `libpq.dll`, and set these variables in each terminal that runs Python. This setting changes the driver implementation; the database URL and application behavior stay the same.

## Python wheel scope

The Python wheel includes the backend, retained vanilla client and SQL migrations required by backend startup and administration. The React interface is developed and built from the source checkout with npm; it is not bundled into the Python wheel. The documented local setup uses an editable install from this complete source checkout.
