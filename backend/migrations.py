"""Forward-only, versioned schema migrations for PostgreSQL and SQLite."""

# ruff: noqa: E501 -- SQL DDL and migration literals are kept readable as SQL.

from pathlib import Path

from sqlalchemy import inspect, text
from sqlalchemy.schema import CreateIndex, CreateTable

from backend.migration_safety import (
    MigrationSafetyError,
    checkpoint_metadata,
    inspect_plan,
    validate_target,
)

MIGRATION = Path(__file__).resolve().parents[1] / "database/migrations/002_team_planning.sql"
WORKSPACE_MIGRATION = Path(__file__).resolve().parents[1] / "database/migrations/003_workspaces.sql"
INVITATION_MIGRATION = (
    Path(__file__).resolve().parents[1] / "database/migrations/004_workspace_invitations.sql"
)
MEMBERSHIP_INDEX_MIGRATION = (
    Path(__file__).resolve().parents[1] / "database/migrations/005_membership_discovery_index.sql"
)
PROJECT_MIGRATION = Path(__file__).resolve().parents[1] / "database/migrations/006_projects.sql"
SQLITE_TABLE_ORDER = (
    "users",
    "workspaces",
    "workspace_memberships",
    "membership_events",
    "workspace_invitations",
    "projects",
    "project_memberships",
    "project_events",
    "categories",
    "tasks",
    "sessions",
    "task_comments",
    "task_activity",
    "comment_mentions",
    "notifications",
    "ai_conversations",
    "ai_messages",
    "ai_proposals",
    "ai_usage_records",
)


def upgrade_schema(
    engine,
    legacy_workspace_owner_id: int | None = None,
    *,
    target_version,
    foundation_backfill=None,
):
    """Apply only an explicit range, after locked, authoritative preflight.

    Legacy conversion is deliberately unavailable in this safety increment;
    supplying an owner ID does not approve the other outstanding policies.
    """
    validate_target(target_version)
    if engine.dialect.name not in {"sqlite", "postgresql"}:
        raise MigrationSafetyError("unsupported database dialect")
    with engine.connect() as connection:
        sqlite = engine.dialect.name == "sqlite"
        if sqlite:
            # Any v6 rebuild needs FK disabling outside the transaction. The
            # exclusive migration connection always restores it before release.
            connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
            connection.commit()
        try:
            if sqlite:
                connection.exec_driver_sql("BEGIN IMMEDIATE")
            else:
                connection.exec_driver_sql("SET LOCAL lock_timeout = '5s'")
                connection.exec_driver_sql("SET LOCAL statement_timeout = '60s'")
                connection.execute(text("SELECT pg_advisory_xact_lock(7318249)"))
                lock_tables = (
                    "workspaces",
                    "workspace_memberships",
                    "projects",
                    "project_memberships",
                    "tasks",
                    "task_comments",
                    "task_activity",
                )
                if target_version >= 7 and set(lock_tables) <= set(
                    inspect(connection).get_table_names()
                ):
                    connection.exec_driver_sql(
                        "LOCK TABLE " + ", ".join(lock_tables) + " IN SHARE ROW EXCLUSIVE MODE"
                    )
            plan = inspect_plan(connection, target_version, foundation_backfill)
            if plan.incompatibilities:
                raise MigrationSafetyError("; ".join(plan.incompatibilities))
            if not plan.migrations:
                connection.rollback()
                return []
            if plan.current_version == 0:
                _create_checkpoint(connection, target_version)
            else:
                for version in plan.migrations:
                    if version == 7:
                        from backend.project_foundation import apply_foundation

                        apply_foundation(
                            connection,
                            checkpoint_metadata(7),
                            foundation_backfill,
                            verified_pre_project=plan.current_version < 6,
                        )
                    elif version == 11:
                        for name in (
                            "ai_conversations",
                            "ai_messages",
                            "ai_proposals",
                            "ai_usage_records",
                        ):
                            checkpoint_metadata(11).tables[name].create(connection)
                    elif version == 10:
                        for name in ("comment_mentions", "notifications"):
                            checkpoint_metadata(10).tables[name].create(connection)
                    elif version == 9:
                        from backend.task_association import apply_activity_extension

                        apply_activity_extension(connection, checkpoint_metadata(9))
                    elif version == 8:
                        from backend.project_metadata import apply_metadata_extension

                        apply_metadata_extension(connection, checkpoint_metadata(8))
                    else:
                        _apply_increment(connection, version)
                    connection.execute(
                        text("INSERT INTO schema_migrations(version) VALUES (:version)"),
                        {"version": version},
                    )
                    verified = inspect_plan(connection, version)
                    if verified.incompatibilities:
                        raise MigrationSafetyError("; ".join(verified.incompatibilities))
            verified = inspect_plan(connection, target_version)
            if verified.incompatibilities or verified.current_version != target_version:
                raise MigrationSafetyError(
                    "final schema verification failed: " + "; ".join(verified.incompatibilities)
                )
            if sqlite and connection.exec_driver_sql("PRAGMA foreign_key_check").all():
                raise MigrationSafetyError("foreign key integrity check failed")
            connection.commit()
            return list(plan.migrations)
        except BaseException:
            connection.rollback()
            raise
        finally:
            if sqlite:
                connection.exec_driver_sql("PRAGMA foreign_keys=ON")
                if connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one() != 1:
                    raise MigrationSafetyError("SQLite foreign key enforcement was not restored")
                connection.commit()


