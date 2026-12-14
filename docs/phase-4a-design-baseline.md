# CYKEEN Phase 4A — Design baseline

> Milestone record: verification counts and checkpoint-specific commands below belong to this phase. Current setup uses schema 011; consult [setup](setup.md), [database safety](database.md) and the [verification register](verification.md). No historical command authorizes legacy database operations.

Historical approved design baseline. Current implementation status is documented in [Phase 4E](phase-4e-frontend.md); the inspected-baseline observations below describe the earlier source.

Baseline date: 12 November 2026 (Asia/Singapore).

Status: approved architectural decisions; implementation remains incomplete.
This document records the user's approved Phase 4A decisions. It does not claim
that the proposed behavior is already implemented or deployed. Where older
documentation differs, use this baseline for future Phase 4 implementation.

This is a documentation-only deliverable. No application behavior, database,
migration, configuration, dependencies, or tests were changed. No database was
connected to, and no migrations or application tests were run for this task.
The original nine-phase CYKEEN roadmap is unchanged; the roadmap below only
decomposes Phase 4. Phase 4B implementation is not authorized by this document.

## 1. Architecture and tenant boundary

Keep one workspace-scoped task system. A workspace contains multiple projects;
each project belongs to exactly one workspace. Existing tasks may remain
workspace-level or be linked to a project in the same workspace. Preserve task
IDs, ownership, assignments, timestamps, comments, and activity during migration.
Do not infer project mappings or assign historical tasks to new projects.

Workspace membership is the outer authorization boundary for projects, tasks,
membership administration, and analytics. Global user roles never bypass that
boundary. Backend authorization applies equally to React, the legacy frontend,
and direct API requests.

The existing workspace context, session authentication, Origin/CSRF protections,
transaction handling, and tenant-scoped queries must be extended rather than
replaced. Relevant source: [security.py](../backend/security.py),
[tasks.py](../backend/tasks.py), [workspaces.py](../backend/workspaces.py), and
[models.py](../backend/models.py).

## 2. Hybrid project access

`workspace` is the default access mode. Every active workspace member can access
a workspace-visible project without an explicit project membership record.

`restricted` is optional. Access requires explicit project membership, except
that workspace owners/admins retain administrative oversight while they remain
active members of the workspace. Restricted does not mean hidden from workspace
administrators.

Approved access-mode transitions preserve existing project memberships in both
directions, including manager roles. Workspace-visible → restricted limits
ordinary access to explicit project members; active workspace owners/admins
retain oversight. Restricted → workspace-visible grants ordinary access to all
active workspace members without removing memberships or manager authority.
Do not automatically enroll former workspace-visible viewers when restricting
access. Recheck authority and participant eligibility transactionally; task
ownership/assignment never overrides the resulting access boundary. Assignment
eligibility conflicts must be surfaced and resolved explicitly before commit,
without silently adding memberships or discarding historical ownership.

Project access must be established before task-level permissions are evaluated.
Task ownership or assignment alone cannot grant access to an otherwise
inaccessible project. Apply the same access policy to lists, search, direct
object requests, comments, activity, and analytics.

## 3. Project roles and ownership

Every project has exactly one current owner, project managers, and project
members. The owner must be an active workspace member and have an explicit
project membership record establishing owner membership. Current ownership is
separate from immutable creator attribution: leaving a workspace must not erase
who created a project.

All active workspace members may create projects. The creator automatically
becomes the initial owner: create the project, its authoritative owner reference
and the creator's project-membership record in one transaction. Failure to create
the matching membership must roll back project creation. This new-project rule
does not authorize inferring owners for historical projects during migration.

Approved representation: `projects.owner_user_id` is the single authoritative
ownership reference, with a corresponding `project_memberships` record. The
membership role column stores only `manager` or `member`. Owner, manager and
member are effective authorization roles; the backend/API must expose effective
role as `owner|manager|member`, deriving `owner` from `owner_user_id`. Do not add a
second stored owner-role marker. Phase 4B implementation must enforce a non-null
owner reference and owner membership in the same project/workspace; do not infer
ownership from an existing manager or creator.

Project owners and workspace administrators may grant or revoke manager roles.
Managers may manage ordinary project members but cannot grant manager authority
or transfer ownership. Membership operations must not allow a manager to remove
or demote the owner through an ordinary member operation.

