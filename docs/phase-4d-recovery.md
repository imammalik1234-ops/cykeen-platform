# Phase 4D recovery and integrated backend

> Milestone record: verification counts and checkpoint-specific commands below belong to this phase. Current setup uses schema 011; consult [setup](setup.md), [database safety](database.md) and the [verification register](verification.md). No historical command authorizes legacy database operations.

Delivery note: raw `evidence/` reports referenced here remain local and ignored. The [verification summary](verification.md) is included with the source.

Recovery date: 13 November 2026 (Asia/Singapore).

The shutdown preserved project-aware task CRUD, visibility/filtering, assignment
checks, project participant status/comments, archived-project write restrictions,
and the permanent-retention deletion check in `backend/tasks.py`. Four surviving
tests in `tests/test_project_tasks.py` parametrized over SQLite/PostgreSQL passed
unchanged before continuation: 8 passed. Project APIs/services, metadata events,
and migrations through 008 also survived. No prior Phase 4D completion report was
found. The working tree contained untracked project files rather than a committed
baseline, so Git cannot reconstruct which lines predated the shutdown.

The missing work was explicit association changes and their transactional history.
Continuation adds `PATCH /api/tasks/{task_id}/project`, with a required
`{"project_id": 123}` destination or explicit `{"project_id": null}` detachment.
Ordinary PUT accepts the unchanged project ID or its omission, but rejects a
different value with 400. Move keeps task ID, ownership, assignment, comments and
history. A repeated association returns 409 and creates no event.

Association changes require project owner/manager or workspace owner/admin
authority on both source and destination projects. Workspace-level source tasks
use the existing task owner/admin management boundary. The actor needs active
workspace membership. Inaccessible/cross-workspace projects return 404. Both
projects must be active; archival returns 409. Source/destination authorization
and owner/assignee eligibility are checked after obtaining the workspace lock,
then project locks in ID order. No membership or assignment is silently changed.
Restricted destinations require eligible task owners and explicitly enrolled
assignees; owner access includes the existing workspace-administrator oversight
exception. Resolve ineligible identities before moving (409).

The marker `ever_project_linked` becomes true on first attachment and remains true
after detachment. Every successful association change adds a `project_changed`
activity item naming source/destination IDs (or workspace). Task mutation, marker
and history commit together. Tests simulate failures after flushing both mutation
and activity and verify complete rollback.

## Forward-only schema extension

Schema 008's `ck_activity_kind` permits only `created`, `assigned` and
`status_changed`. Recording project movement accurately requires a new kind.
Migration **009** adds `project_changed`; it does not modify migrations 001–008.
The pre-change 008 models were copied to a new frozen `backend/schema_v8.py`, with
the existing version-008 contract digest unchanged. Older frozen contracts remain
unchanged. PostgreSQL replaces only the check constraint; SQLite rebuilds only
the activity table, preserving rows/indexes and reinstating the exact retention
guards. Fresh schema 009 and populated 008-to-009 upgrades are tested on both
engines, including history preservation and deletion guards after detachment.
The offline PostgreSQL schema reference and generated API types are refreshed.

No normal `apexium` connection, existing-database migration, staging, commit, push,
reset, cleanup or deployment is part of this work. The normal legacy migration
decisions remain unresolved. Existing installations must obtain separate execution
approval; movement requires schema 009. The project frontend remains separate work.

## Reproducible isolated verification

```powershell
.\.venv\Scripts\python.exe -m scripts.verify_backend tests/test_project_tasks.py tests/test_task_association_migration.py -q
.\.venv\Scripts\python.exe -m scripts.verify_backend -q
.\.venv\Scripts\python.exe -m scripts.verify_backend --postgres -q
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
```

`verify_backend` removes configured test URL selectors. Default fixtures use
temporary SQLite files; tests explicitly parametrized for foundation/project
PostgreSQL start their own temporary cluster. The `--postgres` plugin additionally
creates `cykeen_suite_test` in that new cluster, so all shared database fixtures
use isolated PostgreSQL schemas. The cluster's data-directory identity is checked
and its server stopped by fixture teardown. No existing server or user database
is used. Tests tied exclusively to a configured PostgreSQL URL skip in the
default run; the disposable PostgreSQL run enables them. Explicit SQLite tests
remain SQLite in both runs.

