# Database architecture and migration safety

PostgreSQL is CYKEEN's persistent runtime database. Current ORM models and migration support extend through **011**. SQLite is supported only for explicitly isolated test processes; parity must be verified separately on PostgreSQL. Application startup never initializes, migrates or seeds storage.

## Current schema

| Domain | Tables |
|---|---|
| Accounts/session | `users`, `sessions` |
| Workspace lifecycle | `workspaces`, `workspace_memberships`, `membership_events`, `workspace_invitations` |
| Projects | `projects`, `project_memberships`, `project_events` |
| Tasks/discussion | `categories`, `tasks`, `task_comments`, `task_activity` |
| Collaboration | `comment_mentions`, `notifications` |
| Optional AI | `ai_conversations`, `ai_messages`, `ai_proposals`, `ai_usage_records` |
| Runner metadata | `schema_migrations` (not an ORM domain table) |

Membership is the outer tenant boundary. Workspace ownership references an active owner membership using a deferred composite foreign key. Project/task references and domain policies constrain tenant association. Nullable legacy fields exist for compatibility and are not themselves complete tenant enforcement. SQLAlchemy binds values; mutations commit atomically and uncommitted sessions roll back on cleanup.

Projects cannot be deleted through normal lifecycle operations. Project events are append-only. Tasks ever linked to a project retain their identity, comments and activity permanently, including after detachment. Database guards supplement application authorization and retention checks. See [architecture](architecture.md), [workspace lifecycle](workspace-api.md) and [project foundation](phase-4b2-foundation.md).

## Migration checkpoints

| Version | Introduced capability |
|---|---|
| 001 | Initial accounts/tasks/session storage |
| 002 | Planning/discussion fields and historical demo identity keys |
| 003 | Workspace boundary and historical backfill |
| 004 | Workspace invitations |
| 005 | Workspace discovery indexing |
| 006 | Projects and memberships |
| 007 | Project foundation, ownership/events and lifetime retention guards |
| 008 | Structured append-only project metadata events |
| 009 | Retained task movement checkpoint |
| 010 | Notifications and comment mentions |
| 011 | Private AI history, proposals and usage records |

Migrations 001-011 and frozen schema contracts are immutable. The runner requires an explicit target, validates history/schema and rejects unsupported sources. PostgreSQL advisory transaction locking serializes migration work. Fresh empty databases are installed at a reviewed checkpoint and record every version through that target; this is not a claim that historical backfills execute on a fresh install.

For a separately authorized **new empty database**, follow [setup](setup.md): identify exact host/port/database/role, inspect `init-db --target-version 11 --plan`, review migrations and incompatibilities, then initialize only the confirmed target. The JSON migration plan does not include target identity; verify that separately. Never infer permission from a generic command or database name alone.

Existing installations require backup/rehearsal and explicit owner/inclusion/role/identity mapping review. Pre-workspace legacy adoption fails closed. Populated version-006 sources need a reviewed project foundation backfill plan. Do not invent user mappings. The original legacy cluster/data remain protected; fresh install support does not authorize their migration. See [historical migration design](phase-4b-migration-design.md).

## Dedicated local environment

The current workstation's dedicated development database is `cykeen_dev`, owned by `cykeen_app`, at `127.0.0.1:55433`, cluster `.tools/cykeen-dev-pgdata`, PostgreSQL 17.11. The separate administrator and SCRAM authentication were established during provisioning. The application role is not a superuser and cannot create roles/databases; cluster authentication rejects its unrelated database connections. These are provisioning facts, not fresh inspection during documentation edits.

Never start `.tools/pgdata`, use port 55432 or access `apexium`/`apexium_test`. Port 5432 is not the workstation's authorized development instance. The ignored `.env` and its legacy test URL must not be changed by presentation work. See [local PostgreSQL](local-postgres.md).

## Offline reference export

```powershell
.\.venv\Scripts\python.exe -B -m scripts.export_schema --check
```

This compares `database/schema.sql` with offline PostgreSQL DDL compilation. Without `--check`, the exporter regenerates the reference file only. Neither mode loads settings, creates an engine or connects to a server. It includes current ORM tables, constraints, foreign keys/indexes and preserved guard definitions; it excludes runner history, data/backfills, roles/grants and runtime sequence values. It is **not** a migration/install script or authorization to execute DDL.

Python-only ORM defaults need not match historical SQL server defaults. Frozen schema contracts preserve historical checkpoints rather than allowing present-day model changes to rewrite them. [Historical SQL exercises and observations](archive/database-historical.md) remain available for context, not current operational instructions.
