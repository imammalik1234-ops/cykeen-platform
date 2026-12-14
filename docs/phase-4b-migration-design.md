# CYKEEN Phase 4B.2 — Database foundation and migration design

> Milestone record: verification counts and checkpoint-specific commands below belong to this phase. Current setup uses schema 011; consult [setup](setup.md), [database safety](database.md) and the [verification register](verification.md). No historical command authorizes legacy database operations.

Design date: 12 November 2026 (Asia/Singapore).

Status: proposed implementation design, not implemented and not permission to
execute migrations. Governing decisions: [Phase 4A baseline](phase-4a-design-baseline.md).
The Phase 4B.1 read-only audit supplied in the conversation is the database
evidence used here. This task did not reconnect to PostgreSQL or SQLite, run
tests, create backups, or change application or migration source.

## 1. Executive summary

Approved final clarifications: single-reference effective ownership, Phase 4
lifetime retention of tasks ever linked to projects, and fail-closed legacy
comments/activity compatibility. These are approved policies, not completed
implementation. Detailed mechanisms below remain implementation design.

Also approved: all active workspace members may create projects and become their
initial owners transactionally; access-mode changes preserve memberships and
manager roles while changing ordinary access; individual workload is restricted
to project/workspace management, with ordinary participants limited to aggregates
and their own workload. These policies are not outstanding decisions.

Introduce a validated, explicit migration target and establish version 005 as a
hard Phase 3 checkpoint. Preserve migrations 001–006, including 006 regardless of
its unknown deployment history. Complete project invariants in a new forward
migration, provisionally 007, after checking that number is unused elsewhere.

Do not run the current migration command against the normal database: it has no
target option and continues through 006. Do not equate the only currently
eligible owner with an approved owner. Migration 003 also adds every user to one
workspace; user 1's membership is a distinct unresolved approval question.

Rehearse 002→005, then 005→006, then 006→007 in separate reviewed steps on an
isolated restored copy. Compare exact pre-existing values with a small approved
transformation allowlist. Require fresh/upgrade schema equivalence at every
supported checkpoint, and prove rollback/retry separately for PostgreSQL and
SQLite. The normal `apexium` database remains untouched by this design task.

## 2. Evidence and current/target structure

### Fixed legacy baseline from Phase 4B.1

| Item | Audited baseline; not rechecked in this task |
| --- | --- |
| Server | Windows PostgreSQL 17.11, `127.0.0.1:55432`, database/role `apexium` |
| Tracker | Versions 1 and 2, both timestamped `2026-11-02 20:24:43.175016+08:00` |
| Counts | Users 5; tasks 12; categories 6; sessions 1; comments 12; activity 33 |
| Existing tables | `public.users`, `tasks`, `categories`, `sessions`, `task_comments`, `task_activity`, `schema_migrations` |
| Absent | Workspace/membership/invitation/project tables; task workspace/project columns |
| Ownership | User 2 owns all 12 tasks; users 3–5 each have 4 assignments |
| Roles | User 2 is global admin; users 1, 3, 4, 5 are global users |
| Identities | User 1 has a masked Gmail address and is not one of the four matched demo accounts; users 2–5 match the expected legacy demo pairs |
| Integrity | Audited owner, assignee, category, comment, activity and session orphan counts were zero |
| Demo preflight | Four exact demo pairs; zero target demo-email collisions; 12 task keys match the legacy prefix |
| Version 006 | Absent here; application history elsewhere unknown |
| Git | Audit found no tracked files, 267 untracked files, and no staged changes |

The audit is a point-in-time baseline, not a promise that a future rehearsal copy
will match. Future authorized preflight must detect drift rather than assume it
away. Account active/verified fields were absent; do not infer verification from
an email address or global role.

### Structural checkpoints

| Checkpoint | Structure and meaning |
| --- | --- |
| 002, current legacy | Users own/receive tasks; categories classify tasks; comments/activity reference tasks and users; sessions reference users. No tenant columns. |
| 005, Phase 3 target | Add workspaces, workspace memberships, membership events, invitations; scope tasks/categories/comments/activity with workspace IDs and composite references. No project tables or task project column. |
| 006, existing foundation | Add projects, project memberships, nullable task project association, tenant references and project deletion guard. No explicit current project owner invariant. |
| 007, proposed foundation | Add current owner and owner-membership enforcement, archive metadata, append-only project events, task tenant check and durable lifetime task retention. Preserve historical workspace tasks' project associations as null. |

```mermaid
erDiagram
    USERS ||--o{ WORKSPACE_MEMBERSHIPS : participates
    WORKSPACES ||--o{ WORKSPACE_MEMBERSHIPS : contains
    WORKSPACES ||--o{ PROJECTS : contains
    PROJECTS ||--o{ PROJECT_MEMBERSHIPS : contains
    WORKSPACE_MEMBERSHIPS ||--o{ PROJECT_MEMBERSHIPS : permits
    WORKSPACES ||--o{ TASKS : scopes
    PROJECTS o|--o{ TASKS : groups
    TASKS ||--o{ TASK_COMMENTS : retains
    TASKS ||--o{ TASK_ACTIVITY : retains
    PROJECTS ||--o{ PROJECT_EVENTS : records
```

