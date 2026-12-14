# Phase 4E — React project management

> Milestone record: verification counts and checkpoint-specific commands below belong to this phase. Current setup uses schema 011; consult [setup](setup.md), [database safety](database.md) and the [verification register](verification.md). No historical command authorizes legacy database operations.

Repository delivery retains this report and the [reviewed verification summary](verification.md). Raw `evidence/` output/screenshots and file manifests referenced here remain local and are not bundled with the GitHub source.

Implemented on 13 November 2026, extending the existing React/Vite application.
Authentication, workspace selection, design tokens, API transport, TanStack Query,
forms/dialogs, task list/editor/discussion and existing routes are reused.

## Routes and workflows

- `/projects`: accessible project cards with owner identity, description,
  visibility and active/archived state. Create with name (1–120 characters),
  description (up to 4,000) and workspace/restricted visibility. Successful
  creation opens the new project. Search and status filters apply to loaded
  results; Load more uses backend pagination. They do not determine access.
- `/projects/:projectId`: Overview, Tasks, Members, Activity and authorized
  Settings navigation. The header shows owner, visibility, status and the
  backend effective role. Section selection uses `?tab=`.
- Overview: explicit membership count and completed/overdue/progress statistics
  labelled as the latest loaded task page (at most 100), never total-project
  analytics. No unsupported analytics endpoint or individual workload is invented.
- Tasks: existing list, server filters and pagination, editor, assignment,
  status, comments and history, with `project_id` in task listing/creation.
  Ordinary PUT omits project association, preserving it. Settings use actual
  workspace authority, not global `users.role`.
- Movement: open a task, choose a managed active destination or workspace-level
  detachment, then confirm. Source and destination authorization and existing
  owner/assignee eligibility are validated by the dedicated backend operation.
  No membership or assignment is silently changed. Retained task IDs and history
  survive movement; deletion controls are absent even after detachment.
- Members: explicit owner/manager/member roles; add eligible workspace members,
  change permitted roles and confirm removal. Managers can add/remove ordinary
  members, but cannot grant/manage managers. Owner role is derived and immutable
  through these controls. Restricted assignment offers explicit project members.
- Activity: paginated read-only project events with actor/subject identities and
  complete before/after metadata fields rendered as plain text. Departed or
  unavailable identities fall back to user IDs instead of invented names.
- Settings: project owners and workspace owners/admins edit metadata, confirm
  visibility changes, archive or restore. Archived projects show their state,
  hide ordinary task/metadata/assignment/comment/movement controls and preserve
  readable work/history. Authorized membership cleanup remains available.

All forms expose server errors, preserve recoverable input, disable duplicate
submissions and use the existing Radix dialogs with keyboard/focus handling.
Controls follow backend roles; the server remains authoritative for every write.
401 uses existing session-expiration handling; 403/404 hide inaccessible project
content; 409/422/assignment errors remain visible. No optimistic permission or
lifecycle changes are applied.

## Backend contracts integrated

| Operation | Actual endpoint |
|---|---|
| Discover/create projects | GET/POST `/api/projects` |
| Read/edit metadata | GET/PATCH `/api/projects/{id}` |
| Visibility | PATCH `/api/projects/{id}/access-mode` with `{access_mode}` |
| Archive/restore | POST `/api/projects/{id}/archive` or `/restore` with `{}` |
| List/add members | GET/POST `/api/projects/{id}/members` |
| Change stored role/remove member | PATCH/DELETE `/api/projects/{id}/members/{user_id}` |
| Project history | GET `/api/projects/{id}/activity?limit=100&offset=…` |
| Project tasks | GET `/api/tasks?project_id=…` with existing filters/pagination |
| Create/update/status/comments/history | Existing task endpoints |
| Move/detach | PATCH `/api/tasks/{id}/project` with required `{project_id: ID}` or explicit null |

No routes or fields beyond the backend contract are submitted. The only backend
integration correction adds the existing `ever_project_linked` boolean to public
task responses: without it the frontend could not distinguish a permanently
retained detached task from a never-linked workspace task. It is output-only;
clients cannot set/clear it. Existing backend tests now assert it through moves
and detachment. No database schema or permission policy changes were needed.

## State and access handling

Queries use existing `['tenant', workspaceId, …]` keys. Project metadata,
members, events, summaries and task pages are keyed by project ID. Project/task
mutations invalidate affected project, discovery, task, history and dashboard
data. Metadata is refreshed on focus and every 30 seconds while mounted.
When a project authorization check returns 403/404, dependent project caches
are cancelled/cleared and active workspace task/history observers are reset and
refetched, so cached rows cannot remain visible after revocation. Workspace
discovery remains intact. Views check
query errors before displaying cached data. Workspace switching retains the
existing provider cancellation/removal behavior; late tenant responses are
rejected before they can populate the new selection.

