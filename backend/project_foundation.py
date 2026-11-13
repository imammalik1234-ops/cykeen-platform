"""Version-007 migration inputs, preconditions and SQLite mutation guards.

Approval is an operator-supplied, reviewed plan, not an inferred historical fact.
No legacy workspace/identity decisions are made by this module.
"""

import json
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.schema import CreateIndex, CreateTable

MIGRATION_007 = (
    Path(__file__).resolve().parents[1] / "database/migrations/007_project_foundation.sql"
)


@dataclass(frozen=True)
class FoundationBackfill:
    approval_reference: str
    actor_user_id: int | None = None
    owners: dict[int, int] = field(default_factory=dict)
    archived_at: dict[int, datetime] = field(default_factory=dict)
    retained_task_ids: frozenset[int] = frozenset()
    never_linked_task_ids: frozenset[int] = frozenset()

    def __post_init__(self):
        if not isinstance(self.approval_reference, str) or not self.approval_reference.strip():
            raise ValueError("an explicit approval reference is required")
        if not isinstance(self.owners, dict) or not isinstance(self.archived_at, dict):
            raise ValueError("owner/archive inputs must be mappings")
        identifiers = [
            *self.owners,
            *self.owners.values(),
            *self.archived_at,
            *self.retained_task_ids,
            *self.never_linked_task_ids,
        ]
        if self.actor_user_id is not None:
            identifiers.append(self.actor_user_id)
        if any(type(value) is not int or value <= 0 for value in identifiers):
            raise ValueError("backfill IDs must be positive integers")