Evidence: `evidence/phase4d-recovery-baseline.xml`, `phase4d-focused.xml`,
`phase4d-task-focused.xml`, `phase4d-suite-sqlite.xml`,
`phase4d-suite-postgres.xml`, and JavaScript JSON reports. The full-suite filenames
describe the shared fixture mode, not a claim that every test uses that engine.
The default complete backend run passed **253 tests**, with **14 skips** requiring
an explicit PostgreSQL URL. It also passed all **36 tests parametrized
`postgresql`** using disposable clusters. The 14 skipped checks comprise seven
older migration checks, two PostgreSQL persistence/API checks, one project schema
check and four workspace concurrency checks. The dedicated disposable PostgreSQL
run enables these checks without selecting an existing database.

The final complete disposable PostgreSQL run passed **267 tests, zero skips**
in 283.75 seconds. Its authoritative report is
`evidence/phase4d-suite-postgres-verified.xml`. It includes the project/task
SQLite/PostgreSQL parity cases and explicitly SQLite-specific migration tests;
the shared backend fixtures use PostgreSQL in this mode. All 14 checks skipped
in the default run passed here. The affected SQLite regression was also rerun
after correcting the dialect-specific exception expectations (1 passed, with
the companion PostgreSQL-only test skipped in that default-mode rerun).

No Phase 4D implementation blockers remain. Schema 009 execution against any
existing installation remains a separately authorized operational step and was
not performed. Hash verification found **zero changes across all ten protected
files** (migrations 001–008 and frozen schema contracts v6/v7). Git remains on
`master` with no commits and no staged changes.

Legacy Jest: **58 passed**. React Vitest: **33 passed**, using
`--configLoader runner` after the default esbuild configuration loader hit a
sandbox directory restriction. TypeScript checking, API contract generation/check,
root/web ESLint, web Prettier, Ruff lint and Ruff format checks passed. Browser/E2E,
production deployment and compatibility with the normal legacy database were not
verified. Starlette's existing TestClient deprecation warning and a pytest plugin
assertion-rewrite warning do not affect the passing behavioral results.

## Files changed during continuation

- `backend/tasks.py`: transactional association service and explicit move/detach route.
- `backend/schemas.py`: required, nullable association-change request.
- `backend/models.py`: new activity kind only.
- `backend/migrations.py`, `backend/migration_safety.py`: explicit version-009 support
  and unchanged historical contract selection.
- New `backend/schema_v8.py`: frozen pre-continuation models, validated against the
  previously existing version-008 digest.
- New `backend/task_association.py` and
  `database/migrations/009_task_project_activity.sql`: history-preserving extension.
- `database/schema.sql`: offline reference regenerated from current models.
- `tests/test_project_tasks.py`: resumed surviving tests and added movement,
  permission, eligibility, retention and rollback coverage.
- New `tests/test_task_association_migration.py`: populated upgrade, fresh schema,
  preserved history and retained-history deletion guard checks on both engines.
- `tests/test_migration_safety.py`, `tests/test_project_metadata_migration.py`:
  unsupported future-version assertions now use 010 because 009 is implemented.
- `tests/test_postgres.py`: assert the seven named task constraints, replacing an
  outdated four-constraint count predating Phase 4B.2.
- `tests/test_projects_schema.py`: recognize PostgreSQL trigger SQLSTATE P0001
  alongside integrity errors; unrelated programming errors remain failures.
- New `scripts/verify_backend.py`, `tests/disposable_database_plugin.py`: run full
  checks without configured user database URLs or existing PostgreSQL instances.
- `web/src/types/api.generated.ts`: generated backend contract, including the
  explicit association endpoint; no project frontend implementation was added.
- `README.md`, `docs/api.md`, `docs/database.md`, and this record: current backend
  status, migration prerequisite, API policy and verification instructions.
- `evidence/phase4d-*`: baseline, focused/full-suite results and protected-file hashes.

The first full PostgreSQL run exposed three older test-expectation failures:
the stale constraint count and two trigger-exception classifications. Those were
test fixes, not changes to completed Phase 4B/4C behavior. The four affected
PostgreSQL regression tests subsequently passed. Earlier failing reports remain
available for provenance; use the final verified report for completion results.
