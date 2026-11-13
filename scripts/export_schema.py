"""Compile a PostgreSQL reference offline; never load settings or create an engine."""

import argparse
import re
from pathlib import Path

from sqlalchemy import MetaData
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import AddConstraint, CreateIndex, CreateTable

from backend.models import Base
from backend.project_foundation import pg_guard_sql
from backend.project_metadata import pg_metadata_guard_sql

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "database/schema.sql"
GUARDS = (
    ("003_workspaces.sql", "cykeen_reject_membership_event_change"),
    ("006_projects.sql", "cykeen_reject_project_delete"),
)


def migration_guard(filename, function_name):
    """Copy only the existing terminal function/trigger block, never backfill SQL."""
    source = (ROOT / "database/migrations" / filename).read_text(encoding="utf-8")
    pattern = (
        rf"(CREATE OR REPLACE FUNCTION {re.escape(function_name)}\(\)"
        r".*?\$\$;\s*CREATE TRIGGER [^;]+;)\s*\Z"
    )
    match = re.search(pattern, source, re.DOTALL)
    if match is None:
        raise ValueError(f"review required: guard block changed in {filename}")
    return f"-- Verbatim guard from database/migrations/{filename}\n{match.group(1)}"


def render_schema():
    """Return deterministic DDL without executing SQL or mutating any database."""
    dialect = postgresql.dialect()
    statements = [
        "-- CYKEEN PostgreSQL reference; generated offline by scripts.export_schema.\n"
        "-- Includes EVERY current ORM table, column, PK/UNIQUE/CHECK constraint,\n"
        "-- foreign key (including deferrability/delete actions), and explicit index.\n"
        "-- Includes ALL PostgreSQL guard functions/triggers from migrations 003, 006,\n"
        "-- 007 and 008, including ownership, audited metadata, project events,\n"
        "-- permanent task/history retention and TRUNCATE protection. No installed\n"
        "-- trigger from 001-008 is omitted.\n"
        "-- EXCLUDES schema_migrations (runner metadata), data/backfills/identity changes,\n"
        "-- migration locking/version stamping, roles/grants, runtime data/sequence values,\n"
        "-- and SQLite-specific DDL/triggers. SERIAL implies sequences, not their values.\n"
        "-- Table definitions/defaults come from ORM metadata, NOT a live schema dump.\n"
        "-- Python-only defaults/onupdate are not server defaults; historical SQL\n"
        "-- migrations may have different timestamp defaults or generated object names.\n"
        "-- Includes Phase 4B.2 invariants and Phase 4C.1 metadata-event storage.\n"
        "-- REFERENCE ONLY: not a substitute for migration history or permission to run it.\n"
        "-- See docs/database.md and docs/phase-4b-migration-design.md."
    ]
    # AddConstraint installs DDL bookkeeping on its constraint object. Compile a
    # private clone so exporting never changes the live ORM schema contract.
    snapshot = MetaData()
    for name in sorted(Base.metadata.tables):
        Base.metadata.tables[name].to_metadata(snapshot)
    tables = [snapshot.tables[name] for name in sorted(snapshot.tables)]
    for table in tables:
        # to_metadata copies constraints from a set. Give the private clone a
        # stable compiler order, independent of object allocation/hash order.
        for order, constraint in enumerate(
            sorted(
                table.constraints,
                key=lambda item: (
                    type(item).__name__,
                    item.name or "",
                    tuple(c.name for c in item.columns),
                    str(getattr(item, "sqltext", "")),
                ),
            )
        ):
            constraint._creation_order = order
    # Add every FK after all tables exist, including the workspace owner cycle.
    for table in tables:
        ddl = CreateTable(table, include_foreign_key_constraints=[])
        statements.append(str(ddl.compile(dialect=dialect)).strip() + ";")
    for table in tables:
        constraints = sorted(
            table.foreign_key_constraints,
            key=lambda item: (
                item.name or "",
                tuple(column.name for column in item.columns),
                tuple(element.target_fullname for element in item.elements),
            ),
        )
        for constraint in constraints:
            statements.append(str(AddConstraint(constraint).compile(dialect=dialect)).strip() + ";")
        for index in sorted(table.indexes, key=lambda item: item.name):
            statements.append(str(CreateIndex(index).compile(dialect=dialect)).strip() + ";")
    for filename, function_name in GUARDS:
        statements.append(migration_guard(filename, function_name))
    statements.append("-- Verbatim guards from migration 007\n" + pg_guard_sql().strip())
    statements.append("-- Verbatim guard from migration 008\n" + pg_metadata_guard_sql().strip())
    return "\n\n".join(statements) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="compare without writing files")
    args = parser.parse_args()
    reference = render_schema()
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != reference:
            parser.exit(1, "Reference schema differs; run python -B -m scripts.export_schema.\n")
        print("Reference schema matches offline compilation.")
    else:
        OUTPUT.write_text(reference, encoding="utf-8", newline="\n")
        print("Updated database/schema.sql using offline compilation only.")


if __name__ == "__main__":
    main()
