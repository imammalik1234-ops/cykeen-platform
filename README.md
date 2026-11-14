# CYKEEN

CYKEEN is a workspace and project task-management application built with React,
TypeScript, FastAPI and PostgreSQL. It provides authenticated collaboration,
project membership and permissions, task planning, discussion and retained history.
The original internship exercises and vanilla JavaScript client remain included.
Learning milestones are not claims of attendance or submission.

Project management, calendar planning, collaboration and opt-in AI assistance are
implemented through Phase 7.
This is a locally verified development application; production deployment and
readiness are not verified.

## Features

- Cookie login, Argon2id hashing, expiring sessions and CSRF checks.
- Workspaces, invitations, membership roles and workspace ownership administration.
- Workspace-visible or restricted projects with explicit owners, managers and members.
- Project discovery, creation, metadata settings, archive/restore and activity history.
- Unified task list, board and month/week calendar with shared filters and date scheduling.
- Priorities, deadlines, eligible assignment, comments and separate unscheduled planning.
- Explicit task movement/detachment with transactional history and lifetime retention:
  tasks ever linked to projects cannot be permanently deleted, even after detachment.
- Responsive React controls based on workspace authority and backend project roles.
- Persistent notification centre for assignments, comments, mentions and project membership,
  with unread counts, read controls and authorized links to projects/tasks/comments.
- Task-scoped @mention suggestions with keyboard selection and backend membership validation.
- AI project planning with editable proposals and explicit, transactional task approval.
- Project intelligence with database-measured facts, cited interpretations and private
  workspace/project conversations whose source access is revalidated.

Project search/status filtering applies to loaded results. Overview statistics
cover the latest loaded task page, up to 100 tasks. See [Phase 4E](docs/phase-4e-frontend.md).

See [Phase 5A calendar planning](docs/phase-5a-calendar.md) for navigation, scheduling,
date rules, verification and limitations.
See [Phase 6A notifications](docs/phase-6a-notifications.md) for delivery, mentions,
access rules, API usage and isolated verification.
See [Phase 7 AI assistance](docs/phase-7-ai.md) for backend configuration, review
flows, privacy boundaries, API endpoints and verification limits.

## Architecture

```text
React / Vite :5173 -- development proxy --> FastAPI :8000 --> PostgreSQL
                                             |
                                      legacy frontend/
```

The browser uses relative `/api/*` requests, HttpOnly cookies and an in-memory
CSRF token. FastAPI enforces workspace/project access. React uses React Router,
TanStack Query, generated OpenAPI types and Radix components. SQLAlchemy provides
transactional persistence; migrations through **011** preserve historical schema
contracts and database retention/event guards. Production same-origin routing is
not configured by the development proxy.

| Directory | Purpose |
|---|---|
| `backend/` | FastAPI application, policy/services, ORM and frozen schema contracts |
| `web/` | React/TypeScript frontend, component tests and browser tests |
| `frontend/` | Retained vanilla JavaScript client served by FastAPI |
| `database/` | Migrations 001–011 and offline PostgreSQL schema reference |
| `tests/`, `scripts/` | Tests, isolated verification and development helpers |
| `docs/`, `exercises/` | Documentation and original learning exercises |

## Prerequisites

- Python **3.11+**, pip and Git.
- Node **22.22.2+ within major 22**, **24.15+ within major 24**, or **26+**;
  see the exact constraint in [web/package.json](web/package.json).
- npm and PostgreSQL **16+**, including client utilities for a new setup.
- Chrome for the existing Playwright browser suite. VS Code is optional.

Commands below use PowerShell. On macOS/Linux, use `python3` to create the
virtual environment, `.venv/bin/python` and `npm` instead of the Windows paths.

## Install

```powershell
git clone https://github.com/imammalik1234-ops/cykeen-platform.git
cd cykeen-platform
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[dev]'
npm.cmd ci
npm.cmd --prefix web ci
```

For a new clone, copy the safe examples. Do not overwrite existing local configuration:

```powershell
Copy-Item .env.example .env
Copy-Item web/.env.example web/.env
```

Edit the ignored `.env` locally. Replace `REPLACE_LOCALLY` with your own
URL-encoded database password. Never put credentials in Git or `VITE_*` variables.

| Variable | Purpose / example default |
|---|---|
| `DATABASE_URL` | `postgresql+psycopg://cykeen_dev:REPLACE_LOCALLY@127.0.0.1:5432/cykeen_dev` |
| `APP_ORIGIN` | Backend origin, `http://127.0.0.1:8000` |
| `ENVIRONMENT` | `development`; production requires HTTPS and secure cookies |
| `SECURE_COOKIES` | `false` for loopback HTTP development |
| `SESSION_HOURS` | Session duration, default `8` |
| `ALLOWED_HOSTS` | Comma-separated hostnames, `127.0.0.1,localhost` |
| `CYKEEN_AI_ENABLED` | `false` by default; opt in after configuring the backend |
| `OPENAI_API_KEY` | Backend-only provider credential; empty by default |
| `CYKEEN_AI_MODEL` | Explicit structured-output-capable model; empty by default |
| `CYKEEN_AI_TIMEOUT_SECONDS` | Bounded provider timeout, default `45` |
| `CYKEEN_AI_REQUESTS_PER_MINUTE` | Per-user allowance across workspaces, default `12` per process |
| `CYKEEN_AI_MAX_CONCURRENT_REQUESTS` | Provider calls per process, default `4` |
| `CYKEEN_AI_MAX_CONCURRENT_PER_USER` | Provider calls per user, default `1` |
| `CYKEEN_AI_MAX_INPUT_CHARS` | Serialized context character cap, default `60000` |
| `CYKEEN_AI_MAX_INPUT_TOKENS` | Conservative input token budget including schema, default `24000` |
| `CYKEEN_AI_MAX_OUTPUT_TOKENS` | Provider output cap, default `6000` |

