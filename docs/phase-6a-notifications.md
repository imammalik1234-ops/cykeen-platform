# Phase 6A: collaboration and notifications

> Milestone record: verification counts and checkpoint-specific commands below belong to this phase. Current setup uses schema 011; consult [setup](setup.md), [database safety](database.md) and the [verification register](verification.md). No historical command authorizes legacy database operations.

The authenticated shell includes a notification bell and a full centre at
`/notifications`. Both are scoped to the selected workspace and signed-in user.
The centre supports all/unread filters, cursor pagination, individual reads and
mark-all. It refreshes every 30 seconds and on window focus. Clicking an item
checks access again before opening its project, task or highlighted comment.

## Delivery and mentions

Supported types are `task_assigned`, `task_comment`, `task_mentioned`,
`project_added` and `project_role_changed`. Assignments and reassignment notify
the new assignee; clearing or repeating an assignment does not notify. Comments
notify eligible task owners, assignees and previous comment authors. Selected
mentions join these recipients and take precedence over ordinary comment
notifications. Actors never receive notifications for their own actions.

Type `@` in a task comment to search eligible participants. Use Up/Down and Enter
or click a suggestion; Escape dismisses the list. Chips show selected references
and allow removal. At most 20 selected users are supported per comment. Selection
inserts `@email` text and submits a separate membership reference. Plain typed
email text alone does not create a mention. The backend requires both a valid
reference and its matching token, validates current task access, and persists the
reference with the comment. Invalid mentions reject the entire comment. Existing
comments remain plain text; returned mention tokens are highlighted without HTML.
Editing a selected token into a different address clears its reference. Removing
a mention chip removes only complete matching tokens, preserving longer addresses
that happen to share the same prefix.

Delivery uses the existing task activity/project event and comment transactions.
Notification insertion never commits independently. A failure rolls back the
business operation, history, references and notifications together. A unique
recipient/event key and dialect-specific conflict handling prevent duplicate
delivery under concurrency. Task and project history remain authoritative.

## Access control and storage

All APIs use existing cookie authentication, workspace resolution and CSRF checks
for mutations. Recipients must be current eligible workspace members. Restricted
project mentions require project membership or existing owner/admin oversight.
Workspace tasks retain owner/assignee/admin visibility. Suggestions grant no access.

Inbox listing, counts and read mutations filter through current task/project
authorization. Removed members cannot retrieve a restricted project's old previews
or counts. Inaccessible/deleted notifications return 404 on individual read.
Notifications remain in storage but are hidden while access is absent; restored
access may make them visible again. Mark-all affects currently accessible items.
Cached previews refresh on polling/focus; already displayed information cannot be
retroactively erased before the client learns of a permission change.

Migration 010 adds `notifications` and `comment_mentions`, with recipient,
workspace, read-state and ID indexes, foreign keys and unique event keys. Versions
001–009 and historical schema digests are preserved. The migration runner emits
SQLite/PostgreSQL-compatible metadata; the SQL file is a PostgreSQL reference.
No backfill or historical notification synthesis is performed.

## Local verification

Use existing Python and npm dependencies. New disposable development databases
must explicitly target migration 10. Do not initialize existing user databases
as part of verification. From the repository root:

```powershell
.venv\Scripts\python -m scripts.verify_backend tests/test_notifications.py -q
.venv\Scripts\python -m scripts.verify_backend -q
.venv\Scripts\python -m scripts.verify_backend --postgres -q
.venv\Scripts\python -m ruff check backend tests scripts
.venv\Scripts\python -m ruff format --check backend tests scripts
cd web
npm.cmd test -- --configLoader runner
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd run api:check
npm.cmd run build
npm.cmd run test:e2e
```

The backend wrapper clears configured test URLs. PostgreSQL tests start a fresh
temporary cluster using `.tools/postgresql/pgsql/bin` (override with
`CYKEEN_TEST_PG_BIN`), then destroy it. Browser tests start disposable SQLite
storage and require installed Chrome. They never use the application's database.

There is no email/push delivery, WebSocket transport, notification preference
screen, historical backfill or notification deletion UI. The retained vanilla
client does not provide the React notification centre or mention picker.

## Verification on 14 November 2026 (Asia/Singapore)

- Focused notification, collaboration, project API and project-task tests: 77 passed.
- Complete default backend suite: 309 passed, 14 PostgreSQL-only tests skipped.
- Complete isolated PostgreSQL suite: 323 passed, zero skips. This run covers all
  14 cases skipped in the default suite; no requested verification category was
  left unverified.
- Complete React suite, including notification and mention coverage: 91 passed.
- Retained JavaScript regression suite: 58 passed.
- Chrome acceptance suite: 12 passed, including real assignment, project membership,
  comments, mentions, notification consumption and revoked-access scenarios.
- TypeScript, ESLint (both clients), Prettier, Ruff lint/format, generated API
  consistency, production build and Git whitespace checks passed.

Chrome's Windows test-server teardown hung after all scenarios completed. Stopping
only the two servers owned by this test run allowed Playwright to exit successfully.
The production build reported third-party Zod comment-annotation warnings; it
completed successfully. Backend tests reported a dependency deprecation warning
from Starlette's HTTPX test-client integration.
The PostgreSQL wrapper also reported a pytest assertion-rewrite warning for an
already imported AnyIO module. Neither warning caused a test failure.
