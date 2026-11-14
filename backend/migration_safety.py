"""Connection-read-only migration preflight and pinned historical schema contracts.

Historical ORM projections are pinned to a reviewed metadata digest: changing the
models cannot silently change an old checkpoint. SQL-install timestamp defaults
are a separately recognized PostgreSQL variant. Legacy data conversion is blocked
until its owner, inclusion, role and demo-identity policies are approved.
"""

import re
from dataclasses import asdict, dataclass
from datetime import datetime
from hashlib import sha256
from pathlib import Path

from sqlalchemy import CheckConstraint, MetaData, UniqueConstraint, inspect, text
from sqlalchemy.dialects import sqlite
from sqlalchemy.schema import CreateIndex, CreateTable

from backend.models import Base
from backend.schema_v6 import Base as FrozenV6
from backend.schema_v7 import Base as FrozenV7
from backend.schema_v8 import Base as FrozenV8
from backend.schema_v9 import Base as FrozenV9
from backend.schema_v10 import Base as FrozenV10

LATEST_VERSION = 11
ORM_CONTRACT = "b39f62a4e0cf396cbbd0df86cf12650cbc94569b6014cc59ae92af2b24649052"
ORM_V7_CONTRACT = "b5e8cbe6b225dc11fe85b928a52894fdffb0b39b1a488cdfca07a192f7c04923"
ORM_V8_CONTRACT = "023344d9b92608c00ad20d5b5fa764b90e4717238f8e3bc162737231125172d1"
ORM_V10_CONTRACT = "c2a627a4511b8bd4ad30a83bfe59a906a51f95a23b54a459964d19e080beb4a8"
ORM_V9_CONTRACT = "bfde043fbef6a75976d02c85773a848a5a03050231d129327e57ee25dfe12947"
ORM_V11_CONTRACT = "ca3b476691e1b0bb4ecd5ee152aca94da47101b954eb5dc1772b35c5b8c3a139"
TABLE_VERSION = {
    "ai_conversations": 11,
    "ai_messages": 11,
    "ai_proposals": 11,
    "ai_usage_records": 11,
    "notifications": 10,
    "comment_mentions": 10,
    "users": 1,
    "categories": 1,
    "tasks": 1,
    "sessions": 1,
    "task_comments": 2,
    "task_activity": 2,
    "workspaces": 3,
    "workspace_memberships": 3,
    "membership_events": 3,
    "workspace_invitations": 4,
    "projects": 6,
    "project_memberships": 6,
    "project_events": 7,
}
COLUMN_VERSION = {
    ("users", "demo_key"): 2,
    **{("tasks", c): 2 for c in ("priority", "due_date", "assignee_id", "demo_key")},
    **{(t, "workspace_id"): 3 for t in ("categories", "tasks", "task_comments", "task_activity")},
    ("tasks", "project_id"): 6,
    ("project_events", "metadata_payload"): 8,
}


@dataclass(frozen=True)
class MigrationPlan:
    current_version: int | None
    target_version: int
    migrations: tuple[int, ...]
    incompatibilities: tuple[str, ...]

    def as_dict(self):
        return asdict(self)


class MigrationSafetyError(ValueError):
    pass


def validate_target(target_version):
    if type(target_version) is not int or not 1 <= target_version <= LATEST_VERSION:
        raise MigrationSafetyError(
            "an explicit target_version integer from 1 through 11 is required"
        )