This is the proposed target diagram. Project ownership additionally references
exactly one membership in the same workspace/project. Creator and event actor
references point to users independently of their continuing membership.

## 3. Migration checkpoint architecture

### Proposed interface and fail-closed behavior

Add `target_version` to the migration service and `--target-version` to the CLI.
Require an explicit numeric target for `migrate` and `init-db`; do not silently
default to latest. Update internal callers and isolated fixtures explicitly.
Reject unsupported targets before mutation. No downgrade is supported.

Illustrative FUTURE syntax, not supported by the current CLI and not to be run
now (substitute only an explicitly approved owner ID):

```text
python -m backend.manage migrate --target-version 5 --legacy-workspace-owner-id <APPROVED_ID>
```

The operator must independently confirm the intended connection identity and
approved execution environment. A rehearsal uses an explicitly isolated target;
this example does not authorize the configured normal database.

For a recognized current version 2, the plan must be exactly `[3, 4, 5]`. It must
not import latest ORM metadata to materialize project objects. At successful
completion, assert tracker `[1,2,3,4,5]`, the version-005 schema signature, and the
absence of project tables and `tasks.project_id`. Requesting 5 from version 6
must fail as a downgrade request; it must not report a successful checkpoint.
Requesting 5 from an already verified 5 is a no-op preserving tracker timestamps.

A read-only plan mode should report current/target versions, ordered operations,
preconditions and blockers without bootstrapping the tracker. Revalidate the plan
under the migration lock when execution is later authorized. Correct CLI success
output must show actual verified version and applied versions, not the current
hard-coded version 4 string.

### History and schema validation

Use an ordered registry of immutable version artifacts, prerequisites, engine
implementations, preconditions, postconditions and expected schema signatures.

Before any DDL/DML:

1. Validate database/schema identity and reject unknown nonempty schemas.
2. Validate tracker structure: integer unique version, valid timestamp column.
3. Require recorded versions to form a supported contiguous prefix, e.g. `[1,2]`;
   reject `[1,3]`, missing 1, out-of-range or unknown future versions.
4. Compare the actual schema to the expected current signature, including columns,
   nullability, defaults, constraints, FK actions/deferrability, indexes and guards.
5. Reject tracker-ahead/schema-behind and schema-ahead/tracker-behind states.
   Do not fix them by stamping versions, dropping objects, or replaying DDL.
6. Reject unrecognized custom objects affected by a rebuild; require explicit
   review instead of silently discarding them.

For the initially supported legacy source, explicitly validate both
`task_comments` and `task_activity` against the Phase 4B.1 schema: column types,
nullability, keys, relevant checks/indexes and task/user references, as well as
actual row identities and contents for preservation. Perform this read-only
preflight before ANY migration writes, including tracker bootstrap or stamping,
and recheck under the migration lock before applying 003. Missing or unsupported
structure fails closed; do not silently create empty replacements. The historical
12/33 counts are evidence, not fixed future acceptance constants. Additional
legacy shapes, including bare 001/002 SQL installations without those tables,
require a separately designed and reviewed compatibility path. This rule applies
equally to supported PostgreSQL and SQLite sources; it does not prohibit creating
tables in a genuinely empty, explicitly requested fresh install.

Use engine-specific semantic signatures: normalize generated names and SQL
formatting, but retain meaningful predicates, referential actions and timing.
Extra objects may be allowlisted only after review. Preserve existing version and
`applied_at` values exactly; append only newly successful versions.

The current runner adopts version 1 when `tasks` exists and recognizes a narrow
untracked SQLite shape. Replace implicit adoption with a separately approved,
read-only recognition process and explicit baseline adoption if ever needed.
The audited PostgreSQL database already has a tracker and needs no adoption.

Record hashes of reviewed artifacts in a migration manifest for future change
detection. A hash computed today proves current bytes, not which bytes originally
ran elsewhere. Do not retroactively claim historical checksum verification.

### PostgreSQL execution boundary

Retain advisory transaction lock `7318249` and one transaction for each explicitly
requested upgrade range (e.g. 002→005). Acquire the lock before authoritative
history/schema validation. Recheck data preconditions inside that transaction;
apply only versions greater than current and no greater than target. Check each
postcondition before inserting its tracker row, then check the final signature
before commit. No concurrent-index operations belong in this atomic path.

All migration operators must honor the lock. It does not stop application writes,
so a future migration window also needs a controlled application-write pause.
Use bounded lock/statement timeouts and fail without switching targets. Do not
add independent intermediate commits inside the requested range.

### SQLite execution boundary

