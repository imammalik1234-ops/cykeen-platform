"""Forward-only metadata-event schema extension for both supported dialects."""

from pathlib import Path

from sqlalchemy.schema import CreateIndex, CreateTable

from backend.migration_safety import MigrationSafetyError
from backend.project_foundation import SQLITE_GUARDS

MIGRATION_008 = (
    Path(__file__).resolve().parents[1] / "database/migrations/008_project_metadata_events.sql"
)
SQLITE_METADATA_GUARD = (
    "CREATE TRIGGER trg8_project_metadata_json BEFORE INSERT ON project_events "
    "WHEN NEW.kind = 'metadata_changed' AND CASE "
    "WHEN json_valid(NEW.metadata_payload) THEN "
    "json_type(NEW.metadata_payload) != 'object' ELSE 1 END "
    "BEGIN SELECT RAISE(ABORT, 'metadata event payload must be a JSON object'); END"
)


def pg_metadata_guard_sql():
    return MIGRATION_008.read_text(encoding="utf-8").split("-- BEGIN GUARDS\n", 1)[1]


def install_sqlite_metadata_guard(connection):
    connection.exec_driver_sql(SQLITE_METADATA_GUARD)


def apply_metadata_extension(connection, metadata):
    """Upgrade a validated v7 checkpoint under the runner's exclusive transaction."""
    if connection.dialect.name == "postgresql":
        connection.exec_driver_sql(MIGRATION_008.read_text(encoding="utf-8"))
        return
    if connection.dialect.name != "sqlite":
        raise MigrationSafetyError("unsupported database dialect")
    table = metadata.tables["project_events"]
    ddl = str(CreateTable(table).compile(connection))
    replacement = ddl.replace(
        "CREATE TABLE project_events (", "CREATE TABLE project_events_v8_new (", 1
    )
    if replacement == ddl:
        raise MigrationSafetyError("could not prepare version-008 event table rebuild")
    connection.exec_driver_sql(replacement)
    previous_columns = [
        column.name for column in table.columns if column.name != "metadata_payload"
    ]
    quoted = ", ".join(f'"{name}"' for name in previous_columns)
    connection.exec_driver_sql(
        f"INSERT INTO project_events_v8_new ({quoted}) SELECT {quoted} FROM project_events"
    )
    # SQLite validates trigger bodies during RENAME. Temporarily remove the
    # project-side creation trigger within the exclusive migration transaction;
    # restore the exact frozen v7 definition before commit.
    connection.exec_driver_sql("DROP TRIGGER trg7_project_created_event")
    connection.exec_driver_sql("DROP TABLE project_events")
    connection.exec_driver_sql("ALTER TABLE project_events_v8_new RENAME TO project_events")
    for index in sorted(table.indexes, key=lambda item: item.name):
        connection.exec_driver_sql(str(CreateIndex(index).compile(connection)))
    for name, statement in SQLITE_GUARDS.items():
        if name.startswith("trg7_project_events_"):
            connection.exec_driver_sql(statement)
    connection.exec_driver_sql(SQLITE_GUARDS["trg7_project_created_event"])
    install_sqlite_metadata_guard(connection)