def checkpoint_metadata(version):
    """Build historical DDL only while the reviewed ORM contract is unchanged.

    The v2 contract includes the ORM-installed comments/activity tables. Bare SQL v2
    installations are deliberately not adopted as that supported legacy variant.
    """
    source = (
        FrozenV6
        if version <= 6
        else FrozenV7
        if version == 7
        else FrozenV8
        if version == 8
        else FrozenV9
        if version == 9
        else FrozenV10
        if version == 10
        else Base
    )
    ddl = "\n".join(
        str(CreateTable(t).compile(dialect=sqlite.dialect()))
        + "\n"
        + "\n".join(
            str(CreateIndex(i).compile(dialect=sqlite.dialect()))
            for i in sorted(t.indexes, key=lambda i: i.name)
        )
        for t in sorted(source.metadata.tables.values(), key=lambda t: t.name)
    )
    expected_digest = (
        ORM_CONTRACT
        if version <= 6
        else ORM_V7_CONTRACT
        if version == 7
        else ORM_V8_CONTRACT
        if version == 8
        else ORM_V9_CONTRACT
        if version == 9
        else ORM_V10_CONTRACT
        if version == 10
        else ORM_V11_CONTRACT
    )
    if sha256(ddl.encode()).hexdigest() != expected_digest:
        raise MigrationSafetyError("ORM schema contract changed; historical DDL requires review")
    metadata = MetaData()
    for original in source.metadata.tables.values():
        if TABLE_VERSION[original.name] <= version:
            original.to_metadata(metadata)
    for table in metadata.tables.values():
        removed = {
            c.name for c in table.columns if COLUMN_VERSION.get((table.name, c.name), 1) > version
        }
        for constraint in list(table.constraints):
            columns = {c.name for c in constraint.columns}
            if (
                columns & removed
                or (
                    version < 3
                    and constraint.name
                    in {
                        "uq_category_workspace_id",
                        "uq_category_workspace_name",
                        "uq_task_workspace_id",
                    }
                )
                or (version < 2 and constraint.name == "ck_task_priority")
            ):
                table.constraints.remove(constraint)
                if hasattr(constraint, "elements"):
                    for fk in constraint.elements:
                        table.foreign_keys.discard(fk)
        for index in list(table.indexes):
            if (
                {c.name for c in index.columns} & removed
                or (index.name == "uq_legacy_category_name" and version < 3)
                or (index.name == "ix_workspace_memberships_user_id" and version < 5)
            ):
                table.indexes.remove(index)
        for name in removed:
            table._columns.remove(table.c[name])
        if table.name == "categories" and version < 3:
            table.append_constraint(UniqueConstraint("name"))
        if table.name == "tasks" and version == 1:
            old = next(c for c in table.constraints if c.name == "ck_task_status")
            table.constraints.remove(old)
            table.append_constraint(
                CheckConstraint("status IN ('todo', 'in_progress', 'done')", name="ck_task_status")
            )
    return metadata


def _sql(value):
    """Normalize inspector formatting, preserving literals and meaningful tokens."""
    if value is None:
        return None
    literals = []

    def literal(match):
        literals.append(match.group())
        return f"__literal{len(literals) - 1}__"

    value = re.sub(r"'(?:''|[^'])*'", literal, str(value)).lower()
    previous = None
    while previous != value:
        previous = value
        value = re.sub(
            r"cast\(([^()]*)\s+as\s+(integer|varchar|text)\)",
            lambda match: ("intcast_" if match[2] == "integer" else "") + match[1],
            value,
        )
    value = re.sub(r"\(*\b([a-z_]\w*)\)*::integer", r"intcast_\1", value)
    value = re.sub(r"::(?:character varying|text|timestamp with time zone)(?:\[\])?", "", value)
    value = re.sub(r"=\s*any\s*\(array\[(.*?)\]\)", r" in (\1)", value)
    value = re.sub(r"\s+|[()\"]", "", value)
    value = re.sub(r"=anyarray\[(.*?)\]", r"in\1", value)
    value = value.replace("btrim", "trim")
    value = value.replace("trimbothfrom", "trim")
    value = re.sub(r"([a-z_]+[a-z_0-9]*)between(\d+)and(\d+)", r"\1>=\2and\1<=\3", value)
    for index, original in enumerate(literals):
        value = value.replace(f"__literal{index}__", original)
    return value


def _fk_key(columns, table, remote, options):
    return (
        tuple(columns),
        table,
        tuple(remote),
        options.get("ondelete") or "NO ACTION",
        bool(options.get("deferrable")),
        options.get("initially") or "IMMEDIATE",
        options.get("onupdate") or "NO ACTION",
    )


