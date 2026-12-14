# CYKEEN web

React frontend alongside the unchanged vanilla application in `../frontend`.
Includes real authentication, a live task dashboard, task list, board and calendar, editing,
administrator assignment, comments, and activity through the existing FastAPI APIs.
Phase 6A adds a notification bell/centre, unread filters and read controls, safe
resource links, and validated task-comment @mentions. See
[notification behavior and verification](../docs/phase-6a-notifications.md).
The visual system uses blue, coral, deep navy, and clean neutral surfaces.
Authenticated users discover their memberships and select a workspace before
opening tenant views; users without a membership receive a clear provisioning state.
See [the visual redesign report](../docs/cykeen-brand.md) for data scope,
components, visual verification, and current limitations.

## Install and develop

Use Node 22.22.2+, 24.15+ (recommended), or 26+, npm, and the backend Python environment.
Install backend dependencies using the root setup guide, then:

```powershell
cd web
npm.cmd ci
npm.cmd run dev
```

In a separate terminal **at the repository root**, start the existing backend:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

The backend needs a separately approved, compatible PostgreSQL schema through
011, configured in the root `.env`. The normal legacy database remains migration-
blocked; do not run initialization, migration, backfill or seeding against it.
The frontend never initializes or migrates databases. Browser tests instead
create disposable SQLite storage using `scripts/e2e_backend.py`.

Open **http://127.0.0.1:5173** for CYKEEN and **http://127.0.0.1:8000** for the retained vanilla client.
Use the same hostname, `127.0.0.1`, for both. Vite intentionally binds loopback and
defaults to port 5173. Do not open the new app at `localhost:5173` or expose this
development server publicly.

## API, cookies, and the development proxy

The browser requests relative `/api/*` URLs with `credentials: same-origin`.
HttpOnly cookies remain browser-managed. There are no JWTs, localStorage tokens,
mock authentication services, or production fixture accounts in the application.
The session CSRF token lives in memory and is sent as `X-CSRF-Token` on logout.
Session restoration obtains a fresh view of the existing session and CSRF token.

The backend's exact `APP_ORIGIN` check is unchanged. Before proxying a mutation,
Vite rejects missing/unexpected Origins and cross-site Fetch Metadata. Only the
trusted `http://127.0.0.1:5173` Origin is translated to the configured backend
Origin. All backend CSRF, session, authorization, and content-type checks remain
active. Cookies are not rewritten or made readable by JavaScript. This permits
the unchanged vanilla frontend to keep using its original Origin.

Historical environment aliases remain accepted for compatibility; documented `CYKEEN_*` values take precedence. Optional overrides are in `.env.example`. Copy it to `web/.env.local` if needed.
`CYKEEN_BACKEND_ORIGIN` must match the backend's existing `APP_ORIGIN`; it is not a
new allowed-origin setting. Never place secrets in `VITE_` variables: those values
are public build inputs. Vite also loads local environment values for development
only; do not copy database credentials into `web`.

Registration creates a user, then asks them to sign in, matching the real backend.
Login errors remain visible, failed logout preserves the authenticated view and
offers retry, and successful logout clears in-memory API state. A 401 on an
authenticated mutation clears the session and returns the user to sign-in. Session
restoration is rechecked on window focus when stale; HTTP/network failures show a
retry screen rather than pretending the user is anonymous.

## Generate API types

```powershell
cd web
npm.cmd run api:generate
npm.cmd run api:check
```

The default generator imports `backend.main.app` in the root Python environment
and passes the actual `app.openapi()` output to `openapi-typescript`. This does not
connect to the database, initialize tables, or start an HTTP server. The generated
file `src/types/api.generated.ts` is checked in and should not be edited manually.
Use `CYKEEN_PYTHON` to select a Python interpreter if the root `.venv` is absent.

To generate from a running backend instead:

```powershell
$env:CYKEEN_OPENAPI_URL = 'http://127.0.0.1:8000/openapi.json'
npm.cmd run api:generate
Remove-Item Env:CYKEEN_OPENAPI_URL
```

`api:check` fails on contract drift without updating the file. Request/response
types are generated; the small Zod form schema separately validates user input
and mirrors the backend's email normalization and exact password handling.

