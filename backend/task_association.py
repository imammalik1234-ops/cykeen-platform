"""Version 009 extends activity kinds without changing frozen checkpoints."""

from pathlib import Path

from sqlalchemy.schema import CreateIndex, CreateTable

from backend.project_foundation import SQLITE_GUARDS


def apply_activity_extension(connection, metadata):
    if connection.dialect.name == "postgresql":
        migration = (
            Path(__file__).resolve().parents[1]
            / "database/migrations/009_task_project_activity.sql"
        )
        connection.exec_driver_sql(migration.read_text(encoding="utf-8"))
        return
    table = metadata.tables["task_activity"]
    ddl = str(CreateTable(table).compile(connection)).replace(
        "CREATE TABLE task_activity (", "CREATE TABLE task_activity_v9_new (", 1
    )
    connection.exec_driver_sql(ddl)
    columns = ", ".join(f'"{column.name}"' for column in table.columns)
    connection.exec_driver_sql(
        f"INSERT INTO task_activity_v9_new ({columns}) SELECT {columns} FROM task_activity"
    )
    connection.exec_driver_sql("DROP TABLE task_activity")
    connection.exec_driver_sql("ALTER TABLE task_activity_v9_new RENAME TO task_activity")
    for index in sorted(table.indexes, key=lambda item: item.name):
        connection.exec_driver_sql(str(CreateIndex(index).compile(connection)))
    for name, statement in SQLITE_GUARDS.items():
        if name.startswith("trg7_task_activity_"):
            connection.exec_driver_sql(statement)