Ownership changes use a dedicated operation, validate the incoming owner's active
workspace and project membership, and leave exactly one valid owner at commit.
Transfer updates `owner_user_id` transactionally. The former owner's stored
membership role remains unchanged unless separately and explicitly changed.
Creator history is separate and immutable, including during ownership changes.

## 4. Task authorization and integration

Keep `project_id` optional so workspace-level tasks continue to exist. Add project
scope to the existing task APIs and components rather than creating another task
model or independent task service. Categories remain workspace-scoped and are
independent of project grouping.

For active projects, the approved task permissions are:

| Action | Ordinary participant with project access | Project owner/manager or active workspace owner/admin |
| --- | --- | --- |
| View all project tasks and their discussion/history | Yes | Yes |
| Create project tasks | Yes | Yes |
| Edit task details | Only tasks they own through `owner_id` | All project tasks |
| Change status and comment | Yes | Yes |
| Assign or reassign | No | Yes, after eligibility validation |
| Delete tasks ever linked to a project, including after moving out | No | No permanent deletion in Phase 4 |

Workspace-visible participants receive ordinary project collaboration permissions
through workspace access; restricted participants require explicit membership,
subject to the administrative oversight exception.

`assignee_id` identifies responsibility for assigned work; it does not transfer
`owner_id` or grant the ability to edit another person's task details. Members
cannot assign/reassign work or delete tasks, including tasks they own.

Assignment eligibility must be validated inside the mutation transaction. The
target must be an active workspace member and eligible for access to the project;
a restricted-project target requires project membership. Assignment must not
implicitly create membership or bypass project access.

Moving tasks between workspace and project scope, or between projects, requires
an explicit operation with source/destination authorization and eligibility
validation. An ordinary task update must preserve the existing project
association and must not detach it because a field was omitted or defaulted.
Retain the existing task ID and discussion/history when moving it.

Workspace-level tasks that have never been project-linked retain their existing
deletion policy. Tasks ever linked retain Phase 4 lifetime deletion protection
even after moving out and setting `project_id` to null. Other project collaboration
permissions apply while project-linked; deletion protection survives detachment.
Apply the appropriate policy to every existing task endpoint.

## 5. Lifecycle, archival, and departure

The project lifecycle is `active` or `archived`. There is no separate completed
project status. Completion is derived from task status, not a new lifecycle enum.

Archived projects are read-only for ordinary work: no task creation, detail edits,
assignment, status changes, or comments. Historical records remain available to
authorized readers. Projects and tasks that have ever been project-linked cannot
be permanently deleted in Phase 4, even after a legitimate move to workspace
scope. Their comments and activity must remain preserved. Application deletion
checks and database guards must enforce this lifetime rule on PostgreSQL and
SQLite; checking only current `project_id` is insufficient.

The database design recommends a durable monotonic `ever_project_linked` marker:
set it on first project association, never permit true to become false, preserve
it through moves and rebuilds, and reject deletion when true. Equivalent immutable
association history could enforce the rule, but must provide the same durable
protection. No marker or guard is implemented here. Any future relaxation requires
a separate explicit design and migration review.

Archival does not block necessary administration: authorized ownership transfer
and membership cleanup remain possible, including the cleanup required for
workspace departure. These are explicit administrative exceptions, not permission
to resume ordinary project work. Restore requires the project owner or workspace
administrator. Administrative oversight includes the active workspace owner.

Before removing a workspace member, resolve their project ownership and clean up
project memberships. Preserve historical tasks, comments, and activity. Existing
owned-task transfer and assignment cleanup must respect project eligibility;
do not silently grant memberships to make a transfer succeed.

Departure is transactional and must be protected against concurrent ownership,
membership, assignment, and task changes. Extend the existing workspace locking
and authorization recheck pattern. Recheck project access, assignment eligibility,
and archive state after obtaining the relevant locks. Use a consistent lock order
across project and workspace lifecycle operations.

## 6. Analytics

Project analytics include total, completed, in-progress, review, and overdue task
counts; priority distribution; workload by assignee, including an unassigned
bucket; and completion percentage.