Use frozen, version-specific DDL/migration definitions, not current `Base.metadata`,
for historical targets and rebuilds. A v2→v3 rebuild must create only v3 objects;
v4 and v5 additions then stop at the requested checkpoint. Fresh initialization
must also honor 005 without creating projects or stamping 006.

Use an exclusively owned migration connection and `BEGIN IMMEDIATE`. Any required
foreign-key disabling must happen before the transaction; execute FK checks
before commit and restore enforcement on every exit path. Rebuild referenced
tables in a tested order, preserving existing columns, IDs, indexes, supported
triggers and tracker rows/timestamps. Avoid SQLite rename behavior accidentally
retargeting child FKs to temporary replacement tables.

Recommend one SQLite transaction per requested range, with helpers sharing that
connection and no nested commits. This is a proposed improvement: current
incremental SQLite helpers commit separately. If implementation instead chooses
per-version commits, its resumable partial-progress contract must be separately
approved and reported; it must never claim whole-range rollback.

## 4. Migration-by-migration sequence

### 001–002: recognize and preserve

Do not replay recorded migrations. Validate the audited legacy shape and tracker.
001 is baseline reference DDL. 002 adds priority, due date, assignment, demo keys,
review status and supporting constraints/indexes. The actual baseline already
contains comments/activity, although 001/002 SQL alone does not create them. That
verified shape is the initially supported source. Reject missing/malformed tables
before mutation; do not use 003's CREATE IF NOT EXISTS to conceal an unsupported
source.

### 003: workspace conversion, subject to explicit approval

Preserve the existing source while compatibility/history is established. Its
current behavior is:

- Create workspace `CYKEEN Demo Workspace`, slug `cykeen-demo-workspace`, with
  approved user as owner and creator. SQL assumes the resulting workspace ID is 1.
- Add ALL existing users to that workspace. The owner gets membership role
  `member`; other global admins get `admin`; other users get `member`. Global
  user roles themselves remain unchanged. Owner authority is derived separately.
- Add and populate workspace ID 1 on tasks, categories, comments and activity.
- Add workspace owner membership enforcement, tenant uniqueness/FKs, legacy-null
  category uniqueness, and append-only membership-event guards.
- Transform the exact demo identities below. Do not rewrite non-demo identities.

| Legacy email literal | Replacement email literal | Key conversion |
| --- | --- | --- |
| `demo.admin@apexium.example` | `demo.admin@cykeen.example` | `apexium-demo-v1/user/0` → `cykeen-demo-v1/user/0` |
| `demo.alex@apexium.example` | `demo.alex@cykeen.example` | `apexium-demo-v1/user/1` → `cykeen-demo-v1/user/1` |
| `demo.maya@apexium.example` | `demo.maya@cykeen.example` | `apexium-demo-v1/user/2` → `cykeen-demo-v1/user/2` |
| `demo.sam@apexium.example` | `demo.sam@cykeen.example` | `apexium-demo-v1/user/3` → `cykeen-demo-v1/user/3` |

For tasks matching `apexium-demo-v1/task/%`, replace the prefix
`apexium-demo-v1/` with `cykeen-demo-v1/`. PostgreSQL source uses `%%` in its
driver-facing LIKE literal; intended matching is the legacy task prefix.
The source rejects unexpected demo email/key/role pairs and target-email
collisions; unique-key collisions can also abort the transaction.

With the supplied baseline, this affects five memberships, 12 task workspace
values, six category workspace values, 12 comment workspace values, 33 activity
workspace values, four demo users and 12 task keys. Existing user IDs, task
owners/assignees, author/actor references and the session row remain intact.
No content is anonymized or deleted by the intended conversion.

User 2 is the only eligible owner under the CURRENT global-admin prerequisite;
no owner is selected here. User 1's zero tasks do not establish consent or a reason
to join a demo workspace. If all-user inclusion or role mapping is rejected, STOP:
003 cannot be run as-is. Do not transiently grant access and remove it later as a
substitute for approval. Design an explicitly reviewed compatibility strategy
without silently changing or skipping recorded historical versions.

### 004–005: finish Phase 3

004 creates invitation storage, role/status/email checks, unique token hash and
partial pending-workspace/email uniqueness. It depends on workspace/users schema,
not a particular invitation or member record; it sends no invitations. 005 adds
the workspace membership user-ID discovery index. Both preserve existing rows.

Stop and verify at 005. No project schema, project associations or synthetic
project records are permitted at this checkpoint.

### 006: retain existing project foundation

Keep 006 immutable. It creates projects and memberships, their tenant references,
indexes, optional task project column and a project deletion trigger. It inserts
no projects/memberships and performs no task-project mapping. It structurally
requires 003's workspace/membership/task columns; the ordered registry also
requires the full contiguous history through 005.

