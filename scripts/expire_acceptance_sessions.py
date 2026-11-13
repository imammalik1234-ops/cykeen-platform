"""Force stored expiry only inside a disposable browser acceptance schema."""

import sys
from datetime import timedelta

from sqlalchemy import create_engine, select, update
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from backend.config import Settings
from backend.models import LoginSession, User, utcnow

url = make_url(Settings().database_url)
if (
    not url.database
    or not url.database.endswith("_test")
    or not url.query.get("options", "").startswith("-csearch_path=browser_")
):
    raise SystemExit("Refusing to alter sessions outside an isolated browser test schema.")
engine = create_engine(url)
try:
    with Session(engine) as db, db.begin():
        user_id = db.scalar(select(User.id).where(User.email == sys.argv[1]))
        if user_id is None:
            raise SystemExit("Acceptance user not found.")
        result = db.execute(
            update(LoginSession)
            .where(LoginSession.user_id == user_id)
            .values(expires_at=utcnow() - timedelta(seconds=1))
        )
        assert result.rowcount > 0
    print("Acceptance session expiry moved into the past; no system clock changed.")
finally:
    engine.dispose()