## Checks

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd test
npm.cmd run build
```

Vitest/Testing Library tests use mocked HTTP transports **only in tests** to verify
loading, routing, validation, authentication success/failure, session restoration,
logout, session expiration, retry, and API error/CSRF handling. These tests do not
prove PostgreSQL or browser behavior.

### Real browser / real API verification

```powershell
npm.cmd run test:e2e
```

Requires installed Chrome and the root backend dependencies. The separate web
Playwright configuration refuses to reuse servers on isolated ports 18000/5174,
leaving normal development servers alone. It launches the real FastAPI application against a new
temporary SQLite file, explicitly in `environment=test`, and a real Vite proxy.
It does **not** use the configured application database, change migration files,
or override authentication. Browser registration/login create only disposable
test records. The harness seeds labelled demo tasks and three fixture accounts,
which authenticate through real Argon2 verification. These accounts exist only in
the temporary database, never in application PostgreSQL. The temporary database is owned by the harness and removed after
normal shutdown; interrupted Windows runs may leave an unused temporary file.

The browser scenarios check real registration, rejected and successful login,
reload/session restoration, workspace discovery and switching, tenant request
headers, the no-membership provisioning state, HttpOnly/SameSite cookies, CSRF
rejection, malicious and missing Origin rejection, responsive widths, logout,
protected navigation, replay rejection of the invalidated cookie, task
creation/editing/deletion, administrator assignment, assignee status/comments,
outsider ID denial, search/filters, modal focus restoration, and reduced motion.
This is a behavioral SQLite check, not PostgreSQL acceptance. Existing root
PostgreSQL/Jest/Playwright configurations remain separate.

## Architecture

| Path                         | Responsibility                                                 |
| ---------------------------- | -------------------------------------------------------------- |
| `src/app/providers`          | Per-application TanStack Query client and auth lifecycle       |
| `src/app/router`             | Public routes, protected shell, unknown-page handling          |
| `src/features/auth`          | Session context/provider, login and registration forms         |
| `src/features/workspaces`    | Membership discovery, selected workspace and scoped cache keys |
| `src/features/dashboard`     | Live server metrics, SVG charts, deadlines and scoped activity |
| `src/features/tasks`         | Shared list/board/calendar, filters, editor and discussion     |
| `src/components/layout`      | Brand, loading screen, responsive sidebar/header/account menu  |
| `src/components/ui`          | Locally owned shadcn-style Button/Input with Radix primitives  |
| `src/lib/api`                | Cookie/CSRF transport and generated-contract aliases           |
| `src/lib/config.ts`          | Public application configuration                               |
| `src/types/api.generated.ts` | Generated FastAPI contract                                     |
| `src/styles`                 | Tailwind 4 theme tokens, responsive visual foundation          |
| `scripts`                    | Type generator and isolated browser-test backend               |
| `tests/e2e`                  | Separate real-browser integration scenario                     |

`components.json`, path aliases, CSS variables, and `cn()` support adding shadcn/ui
components. Button uses Radix Slot; the account menu uses Radix DropdownMenu with
keyboard/focus handling. Components are source-owned, not a bundled shadcn runtime.
Tailwind uses its official Vite plugin. Reusable SVG logos, favicons, PNG application icons, and the web manifest live in `public/`.

## Production build and deployment boundary

`npm run build` typechecks and writes `web/dist`. `npm run preview` can inspect the
static output, but is not a production server and does not supply the development
API proxy. Deployment is not included in this phase.

A production gateway must serve the React SPA and `/api` on the same HTTPS origin,
preserve the browser Origin, forward API requests to FastAPI, and use SPA fallback
only for frontend routes. Configure the backend `APP_ORIGIN` for that public
origin and enable secure cookies. Decide the legacy frontend URL/path explicitly;
set `VITE_LEGACY_APP_URL` before building. Do not reuse the development Origin
translation as a production security policy. No backend static mounting, CSP,
cookie flags, database schema, or migrations were changed for this foundation.

The additional GitHub Actions `web` job checks API drift, lint, formatting,
component tests, and production build separately from existing backend checks.
Browser acceptance is a documented local command, not claimed as a CI check.

## Project management (Phase 4E)

`/projects` discovers accessible projects and creates projects. `/projects/:id`
provides Overview, Tasks, Members, Activity and authorized Settings sections.
The existing task editor/discussion and filters are reused. Movement and detachment
use the dedicated PATCH endpoint, with explicit confirmation and retained history.
See [workflows, permissions, verification and limitations](../docs/phase-4e-frontend.md).

On restricted Windows environments, run React tests with
`npm.cmd test -- --configLoader runner`. The default bundled configuration loader
may encounter directory-access restrictions. `npm.cmd run test:e2e` runs the real
Chrome flows against a freshly created test database, never the normal database.

## Calendar planning (Phase 5A)

Open `/calendar` or use the List / Board / Calendar controls on task and project
pages. Month and week views support previous/next periods, Today and date entry.
On small screens days become a vertical agenda. Arrow keys move between days;
Home/End move to the Monday/Sunday of the current week. Task titles open the
existing editor; a day's plus button starts a new task with that due date.

Search, status, priority, category, assignee, project and inclusive due-date bounds
stay in the URL across all three views. Project pages retain their project scope.
The workspace project filter includes all accessible work and workspace-only work.
The unscheduled section uses the other filters and intentionally ignores due-date
bounds, as its explanatory text states. It loads additional tasks on request.
Scheduled tasks load all API pages in the visible period, including adjacent month
days, instead of silently stopping at 100.

Dates remain `YYYY-MM-DD` calendar days. Today/overdue use UTC, matching FastAPI.
Scheduling persists through the existing PUT editor and invalidates shared task,
project, dashboard and activity caches after success. Failed saves keep the editor
open and leave cards at their saved dates. Archived projects remain read only;
restricted-project revocation clears calendar caches through existing authorization
refreshes. Movement/detachment still use the dedicated association operation.

See [implementation and verification](../docs/phase-5a-calendar.md). No new schema,
calendar store, recurrence, drag-and-drop scheduling or external calendar sync is
introduced by this phase.

## AI assistance (Phase 7)

Use the project AI tab for editable draft planning and measured progress
intelligence, or `/ai` for private workspace/project conversations. Generated tasks
require explicit approval. Disabled/unconfigured AI displays a configuration
message and leaves ordinary project work available. Keys and model configuration
are backend-only; no VITE provider key is supported. History and evidence links
recheck current access. See [configuration, API, privacy and tests](../docs/phase-7-ai.md).