If 006 exists elsewhere, verify its semantic schema before applying a successor.
Do not rewrite its SQL or replace its tracker timestamp. A divergent version-006
schema is an explicit investigation blocker, not permission to auto-repair.

## 5. Data-preservation matrix and exact verification

| Data | Must remain equal by stable primary key | Allowed change |
| --- | --- | --- |
| Users, 5 | IDs, global roles, creation times, credential values, all non-demo email/key values | Only four approved exact email/key pairs |
| Tasks, 12 | IDs, owner/assignee/category IDs, titles, descriptions, statuses, priorities, due dates, creation/update timestamps | Add approved workspace ID; approved demo-key prefix conversion; project ID null after 006; proposed retention marker false for this verified never-linked cohort |
| Categories, 6 | IDs and names | Add approved workspace ID; uniqueness becomes tenant-aware |
| Sessions, 1 | Complete existing row, including user/expiry and private values | None; expiry may naturally affect later usability |
| Comments, 12 | IDs, task/author IDs, bodies, timestamps | Add parent-consistent workspace ID |
| Activity, 33 | IDs, task/actor IDs, kinds, detail and timestamps | Add parent-consistent workspace ID |
| Existing tracker | Versions 1/2 and exact timestamps | Append successful versions, never rewrite old rows |
| New workspace/memberships | Match the explicitly approved plan, exact user set and role mapping | New records only; no inferred user-1 inclusion |
| Projects/memberships/events | Empty after 006 for this baseline | No synthetic legacy project or history |

Future rehearsal must compare complete ordered key sets and every pre-existing
field, applying only this explicit transformation allowlist. Keep comparisons
inside a secured verifier; output mismatch counts and field names, not passwords,
session material, emails, task content or comment bodies. Do not place raw
snapshots or authentication digests in Git or general evidence logs.

Also require: zero orphans, exact owner and assignee distributions, unchanged
status/priority/date distributions, category/comment/activity tenant agreement,
correct owner membership at commit, FK validation, expected uniqueness, and no
null workspace backfill gaps in this migrated cohort. Check sequences/identity
allocation against maxima and test new inserts only in disposable rehearsal
transactions. Counts alone cannot detect rewritten text, swapped ownership or
lost/replaced rows.

For any source already at 006, preserve and reconstruct retention from verified
current associations and available trustworthy association history. Current
project-linked tasks must become retained; detached tasks with evidence of past
association must also become retained. Never equate a null current project ID with
proof of no past association. Missing history is a migration blocker requiring a
reviewed conservative retention disposition, not permission to initialize false.
Once established, retention must survive all updates, transfers and rebuilds.

## 6. Proposed forward project foundation (007)

### Ownership and membership

Add `projects.owner_user_id`, ultimately non-null, with a restrictive user
reference and a composite FK:

```text
(workspace_id, id, owner_user_id)
    → project_memberships(workspace_id, project_id, user_id)
    DEFERRABLE INITIALLY DEFERRED, ON DELETE NO ACTION
```

The membership primary key is the referenced unique key. Existing membership
workspace/user FK makes that owner an active workspace member: active means an
existing membership row in the current model. No soft-active flag is assumed.
Use deferred NO ACTION for the owner reference, not immediate RESTRICT, so a
correctly ordered transfer can complete within a transaction. Retain restrictive
project-membership-to-project and membership-to-workspace references.

Approved representation: `projects.owner_user_id` is the sole authoritative
ownership reference. Exactly one non-null owner pointer per project establishes
one logical owner.
Owner membership is the row named by that pointer. Retain stored membership
roles `manager|member`; derive effective `owner` when the user matches the pointer.
This implements owner/manager/member without competing owner markers or changing
006's role enum. The owner's underlying role can be `member`; after transfer the
former owner retains their stored role unless an explicit authorized change is
made. The backend/API must expose effective role as exactly `owner|manager|member`;
these are authorization roles, not three stored membership-role values. No second
stored owner-role marker is allowed. Expose effective owner for the pointer's
matching membership and otherwise use that membership's stored role. Workspace
administrative oversight remains independent of project membership roles.

Creation permission belongs to every active workspace member. Set both initial
`owner_user_id` and `created_by_id` to the authenticated creator, insert the matching
project-membership record, and record creation in the same transaction. The
creator is the effective owner regardless of their stored manager/member role.
Validate active workspace membership under the write lock; failure at any step
rolls back the entire creation. This rule does not backfill historical owners.
Transfer: validate/establish eligible destination
membership, update owner pointer, record transfer, and only then remove old
membership if requested. Failure at commit must roll back the whole transaction.

Retain `created_by_id` unchanged, referencing users rather than active memberships
so creator attribution survives departure. Creator membership is checked at
creation by the backend; it is not a perpetual historical FK invariant. Reject
changes to creator attribution through backend validation and database mutation
guards; ownership transfer must never rewrite it.

### Existing version-006 data