## Files

New project components live in `web/src/features/projects/`: `projects-page.tsx`,
`project-detail-page.tsx`, `project-form.tsx`, `project-panels.tsx`,
`task-project-move.tsx`, `confirm-action.tsx`, `queries.ts`, and
`projects.test.tsx`. Project styles are in `web/src/styles/projects.css`.

Updated existing files: routing and AppShell navigation; task page, toolbar,
views, editor, discussion and query invalidation; API client and client tests;
generated API types; task test fixtures; global CSS imports. Browser coverage is
`web/tests/e2e/projects.spec.ts`; the existing disposable backend harness now
uses explicit version 008 initialization for seed compatibility followed by 009
in that same newly created SQLite database. The test app retains real login,
cookies, CSRF and authorization.

Backend changes are limited to `backend/schemas.py` (public retention field) and
`tests/test_project_tasks.py` (response assertions). Documentation updated:
root/web README, API/database/security guides, brand and team-upgrade status notes
and this report. Prior Phase 4 design/implementation records remain historical.

## Verification and limits

Final verification on 13 November 2026:

| Check | Result |
|---|---|
| Initial focused project React run | 21 passed; later coverage expands to 24 project cases |
| Complete React/Vitest suite | 59 passed, zero skips (24 project + 2 new transport + 33 existing) |
| Legacy Jest suite | 58 passed |
| Focused backend project/task API tests | 36 passed across SQLite/disposable PostgreSQL |
| Complete default backend suite | 253 passed, 14 PostgreSQL-only skips |
| Complete disposable PostgreSQL suite | 267 passed, zero skips |
| Real Chrome E2E suite | 9 passed, zero skips, no retries/flaky results |
| TypeScript, Vite production build, generated API consistency | Passed |
| Frontend/root ESLint, Prettier, Ruff lint and formatting | Passed |

The default backend run also includes explicitly parametrized disposable
PostgreSQL parity tests; its name describes the shared fixture mode, not a claim
that all tests use SQLite. The 14 skipped PostgreSQL migration/persistence/schema/
workspace-concurrency checks all pass in the separate PostgreSQL run. No existing
server/test URL is selected. Non-blocking existing Starlette/pytest warnings and
third-party Rollup annotation warnings remain visible in tool output.

The first full browser run exposed test interference: the new retained task
increased an older demo-count assertion from 13 to 14. The fixture now creates
a dedicated `CYKEEN Project QA` workspace, preserving the existing demo fixture
and lifetime retention. The final full browser rerun passes all nine scenarios, including live restricted-project revocation from an already-mounted task list without losing workspace access.
Desktop/mobile screenshots are `evidence/phase4e-project-desktop.png` and
`phase4e-project-mobile.png`; both were inspected with the mobile overflow check.
No production deployment or production readiness is claimed.

Evidence is in `evidence/phase4e-*`. Run React tests with
`npm.cmd test -- --configLoader runner`, then lint/format, `npm.cmd run build`
and `npm.cmd run api:check` in `web/`. Run `npm.cmd run test:e2e` for the existing
Chrome suite plus the new real-API project workflow. Backend suites use
`python -m scripts.verify_backend` and `--postgres`, selecting only disposable
storage and newly initialized PostgreSQL clusters.

The Windows sandbox can prevent Playwright's taskkill-based server teardown.
During verification only the owned test Vite/Python processes were stopped after
scenario completion, with PID/name/start-time identity checks. No existing
application or database process was stopped. This is a local test-tooling limit,
not production shutdown handling.

Known product limits: project search/status filtering is local to loaded server
results; overview aggregates describe one labelled task page; the workspace team
directory currently returns up to 1,000 users; there is no project ownership
transfer API to expose; physical devices, assistive technology, other browsers,
production HTTPS and deployment are outside this verification. The normal legacy
database was neither connected to nor migrated. Existing installations require
separately approved compatible schema/environment setup through version 009.
Migrations 001–009 and all frozen schema contracts are preserved. No staging,
commit, push, publication, legacy backfill or normal-user database operation occurs.

Final source-file manifest: `evidence/phase4e-files.json`. Machine-readable final
counts: `evidence/phase4e-summary.json`; authoritative browser report:
`evidence/phase4e-browser-final.json`; authoritative React report:
`evidence/phase4e-vitest-verified.json`.
