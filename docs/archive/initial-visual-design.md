# Initial visual design report

> Historical record; use [current documentation](../README.md) for CYKEEN setup and status. Commands and counts below belong to that milestone.

Historical delivery record. Current product identity: [CYKEEN](../cykeen-brand.md).
Implemented and verified on 12 November 2026 (Asia/Singapore).

## Visual direction

Cyrava now uses a bold, graphic identity: a cut-open C symbol, a compact lowercase
wordmark, strong cobalt surfaces, lime selected states, coral punctuation, warm
off-white backgrounds, and dark blue navigation. The arch, circle, diagonal, and
cut-open C repeat across the brand graphic, overview, and illustrated empty states.
Graphics are source-owned SVG/CSS; there are no stock images or image-generation assets.

| Token | Colour | Purpose |
| --- | --- | --- |
| Primary / cobalt | `#3157ef` | Primary actions, chart series, authentication surface |
| Secondary / deep blue | `#182858` | Sidebar, wordmark, dropdown/tooltip contrast |
| Accent / coral | `#ff8d72` | Brand punctuation, account identity, geometric accents |
| Lime | `#d8f47a` | Selected navigation and graphic contrast |
| Mint | `#d9eee5` | Supporting positive surfaces |
| Background / paper | `#f7f6f2` | Warm application background |
| Surface | `#ffffff` | Work lists, form controls, data panels |
| Foreground / ink | `#242738` | Primary text |
| Muted foreground | `#686b78` | Secondary text |
| Border | `#e3e2dc` | Quiet structural dividers |
| Success | `#217a58` | Completion/positive feedback |
| Warning | `#93501b` | Attention states |
| Danger | `#b52c43` | Errors and destructive actions |

Status and priority use named labels/icons as well as colour. Typography uses local
system sans-serif fonts, larger tight-tracked headings, restrained uppercase
section labels, and tabular numeric displays. No remote font is required.

## Screens delivered

- Login and registration: cobalt composition, custom brand artwork, clear form
  hierarchy, password visibility, validation, server errors, pending feedback.
- Session loading/restoration and retry states.
- Application shell: dark navigation, lime active states, functional Overview,
  My tasks, and Board routes, real task search, account menu, legacy app link.
- Live overview: full authorized task counts, status distribution/completion ring,
  priority bars, deadlines, and recent task activity, with honest empty/error states.
- Task list: priorities, status controls, UTC due dates, overdue cues, categories,
  assignees, filters/search, and pagination.
- Kanban board: four named status columns, labelled priorities, task descriptions,
  assignments, deadlines, discussion entry points, and keyboard-accessible status selects.
- Task detail/create/edit dialog: typed validation, administrator assignment,
  read-only owner fields for assignees, comments, activity, and confirmed deletion.
- Generic route failure screen without exposing a developer stack trace.

The original vanilla frontend remains available. No backend routes, models,
migrations, authorization rules, password/session design, or application database
records were changed. The React task views migrate existing API capabilities.

## Data truth and limits

- KPI counts, completion percentage, and status ring come from `/api/analytics`
  across **all authorized tasks**, independently of list pagination.
- Priority distribution uses the latest **100 tasks**, including completed work.
  Its label states the actual number loaded.
- The deadline list takes the earliest four open deadlines within that same latest
  task page. It is labelled as page-limited, not an exhaustive organization calendar.
- Recent activity combines the latest activity pages of the **three newest tasks**
  the user can access, displaying the newest four events. It is not a global audit feed.
- Board/list views use server search/filtering and pages of up to 100 tasks.
  Column counts apply to the current page. Sorting remains the API's newest-first order.
- Team options come from `/api/team`, with the backend's visibility rules and cap.
- Comments/activity have load-older controls using the existing offset APIs.
- Unsupported project progress, weekly productivity, notifications, workspace
  membership, and trend comparisons were not invented or added as inactive links.

Screenshots of populated screens use real persisted records in a disposable test
database, including clearly marked demo seed tasks. These are not claimed to be
production usage metrics or actual customer work.

## Components and implementation

| Area | Files |
| --- | --- |
| Brand | `web/src/components/layout/brand.tsx`, `brand-art.tsx` |
| Shell/account | `web/src/components/layout/app-shell.tsx`, `account-menu.tsx` |
| Loading/failure | `web/src/components/layout/loading-screen.tsx`, `route-error.tsx` |
| UI primitives | `web/src/components/ui/modal.tsx`, `tooltip.tsx`, `feedback.tsx`, `task-badge.tsx`, `animated-number.tsx` |
| Existing primitives reused | `web/src/components/ui/button.tsx`, `input.tsx` |
| Auth | `web/src/features/auth/login-page.tsx`, `auth-form.tsx` |
| Dashboard | `web/src/features/dashboard/dashboard-page.tsx`, `charts.tsx` |
| Task pages | `web/src/features/tasks/tasks-page.tsx`, `task-toolbar.tsx`, `task-views.tsx` |
| Task detail | `web/src/features/tasks/task-editor.tsx`, `task-discussion.tsx` |
| Shared task metadata/query refresh | `web/src/features/tasks/task-meta.ts`, `queries.ts` |
| API | `web/src/lib/api/client.ts`; generated types remain the contract |
| Design system | `web/src/styles/globals.css`, `design-system.css`, `work.css` |
| Routing/providers | `web/src/app/router/routes.tsx`, `web/src/app/providers/app-providers.tsx` |
| Test infrastructure | `web/playwright.config.ts`, `web/scripts/e2e_backend.py`, `web/vite.config.ts` |
| Tests | `web/tests/e2e/auth.spec.ts`, `work.spec.ts`; `web/src/features/tasks/work.test.tsx`, updated auth/API tests and test setup |