For the supplied legacy path there are no project rows after 006, so no owner or
archive backfill is needed. Elsewhere, require an approved per-project owner map
and valid workspace/project memberships. Never infer owner from creator, manager
role, lowest ID or task ownership. Add nullable fields, perform approved backfill,
validate, then enforce non-null/constraints in the same migration transaction.
Abort before changes if mappings are absent, incomplete or unauthorized.

### Lifecycle

Add nullable UTC `archived_at`. Enforce:

```text
(status = active AND archived_at IS NULL)
OR (status = archived AND archived_at IS NOT NULL)
```

Retain `active|archived`; no completed status. Restoration clears `archived_at`;
the immutable event stream preserves prior archive times. Existing archived rows
elsewhere need approved archive metadata. Do not present migration time or
`updated_at` as a verified historical archive time. If a surrogate is approved,
mark its provenance explicitly in a migration-backfill event.

Do not use a blanket archived-row-update trigger: authorized ownership transfer
and membership cleanup must work while archived. Ordinary task/content/comment
writes remain blocked by future transactional backend authorization, including
for both clients. Database constraints do not identify the HTTP actor.

### Project events

Approved access-mode semantics: workspace-visible → restricted preserves all
existing memberships and manager roles, limits ordinary access to explicit
members, and retains active workspace owner/admin oversight. Do not silently add
every former viewer as a member. Restricted → workspace-visible grants ordinary
access to all active workspace members while preserving memberships and manager
roles. Change mode and append the event transactionally under the shared lock;
recheck authority and participant eligibility. Resolve assignment/access conflicts
explicitly before commit without auto-enrollment or historical owner rewrites.
Existing task ownership/assignment cannot bypass the resulting project policy.

Propose `project_events`: integer ID; non-null workspace/project IDs; actor user
ID; event kind; nullable subject user ID; bounded old/new values; UTC creation
timestamp. Allowed kinds cover creation, ownership transfer, access-mode change,
member add/remove/role change, archive/restore and explicit migration backfill.
Constrain payload shape per kind; store role/access/status/ID values, not emails,
credentials or task/comment content. Actor/subject user references are RESTRICT
and do not require continuing membership. Composite project FK enforces tenant
agreement and is restrictive. A historical migration actor must be explicitly
identified; do not fabricate a human action or synthetic system user silently.

Add UPDATE/DELETE rejection guards on both engines. For PostgreSQL include
TRUNCATE rejection for the new append-only table; review equivalent hardening of
existing membership events in a forward migration. SQLite has no TRUNCATE
statement. DDL-capable administrators can bypass guards; this is application
history protection, not a tamper-proof independent audit service. No retroactive
events should imply knowledge of unrecorded past transitions.

### Tenant protection and lifetime task retention

Keep `(workspace_id, project_id) → projects(workspace_id, id)` and add the task
check `project_id IS NULL OR workspace_id IS NOT NULL`. Composite FK null semantics
alone permit an invalid non-null project with null workspace. Preflight and reject
such rows rather than assigning a workspace automatically. A future blanket
NOT NULL tenant migration needs a separate disposition for every legacy null row.

Approved Phase 4 policy: projects and tasks ever associated with any project
cannot be permanently deleted. Legitimate movement to workspace scope does not
remove retention. Preserve associated comments and activity. Never-linked
workspace tasks retain their existing deletion policy. Future policy relaxation
requires a separate explicit design and migration review.

Evaluate two mechanisms: an immutable task-project association ledger provides
durable evidence but requires history lookups and its own mutation guards; a
monotonic task marker provides a direct deletion predicate and survives movement
without retaining a project reference. Recommend non-null boolean
`tasks.ever_project_linked`, default false, with engine-appropriate boolean checks.
Retain the ledger only if richer history is needed; project movement activity
alone is insufficient unless it is complete, immutable and deletion-protected.

Set the marker atomically when first creating a project-linked task or first
assigning a project to an existing task. It may transition false→true, never
true→false, including after `project_id` becomes null. Require non-null current
`project_id` to imply a true marker. Enforce first-association setting at the
database boundary as well as in application writes: PostgreSQL may normalize NEW
in a BEFORE INSERT/UPDATE trigger. For SQLite, recommend application assignment
of project ID and true marker in the same statement, enforced by an immediate
implication check and a marker-reset rejection trigger. A direct SQL association
omitting the true marker must fail; do not rely on an AFTER trigger to repair a
row that already fails an immediate check. Do not copy PostgreSQL NEW-assignment
syntax into SQLite. Missing marker updates must either be normalized atomically
or rejected, never committed unretained. Test direct SQL,
multirow statements and replacement/upsert behavior, not only API writes.

Reject marker reset and reject task DELETE whenever OLD.ever_project_linked is
true, including cascaded deletes. Also prevent replacement/upsert from deleting
and recreating a retained task with the marker cleared; SQLite connection/trigger
requirements and REPLACE behavior need explicit coverage. Preserve markers in
all table rebuilds. For the audited v002 cohort, no project schema previously
existed, so false is valid until first association. Backfill other environments
only under the verified-history rule in section 5; no blind all-false default.

