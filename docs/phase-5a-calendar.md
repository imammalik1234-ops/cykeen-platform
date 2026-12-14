# Phase 5A — Advanced task planning and calendar integration

> Milestone record: verification counts and checkpoint-specific commands below belong to this phase. Current setup uses schema 011; consult [setup](setup.md), [database safety](database.md) and the [verification register](verification.md). No historical command authorizes legacy database operations.

## Delivered behavior

The existing React task workspace now includes `/calendar`, with monthly and
weekly views, previous/next navigation, Today and a date picker. Tasks appear on
their saved due dates, with status, priority, project and timing labels. Completed
and overdue work have distinct presentation. Unscheduled tasks have a separate
section and explicit pagination. Desktop uses a Monday-first grid; mobile uses a
vertical daily agenda. Date buttons support arrow keys and Home/End.

List, Board and Calendar use one shared filter parser and toolbar. Search, status,
priority, category, assignee, project and inclusive due-date bounds survive view
switches. The current period also survives switching away and back. Project task
pages use `?tab=tasks&view=list|board|calendar` and preserve their intrinsic scope.
Global task views offer accessible projects and workspace-only work. Project
options load additional API pages on request.

Selecting a task opens the existing editor, including comments, activity and the
dedicated move/detach controls. Day plus buttons prefill new-task due dates.
Scheduling sends the current editable metadata through the existing PUT contract;
ordinary updates omit the project association. Successful saves invalidate shared
workspace/project task, dashboard and activity queries. Failed saves leave the
editor open and cards at their persisted dates. Opening an editor refreshes cached
details first; background refresh does not discard unsaved form values.

## Small backend correction

The existing task list endpoint had no date-range, undated-only or workspace-only
selectors. Filtering a single 100-row response in the browser would omit eligible
tasks. GET `/api/tasks` now accepts optional inclusive `due_from`/`due_to`,
`undated=true`, and `workspace_only=true`. These intersect existing visibility and
filters. Invalid dates, reversed bounds and contradictory combinations return 422.
Existing clients and unfiltered pagination remain compatible. Generated OpenAPI
types reflect the actual endpoint. No schema or mutation-policy changes were needed.

Scheduled calendar queries traverse every 100-row page within the visible range,
including adjacent month days. IDs are deduplicated, repeated full pages fail
clearly, and navigation/workspace changes can cancel requests. Undated queries
ignore due-date bounds explicitly, while retaining all other filters.

## Permissions and dates

Backend task visibility, task ownership and project roles remain authoritative.
Restricted project metadata is rechecked using the existing authorization refresh;
revocation clears calendar task caches along with other work views. Archived work
is readable but ordinary editing/creation is disabled. The existing dedicated
association operation, permanent retention flag, deletion guards and append-only
events are preserved.

Date-only values stay `YYYY-MM-DD`. Date math, labels and Today use UTC to match
the backend's overdue rule, including leap days and year boundaries. Form
validation shares the calendar's strict Gregorian date validation. Completed tasks
are never presented as overdue.

## Verification

Verified on 14 November 2026 (Asia/Singapore), using disposable storage only.

| Check | Final result |
|---|---|
| Focused calendar unit/integration tests | 14 passed, no skips |
| Complete React suite | 73 passed, no skips |
| Legacy JavaScript suite | 58 passed |
| Focused planning API cases | 20 passed: 10 SQLite, 10 isolated PostgreSQL |
| Complete SQLite/default backend run | 273 passed, 14 PostgreSQL-only skips |
| Complete isolated PostgreSQL backend run | 287 passed, no skips |
| Chrome browser acceptance | 11 passed, no skips or retries |
| TypeScript and production build | Passed |
| Root/web ESLint, web Prettier, Ruff lint/format | Passed |
| Generated API contract consistency | Passed |
| Protected migration/schema hashes | All 12 match the starting snapshot |
| Git whitespace check | Passed |

The default backend runner includes explicit disposable PostgreSQL parity cases
alongside its SQLite fixtures. Its 14 skips require PostgreSQL shared fixtures;
all passed in the separate `--postgres` run. Neither runner selects a configured
user database. Schema initialization in tests targets only newly created storage.

The React suite passed with `--configLoader runner --maxWorkers=1`. One earlier
parallel run hit two five-second test deadlines while builds and both database
suites were also running. The unchanged tests passed when serialized; no test was
skipped or relaxed. Browser assertions cover real due-date persistence, preserved
metadata, shared filters, mobile overflow, archived controls, restricted-project
revocation and all existing workspace/project scenarios. Desktop and mobile
screenshots were inspected.

Windows sandbox Playwright teardown again required stopping only the exact owned
Vite/Python server PIDs, checked by name and creation time, after all scenarios
finished. The runner then exited successfully and wrote its report. Existing
nonblocking Starlette/pytest notices and Zod/Rollup annotation warnings remain.

Ignored local evidence: `phase5a-calendar.json`, `phase5a-react.json`,
`phase5a-planning.xml`, `phase5a-backend-default.xml`,
`phase5a-backend-postgres.xml`, `phase5a-browser-final.json`, desktop/mobile
calendar screenshots and `phase5a-protected-before.json` under `evidence/`.
Raw artifacts may contain machine paths and synthetic sessions and remain excluded
from Git. Reviewed results and scope are retained here.

## Files

- `backend/tasks.py`: optional read filters and validation.
- `web/src/features/tasks/calendar-dates.ts`, `calendar-query.ts`, `task-calendar.tsx`:
  calendar date operations, paginated loading and presentation.
- `web/src/features/tasks/task-filters.ts`, `project-filter.tsx`, `task-toolbar.tsx`,
  `tasks-page.tsx`, `task-editor.tsx`: shared views, filters and existing-editor integration.
- `web/src/app/router/routes.tsx`, `web/src/components/layout/app-shell.tsx`:
  calendar route and navigation.
- `web/src/styles/calendar.css`, `globals.css`: responsive calendar styles.
- `web/src/types/api.generated.ts`: generated task query contract.
- `web/src/features/tasks/calendar.test.tsx`, `web/src/lib/api/client.test.ts`,
  `web/tests/e2e/calendar.spec.ts`, `tests/test_task_planning.py`: focused and integration coverage.
- `README.md`, `web/README.md`, `docs/api.md`, this report: usage and verification.

## Limits

- Browser acceptance uses installed Chrome and disposable SQLite. Firefox, Safari,
  real mobile devices and production deployment were not verified.
- Authorization refresh follows the existing 30-second project polling behavior;
  the backend checks every request. No new real-time delivery mechanism is introduced.
- The existing offset-paginated API has no snapshot token. Concurrent creates or
  deletes during a multi-page load can require refreshing for a consistent view.
- A month contains 42 cells, and mobile displays them as an agenda. Very large
  periods are fetched completely; the UI is not virtualized.
- Existing PUT activity records status/assignment changes. Date-only edits preserve
  history without adding a new event kind. Recurrence, external calendar syncing
  and drag-and-drop scheduling are outside this phase.
- No normal user database was used. Migrations 001–009 and frozen schema contracts
  remain unchanged. Git changes remain unstaged and uncommitted; nothing was pushed.