def schema_incompatibilities(connection, version, tables):
    metadata = checkpoint_metadata(version)
    problems = []
    expected = set(metadata.tables) | {"schema_migrations"}
    if tables != expected:
        problems.append("schema table set does not match tracker version " + str(version))
    inspector = inspect(connection)
    pg = connection.dialect.name == "postgresql"
    for name, table in metadata.tables.items():
        if name not in tables:
            continue
        actual = {c["name"]: c for c in inspector.get_columns(name)}
        if set(actual) != set(table.columns.keys()):
            problems.append(f"{name}: column set does not match tracker")
        for column in table.columns:
            if column.name not in actual:
                continue
            found = actual[column.name]
            # PostgreSQL SERIAL defaults and SQLite INTEGER PK nullability are
            # dialect representations, not differences in the logical contract.
            expected_type = str(column.type.compile(dialect=connection.dialect)).lower()
            found_type = str(found["type"].compile(dialect=connection.dialect)).lower()
            if expected_type != found_type or (
                not column.primary_key and found["nullable"] != column.nullable
            ):
                problems.append(f"{name}.{column.name}: type/nullability mismatch")
            argument = column.server_default.arg if column.server_default else None
            if isinstance(argument, str):
                argument = "'" + argument.replace("'", "''") + "'"
            wanted = _sql(argument)
            default = _sql(found.get("default"))
            serial = pg and column.primary_key and default and default.startswith("nextval")
            sql_timestamp = (
                pg
                and column.name in {"created_at", "updated_at"}
                and (TABLE_VERSION[name] >= 3 or name in {"task_comments", "task_activity"})
                and default in {"current_timestamp", "now"}
            )
            if default != wanted and not serial and not sql_timestamp:
                problems.append(f"{name}.{column.name}: server default mismatch")
        if tuple(inspector.get_pk_constraint(name)["constrained_columns"]) != tuple(
            c.name for c in table.primary_key.columns
        ):
            problems.append(f"{name}: primary key mismatch")
        wanted_fks = {
            _fk_key(
                [e.parent.name for e in f.elements],
                f.referred_table.name,
                [e.column.name for e in f.elements],
                {
                    "ondelete": f.ondelete,
                    "deferrable": f.deferrable,
                    "initially": f.initially,
                    "onupdate": f.onupdate,
                },
            )
            for f in table.foreign_key_constraints
        }
        reflected_fks = inspector.get_foreign_keys(name)
        if any(
            f.get("referred_schema") not in {None, inspector.default_schema_name}
            for f in reflected_fks
        ):
            problems.append(f"{name}: cross-schema foreign key requires review")
        found_fks = {
            _fk_key(
                f["constrained_columns"],
                f["referred_table"],
                f["referred_columns"],
                f.get("options", {}),
            )
            for f in reflected_fks
        }
        if found_fks != wanted_fks:
            problems.append(f"{name}: foreign key actions/timing mismatch")
        wanted_unique = {
            tuple(c.name for c in u.columns)
            for u in table.constraints
            if isinstance(u, UniqueConstraint)
        }
        found_unique = {tuple(u["column_names"]) for u in inspector.get_unique_constraints(name)}
        indexes = inspector.get_indexes(name)
        # Migration 002 expresses demo-key uniqueness as indexes, ORM as UNIQUE.
        for index in indexes:
            if pg and index["name"] in {"users_demo_key_key", "tasks_demo_key_key"}:
                if index["unique"]:
                    found_unique.add(tuple(index["column_names"]))
        if found_unique != wanted_unique:
            problems.append(f"{name}: unique constraint mismatch")
        wanted_checks = {
            _sql(c.sqltext) for c in table.constraints if isinstance(c, CheckConstraint)
        }
        if {_sql(c["sqltext"]) for c in inspector.get_check_constraints(name)} != wanted_checks:
            problems.append(f"{name}: check constraint mismatch")
        wanted_indexes = {
            (
                i.name,
                tuple(c.name for c in i.columns),
                bool(i.unique),
                _sql(i.dialect_options[connection.dialect.name].get("where")),
            )
            for i in table.indexes
        }
        found_indexes = {
            (
                i["name"],
                tuple(i["column_names"]),
                bool(i["unique"]),
                _sql(i.get("dialect_options", {}).get(connection.dialect.name + "_where")),
            )
            for i in indexes
            if not i.get("duplicates_constraint")
            and not (pg and i["name"] in {"users_demo_key_key", "tasks_demo_key_key"})
        }
        if found_indexes != wanted_indexes:
            problems.append(f"{name}: index/predicate mismatch")
    if inspector.get_view_names() or (pg and inspector.get_materialized_view_names()):
        problems.append("unreviewed views are present")
    if not pg:
        guards = dict(
            connection.execute(
                text("SELECT name, sql FROM sqlite_master WHERE type='trigger'")
            ).all()
        )
        wanted_guards = {}
        if version >= 3:
            for action in ("update", "delete"):
                guard = "trg_membership_events_immutable_" + action
                wanted_guards[guard] = (
                    f"CREATE TRIGGER {guard} BEFORE {action} ON membership_events "
                    "BEGIN SELECT RAISE(ABORT, 'membership events are append-only'); END"
                )
        if version >= 6:
            wanted_guards["trg_projects_no_delete"] = (
                "CREATE TRIGGER trg_projects_no_delete BEFORE DELETE ON projects "
                "BEGIN SELECT RAISE(ABORT, 'projects must be archived, not deleted'); END"
            )
        if version >= 7:
            from backend.project_foundation import SQLITE_GUARDS

            wanted_guards.update(SQLITE_GUARDS)
        if version >= 8:
            from backend.project_metadata import SQLITE_METADATA_GUARD

            wanted_guards["trg8_project_metadata_json"] = SQLITE_METADATA_GUARD
        if {n: _sql(s) for n, s in guards.items()} != {
            n: _sql(s) for n, s in wanted_guards.items()
        }:
            problems.append("trigger guards do not match tracker version")
    else:
        guards = (
            connection.execute(
                text("""
            SELECT t.tgname, c.relname, t.tgtype, t.tgenabled, p.proname,
                   p.prosrc, p.prosecdef, l.lanname,
                   pg_get_function_result(p.oid) AS result_type,
                   pg_get_expr(t.tgqual, t.tgrelid) AS predicate,
                   t.tgnargs, pn.nspname = n.nspname AS local_function
            FROM pg_trigger t
            JOIN pg_class c ON c.oid = t.tgrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
            JOIN pg_proc p ON p.oid = t.tgfoid
            JOIN pg_namespace pn ON pn.oid = p.pronamespace
            JOIN pg_language l ON l.oid = p.prolang
            WHERE n.nspname = current_schema() AND NOT t.tgisinternal
        """)
            )
            .mappings()
            .all()
        )
        wanted_guards = {}
        if version >= 3:
            wanted_guards["trg_membership_events_immutable"] = (
                "membership_events",
                27,
                "cykeen_reject_membership_event_change",
                _sql("BEGIN RAISE EXCEPTION 'membership events are append-only'; END"),
            )
        if version >= 6:
            wanted_guards["trg_projects_no_delete"] = (
                "projects",
                11,
                "cykeen_reject_project_delete",
                _sql("BEGIN RAISE EXCEPTION 'projects must be archived, not deleted'; END"),
            )
        if version >= 7:
            from backend.project_foundation import pg_guard_sql

            sql = pg_guard_sql()
            if version >= 8:
                from backend.project_metadata import pg_metadata_guard_sql

                sql += "\n" + pg_metadata_guard_sql()
            functions = dict(
                re.findall(
                    r"CREATE OR REPLACE FUNCTION (\w+)\(\).*?AS \$\$(.*?)\$\$;",
                    sql,
                    re.DOTALL,
                )
            )
            for name, timing, actions, table, level, function in re.findall(
                r"CREATE TRIGGER (\w+) (BEFORE|AFTER) ([A-Z OR]+) ON (\w+)\s+"
                r"FOR EACH (ROW|STATEMENT) EXECUTE FUNCTION (\w+)\(\);",
                sql,
            ):
                trigger_type = (1 if level == "ROW" else 0) | (2 if timing == "BEFORE" else 0)
                for action in actions.split(" OR "):
                    trigger_type |= {"INSERT": 4, "DELETE": 8, "UPDATE": 16, "TRUNCATE": 32}[action]
                wanted_guards[name] = (table, trigger_type, function, _sql(functions[function]))
        found_guards = {}
        for guard in guards:
            if (
                guard["tgenabled"] != "O"
                or guard["prosecdef"]
                or guard["lanname"] != "plpgsql"
                or guard["result_type"] != "trigger"
                or guard["predicate"] is not None
                or guard["tgnargs"]
                or not guard["local_function"]
            ):
                problems.append("unreviewed PostgreSQL trigger configuration")
            found_guards[guard["tgname"]] = (
                guard["relname"],
                guard["tgtype"],
                guard["proname"],
                _sql(guard["prosrc"]),
            )
        if found_guards != wanted_guards:
            problems.append("trigger guards/functions do not match tracker version")
    return problems