def read_backfill(path):
    """Strict operator input; never discover or infer mappings from user data."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    required = {
        "approval_reference",
        "actor_user_id",
        "owners",
        "archived_at",
        "retained_task_ids",
        "never_linked_task_ids",
    }
    if not isinstance(data, dict) or set(data) != required:
        raise ValueError("backfill plan must contain exactly the documented fields")

    def identifier(value):
        if type(value) is not int or value <= 0:
            raise ValueError("backfill IDs must be positive integers")
        return value

    def key(value):
        result = identifier(int(value))
        if str(result) != value:
            raise ValueError("backfill mapping keys must be canonical positive integer IDs")
        return result

    def ids(values):
        if not isinstance(values, list) or len(set(values)) != len(values):
            raise ValueError("backfill task dispositions must be unique ID lists")
        return frozenset(identifier(value) for value in values)

    reference = data["approval_reference"]
    if not isinstance(reference, str) or not reference.strip() or len(reference) > 200:
        raise ValueError("a bounded, explicit approval reference is required")
    return FoundationBackfill(
        reference,
        identifier(data["actor_user_id"]) if data["actor_user_id"] is not None else None,
        {key(k): identifier(v) for k, v in data["owners"].items()},
        {key(k): datetime.fromisoformat(v) for k, v in data["archived_at"].items()},
        ids(data["retained_task_ids"]),
        ids(data["never_linked_task_ids"]),
    )


def foundation_problems(connection, plan=None, *, verified_pre_project=False):
    projects = (
        connection.execute(text("SELECT id, workspace_id, status FROM projects ORDER BY id"))
        .mappings()
        .all()
    )
    tasks = connection.execute(text("SELECT id, workspace_id, project_id FROM tasks")).all()
    problems = []
    if (
        connection.dialect.name == "sqlite"
        and connection.exec_driver_sql("PRAGMA foreign_key_check").all()
    ):
        problems.append("source foreign key integrity is invalid")
    if any(t.project_id is not None and t.workspace_id is None for t in tasks):
        problems.append("project-linked tasks have null workspace IDs")
    if not projects and not tasks:
        if plan and (
            plan.owners or plan.archived_at or plan.retained_task_ids or plan.never_linked_task_ids
        ):
            problems.append("backfill input references nonexistent source records")
        return problems
    if not projects and verified_pre_project and plan is None:
        return problems
    if plan is None or not plan.approval_reference.strip():
        return problems + [
            "007 requires an explicitly approved owner/archive/retention backfill plan"
        ]
    ids = {p["id"] for p in projects}
    if set(plan.owners) != ids:
        problems.append("approved owner mapping must cover exactly the existing project IDs")
    memberships = set(
        connection.execute(
            text("SELECT workspace_id, project_id, user_id FROM project_memberships")
        ).all()
    )
    active = set(
        connection.execute(text("SELECT workspace_id, user_id FROM workspace_memberships")).all()
    )
    for project in projects:
        owner = plan.owners.get(project["id"])
        if (project["workspace_id"], project["id"], owner) not in memberships or (
            project["workspace_id"],
            owner,
        ) not in active:
            problems.append(
                "approved owner lacks an existing eligible project/workspace membership"
            )
    if set(plan.archived_at) != {p["id"] for p in projects if p["status"] == "archived"}:
        problems.append("archived projects require exact approved archive metadata")
    if any(not isinstance(t, datetime) or t.utcoffset() is None for t in plan.archived_at.values()):
        problems.append("approved archive timestamps must include a UTC offset")
    if projects and (
        plan.actor_user_id is None
        or connection.scalar(text("SELECT id FROM users WHERE id=:id"), {"id": plan.actor_user_id})
        is None
    ):
        problems.append("migration-backfill events require an explicitly identified existing actor")
    task_ids = {t.id for t in tasks}
    linked = {t.id for t in tasks if t.project_id is not None}
    retained = set(plan.retained_task_ids)
    never = set(plan.never_linked_task_ids)
    if retained & never or retained | never != task_ids or not linked <= retained:
        problems.append(
            "approved retention disposition must cover every task exactly once; "
            "linked tasks retained"
        )
    return problems


SQLITE_GUARDS = {}


def _guard(name, operation, table, predicate, message):
    SQLITE_GUARDS[name] = (
        f"CREATE TRIGGER {name} BEFORE {operation} ON {table} "
        f"WHEN {predicate} BEGIN SELECT RAISE(ABORT, '{message}'); END"
    )


_guard(
    "trg7_project_creator",
    "UPDATE",
    "projects",
    "NEW.created_by_id IS NOT OLD.created_by_id",
    "project creator is immutable",
)
_guard(
    "trg7_project_create",
    "INSERT",
    "projects",
    "NEW.owner_user_id IS NOT NEW.created_by_id OR NOT EXISTS "
    "(SELECT 1 FROM workspace_memberships WHERE workspace_id=NEW.workspace_id "
    "AND user_id=NEW.created_by_id)",
    "initial project owner must be an active creator",
)
_guard(
    "trg7_project_replace",
    "INSERT",
    "projects",
    "EXISTS (SELECT 1 FROM projects WHERE id=NEW.id)",
    "projects cannot be replaced",
)
_guard(
    "trg7_project_collision",
    "UPDATE",
    "projects",
    "EXISTS (SELECT 1 FROM projects WHERE id=NEW.id AND id<>OLD.id)",
    "projects cannot be replaced through updates",
)
_guard(
    "trg7_task_marker",
    "UPDATE",
    "tasks",
    "OLD.ever_project_linked AND NOT NEW.ever_project_linked",
    "task retention is permanent",
)
_guard(
    "trg7_task_delete",
    "DELETE",
    "tasks",
    "OLD.ever_project_linked",
    "retained tasks cannot be deleted",
)
_guard(
    "trg7_task_replace",
    "INSERT",
    "tasks",
    "EXISTS (SELECT 1 FROM tasks WHERE ever_project_linked AND "
    "(id=NEW.id OR (demo_key IS NOT NULL AND demo_key=NEW.demo_key)))",
    "retained tasks cannot be replaced or insert-upserted; use UPDATE",
)
_guard(
    "trg7_task_collision",
    "UPDATE",
    "tasks",
    "EXISTS (SELECT 1 FROM tasks WHERE ever_project_linked AND id<>OLD.id AND "
    "(id=NEW.id OR (demo_key IS NOT NULL AND demo_key=NEW.demo_key)))",
    "retained tasks cannot be replaced through updates",
)
for child in ("task_comments", "task_activity"):
    retained = "EXISTS (SELECT 1 FROM tasks WHERE id=OLD.task_id AND ever_project_linked)"
    _guard(
        f"trg7_{child}_delete", "DELETE", child, retained, "retained task history cannot be deleted"
    )
    _guard(
        f"trg7_{child}_move",
        "UPDATE",
        child,
        f"({retained}) AND (NEW.task_id IS NOT OLD.task_id OR NEW.id IS NOT OLD.id "
        "OR NEW.workspace_id IS NOT OLD.workspace_id)",
        "retained task history cannot be moved",
    )
    _guard(
        f"trg7_{child}_replace",
        "INSERT",
        child,
        f"EXISTS (SELECT 1 FROM {child} c JOIN tasks t ON t.id=c.task_id "
        "WHERE c.id=NEW.id AND t.ever_project_linked)",
        "retained task history cannot be replaced",
    )
    _guard(
        f"trg7_{child}_collision",
        "UPDATE",
        child,
        f"EXISTS (SELECT 1 FROM {child} c JOIN tasks t ON t.id=c.task_id "
        "WHERE c.id=NEW.id AND c.id<>OLD.id AND t.ever_project_linked)",
        "retained task history cannot be replaced through updates",
    )
for table in ("project_events", "membership_events"):
    _guard(
        f"trg7_{table}_replace",
        "INSERT",
        table,
        f"EXISTS (SELECT 1 FROM {table} WHERE id=NEW.id)",
        "event history cannot be replaced",
    )
for operation in ("UPDATE", "DELETE"):
    _guard(
        f"trg7_project_events_{operation.lower()}",
        operation,
        "project_events",
        "1",
        "project events are append-only",
    )
SQLITE_GUARDS["trg7_project_created_event"] = (
    "CREATE TRIGGER trg7_project_created_event AFTER INSERT ON projects BEGIN "
    "INSERT INTO project_events(workspace_id,project_id,actor_id,kind,subject_user_id) "
    "VALUES(NEW.workspace_id,NEW.id,NEW.created_by_id,'created',NEW.owner_user_id); END"
)


def install_sqlite_guards(connection):
    for ddl in SQLITE_GUARDS.values():
        connection.exec_driver_sql(ddl)


def pg_guard_sql():
    return MIGRATION_007.read_text(encoding="utf-8").split("-- BEGIN GUARDS\n", 1)[1]


def apply_foundation(connection, metadata, plan=None, *, verified_pre_project=False):
    problems = foundation_problems(connection, plan, verified_pre_project=verified_pre_project)
    if problems:
        raise ValueError("; ".join(problems))
    sqlite = connection.dialect.name == "sqlite"
    if sqlite:
        # Rebuild both cyclic project tables and tasks without renaming the old
        # tables first (which could retarget surviving child foreign keys).
        for name in ("projects", "tasks"):
            table = metadata.tables[name]
            ddl = str(CreateTable(table).compile(connection))
            replacement = ddl.replace(f"CREATE TABLE {name} (", f"CREATE TABLE {name}_v7_new (", 1)
            if replacement == ddl:
                raise ValueError("could not prepare version-007 table rebuild")
            connection.exec_driver_sql(replacement)
        projects = connection.execute(text("SELECT * FROM projects")).mappings().all()
        for row in projects:
            data = dict(row)
            data["owner_user_id"] = plan.owners[row["id"]]
            archive = plan.archived_at.get(row["id"])
            data["archived_at"] = (
                archive.astimezone(UTC).replace(tzinfo=None).isoformat(" ") if archive else None
            )
            columns = ", ".join(f'"{key}"' for key in data)
            values = ", ".join(f":{key}" for key in data)
            connection.execute(
                text(f"INSERT INTO projects_v7_new ({columns}) VALUES ({values})"), data
            )
        tasks = connection.execute(text("SELECT * FROM tasks")).mappings().all()
        for row in tasks:
            data = dict(row)
            data["ever_project_linked"] = bool(
                row["project_id"] is not None or (plan and row["id"] in plan.retained_task_ids)
            )
            columns = ", ".join(f'"{key}"' for key in data)
            values = ", ".join(f":{key}" for key in data)
            connection.execute(
                text(f"INSERT INTO tasks_v7_new ({columns}) VALUES ({values})"), data
            )
        for name in ("tasks", "projects"):
            connection.exec_driver_sql(f"DROP TABLE {name}")
            connection.exec_driver_sql(f"ALTER TABLE {name}_v7_new RENAME TO {name}")
            for index in metadata.tables[name].indexes:
                connection.exec_driver_sql(str(CreateIndex(index).compile(connection)))
        connection.exec_driver_sql(
            str(CreateTable(metadata.tables["project_events"]).compile(connection))
        )
        for index in metadata.tables["project_events"].indexes:
            connection.exec_driver_sql(str(CreateIndex(index).compile(connection)))
        # DROP projects removed the old no-delete trigger.
        connection.exec_driver_sql(
            "CREATE TRIGGER trg_projects_no_delete BEFORE DELETE ON projects BEGIN "
            "SELECT RAISE(ABORT, 'projects must be archived, not deleted'); END"
        )
    else:
        sql = MIGRATION_007.read_text(encoding="utf-8")
        columns, invariants = sql.split("-- APPLY APPROVED BACKFILL\n", 1)
        invariants, _ = invariants.split("-- BEGIN GUARDS\n", 1)
        connection.execute(
            text("SELECT set_config('cykeen.foundation_preflight', 'validated', true)")
        )
        connection.exec_driver_sql(columns)
        if plan:
            for project_id, owner in plan.owners.items():
                connection.execute(
                    text(
                        "UPDATE projects SET owner_user_id=:owner, archived_at=:archive "
                        "WHERE id=:id"
                    ),
                    {"owner": owner, "archive": plan.archived_at.get(project_id), "id": project_id},
                )
            for task_id in plan.retained_task_ids:
                connection.execute(
                    text("UPDATE tasks SET ever_project_linked=true WHERE id=:id"), {"id": task_id}
                )
        connection.execute(
            text("UPDATE tasks SET ever_project_linked=true WHERE project_id IS NOT NULL")
        )
        connection.exec_driver_sql(invariants)
    if plan:
        for project_id, owner in plan.owners.items():
            workspace = connection.scalar(
                text("SELECT workspace_id FROM projects WHERE id=:id"), {"id": project_id}
            )
            for disposition in (
                ["approved_owner_mapping", "approved_archive_metadata"]
                if project_id in plan.archived_at
                else ["approved_owner_mapping"]
            ):
                connection.execute(
                    metadata.tables["project_events"].insert(),
                    {
                        "workspace_id": workspace,
                        "project_id": project_id,
                        "actor_id": plan.actor_user_id,
                        "kind": "migration_backfill",
                        "subject_user_id": owner,
                        "new_value": disposition,
                        "archive_timestamp": (
                            plan.archived_at[project_id].astimezone(UTC)
                            if disposition == "approved_archive_metadata"
                            else None
                        ),
                    },
                )
    if sqlite:
        install_sqlite_guards(connection)
    else:
        connection.exec_driver_sql(pg_guard_sql())