Keep project DELETE protection. Add PostgreSQL TRUNCATE protection on tasks and
projects (whole-table rejection is an acceptable Phase 4 restriction) and ensure
retained comments/activity cannot be removed by their own direct DELETE/TRUNCATE
or by cascades. Design child-table deletion guards against the durable parent
marker; SQLite has no TRUNCATE. Existing APIs must reject retained-task deletion
before their explicit comment/activity cleanup, using the marker even when the
current project ID is null. Do not rely on FK cascades or current project state
to protect history. All these guards and application checks remain unimplemented.

### Indexes and departure

Keep 006's `(workspace_id,status)` projects index and membership workspace/user
lookup. The membership primary key already covers workspace/project prefixes;
its separate prefix index may be redundant. Do not remove it without review.
Add `(workspace_id,owner_user_id)` for departure/ownership lookup and
`(workspace_id,project_id,created_at,id)` on project events for paged history.
Keep the task workspace/project index; add a wider ordered-list index only after
representative plans justify it. Analytics percentages remain computed.

Approved workload policy requires no new analytics table: project owners/managers
and active workspace owners/admins may receive individual member breakdowns;
ordinary project members receive aggregates and their own workload only.
Workspace-visible ordinary participants have the same restricted analytics
audience. Authorize project access first, then scope individual grouping/results
on the backend; derive self identity from authentication, not a caller-selected
user ID. Omit or reject other members' individual rows for ordinary callers,
including identifying cross-tabs. Preserve aggregate project totals/distributions
and unassigned counts without turning aggregate responses into a member directory
of workloads. Re-evaluate capabilities and clear affected frontend analytics
caches after access-mode, membership or management-authority changes.

Future departure service must lock workspace, then projects in ID order, then
memberships and tasks deterministically; recheck all authority under lock. Resolve
project ownership, valid task-owner transfers and assignment cleanup, append
events, remove project memberships, then remove workspace membership atomically.
Archived ownership transfer/cleanup remains allowed. Preserve creator/author/actor
references. Do not CASCADE away history or grant membership to make a recipient
eligible. The current single task-transfer recipient can be inadequate across
restricted projects; require an explicit valid plan or reject the departure.

## 7. Fresh-install versus upgraded-schema parity

### Source evidence and qualified findings

| Area | Current evidence | Design/test consequence |
| --- | --- | --- |
| Fresh PostgreSQL | `_upgrade_postgres()` uses current `Base.metadata.create_all()` and stamps 1–6 | Frozen target-specific construction required; stamps must follow actual verified target |
| Fresh and rebuilt SQLite | `SQLITE_TABLE_ORDER` and rebuild helpers use current metadata; legacy rebuild stamps 1–6 | Cannot currently provide a 005 checkpoint; preserve tracker timestamps and freeze historical DDL |
| Membership-event guards | PostgreSQL fresh helper and 003 both install UPDATE/DELETE guard; SQLite helper installs both | No missing DELETE/UPDATE guard defect established; compare behavior and timing |
| Project deletion | Fresh PostgreSQL helper, 006 SQL and SQLite helper install guards | No missing project DELETE guard established; add/test new task and TRUNCATE protection separately |
| Workspace owner FK | ORM and 003 specify deferred composite owner membership | Verify flags and commit-time failures; naming alone is not a defect |
| Timestamp defaults | 003/004/006 SQL uses `CURRENT_TIMESTAMP` on new-table timestamps; matching ORM fields generally have Python defaults without server defaults | Concrete default difference: direct SQL behavior differs; choose server defaults in forward parity alignment |
| Checks and unique names | SQL anonymous checks versus named ORM checks; demo uniqueness can be an index versus constraint | Normalize names but verify actual semantics and dependency behavior, not textual equality |
| Partial indexes | Legacy-null category and pending invitation predicates exist in SQL/ORM paths | Compare predicates, uniqueness and null behavior per engine |
| Legacy comments/activity | 001/002 SQL lacks these tables; 003 has CREATE IF NOT EXISTS, but runner counts them before executing 003 | Approved compatibility rule: support the audited shape initially; missing/unsupported tables fail preflight before any writes, not silent empty creation |
| SQLite demo preflight | Target-email collision is checked when corresponding legacy account exists; PostgreSQL checks any listed target email | Source-established edge-case divergence; specify shared preconditions without rewriting historical SQL |

Fresh paths should use a versioned schema manifest or replayable frozen engine
definitions with shared versioned guard installers. Do not run data-specific 003
legacy-owner conversion on an empty install just to get its DDL. Fresh installs
need no synthetic legacy workspace or owner. At target 005 create only v005
schema; at target 007 add all approved foundation invariants. Stamping skipped
data transitions on empty installs is acceptable only with verified schema
equivalence and an explicitly documented fresh-install contract.