Completion is `100 * completed / total`, using all authorized project tasks, not
only a displayed page. An empty project reports 0%. Use the existing task status
values (`todo`, `in_progress`, `review`, `done`); completed means `done`. Retain the
current UTC-date overdue rule: due date before today and status other than `done`.

Apply workspace and project authorization before aggregation. A hidden project's
counts must not leak through workspace summaries. Use grouped/conditional
aggregates and batched summaries; avoid one query per task, member, or project.
Do not persist a percentage that can drift from its underlying task counts.

Approved workload audience: project owners, project managers and active workspace
owners/admins may view individual member workload breakdowns. Ordinary project
members may view aggregate project statistics and their own workload, but not
other members' individual breakdowns. Workspace-visible participants without an
explicit membership receive ordinary access, not management-level analytics.
Apply these rules after project access checks, including after access-mode changes.
The backend must omit or reject unauthorized individual breakdowns and derive
self-workload identity from the authenticated user; a requested assignee ID must
not expose another member's workload. Aggregate priority/status/unassigned counts
remain available under ordinary project access; do not include per-user rows or
identifying cross-tabs in aggregate responses.

## 7. API and frontend contract

Provide project creation, listing, detail retrieval and editing, membership
management, dedicated ownership transfer, archive/restore, and analytics
endpoints. "CRUD" does not authorize a hard-delete endpoint: project removal is
archival. Extend existing task endpoints for project association and filtering;
use an explicit task movement operation.

Backend responses provide authoritative capabilities such as `can_edit`,
`can_assign`, `can_comment`, `can_archive`, and `can_manage_members`. Compute these
for the caller, resource, current memberships, and lifecycle state. Capabilities
guide UI controls but never replace authorization on each backend operation.

React must use these capabilities instead of global user-role checks. Continue
using generated FastAPI contracts, the shared API transport, and TanStack Query.
Include workspace identity in all tenant keys and project identity in relevant
project/detail/member/analytics keys and project-filtered task keys. Include
filter and pagination values where applicable.

Workspace switching must cancel obsolete requests, remove affected caches, and
prevent late responses or mutation callbacks from contaminating the new
workspace. Revoked project access must invalidate/remove affected project,
task, comment, activity, and analytics data and close inaccessible editors.
Project-only revocation must be handled even when workspace membership remains.
Revalidate access on appropriate request failures and focus/reconnect; do not
promise instantaneous remote cache erasure without a push mechanism.

Reuse the existing task editor, list, filters, discussion, and progress UI within
project pages. Preserve CYKEEN's blue/coral direction. Phase 4 uses list-based
project task presentation; no new Kanban, calendar, or advanced task views.
Existing board functionality is not a mandate to expand it in this phase.

## 8. Implementation status and database invariants

Source inspection in Phase 4A identified the following; it is not runtime evidence:

| Area | Status |
| --- | --- |
| Workspace context and backend workspace-role authorization | Implemented in source |
| Project and project-membership models, optional task project reference | Partial project foundation in source |
| Migration 006 and PostgreSQL/SQLite project deletion guards | Present in source; application history unverified |
| Project schema and migration preservation/rollback tests | Present; not executed for this documentation task |
| Current project owner and archive timestamp model | Not established by the existing project foundation |
| Project APIs, project-aware task authorization, capabilities and analytics | Approved design, not implemented in the inspected baseline |
| Project frontend and project-only cache revocation | Approved design, not implemented in the inspected baseline |

The existing project membership composite references enforce project/workspace
consistency and active workspace membership. Preserve these safeguards. Complete
the owner-membership invariant and ensure a non-null project association cannot
escape tenant validation through a null task workspace. Foreign keys alone do
not enforce conditional access-mode eligibility, archive policy, or actor authority;
those require transactional backend checks.

The existing `remove_workspace_member()` service does not clean up project
memberships. The restrictive project membership foreign key can therefore block
workspace removal. Existing task authorization does not check project restrictions
or archival. The existing task delete path removes discussion/history. These
must be reconciled before project features are exposed.

## 9. Unresolved migration decisions and release prerequisites

No migration decision below authorizes database access or execution in Phase 4A.