def inspect_plan(connection, target_version, foundation_backfill=None):
    """Only SELECT/catalog inspection; caller owns read-only transaction/lock."""
    validate_target(target_version)
    problems = []
    current = None
    tables = set(inspect(connection).get_table_names())
    if not tables:
        inspector = inspect(connection)
        if inspector.get_view_names() or (
            connection.dialect.name == "postgresql" and inspector.get_materialized_view_names()
        ):
            problems.append("unreviewed views are present")
        current = 0
    elif "schema_migrations" not in tables:
        problems.append("nonempty schema has no migration tracker; implicit adoption is forbidden")
    else:
        inspector = inspect(connection)
        columns = {c["name"]: c for c in inspector.get_columns("schema_migrations")}
        pk = inspector.get_pk_constraint("schema_migrations")["constrained_columns"]
        valid = set(columns) == {"version", "applied_at"} and pk == ["version"]
        valid = valid and columns["version"]["type"]._type_affinity.__name__ == "Integer"
        valid = valid and not columns["applied_at"]["nullable"]
        timestamp = columns.get("applied_at", {}).get("type")
        if connection.dialect.name == "sqlite":
            valid = valid and str(timestamp).upper() == "TEXT"
        else:
            valid = valid and bool(getattr(timestamp, "timezone", False))
        valid = valid and _sql(columns["applied_at"].get("default")) in {"current_timestamp", "now"}
        valid = valid and columns["version"].get("default") is None
        if not valid:
            problems.append("migration tracker structure is incompatible")
        else:
            rows = connection.execute(
                text("SELECT version, applied_at FROM schema_migrations ORDER BY version")
            ).all()
            versions = [r.version for r in rows]
            if not versions or any(type(v) is not int for v in versions):
                problems.append("migration history is empty or has noninteger versions")
            elif versions[-1] > LATEST_VERSION:
                current = versions[-1]
                problems.append("migration history contains an unsupported future version")
            elif versions != list(range(1, versions[-1] + 1)):
                current = versions[-1]
                problems.append("migration history is not a contiguous prefix starting at 1")
            else:
                current = versions[-1]
                problems.extend(schema_incompatibilities(connection, current, tables))
                if not problems and current == 6 and target_version >= 7:
                    from backend.project_foundation import foundation_problems

                    problems.extend(foundation_problems(connection, foundation_backfill))
            for row in rows:
                try:
                    datetime.fromisoformat(str(row.applied_at))
                except (TypeError, ValueError):
                    problems.append("migration tracker has invalid applied_at values")
                    break
    sequence = ()
    if foundation_backfill is not None and (current != 6 or target_version < 7):
        problems.append(
            "project backfill inputs apply only to a version-006 to version-007 upgrade"
        )
    if current is not None:
        if target_version < current:
            problems.append("downgrades are not supported")
        elif current <= LATEST_VERSION:
            sequence = tuple(range(current + 1, target_version + 1))
        if 0 < current < 3 and sequence:
            problems.append(
                "legacy upgrades are blocked pending owner/inclusion/role/demo policy approval"
            )
    return MigrationPlan(current, target_version, sequence, tuple(problems))