Where already-applied schemas need alignment, use a reviewed forward operation;
do not modify 003–006 bytes. Timestamp default alignment can join the proposed
successor migration after compatibility review. Differences at historical
checkpoints must be identified as supported variants or blockers, not hidden.

### Required parity tests (not run here)

Build fresh and upgraded disposable instances at 005, 006 and 007 for each engine.
Compare normalized catalogs/DDL: types, nullability, defaults, keys, FK actions and
deferral, check expressions, unique/partial indexes, guard definitions and tracker.
Compare PostgreSQL to SQLite by supported logical behavior rather than identical
physical SQL. Separately test empty fresh installs versus populated upgrades.

Behavioral probes must cover invalid owner commit, owner-membership creation and
transfer, duplicate memberships, cross-tenant references, null-workspace project
tasks, category/invitation partial uniqueness, archive consistency, event mutation,
project/task deletion, cascades and PostgreSQL TRUNCATE. Test marker setting on
first association, non-reset, move-out retention, child history protection,
replacement/upsert bypasses, and preservation across rebuilds on both engines.
Verify effective API roles and unchanged former-owner stored roles separately
from schema parity. Add permission/transaction tests for any active member's
project creation, matching creator/initial owner/membership and rollback on
membership failure. Test both access-mode transitions for preserved memberships
and manager roles, ordinary access changes and retained active administrative
oversight. Test full breakdown versus aggregate/self-only analytics, malicious
assignee-ID requests, privilege revocation and mode-switch cache invalidation.
These API/frontend checks complement database parity; the schema alone cannot
enforce the authenticated workload audience. Minimal 001/002 fixtures lacking comments/activity and
malformed-table fixtures must fail before any migration write, with schema,
data and tracker unchanged. Never call a source-only
comparison proof that these runtime tests pass.

## 8. Backup and isolated rehearsal plan

All actions below require future authorization; none is performed in this task.

1. Record approved source artifact hashes, server identity and current write
   window. Establish a controlled no-write interval for exact source/backup
   comparison; otherwise explicitly account for snapshot drift.
2. Take a consistent PostgreSQL backup with tooling compatible with version 17,
   schema/data, tracker and sequence state. Capture restore-role/ownership needs
   without exporting secrets to the report. Do not place credentials in CLI
   arguments. Store the backup with restricted access outside Git and verify its
   checksum/archive readability.
3. Restore into a distinctly named isolated database with explicit connection
   configuration. Never let a test helper silently fall back to `.env`/`apexium`.
   Do not start an application, seeder or initialization path against the copy.
4. Verify restored identity, tracker rows/timestamps, exact schema, all preservation
   matrix fields, counts and sequences against the secured baseline. Explicitly
   verify comments/activity presence, supported structure and actual contents;
   reject unsupported legacy shapes before tracker or schema writes. Do not call
   a backup usable until restoration and comparison succeed.
5. Rehearse 002→005 with the approved mapping. Verify final 005 signature and
   absence of project schema. Rerun target 005 and confirm no changes, including
   no tracker timestamp changes. Reject targets below current or unknown targets.
6. From a disposable 005 checkpoint, rehearse 005→006 separately. Verify project
   tables empty, all original task project IDs null and all old fields unchanged.
7. Rehearse 006→007, first on an empty project foundation, then on synthetic
   populated-006 fixtures with explicitly provided ownership/archive mappings
   and verified retention histories. Include tasks moved out of projects and
   verify they and their comments/activity remain undeletable. Missing mappings
   or unresolved retention history must fail without partial mutation.
8. Inject failures before/after identity conversion, table/index creation,
   backfill, guard installation and tracker insertion. Compare complete pre-state,
   then retry from that same state with the failure removed. Test competing
   migrators and lock timeouts. No normal database is used for failure injection.
9. Repeat checkpoint/rebuild/failure verification on disposable SQLite files,
   checking FK enforcement after every exit, preserved metadata timestamps,
   supported objects, and file reopening after rollback.
10. Compare fresh and upgraded schemas/behaviors as above. Keep sanitized evidence
    per engine, source revision, target and fixture. Approve findings before
    requesting a distinct normal-database migration window.

Normal migration execution is outside this design. A future runbook must include
identity validation, approved artifacts, backup/restore evidence, application
compatibility at intermediate targets, and an explicit stop at each checkpoint.

## 9. Failure, rollback and retry contract

PostgreSQL: any failure before commit rolls back the requested range's transactional
DDL, data and tracker changes. Do not promise gap-free sequence state: sequence
operations can have nontransactional effects, so verify allocation safety after
failure instead of equating identical sequence values with transaction rollback.
Do not auto-repair or stamp failures. Report current verified state after failure;
retry only after understanding it. If connection loss makes commit uncertain,
inspect history/schema in a newly authorized connection before retrying.

