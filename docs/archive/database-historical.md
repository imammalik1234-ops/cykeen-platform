# Historical database guide

> Superseded; commands below are not current instructions and do not authorize legacy database operations. See [current documentation](../README.md).

# Relational database

PostgreSQL is normal persistent storage. `backend/models.py` describes the current version-009 ORM schema. The runner requires an explicit target for initialization and migration and offers database-enforced read-only planning. Historical checkpoints use frozen version-006, version-007 and version-008 schema contracts rather than current models. Version 007 adds the independent project database foundation; version 008 adds structured, append-only project metadata events. Project APIs are present, but the project frontend is integrated; see [Phase 4E](../phase-4e-frontend.md). See [foundation implementation and backfill inputs](../phase-4b2-foundation.md).

The Phase 4B.1 audit on 12 November 2026 established normal Windows `apexium` on `127.0.0.1:55432`, PostgreSQL 17.11, recorded versions 1/2 and no workspace/project tables. Counts were 5 users, 12 tasks, 6 categories, 1 session, 12 comments and 33 activity rows. These are historical observations, not a fresh inspection. Do not run init, migrate or seed there: legacy owner, user 1's inclusion, role mapping and demo identity conversion need approval. Explicit checkpoint 005 is implemented and tested on disposable databases; this does not approve migrating the normal database. Backup/rehearsal and normal execution require separate authorization; see the [migration design](../phase-4b-migration-design.md).

Historical 003 contains all-user inclusion and exact demo-identity transformations, but the runner blocks pre-workspace upgrades because their exact mappings remain unapproved. It does not use those historical choices as approval. PostgreSQL uses advisory transaction lock `7318249`; PostgreSQL and SQLite apply each explicitly requested range atomically. Planning never bootstraps the tracker. Missing/malformed history, unknown schemas and unsupported legacy shapes fail closed before migration writes. Populated version-006 sources require explicit owner/archive/retention input before 007.

Workspace ownership uses `workspaces.owner_user_id` with a deferred composite owner-membership FK; membership roles are `admin|member`. Current task/category/comment/activity APIs validate active workspace membership and tenant references; task mutations set workspace IDs. Nullable legacy columns remain, so null semantics are not full tenant enforcement. Departure transfers owned tasks, clears assignments, cleans non-owner project memberships, and retains history. Project owners must transfer ownership before leaving, but project ownership transfer is not yet exposed by the API. Workspace/account deletion is not exposed by an API.

## Offline reference export boundary

`python -B -m scripts.export_schema` regenerates `database/schema.sql`; `python -B -m scripts.export_schema --check` compares without writing. Both compile PostgreSQL DDL offline without settings, credentials, an engine or a database connection. Every current ORM table/column, PK, UNIQUE/CHECK constraint, FK (including deferral/delete actions), explicit index and partial-index predicate is represented. All FKs follow table creation, including the workspace-owner cycle. SERIAL implies sequences, not their runtime values.

The PostgreSQL function/trigger blocks are copied verbatim from immutable SQL 003, 006, 007 and 008, including append-only events, structured metadata validation, owner/creator validation, permanent task/history retention and TRUNCATE protection. No installed trigger from SQL 001–008 is omitted. Excluded: `schema_migrations` (runner metadata), tracker stamping/locking, backfill input/data and identity conversion, seeding, roles/grants, runtime data/sequence values, and SQLite DDL/triggers. This reference is not a live dump, migration runner or substitute for migration history, and conveys no database initialization approval. The exporter never executes DDL.

Table defaults come from ORM metadata. Python timestamp defaults/onupdate are not server defaults; historical SQL migrations may install timestamp defaults or names differing from ORM-created schemas. Fresh/upgrade foundation parity is verified on disposable test databases; historical timestamp-default variants remain explicitly recognized. The reference does not prove any deployed schema matches it.

Current tables: `users`, `workspaces`, `workspace_memberships`, `membership_events`, `workspace_invitations`, `projects`, `project_memberships`, `project_events`, `categories`, `tasks`, `sessions`, `task_comments`, `task_activity`. The diagram summarizes relationships and selected columns:

```mermaid
erDiagram
    WORKSPACES ||--o{ WORKSPACE_MEMBERSHIPS : contains
    USERS ||--o{ WORKSPACE_MEMBERSHIPS : joins
    WORKSPACES ||--o{ WORKSPACE_INVITATIONS : invites
    WORKSPACES ||--o{ MEMBERSHIP_EVENTS : records
    WORKSPACES ||--o{ PROJECTS : contains
    PROJECTS ||--o{ PROJECT_MEMBERSHIPS : contains
    PROJECTS ||--o{ PROJECT_EVENTS : records
    WORKSPACE_MEMBERSHIPS ||--o{ PROJECT_MEMBERSHIPS : permits
    WORKSPACES ||--o{ TASKS : scopes
    PROJECTS o|--o{ TASKS : groups
    USERS ||--o{ TASKS : owns
    CATEGORIES o|--o{ TASKS : classifies
    USERS ||--o{ SESSIONS : authenticates
    USERS o|--o{ TASKS : assigned
    TASKS ||--o{ TASK_COMMENTS : contains
    TASKS ||--o{ TASK_ACTIVITY : records
    USERS ||--o{ TASK_COMMENTS : authors
    USERS ||--o{ TASK_ACTIVITY : acts
    USERS {
        integer id PK
        varchar email UK
        varchar password_hash
        varchar role
        timestamptz created_at
    }
    TASKS {
        integer id PK
        integer owner_id FK
        integer project_id FK "nullable"
        boolean ever_project_linked "permanent retention"
        integer category_id FK "nullable"
        varchar title
        text description
        varchar status
        varchar priority
        date due_date "nullable"
        integer assignee_id FK "nullable"
        varchar demo_key UK "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    CATEGORIES {
        integer id PK
        varchar name "unique within workspace; legacy-null uniqueness"
    }
    SESSIONS {
        varchar token_hash PK
        integer user_id FK
        varchar csrf_token
        timestamptz expires_at
    }
    TASK_COMMENTS {
        integer id PK
        integer task_id FK
        integer author_id FK
        text body
        timestamptz created_at
    }
    TASK_ACTIVITY {
        integer id PK
        integer task_id FK
        integer actor_id FK
        varchar kind
        varchar detail
        timestamptz created_at
    }
```

Sessions/users have CASCADE deletion. Categories referenced by tasks cannot be deleted (RESTRICT). There is no public user deletion API. Indexes cover `(owner_id, created_at)`, `category_id`, session user and expiry. Unique constraints also provide indexes. Task listing orders newest first, with an ID tie breaker, using bounded limit/offset pagination.

002 adds planning fields/review status and demo keys; 003 workspaces/backfill; 004 invitations; 005 discovery indexing; 006 projects, memberships and nullable `tasks.project_id` with a composite workspace/project FK. Version 007 enforces explicit ownership, lifecycle consistency, append-only project events and permanent task/history retention. Version 008 adds a JSONB/SQLite-JSON metadata payload and validates that metadata events contain an object; it preserves prior events and append-only guards. Existing task deletion rejects retained tasks before child cleanup. Project authorization and APIs are implemented in the backend; the project frontend is integrated in Phase 4E. The [Phase 4A baseline](../phase-4a-design-baseline.md) governs creator ownership, effective roles, access transitions, retention and workload permissions. Database schema alone does not enable project features.

SQLAlchemy binds values in expressions; no user input becomes SQL syntax. Each mutation commits atomically; session teardown rolls back uncommitted work after failures. Integrity violations return generic 409; database connectivity errors return generic 503. A transaction/rollback regression test checks that a rejected write cannot remove a previous committed task. SQLite tests turn foreign keys on explicitly, but are not evidence for PostgreSQL correctness.

The remaining database creation/SQL examples are instructions for separately authorized isolated environments, not approval to operate normal `apexium`. Generic port 5432 examples do not identify the audited Windows instance on 55432. Existing 2 November 2026 test results below are dated historical claims, not newly verified results; referenced `evidence/` files are excluded from the proposed initial baseline.

Create application/test databases with separate names only under that authorization:

```powershell
createuser -U postgres --pwprompt apexium
createdb -U postgres --owner=apexium apexium
createdb -U postgres --owner=apexium apexium_test
```

Set `DATABASE_URL` in ignored `.env`. To test, set `TEST_DATABASE_URL` in the shell, or use `python -m scripts.with_test_database` to load it privately from `.env` (plain pytest does not read that variable from `.env`). The test database must end in `_test`; each test creates a random isolated schema, then drops only that generated schema. The test role needs CREATE on the test database. Never point tests at an existing production database.

`database/queries.sql` demonstrates INSERT, SELECT, UPDATE, DELETE, JOIN, GROUP BY and ORDER BY inside a rolled-back transaction. Run in a learning database with an existing registered user:

```powershell
psql -U apexium -h 127.0.0.1 -d apexium_test -v owner_id=1 -f database/queries.sql
```

For that manual command, initialize the learning database and create a learning user first; the queries expect the same schema and existing owner ID. The `psql` file uses trusted numeric exercise variables; application paths use parameter binding.

Local verification on 2 November 2026 used PostgreSQL **17.11**, running on `127.0.0.1:55432`, with generated credentials in ignored `.env`. `backend.manage init-db` succeeded. Live primary/foreign/unique/check constraints, required columns and indexes are recorded in `evidence/acceptance-database-schema.json`. Both original PostgreSQL tests passed, including persistence across fresh connections, API CRUD, invalid owner/category rejection, unique email/category checks, NOT NULL, role/status checks, category RESTRICT and user/task CASCADE relationships. JOIN, GROUP BY and ORDER BY assertions executed against PostgreSQL.

The actual tracked `database/queries.sql` was also executed through psql in a disposable test schema, with successful INSERT/SELECT/UPDATE/JOIN/GROUP BY/ORDER BY/DELETE output and verified rollback: `evidence/acceptance-sql.json`. Reproduce it with `python -m scripts.sql_acceptance` using the portable binaries. The normal application and all 95 Python tests were verified with PostgreSQL; tests use temporary schemas, and no test data was inserted into the normal application's tables. See [local setup](../local-postgres.md) for start/stop commands.
