<p align="center"><img src="web/public/brand/cykeen-logo-light.svg" alt="CYKEEN" width="260"></p>

# CYKEEN

**A workspace for planning projects, coordinating teams and turning AI suggestions into reviewed work.**

CYKEEN is a full-stack work management application built with React, TypeScript, FastAPI and PostgreSQL. Teams organize tasks across List, Board and Calendar views, collaborate within permissioned projects, and review AI-generated plans before approving changes.

Private portfolio candidate on `design/phase-2-batch-3`; proposed tag **`portfolio-v1.0.0-rc.1`** (not created). This is a local application; no production deployment is claimed. See the [release candidate and exact verification](docs/portfolio-release.md).

[![Candidate CI](https://github.com/imammalik1234-ops/cykeen-platform/actions/workflows/quality.yml/badge.svg?branch=design%2Fphase-2-batch-3)](https://github.com/imammalik1234-ops/cykeen-platform/actions/workflows/quality.yml?query=branch%3Adesign%2Fphase-2-batch-3)

## Product tour

![CYKEEN workspace dashboard](docs/media/dashboard.png)

| Project management | Task board |
| --- | --- |
| ![Projects with ownership and visibility](docs/media/projects.png) | ![Tasks grouped by workflow status](docs/media/task-board.png) |

| Calendar | Team administration |
| --- | --- |
| ![Scheduled project tasks](docs/media/calendar.png) | ![Workspace members and invitations](docs/media/team-administration.png) |

![Dedicated CYKEEN Intelligence with a reviewed synthetic response](docs/media/intelligence.png)

These are actual application captures using a disposable Northstar Studio workspace. The Intelligence response uses the deterministic browser-test provider; it demonstrates the interface and access flow, not real-model quality. [Screenshot inventory and reproduction](docs/screenshot-inventory.md) ? [Short silent walkthrough](docs/media/product-tour.webm).

## Implemented capabilities

| Area | Available today |
| --- | --- |
| Workspaces | Create/switch workspaces, invitations, members, roles, ownership transfer and task handoff on departure |
| Projects | Workspace-visible or restricted access, owner/manager/member permissions, metadata history, archive and restore |
| Tasks | List, Board and Calendar views, filters, assignment, priorities, due dates and explicit project movement |
| Collaboration | Comments, mentions, activity history and permission-aware in-app notifications |
| Intelligence | Editable planning proposals, explicit approval to create tasks, evidence-linked summaries, private workspace/project conversations |
| Interface | Shared design tokens and controls, responsive navigation, keyboard dialogs, loading/error/retry states and reduced-motion support |

AI is optional and disabled by default. Backend configuration supplies the provider key and model. Requests send bounded authorized context to OpenAI; users review output and explicitly approve proposed tasks. [AI behavior, privacy and limits](docs/phase-7-ai.md).

## Engineering highlights

- **Server-enforced tenant boundaries:** workspace membership scopes reads and writes; project policies further restrict access. Workspace switching cancels and clears the previous tenant's frontend queries.
- **Transactional history and retention:** project events are append-only. Tasks ever linked to a project retain their history after movement or detachment; database guards supplement application rules.
- **Controlled AI writes:** typed output validation, source-access rechecks after provider waits, editable proposals and atomic idempotent approval through existing task policy.
- **Database migration discipline:** explicit migration plans, frozen historical schema contracts and disposable PostgreSQL integration testing. API startup does not migrate user data.
- **Layered verification:** Python/API tests, React tests, retained JavaScript checks, real Chrome workflows, generated API consistency and production builds run in CI. [Dated results and limits](docs/portfolio-release.md).

## Architecture

```mermaid
flowchart LR
    UI[React + TypeScript] -->|Cookie-authenticated /api| API[FastAPI modular monolith]
    API --> Policy[Session / CSRF / workspace / project policies]
    Policy --> Domain[Projects / tasks / collaboration]
    Domain --> DB[(PostgreSQL ? SQLAlchemy)]
    Policy --> AI[Authorized retrieval / proposals / approval]
    AI --> DB
    AI -. Bounded context .-> Provider[Optional OpenAI provider]
```

The frontend uses TanStack Query, React Router, Radix UI, Tailwind CSS and semantic CSS tokens. The backend uses Python, FastAPI, SQLAlchemy, psycopg, Pydantic and Argon2id. Vite provides the loopback development proxy. Deployment hosting remains roadmap work.

[System and workflow diagrams](docs/architecture.md) ? [Database ER diagram](docs/database.md) ? [API contracts](docs/api.md) ? [Security controls and limits](docs/security.md).

## Run locally

Prerequisites: Python 3.11+, supported Node/npm (see `web/package.json`) and a **new dedicated PostgreSQL database**. Install from the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[dev]'
npm.cmd ci
npm.cmd --prefix web ci
```

On a new checkout, copy `.env.example` to ignored `.env` and supply the dedicated database credentials privately. Follow the [setup guide](docs/setup.md) to verify the target and review the schema-011 initialization plan before applying it. Preserve existing databases and configuration.

```powershell
# Terminal 1
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000 --no-proxy-headers --http h11 --limit-concurrency 64 --timeout-keep-alive 5
# Terminal 2
npm.cmd --prefix web run dev
```

Open **http://127.0.0.1:5173**, register, sign in and create a workspace. API docs: **http://127.0.0.1:8000/docs**. On Unix use the virtual environment's Python and `npm` equivalents. [Complete setup](docs/setup.md) ? [Isolated testing](docs/testing.md).

## Roadmap and boundaries

The implemented application is the portfolio baseline. Planned work includes account recovery/session administration, richer personal work, subtasks/dependencies/recurrence/timeline, workload reporting, concurrency conflict handling and production operations. These are future capabilities. [Approved roadmap and release gates](docs/roadmap.md).

Current limits include process-local request budgets, last-write-wins task edits, incomplete capacity/accessibility/provider evaluation, and unresolved dependency/provenance review. No performance, compliance or production-readiness guarantee is implied.

## Project documentation

[Documentation index](docs/README.md) ? [Release notes](docs/release-notes.md) ? [Recruiter-sharing readiness](docs/portfolio-release.md) ? [Contributing](CONTRIBUTING.md) ? [Private security reporting](SECURITY.md).

Historical exercises, the retained vanilla client and dated implementation reports remain available as engineering history; React is the primary interface. No software licence has been selected. Repository access does not grant redistribution rights. [Licence and asset provenance](docs/legal-and-assets.md).
