# Phase 4B.2 database foundation

> Milestone record: verification counts and checkpoint-specific commands below belong to this phase. Current setup uses schema 011; consult [setup](setup.md), [database safety](database.md) and the [verification register](verification.md). No historical command authorizes legacy database operations.

Implemented on 13 November 2026. This is a database foundation, not project API,
frontend, project authorization, or deployment approval. The approved Phase 4A
and Phase 4B design policies remain authoritative. Existing databases must not
be migrated without separate execution approval.

Migration 007 follows immutable migrations 001–006. Both fresh initialization and
upgrades require an explicit numeric target. Historical ORM schema contracts are
frozen in `backend/schema_v6.py`; changes to current models cannot introduce new
objects at checkpoints 005 or 006. Schema/history checks and append-only tracker
updates run under the migration lock in one transaction. SQLite restores foreign
key enforcement and checks all foreign keys before commit.

The foundation enforces a single non-null project owner pointer and a deferred
same-project/workspace membership reference. Stored roles remain `manager|member`;
the owner is derived from the pointer. New project inserts require an active
workspace-member creator who is the initial owner. The owner membership must
exist at commit. A creation event is generated transactionally. Creator identity
cannot change. Ownership transfers can complete while archived and do not change
the former owner's stored membership role. No HTTP actor or administrative
permission is inferred by these constraints; those checks belong to future APIs.

Access modes remain `workspace|restricted`; changing a mode does not rewrite
memberships or manager roles. The database validates the mode values. It does not
grant access to requests or resolve assignment conflicts. Status remains
`active|archived`, with an archive timestamp exactly when archived. Ownership and
membership administration remain possible during archival. Future APIs must
enforce ordinary archived-content write restrictions.

`project_events` accepts only the bounded, kind-specific role/access/status/ID
payloads defined in the model and migration. Actor and subject user references
survive membership departure. Events cannot be updated, deleted, or replaced.
Archive/restore events and archive backfills also retain a typed archive timestamp
independently of the event's creation time, preserving it after restoration.
PostgreSQL also rejects TRUNCATE on events, membership events, projects, tasks,
comments and activity. These are application-history safeguards; a DDL-capable
administrator can disable/drop them.

Creation events are automatic. Future transactional services must append the
correctly attributed events for transfers, mode changes, membership changes and
archive/restore operations; the database does not invent an actor for direct SQL.

`tasks.ever_project_linked` is a non-null, monotonic boolean. A project association
requires a workspace ID and retained marker. PostgreSQL sets the marker in a
BEFORE trigger; SQLite requires callers to set it in the association statement
and rejects omissions. Detachment never clears retention. Retained tasks and
their comments/activity cannot be deleted, replaced, or reparented to evade
protection. The existing task deletion endpoint rejects retained tasks before
deleting children. Never-linked workspace tasks retain their existing deletion
policy. SQLite deliberately rejects INSERT/UPSERT conflicts with retained task
identities; use UPDATE for permitted edits. REPLACE protections work even when
`recursive_triggers` is disabled. Managed connections still enable foreign keys
and recursive triggers; disabling foreign keys bypasses ordinary FK guarantees.

## Approved backfill input

Pre-workspace migration remains blocked: there are no approved legacy workspace
owner, inclusion, role, or demo-identity mappings. No such mappings are inferred
or implemented here.

A populated version-006 source requires an explicitly reviewed backfill plan.
`--project-backfill-plan <relative-path.json>` passes the same input to `--plan`
and execution. This file is operator input, not evidence that approval occurred;
the operator must obtain approval before execution. It has exactly these fields:

```json
{
  "approval_reference": "reference-to-reviewed-disposable-rehearsal-plan",
  "actor_user_id": 100,
  "owners": {"200": 101},
  "archived_at": {},
  "retained_task_ids": [300],
  "never_linked_task_ids": [301]
}
```

These IDs are synthetic examples, not an approved mapping for any database.
Owner mappings must cover exactly all existing projects and identify existing
eligible project/workspace memberships. Creator identity is never a fallback.
Every archived project needs an approved timezone-aware archive timestamp in
`archived_at`, keyed by project ID. Backfill events identify the explicitly chosen
existing actor and the owner/archive disposition; they do not fabricate past
human actions. Every task must appear in exactly one retention list. Currently
linked tasks must be retained; detached tasks with past-association evidence or
a reviewed conservative disposition must also be retained. Null `project_id`
alone is never proof that retention can be false. Missing/incomplete input fails
read-only planning and locked execution before writes.

Fresh databases need no historical mapping. For a validated pre-project
checkpoint upgraded through 006 in the same transaction, the absence of project
schema provides the never-linked provenance; no historical projects are created.
Tracker timestamps and existing task/history values are preserved. The schema
reference export is offline and includes all PostgreSQL guard definitions, but
excludes tracker metadata, approved input, backfill data and runtime sequence
values. It is not a substitute for running the migration history.

Focused verification is in `tests/test_project_foundation.py`. Its PostgreSQL
fixture initializes a new temporary cluster on an ephemeral loopback port,
verifies the temporary data-directory identity, and stops that server afterward.
It does not read configured database URLs or use existing PostgreSQL instances.

Verification on 13 November 2026: 76 focused tests passed across the foundation,
migration safety and SQLite migration suites. The foundation suite exercised both
SQLite and a disposable PostgreSQL cluster, including ORM round trips, commit-time
owner validation, backfill preservation, late-failure rollback, bulk writes,
replacement/upsert bypasses, history retention and TRUNCATE protection. Offline
export tests reject engine/connection creation, compare repeated output with the
reference file, and verify that compilation leaves model metadata unchanged.