| Decision or prerequisite | Required resolution |
| --- | --- |
| Legacy workspace owner | Explicit user selection and approval; never infer the owner. Current migration 003 requires an existing global administrator, which is a migration eligibility rule, not a runtime workspace bypass. |
| Legacy role mapping | Approve migration 003's mapping of all existing users into one workspace and the proposed administrator/member assignments. |
| Demo identity transformations | Review and approve exact demo-email and demo-key transformations and collision/failure behavior in migration 003. |
| User 1's workspace membership | Explicitly approve or reject inclusion in the demo workspace; absence of owned tasks does not authorize inclusion. |
| Migration history and successor | Establish where 006 has been applied and whether 007 is available. Preserve migrations 001–006; add reviewed forward changes. |
| Legacy task ownership and project mapping | Inspect ownership/assignment consistency in an authorized isolated copy. Preserve historical values; approve any explicit mapping separately. Default historical `project_id` remains null. |
| Existing project ownership | If project rows exist elsewhere, approve their owner mapping; creator or manager status is not an automatic ownership assignment. |
| Phase 3 checkpoint | Current runner applies pending versions through 006 and has no target-version option; SQLite legacy rebuild uses current metadata. Establish a reviewed Phase 3-only checkpoint before Phase 4 application. |
| Backup and execution authorization | Backup, isolated rehearsal and normal-database migration execution require separate explicit authorization. |

Approved compatibility rule: the initially supported migration source is the
verified Phase 4B.1 legacy schema, including comments and activity tables. Before
any migration writes (including tracker creation/stamping), validate both tables'
presence and expected structure and verify their actual contents on every
authorized source. Missing or unsupported tables must fail closed before mutation.
Do not silently create empty replacements. SQL migrations 001/002 omit those
tables, and the current runner reads them before 003's CREATE IF NOT EXISTS;
additional legacy shapes require a separately designed and reviewed path.
Migrations 001–006 remain unchanged.

The user supplied a 12 November 2026 inspection of normal PostgreSQL 17.11 database
`apexium`: 5 users, 12 tasks, 6 categories, 1 session, 12 comments, 33 activity rows,
and 2 migration tracker rows, with no workspace tables. The later Phase 4B.1 audit
established their actual versions as 1 and 2. These are historical audit findings,
not fresh observations or permanent count assumptions. Future authorized sources
must be verified again. The application source is ahead of that schema.

Future migration work must first rehearse backup restoration and Phase 3
reconciliation in an isolated database, verify exact record preservation and
constraints, and only then rehearse Phase 4. PostgreSQL and SQLite require
separate preservation, rollback, retry, and repeatability verification. Normal
database execution requires separate authorization. This baseline includes no
operational migration command and makes no database changes.

## 10. Phase 4 roadmap

This table refines Phase 4 only; it does not replace or renumber the original
nine-phase product roadmap. Each row depends on the preceding foundation.

| Milestone | Objective and completion evidence |
| --- | --- |
| 4A: Architecture and design baseline | Record approved policies, implementation gaps, and unresolved migration decisions. This documentation task stops here. |
| 4B.1: Migration checkpoint | Establish a separately verifiable Phase 3 checkpoint, explicit legacy ownership/role decisions, and isolated preservation/rollback evidence. |
| 4B.2: Project database foundation | Reconcile 006 history; complete project ownership, membership, tenant, lifecycle, and history-preservation invariants on PostgreSQL and SQLite. |
| 4C.1: Project APIs and authorization | Implement project operations, membership, ownership, archive exceptions, server capabilities, and workspace departure integration with transactional authorization. |
| 4C.2: Task and analytics integration | Extend every existing task access path; validate assignment, explicit movement, archived behavior, and authorized aggregate calculations. |
| 4D.1: Project frontend | Add project listing/details/editing/members/navigation using generated contracts, server capabilities, and scoped caches. |
| 4D.2: Task frontend integration | Reuse task lists/editor/discussion and summaries; verify project-aware controls, association preservation, switching, and access revocation. |
| 4E: Verification | Verify isolated migrations, backend permissions/concurrency, contracts, frontend behavior, and real browser flows; document environment-specific results and remaining limits. |

Start dates, dependencies, new advanced task views, and other Phase 5–7 work are
outside this baseline. Existing task capabilities must be reused, not duplicated.

## 11. Documentation cross-check and follow-up register

The following discrepancies are recorded rather than silently rewriting older
documents or weakening approved policy. Historical test totals are not evidence
that Phase 4 is implemented or currently passing.