No npm dependencies were added or upgraded. Existing React 19.3.1, Tailwind 4.3.5,
Radix UI 1.8.1, Lucide 1.72.0, React Router 7.18.5, TanStack Query 5.107.1,
React Hook Form 7.92.0, Zod 4.6.7, TypeScript 5.9.3, and Vite 7.3.8 remain in use.
The npm lockfile is retained. SVG/CSS handles the small discrete charts without a
charting runtime; finite CSS transitions and a short requestAnimationFrame counter
handle motion without an additional animation dependency.

## Motion and accessibility

- Short page/content entrances, navigation colour changes, button press feedback,
  board-card hover movement, brand-graphic entrance, dropdown and modal entrances.
- One-shot KPI/percentage counters, chart fades, and priority-bar reveals.
- Skeleton/progress animations only while data or the session is pending.
- `prefers-reduced-motion` removes CSS animation/transitions and skips counter tweening.
- Values, status labels, and errors remain available independently of animation.
- Radix mobile navigation/dialogs trap focus, close with Escape, and return focus.
  Controlled task dialogs explicitly restore the originating task button.
- Comment/activity tabs support roving tab stops and arrow-key movement.
- Named icon controls, visible focus, skip link, accessible chart summaries and
  text legends, labelled inputs, live feedback, and plain-text comment rendering.
- Desktop keeps a persistent sidebar; mobile uses a modal drawer. KPI strips,
  list rows, filters, and board columns restructure at narrow widths.
- Short sidebars scroll rather than hiding account access outside the viewport.

## Verification

| Check | Current result |
| --- | --- |
| `cd web; npm.cmd test -- --reporter=dot` | 30 passed, 0 failed/skipped, 3 files |
| `cd web; npm.cmd run test:e2e` | 4 real-Chrome workflows passed |
| `cd web; npm.cmd run build` | Strict TypeScript and Vite production build passed |
| `cd web; npm.cmd run lint` | Passed |
| `cd web; npm.cmd run format:check` | Passed |
| `cd web; npm.cmd run api:check` | Generated contract matches FastAPI |
| Existing Jest, `jest --runInBand --no-cache --coverage=false` | 58 passed, 4 suites |
| Existing pytest with isolated SQLite fixtures | 113 passed, 4 PostgreSQL tests skipped, 1 existing deprecation warning |
| Root `ruff check . --no-cache` | Passed |
| Python browser-harness format check | Passed |

The pytest command was invoked through the root interpreter after removing
`TEST_DATABASE_URL` and `TEST_USE_POSTGRES` from that child process environment;
the exact wrapper is retained in the foundation report. Existing application
data was not used for mutation tests. Coverage was not measured.

Chrome was used both before and after implementation. Verification covers real
registration/login/error handling/session restoration/logout/replay, legacy task
creation, new task CRUD, admin assignment, assignee completion/comments, outsider
ID denial, XSS-safe text, search/filtering, Escape/focus restoration, responsive
widths 375/768/1024/1440, and reduced-motion behavior.

Desktop/mobile login, empty and populated dashboards, list, board, and task detail
screenshots were captured under ignored `web/test-results/`. Visual inspection
caught and corrected punctuation encoding, SVG ring transforms, and screenshot
timing. An actual dialog focus-return defect was fixed; initial browser selector
and sign-in timing failures were also corrected before final verification.

## Run locally

Keep the existing FastAPI server on port 8000, then run `npm.cmd run dev` from
`web/` and open `http://127.0.0.1:5173`. The normal backend still requires its
configured PostgreSQL database. The existing servers on ports 8000/5173 were not
stopped or reconfigured during this work.

`npm.cmd run test:e2e` uses separate ports **18000/5174**, refuses existing servers,
and starts real FastAPI with owned temporary SQLite storage and demo/test fixtures.
No authentication override is used. `CYRAVA_DEV_PORT` configures the loopback Vite
port; the proxy trusts that exact development Origin before translating it for
the unchanged backend Origin check. See `web/README.md` for configuration details.

## Remaining limits

- No new projects/workspaces backend or related metrics; no notification delivery.
- No drag-and-drop: status selectors preserve keyboard access and existing API semantics.
- Existing last-write-wins updates, UTC deadlines, team cap, and offset pagination
  remain. Exactly 100 results may still offer an empty next page because the API
  does not return a total/next cursor.
- Task history is limited to supported events and is deleted with the task.
- Verification used Chrome with SQLite test storage, not live PostgreSQL,
  screen-reader software, physical mobile devices, or additional browser engines.
- The existing Zod build-annotation and Starlette/httpx deprecation warnings remain.
- Previously reported development-tool audit advisories were not changed; no new
  dependencies were introduced. Production HTTPS/deployment and CI execution were
  not claimed or performed.
- No commits, pushes, or branch changes were made.
