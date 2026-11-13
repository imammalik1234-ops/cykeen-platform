"""Explicit local administration: initialize schema or promote an existing user."""

import argparse
import json

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.config import Settings
from backend.database import initialize, make_engine
from backend.migration_safety import MigrationSafetyError, plan_migrations, validate_target
from backend.models import LoginSession, User, utcnow
from backend.project_foundation import read_backfill


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["init-db", "migrate", "promote-admin", "prune-sessions"])
    parser.add_argument("--email")
    parser.add_argument("--legacy-workspace-owner-id", type=int)
    parser.add_argument("--target-version", type=int)
    parser.add_argument("--plan", action="store_true", help="read-only migration preflight")
    parser.add_argument("--project-backfill-plan", help="explicitly approved version-007 JSON plan")
    args = parser.parse_args(argv)
    if args.action in {"init-db", "migrate"}:
        try:
            validate_target(args.target_version)
        except MigrationSafetyError as error:
            parser.error(str(error))
    elif (
        args.plan
        or args.target_version is not None
        or args.legacy_workspace_owner_id is not None
        or args.project_backfill_plan
    ):
        parser.error("migration options apply only to init-db and migrate")
    try:
        backfill = read_backfill(args.project_backfill_plan) if args.project_backfill_plan else None
    except (ValueError, OSError, TypeError, AttributeError):
        parser.error("invalid project backfill plan; review its documented format")
    engine = make_engine(Settings().database_url)
    try:
        if args.action in {"init-db", "migrate"}:
            if args.plan:
                plan = plan_migrations(
                    engine, target_version=args.target_version, foundation_backfill=backfill
                )
                print(json.dumps(plan.as_dict(), indent=2))
                if plan.incompatibilities:
                    raise SystemExit(1)
            else:
                try:
                    applied = initialize(
                        engine,
                        args.legacy_workspace_owner_id,
                        target_version=args.target_version,
                        foundation_backfill=backfill,
                    )
                except ValueError as error:
                    parser.error(str(error))
                print(f"Schema version {args.target_version} ready; applied migrations: {applied}.")
        elif args.action == "prune-sessions":
            from sqlalchemy import delete

            with Session(engine) as db, db.begin():
                db.execute(delete(LoginSession).where(LoginSession.expires_at <= utcnow()))
            print("Expired sessions removed.")
        else:
            if not args.email:
                parser.error("--email is required")
            with Session(engine) as db, db.begin():
                user = db.scalar(select(User).where(User.email == args.email.strip().lower()))
                if user is None:
                    parser.error("register this user first")
                user.role = "admin"
            print("Existing user promoted to administrator.")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
