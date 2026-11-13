"""Idempotent, explicitly labeled demo records; never change existing credentials or tasks."""

import json
import secrets
from datetime import timedelta
from pathlib import Path

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from backend.config import Settings
from backend.database import make_engine
from backend.migration_safety import MigrationSafetyError, plan_migrations
from backend.models import (
    Category,
    MembershipEvent,
    Task,
    TaskActivity,
    TaskComment,
    User,
    Workspace,
    WorkspaceMembership,
    utcnow,
)
from backend.security import PASSWORD_HASHER

ACCOUNTS = [
    ("demo.admin@cykeen.example", "admin"),
    ("demo.alex@cykeen.example", "user"),
    ("demo.maya@cykeen.example", "user"),
    ("demo.sam@cykeen.example", "user"),
]
SCENARIOS = [
    ("Outline sprint goals", "Work", "Agree the scope and success criteria for the sample sprint."),
    (
        "Implement task filtering",
        "Engineering",
        "Connect server-side filters and check privacy boundaries.",
    ),
    (
        "Review mobile task editor",
        "Design",
        "Inspect labels, keyboard focus and narrow-screen spacing.",
    ),
    ("Document local setup", "Learning", "Write reproducible PostgreSQL startup instructions."),
    (
        "Add priority validation",
        "Engineering",
        "Reject unsupported priority values in request models.",
    ),
    (
        "Verify assignment permissions",
        "Quality",
        "Ensure only administrators can change assignees.",
    ),
    ("Prepare dashboard walkthrough", "Work", "Explain totals, completion rate and overdue tasks."),
    (
        "Complete API regression checks",
        "Quality",
        "Run task CRUD and authentication regression cases.",
    ),
    ("Refine empty states", "Design", "Make filtered and empty task lists easy to understand."),
    ("Test session expiration", "Quality", "Verify expired sessions return users to sign-in."),
    (
        "Review migration checklist",
        "Learning",
        "Check repeatability, rollback and preservation of rows.",
    ),
    (
        "Publish internal demo notes",
        "Work",
        "Prepare local presentation notes; no public deployment.",
    ),
]


def seed_demo(engine):
    """Return credentials only for newly created demo users; collisions abort atomically."""
    plan = plan_migrations(engine, target_version=8)
    if plan.incompatibilities or plan.current_version != 8:
        raise MigrationSafetyError(
            "demo seeding requires a verified version-8 schema; "
            "run an explicitly targeted migration separately"
        )
    credentials = []
    created_tasks = 0
    with Session(engine) as db, db.begin():
        if engine.dialect.name == "postgresql":
            db.execute(text("SELECT pg_advisory_xact_lock(7318250)"))
        users = []
        for index, (email, role) in enumerate(ACCOUNTS):
            user = db.scalar(select(User).where(User.email == email))
            key = f"cykeen-demo-v1/user/{index}"
            if user is not None and user.demo_key != key:
                raise ValueError(f"Demo email collision: {email}. Existing account left unchanged.")
            if user is None:
                password = secrets.token_urlsafe(24)
                user = User(
                    email=email,
                    role=role,
                    demo_key=key,
                    password_hash=PASSWORD_HASHER.hash(password),
                )
                db.add(user)
                db.flush()
                credentials.append({"email": email, "password": password, "role": role})
            users.append(user)
        workspace = db.scalar(select(Workspace).where(Workspace.slug == "cykeen-demo-workspace"))
        if workspace is None:
            workspace = Workspace(
                id=1,
                name="CYKEEN Demo Workspace",
                slug="cykeen-demo-workspace",
                owner_user_id=users[0].id,
                created_by_id=users[0].id,
            )
            db.add(workspace)
            db.flush()
        for index, user in enumerate(users):
            membership = db.scalar(
                select(WorkspaceMembership).where(
                    WorkspaceMembership.workspace_id == workspace.id,
                    WorkspaceMembership.user_id == user.id,
                )
            )
            if membership is None:
                membership = WorkspaceMembership(
                    workspace_id=workspace.id,
                    user_id=user.id,
                    role="admin" if index == 0 else "member",
                )
                db.add(membership)
                db.add(
                    MembershipEvent(
                        workspace_id=workspace.id,
                        user_id=user.id,
                        actor_id=users[0].id,
                        kind="added",
                        new_role=membership.role,
                    )
                )
        categories = {}
        for name in sorted({scenario[1] for scenario in SCENARIOS}):
            category = db.scalar(
                select(Category).where(Category.workspace_id == workspace.id, Category.name == name)
            )
            if category is None:
                category = Category(workspace_id=workspace.id, name=name)
                db.add(category)
                db.flush()
            categories[name] = category.id
        today = utcnow().date()
        deadlines = [-3, 1, 3, -2, 5, 7, 0, 8, -1, 4, 10, -4]
        for index, (title, category, description) in enumerate(SCENARIOS):
            key = f"cykeen-demo-v1/task/{index + 1:02d}"
            if db.scalar(select(Task.id).where(Task.demo_key == key)) is not None:
                continue
            status = ("todo", "in_progress", "review", "done")[index % 4]
            assignee = users[1 + index % 3]
            task = Task(
                workspace_id=workspace.id,
                title=f"[DEMO] {title}",
                description=(
                    f"Seeded demonstration scenario, not an actual internship record. {description}"
                ),
                owner_id=users[0].id,
                assignee_id=assignee.id,
                category_id=categories[category],
                priority=("low", "medium", "high", "critical")[(index * 3) % 4],
                status=status,
                due_date=today + timedelta(days=deadlines[index]),
                demo_key=key,
            )
            db.add(task)
            db.flush()
            for kind, detail in [
                ("created", "Demonstration task created by seed script"),
                ("assigned", f"Demo assignment: {assignee.email}"),
            ]:
                db.add(
                    TaskActivity(
                        workspace_id=workspace.id,
                        task_id=task.id,
                        actor_id=users[0].id,
                        kind=kind,
                        detail=detail,
                    )
                )
            if status != "todo":
                db.add(
                    TaskActivity(
                        workspace_id=workspace.id,
                        task_id=task.id,
                        actor_id=users[0].id,
                        kind="status_changed",
                        detail=f"Demo scenario initialized: todo → {status}",
                    )
                )
            db.add(
                TaskComment(
                    workspace_id=workspace.id,
                    task_id=task.id,
                    author_id=assignee.id,
                    body=(
                        "Demonstration comment: I have reviewed the acceptance criteria "
                        "for this sample task."
                    ),
                )
            )
            created_tasks += 1
    return credentials, created_tasks


def main():
    path = Path(__file__).resolve().parents[1] / ".tools/demo-accounts.json"
    engine = make_engine(Settings().database_url)
    try:
        accounts, count = seed_demo(engine)
        if accounts:
            path.parent.mkdir(exist_ok=True)
            previous = json.loads(path.read_text()) if path.exists() else []
            known = {item["email"] for item in previous}
            previous.extend(item for item in accounts if item["email"] not in known)
            path.write_text(json.dumps(previous, indent=2))
        print(f"Demo seed complete: {len(accounts)} new accounts, {count} new tasks.")
        print("Seeded records are demonstration data, not actual internship records.")
        print(
            "Read .tools/demo-accounts.json locally for generated passwords; "
            "never commit or share it."
        )
        print("Reruns preserve existing account credentials and edited demonstration tasks.")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
