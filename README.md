<p align="center"><img src="web/public/brand/cykeen-logo-light.svg" alt="CYKEEN" width="300"></p>

# CYKEEN

[![Quality checks](https://github.com/imammalik1234-ops/cykeen-platform/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/imammalik1234-ops/cykeen-platform/actions/workflows/quality.yml)

**A multi-tenant collaborative workspace and project-management platform.**

CYKEEN brings team membership, project permissions, task planning and discussion into one workspace. Teams coordinate work without losing its history or exposing restricted projects to other members. Optional AI helps draft plans and explain progress; people approve changes before tasks are created.

The React client talks to a FastAPI application backed by PostgreSQL. Active workspace membership is the outer authorization boundary; project visibility and owner/manager/member policies further restrict access on the server.

## Capabilities

| Area | Implemented capabilities |
|---|---|
| Workspace management | Multi-tenant workspaces, membership and invitations, workspace roles and administration |
| Project management | Ownership, manager/member permissions, workspace-visible and restricted projects, archive/restore, activity history |
| Task management | List, board and calendar views, assignment, priorities, due dates, comments and activity, explicit project movement, permanent retention for tasks ever linked to a project |
| Collaboration | In-app notifications, comment mentions, permission-checked navigation, read/unread controls |
| AI-assisted intelligence | Editable planning proposals, explicit task approval, evidence-backed progress summaries, permission-filtered workspace/project questions, private conversation history |

AI is **optional and disabled by default**. It requires backend provider, key and model configuration. The existing OpenAI integration receives bounded, permission-filtered context; it cannot execute tools or independently mutate work. See [AI configuration, privacy and limits](docs/phase-7-ai.md).

## Architecture

```mermaid
flowchart LR
    UI[React 19 + TypeScript] -->|Relative /api requests| API[FastAPI]
    API --> Auth[Sessions + workspace/project authorization]
    Auth --> Work[Projects + tasks + collaboration]
    Work --> Notify[Notifications + mentions]
    Work --> DB[(PostgreSQL)]
    Notify --> DB
    Auth --> AI[Optional AI request and approval flow]
    AI --> DB
    AI -. Bounded authorized context .-> Provider[OpenAI provider]
```

These are modules in one backend, not separate microservices. Locally, Vite on `127.0.0.1:5173` proxies `/api` to FastAPI on `127.0.0.1:8000`, validating and translating the development Origin while retaining CSRF checks. This proxy is **not a production deployment design**. FastAPI still serves the retained vanilla client separately; React is the primary product interface.

**Stack:** Python 3.11+, FastAPI, SQLAlchemy 2, PostgreSQL, Argon2id, React 19, TypeScript, Vite, Tailwind CSS 4 and TanStack Query. No Redis or Celery is used.

## Run locally

See [setup](docs/setup.md) and [dedicated local PostgreSQL](docs/local-postgres.md) for prerequisites, credential handling and migration preparation. A dedicated PostgreSQL database with **schema version 011** and an explicit `DATABASE_URL` is required. Missing development configuration fails clearly; there is no implicit legacy database target or runtime SQLite fallback.

Once that dedicated environment is provisioned and verified:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000 --no-proxy-headers --http h11 --limit-concurrency 64 --timeout-keep-alive 5
```

In another terminal at the repository root:

```powershell
npm.cmd --prefix web run dev
```

Open **http://127.0.0.1:5173**. Register a local test account, sign in and create your own workspace or accept an invitation. Registration does not seed accounts or automatically join a workspace. Never point setup or test commands at an existing protected database.

## Testing and quality

The [testing guide](docs/testing.md) separates unit/API tests, PostgreSQL integration, React tests, legacy JavaScript and Chrome browser acceptance.

```powershell
# Connection-free Python static checks and schema comparison
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -B -m scripts.export_schema --check
# Retained JavaScript, React and frontend checks
npm.cmd test
npm.cmd --prefix web test
npm.cmd --prefix web run typecheck
npm.cmd --prefix web run lint
npm.cmd --prefix web run format:check
npm.cmd --prefix web run api:check
npm.cmd --prefix web run build
```

Backend tests require an isolated test process; PostgreSQL tests and Chrome acceptance create disposable state and have separate safety requirements. Follow the guide rather than reusing a local `.env` test URL. Dated results belong in [verification reports](docs/verification.md), not claims about every checkout.

## Security and status

Implemented controls include Argon2id password hashing, hashed server-side session tokens, HttpOnly/SameSite cookies, session rotation and logout invalidation, Origin/CSRF validation, tenant/project authorization, parameterized SQL, bounded request bodies, process-local rate/concurrency limits and sanitized errors. PostgreSQL connections have a five-second connection timeout.

Security hardening is **in progress**. CYKEEN has not undergone an independent third-party security audit and has not been deployed to production. Multi-worker limits, production TLS/proxy configuration, monitoring, backup/restore rehearsal and unresolved dependency advisories require further work. See [security controls and limits](docs/security.md), the [Phase 8A assessment](docs/phase-8a-security-assessment.md) and [private reporting policy](SECURITY.md). This is not a production-readiness claim.

## Engineering documentation

- [Documentation index](docs/README.md) ? [Architecture](docs/architecture.md)
- [API contracts](docs/api.md) ? [Workspace lifecycle](docs/workspace-api.md)
- [Database and migration safety](docs/database.md)
- [Roadmap](docs/roadmap.md) ? [Contributing](CONTRIBUTING.md)
- [Licensing and asset provenance](docs/legal-and-assets.md)

Historical exercises and the retained vanilla client remain for engineering context; they are not the primary CYKEEN interface. Historical design and delivery reports are indexed separately in the documentation.

## Licensing

No open-source software licence has been selected. This private repository does not grant redistribution rights. Third-party dependencies and assets remain subject to their respective licences and notices; see the [legal and asset inventory](docs/legal-and-assets.md).
