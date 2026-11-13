"""Execute the tracked psql exercise in a temporary test schema, then remove it."""

import os
import subprocess
import uuid
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from backend.database import initialize
from backend.models import User

root = Path(__file__).resolve().parents[1]
url = make_url(os.getenv("TEST_DATABASE_URL") or dotenv_values(root / ".env")["TEST_DATABASE_URL"])
if not url.database or not url.database.endswith("_test"):
    raise SystemExit("SQL acceptance requires a separate *_test database.")
psql = root / ".tools/postgresql/pgsql/bin/psql.exe"
if not psql.exists():
    raise SystemExit("This local command expects the portable PostgreSQL psql executable.")
schema = "sql_" + uuid.uuid4().hex
control = create_engine(url)
with control.begin() as connection:
    connection.execute(text(f'CREATE SCHEMA "{schema}"'))
engine = create_engine(url.update_query_dict({"options": f"-csearch_path={schema}"}))
try:
    initialize(engine, target_version=8)
    with Session(engine) as db:
        user = User(email="sql-exercise@example.test", password_hash="non-login-sql-fixture")
        db.add(user)
        db.commit()
        user_id = user.id
    environment = dict(os.environ, PGPASSWORD=url.password, PGOPTIONS=f"-csearch_path={schema}")
    result = subprocess.run(
        [
            str(psql),
            "-h",
            url.host,
            "-p",
            str(url.port or 5432),
            "-U",
            url.username,
            "-d",
            url.database,
            "-v",
            "ON_ERROR_STOP=1",
            "-v",
            f"owner_id={user_id}",
            "-f",
            "database/queries.sql",
        ],
        env=environment,
        cwd=root,
    )
    if result.returncode:
        raise SystemExit(result.returncode)
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT COUNT(*) FROM tasks")) == 0
    print("Tracked SQL exercise passed; transaction rollback verified.")
finally:
    engine.dispose()
    with control.begin() as connection:
        connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
    control.dispose()