def plan_migrations(engine, *, target_version, foundation_backfill=None):
    """Inspect the selected database with database-enforced read-only protection."""
    validate_target(target_version)
    if engine.dialect.name not in {"sqlite", "postgresql"}:
        raise MigrationSafetyError("unsupported database dialect")
    if engine.dialect.name == "sqlite":
        database = engine.url.database
        if database and database.startswith("file:"):
            raise MigrationSafetyError("SQLite URI targets require explicit review")
        if database and database != ":memory:" and not Path(database).exists():
            # sqlite3.connect would create a file, even for a read-only plan.
            checkpoint_metadata(target_version)
            return MigrationPlan(0, target_version, tuple(range(1, target_version + 1)), ())
    with engine.connect() as connection:
        if engine.dialect.name == "postgresql":
            connection.exec_driver_sql("SET TRANSACTION READ ONLY")
            return inspect_plan(connection, target_version, foundation_backfill)
        previous = connection.exec_driver_sql("PRAGMA query_only").scalar_one()
        connection.exec_driver_sql("PRAGMA query_only=ON")
        try:
            connection.exec_driver_sql("BEGIN")
            return inspect_plan(connection, target_version, foundation_backfill)
        finally:
            connection.rollback()
            connection.exec_driver_sql(f"PRAGMA query_only={int(previous)}")
            connection.rollback()
