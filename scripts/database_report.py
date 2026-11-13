"""Record PostgreSQL schema metadata without connection strings or user credentials."""

import json
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import create_engine, inspect, text

from backend.config import Settings

engine = create_engine(Settings().database_url)
try:
    inspector = inspect(engine)
    report = {"timestamp_utc": datetime.now(UTC).isoformat(), "tables": {}}
    with engine.connect() as connection:
        report["server_version"] = connection.scalar(text("SELECT version()"))
        report["categories"] = (
            connection.execute(text("SELECT id, name FROM categories ORDER BY name"))
            .mappings()
            .all()
        )
    for name in ("users", "tasks", "categories", "sessions"):
        report["tables"][name] = {
            "primary_key": inspector.get_pk_constraint(name),
            "foreign_keys": inspector.get_foreign_keys(name),
            "unique_constraints": inspector.get_unique_constraints(name),
            "checks": inspector.get_check_constraints(name),
            "indexes": inspector.get_indexes(name),
            "required_columns": [
                c["name"] for c in inspector.get_columns(name) if not c["nullable"]
            ],
        }
    output = json.dumps(report, indent=2, default=lambda value: dict(value))
    Path("evidence/acceptance-database-schema.json").write_text(output)
    print(output)
finally:
    engine.dispose()