The web example configures Vite's loopback port, backend proxy target/origin and
legacy-client link. See [web/README.md](web/README.md) for proxy behavior and API generation.

## Database setup and migration

The following is for a **new, empty development database** whose names and
credentials you control. Adjust the PostgreSQL administrator account if needed:

```powershell
createuser -U postgres --pwprompt cykeen_dev
createdb -U postgres --owner=cykeen_dev cykeen_dev
# Point .env at this newly created database before either command below.
.\.venv\Scripts\python.exe -m backend.manage init-db --target-version 11 --plan
.\.venv\Scripts\python.exe -m backend.manage init-db --target-version 11
```

For an existing compatible installation, obtain approval, back up/rehearse and
inspect `migrate --target-version 11 --plan` before separately authorized execution
of `migrate --target-version 11`. The runner requires an explicit target and rejects
unsupported schema/history. It does not infer legacy owner, inclusion, role or
identity mappings. Populated version-006 upgrades require a reviewed project
backfill plan before 007; see the [database guide](docs/database.md) and
[migration design](docs/phase-4b-migration-design.md).

The original workstation's normal `apexium` database is a legacy installation;
these new-install instructions do **not** authorize initializing, migrating,
seeding or backfilling it. Repository delivery does not access any user database.
SQLite is restricted to isolated tests, not a runtime fallback.

## Start development

From the repository root, with a compatible PostgreSQL schema configured:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal:

```powershell
npm.cmd --prefix web run dev
```

Open **http://127.0.0.1:5173** for React. FastAPI serves the legacy client at
**http://127.0.0.1:8000**, API docs at `/docs` and OpenAPI at `/openapi.json`.
Use `127.0.0.1` consistently to match origin/cookie checks. Register, sign in,
create a workspace, then open **Projects** to create and manage project work.
Registration alone does not create membership or administrative authority.

## Automated verification

These backend runners discard configured test URL selectors and use temporary
SQLite files or newly created PostgreSQL clusters, never a normal user database:

```powershell
.\.venv\Scripts\python.exe -m scripts.verify_backend -q
.\.venv\Scripts\python.exe -m scripts.verify_backend --postgres -q
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
npm.cmd test
npm.cmd run lint
npm.cmd --prefix web test -- --configLoader runner
npm.cmd --prefix web run lint
npm.cmd --prefix web run format:check
npm.cmd --prefix web run build
npm.cmd --prefix web run api:check
npm.cmd --prefix web run test:e2e
```

Disposable PostgreSQL tests require `initdb`, `postgres` and `pg_ctl`. Set
`CYKEEN_TEST_PG_BIN` to their directory, or use the fixture's ignored
`.tools/postgresql/pgsql/bin` default. Tests needing unavailable binaries skip
explicitly. Browser tests use installed Chrome and temporary SQLite storage,
with real authentication, CSRF and authorization. A production build is not
deployment. Windows sandbox browser teardown limits are documented in [Phase 4E](docs/phase-4e-frontend.md).

Phase 5A verification: **73 React tests, 58 legacy JavaScript tests, 287 backend
checks on disposable PostgreSQL and 11 real Chrome scenarios passed**. The default
backend run passed 273 with 14 PostgreSQL-only skips; all passed in the separate
PostgreSQL run. These are local results, not claims that GitHub CI has run. See the
[calendar verification report](docs/phase-5a-calendar.md) and the retained
[Phase 4E verification record](docs/verification.md).

## Documentation and delivery scope

- [Setup](docs/setup.md), [API contracts](docs/api.md), [database](docs/database.md),
  [security](docs/security.md) and [testing](docs/testing.md).
- [Approved project baseline](docs/phase-4a-design-baseline.md),
  [database foundation](docs/phase-4b2-foundation.md),
  [Phase 4D recovery](docs/phase-4d-recovery.md) and [Phase 4E frontend](docs/phase-4e-frontend.md).
- [Historical learning record](docs/weekly-report.md) and [team upgrade](docs/team-upgrade.md).

Raw execution evidence, screenshots, credentials, databases, dependencies, builds
and machine-specific IDE settings are excluded from Git. Reviewed implementation
and verification summaries remain in `docs/`; raw `evidence/` references describe
local historical artifacts rather than bundled delivery files.

No production deployment or company/university submission is claimed. Brand asset
ownership, copied-source provenance/notices and repository LICENSE/NOTICE choices
remain unresolved; this delivery does not introduce a license grant.