| Document/source | Contradiction, stale information, or missing coverage | Required future reconciliation |
| --- | --- | --- |
| [Database guide](database.md) | Says fresh initialization ends at version 3 and API writes still use old unscoped behavior. Current runner reaches 006; task APIs already use workspace context. Diagram omits workspaces/projects and describes global category uniqueness. | Update current schema/version and tenant documentation after migration decisions are settled. |
| [Security guide](security.md) | Describes administrators seeing all tasks and a self/participant-only team directory. Current backend authority is workspace-based; `/api/team` lists workspace members. No restricted-project or archive policy. | Distinguish workspace roles from global roles and add this baseline's project policy. |
| [API guide](api.md) | Omits workspace context in examples, describes the older team-directory scope and generic admin permissions, and has no project contract. | Cross-reference workspace selection and document implemented project contracts when available. |
| [Workspace API guide](workspace-api.md) | Correctly describes the outer tenant boundary, but owner/assignee task visibility and removal steps do not cover projects. | Retain existing workspace-level rules; add project visibility and lifecycle integration. |
| [Frontend guide](frontend.md) and [README](../README.md) | Earlier vanilla/frontend/global-admin descriptions and historical test totals coexist with newer React/workspace architecture. README migration examples do not explain the legacy owner/checkpoint requirements. | Clarify historical versus current behavior and approved migration prerequisites. |
| [Web guide](../web/README.md) | Documents workspace-scoped queries but has no project capabilities, project keys, or project-only revocation behavior. | Extend alongside project frontend implementation. |
| [Historical foundation report](archive/initial-foundation-report.md) | Explicitly historical Phase 0/1 report; absence of projects there is not a contradiction. | Keep historical status; do not treat it as current implementation evidence. |
| `backend/manage.py` | Printed schema version remains 4 while migration runner supports 006. | Correct version reporting in authorized implementation work. |
| `web/src/features/tasks/task-editor.tsx` and legacy controls | Use global user roles; backend uses workspace authority and currently lacks project capabilities. | Replace React checks with server capabilities; enforce project policy for both clients at the backend. |
| Missing project documentation | No implemented project API specification, complete owner invariant, migration application ledger, archived administrative exception tests, or project revocation acceptance record established here. | Produce these during the corresponding Phase 4 milestones; do not represent proposals as completed work. |

## 12. Verification requirements for implementation

See the [Phase 4B migration design](phase-4b-migration-design.md) for the consistent
ownership representation, durable retention mechanism, migration-source preflight
and go/no-go criteria. This cross-link conveys no execution approval.

Project creation, access-mode transition semantics and workload audiences are
approved policies, not unresolved choices. Verify creator/owner/membership atomicity,
preservation of memberships and manager roles in both transition directions,
restricted access loss, retained administrative oversight, and workload response
redaction/self-only access across both modes. Invalidate affected project, task,
analytics and capability caches after a transition; caches must not preserve
individual workload data after management authority or project access is revoked.

Future tests must cover tenant isolation, restricted-project access before task
permissions, owner versus assignee semantics, the role matrix, manager escalation
denial, assignment eligibility, explicit movement, update association preservation,
and permanent deletion rejection for tasks ever linked, including after moving
out. Verify marker setting on creation/first association, rejection of marker
reset, retained comments/activity, direct and cascaded deletion, and equivalent
PostgreSQL/SQLite behavior. Verify effective API roles, owner pointer/membership
consistency and unchanged former-owner stored role. Verify archived ordinary-work
denial separately
from permitted ownership transfer and membership cleanup.

Exercise workspace departure and competing membership/ownership/archive/task
transactions on PostgreSQL, and verify SQLite's distinct transaction behavior.
Check preservation of existing fields and history, fresh/upgrade schema parity,
migration rollback/retry, full-project analytics including unassigned workload,
and zero completion for empty projects. Missing or malformed legacy comments or
activity tables must fail before any migration writes; verify actual contents
rather than assuming the historical 12/33 counts. Go/no-go requires these source
checks, exact preservation and retention invariants, plus outstanding approvals.
Frontend/browser verification must include
capabilities, workspace switches, late requests, and project-only access loss.

Use disposable test databases only during separately authorized implementation
and verification. This documentation task claims no test pass results and stops
before Phase 4B.