SQLite: proposed range atomicity must be proved, especially around table rebuilds,
FK disabling/restoration, raw connection ownership and commit failures. After a
successful commit followed by enforcement-restoration failure, report committed
state and discard/quarantine the connection; rollback cannot undo that commit.
Check final FK enforcement on a clean connection in the rehearsal.

No destructive downgrade. Before real writes, disposable rehearsal copies may
be recreated from their backup. After real project writes, prefer forward fixes.
Restoring a normal backup requires a separate decision about lost/replayed writes,
session effects and downtime; it is not an automatic rollback command.

## 10. Git and change control

The supplied audit's 267 untracked files and empty tracked set mean ordinary
`git diff` cannot establish a reviewed application baseline. A clean tracked diff
does not mean no changes, and staging the whole directory would risk including
unreviewed evidence or private material.

Recommend, under separate authorization: inventory intended source/docs/tests;
review ignore rules; inspect candidate files for secrets and generated/private
artifacts without exposing them; select a controlled initial source snapshot;
review the exact staged paths/content; create an initial baseline commit locally.
Record migration hashes and compare deployment artifacts separately. Subsequent
checkpoint/schema changes should be small, independently reviewed commits with
sanitized migration evidence. No staging, commits, branches or pushes occur here.

## 11. Outstanding decisions, risks and unresolved questions

- Explicit legacy owner; user 2's eligibility is not approval.
- Whether user 1 may join the demo workspace; all-user inclusion and exact legacy
  role mapping. If rejected, an alternative conversion strategy must be designed.
- Approval of the four demo email/key conversions and task prefix conversion.
- Where 006 ran, which bytes ran, whether successor number 007 is available, and
  whether existing projects require owner/archive mappings.
- Approval of the proposed target-version requirement, frozen schemas,
  event payload/actor rules and default alignment. Ownership representation and
  lifetime retention policy are approved, not outstanding decisions; their
  implementation and any uncertain existing-history backfill still need review.
- Additional legacy shapes require a separately designed and reviewed path; the
  audited comments/activity-inclusive shape is the initially supported source.
  Review any custom objects before deciding how a future path preserves them.
- Backup location/access/retention, isolated rehearsal identity and later execution
  window; no database or restore authorization is implied here.

Project creation permission/initial ownership, access-mode transition behavior and
workload audiences are approved and removed from unresolved policy decisions.
No additional analytics tables or persisted progress fields are needed. All
unrelated legacy mappings, historical owner assignments, artifact history and
execution authorizations above remain unresolved.

Older [database documentation](database.md) still reports fresh version 3 and
unscoped API writes; CLI reports version 4 while current runner reaches 006.
Keep the discrepancies visible until authorized implementation/documentation
alignment. Current workspace-aware application source cannot safely be assumed
compatible with the audited version-002 database or an intermediate 005 target.

## 12. Go/no-go criteria

### Go for implementation review, not normal execution

- Approved Phase 4A invariants are retained, including archived administrative
  cleanup and ownership transfer, single-reference effective owner roles, and
  lifetime retention independent of current project association.
- Approved project creation atomicity, membership-preserving access transitions
  and management-versus-aggregate/self workload audiences are reflected in the
  implementation contracts; none requires re-approval as an unresolved policy.
- Historical migrations remain immutable; a successor and target/checkpoint
  contract are reviewed before code changes.
- Unapproved user inclusion/owner/identity choices remain explicit blockers.
- Source baseline and review procedure are agreed.

### Go for a future normal migration only when all are satisfied

- Exact owner, membership set, role mapping and identity conversions approved.
- Target identity, source artifacts and 006 history verified; no unexplained
  history gap, future version or schema mismatch.
- Readable backup successfully restored and exact baseline comparison passed.
- Explicit 005 checkpoint proven to create/stamp nothing from 006 onward.
- Every authorized legacy source has supported comments/activity structures and
  verified actual contents; absent/malformed tables fail before any migration
  writes. Historical counts are not substituted for source verification.
- Owner pointer and membership invariants, effective API roles and unchanged
  former-owner stored role verified. Marker/history retention survives move-out,
  reset attempts, cascades, child cleanup, replacement/upsert and both engines'
  rebuild paths; never-linked tasks retain existing deletion behavior.
- Exact data preservation, schema parity, owner/event/deletion constraints,
  rollback/retry and both engine suites have recorded successful evidence.
- Normal application writes controlled and compatible application versions planned
  for intermediate and final schema states.
- Separate execution authorization and recovery plan obtained.
- Before project APIs/frontend are enabled, verify member creation/initial-owner
  atomicity, both access transitions, workload authorization and cache revocation.
  Passing database migrations alone does not establish these application policies.

Any failed item is NO-GO; do not guess mappings, alter tracker rows or silently
skip validation. This documentation revision changes only the two design documents and does not alter
the original nine-phase roadmap or begin implementation.