def _create_checkpoint(connection, version):
    metadata = checkpoint_metadata(version)
    if connection.dialect.name == "sqlite":
        for name in SQLITE_TABLE_ORDER:
            if name in metadata.tables:
                table = metadata.tables[name]
                connection.exec_driver_sql(str(CreateTable(table).compile(connection)))
        for table in metadata.tables.values():
            for index in sorted(table.indexes, key=lambda i: i.name):
                connection.exec_driver_sql(str(CreateIndex(index).compile(connection)))
    else:
        metadata.create_all(connection)
    timestamp = "TEXT" if connection.dialect.name == "sqlite" else "TIMESTAMPTZ"
    connection.exec_driver_sql(
        "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, "
        f"applied_at {timestamp} NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    )
    if version >= 3:
        (
            _install_sqlite_event_guard
            if connection.dialect.name == "sqlite"
            else _install_pg_event_guard
        )(connection)
    if version >= 6:
        (
            _install_sqlite_project_guard
            if connection.dialect.name == "sqlite"
            else _install_pg_project_guard
        )(connection)
    if version >= 7:
        from backend.project_foundation import install_sqlite_guards, pg_guard_sql

        if connection.dialect.name == "sqlite":
            install_sqlite_guards(connection)
        else:
            connection.exec_driver_sql(pg_guard_sql())
    if version >= 8:
        from backend.project_metadata import install_sqlite_metadata_guard, pg_metadata_guard_sql

        if connection.dialect.name == "sqlite":
            install_sqlite_metadata_guard(connection)
        else:
            connection.exec_driver_sql(pg_metadata_guard_sql())
    for number in range(1, version + 1):
        connection.execute(
            text("INSERT INTO schema_migrations(version) VALUES (:v)"), {"v": number}
        )


def _apply_increment(connection, version):
    if connection.dialect.name == "postgresql":
        artifact = {4: INVITATION_MIGRATION, 5: MEMBERSHIP_INDEX_MIGRATION, 6: PROJECT_MIGRATION}
        connection.exec_driver_sql(artifact[version].read_text())
    elif version == 4:
        table = checkpoint_metadata(4).tables["workspace_invitations"]
        connection.exec_driver_sql(str(CreateTable(table).compile(connection)))
        for index in table.indexes:
            connection.exec_driver_sql(str(CreateIndex(index).compile(connection)))
    elif version == 5:
        connection.exec_driver_sql(
            "CREATE INDEX ix_workspace_memberships_user_id ON workspace_memberships(user_id)"
        )
    elif version == 6:
        metadata = checkpoint_metadata(6)
        for name in ("projects", "project_memberships"):
            table = metadata.tables[name]
            connection.exec_driver_sql(str(CreateTable(table).compile(connection)))
            for index in table.indexes:
                connection.exec_driver_sql(str(CreateIndex(index).compile(connection)))
        tasks = metadata.tables["tasks"]
        ddl = str(CreateTable(tasks).compile(connection))
        replacement = ddl.replace("CREATE TABLE tasks (", "CREATE TABLE tasks_project_new (", 1)
        if replacement == ddl:
            raise MigrationSafetyError("could not prepare project task table rebuild")
        connection.exec_driver_sql(replacement)
        columns = ", ".join(f'"{c.name}"' for c in tasks.columns)
        values = ", ".join(
            "NULL" if c.name == "project_id" else f'"{c.name}"' for c in tasks.columns
        )
        connection.exec_driver_sql(
            f"INSERT INTO tasks_project_new ({columns}) SELECT {values} FROM tasks"
        )
        connection.exec_driver_sql("DROP TABLE tasks")
        connection.exec_driver_sql("ALTER TABLE tasks_project_new RENAME TO tasks")
        for index in tasks.indexes:
            connection.exec_driver_sql(str(CreateIndex(index).compile(connection)))
        _install_sqlite_project_guard(connection)
    else:
        raise MigrationSafetyError(
            "legacy migration requires a separately approved compatibility path"
        )


def _install_pg_event_guard(connection):
    connection.exec_driver_sql("""
    CREATE OR REPLACE FUNCTION cykeen_reject_membership_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'membership events are append-only'; END $$;
    CREATE TRIGGER trg_membership_events_immutable BEFORE UPDATE OR DELETE ON membership_events
    FOR EACH ROW EXECUTE FUNCTION cykeen_reject_membership_event_change();
    """)


def _install_pg_project_guard(connection):
    connection.exec_driver_sql("""
    CREATE OR REPLACE FUNCTION cykeen_reject_project_delete() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'projects must be archived, not deleted'; END $$;
    CREATE TRIGGER trg_projects_no_delete BEFORE DELETE ON projects
    FOR EACH ROW EXECUTE FUNCTION cykeen_reject_project_delete();
    """)


def _install_sqlite_event_guard(connection):
    execute = getattr(connection, "exec_driver_sql", connection.execute)
    execute(
        "CREATE TRIGGER trg_membership_events_immutable_update BEFORE UPDATE ON membership_events BEGIN SELECT RAISE(ABORT, 'membership events are append-only'); END"
    )
    execute(
        "CREATE TRIGGER trg_membership_events_immutable_delete BEFORE DELETE ON membership_events BEGIN SELECT RAISE(ABORT, 'membership events are append-only'); END"
    )


def _install_sqlite_project_guard(connection):
    execute = getattr(connection, "exec_driver_sql", connection.execute)
    execute(
        "CREATE TRIGGER trg_projects_no_delete BEFORE DELETE ON projects BEGIN SELECT RAISE(ABORT, 'projects must be archived, not deleted'); END"
    )
