from pathlib import Path

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from backend.migration_safety import MigrationSafetyError
from backend.migrations import upgrade_schema
from backend.schema_v6 import (
    Category,
    Task,
    TaskActivity,
    TaskComment,
    User,
    Workspace,
    WorkspaceMembership,
)

pytestmark = [
    pytest.mark.postgres,
    pytest.mark.parametrize("postgres_engine", [6], indirect=True),
]
BASELINE = Path(__file__).resolve().parents[1] / "database/migrations/001_baseline.sql"


def reset_to_original(engine):
    with engine.begin() as conn:
        assert conn.scalar(text("SELECT current_schema()")).startswith("test_")
        for table in (
            "project_memberships",
            "projects",
            "workspace_invitations",
            "membership_events",
            "workspace_memberships",
            "workspaces",
            "task_activity",
            "task_comments",
            "sessions",
            "tasks",
            "users",
            "categories",
            "schema_migrations",
        ):
            conn.execute(text(f"DROP TABLE IF EXISTS {table} CASCADE"))
        conn.exec_driver_sql(BASELINE.read_text())
        conn.exec_driver_sql("ALTER TABLE users ADD COLUMN demo_key VARCHAR(80)")
        conn.exec_driver_sql("ALTER TABLE tasks ADD COLUMN demo_key VARCHAR(80)")
        conn.execute(
            text(
                "INSERT INTO users(id,email,password_hash,role,created_at) "
                "VALUES(1,'existing@example.test','preserved-hash','admin',CURRENT_TIMESTAMP)"
            )
        )
        conn.execute(
            text(
                "INSERT INTO users(id,email,password_hash,role,created_at,demo_key) VALUES "
                "(2,'member@example.test','member-hash','user',CURRENT_TIMESTAMP,NULL), "
                "(3,'admin@example.test','admin-hash','admin',CURRENT_TIMESTAMP,NULL), "
                "(10,'demo.admin@apexium.example','demo-admin-hash','admin',"
                "CURRENT_TIMESTAMP,:k0), "
                "(11,'demo.alex@apexium.example','demo-alex-hash','user',CURRENT_TIMESTAMP,:k1), "
                "(12,'demo.maya@apexium.example','demo-maya-hash','user',CURRENT_TIMESTAMP,:k2), "
                "(13,'demo.sam@apexium.example','demo-sam-hash','user',CURRENT_TIMESTAMP,:k3)"
            ),
            {f"k{i}": f"apexium-demo-v1/user/{i}" for i in range(4)},
        )
        conn.execute(text("INSERT INTO categories(id,name) VALUES(5,'Work')"))
        conn.execute(
            text(
                "INSERT INTO tasks(id,owner_id,category_id,title,status,created_at,"
                "updated_at,demo_key) "
                "VALUES(4,1,5,'Keep existing task','done',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,"
                "'apexium-demo-v1/task/01')"
            )
        )
        conn.exec_driver_sql(
            "CREATE TABLE task_comments (id SERIAL PRIMARY KEY, task_id INTEGER NOT NULL "
            "REFERENCES tasks(id) ON DELETE CASCADE, author_id INTEGER NOT NULL "
            "REFERENCES users(id) ON DELETE RESTRICT, body TEXT NOT NULL, "
            "created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        )
        conn.exec_driver_sql(
            "CREATE TABLE task_activity (id SERIAL PRIMARY KEY, task_id INTEGER NOT NULL "
            "REFERENCES tasks(id) ON DELETE CASCADE, actor_id INTEGER NOT NULL "
            "REFERENCES users(id) ON DELETE RESTRICT, kind VARCHAR(20) NOT NULL, "
            "detail VARCHAR(250) NOT NULL, created_at TIMESTAMPTZ NOT NULL "
            "DEFAULT CURRENT_TIMESTAMP)"
        )
        conn.execute(
            text(
                "INSERT INTO task_comments(id,task_id,author_id,body) VALUES(8,4,12,'Keep comment')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO task_activity(id,task_id,actor_id,kind,detail) "
                "VALUES(9,4,13,'created','Keep activity')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) "
                "VALUES(:token,1,:csrf,CURRENT_TIMESTAMP + INTERVAL '1 hour'), "
                "(:token2,10,:csrf2,CURRENT_TIMESTAMP + INTERVAL '1 hour')"
            ),
            {
                "token": "a" * 64,
                "csrf": "b" * 64,
                "token2": "c" * 64,
                "csrf2": "d" * 64,
            },
        )


def test_untracked_legacy_schema_is_not_implicitly_adopted(postgres_engine):
    reset_to_original(postgres_engine)
    with pytest.raises(MigrationSafetyError, match="implicit adoption"):
        upgrade_schema(postgres_engine, 1, target_version=5)
    with postgres_engine.connect() as conn:
        assert not inspect(conn).has_table("schema_migrations")
        assert not inspect(conn).has_table("workspaces")
        assert conn.scalar(text("SELECT title FROM tasks")) == "Keep existing task"
        assert conn.scalar(text("SELECT password_hash FROM users WHERE id=1")) == "preserved-hash"
        assert conn.scalar(text("SELECT body FROM task_comments")) == "Keep comment"
        assert conn.scalar(text("SELECT detail FROM task_activity")) == "Keep activity"


def test_owner_argument_does_not_authorize_untracked_adoption(postgres_engine):
    reset_to_original(postgres_engine)
    with pytest.raises(TypeError, match="target_version"):
        upgrade_schema(postgres_engine)
    with pytest.raises(MigrationSafetyError, match="implicit adoption"):
        upgrade_schema(postgres_engine, 999, target_version=5)
    with postgres_engine.connect() as conn:
        assert not inspect(conn).has_table("workspaces")
        assert conn.scalar(text("SELECT title FROM tasks")) == "Keep existing task"


def test_failed_migration_rolls_back_schema_and_data(postgres_engine, monkeypatch, tmp_path):
    from backend import migrations

    reset_to_original(postgres_engine)
    broken = tmp_path / "broken.sql"
    broken.write_text(migrations.MIGRATION.read_text() + "\nSELECT missing_upgrade_function();")
    monkeypatch.setattr(migrations, "MIGRATION", broken)
    with pytest.raises(MigrationSafetyError, match="implicit adoption"):
        upgrade_schema(postgres_engine, 1, target_version=5)
    assert "priority" not in {c["name"] for c in inspect(postgres_engine).get_columns("tasks")}
    with postgres_engine.connect() as conn:
        assert conn.scalar(text("SELECT title FROM tasks")) == "Keep existing task"
        assert conn.scalar(text("SELECT password_hash FROM users")) == "preserved-hash"


def test_failed_workspace_migration_rolls_back_v2_and_v3(postgres_engine, monkeypatch, tmp_path):
    from backend import migrations

    reset_to_original(postgres_engine)
    broken = tmp_path / "broken_workspaces.sql"
    broken.write_text(
        migrations.WORKSPACE_MIGRATION.read_text()
        + "\nSELECT missing_workspace_upgrade_function();"
    )
    monkeypatch.setattr(migrations, "WORKSPACE_MIGRATION", broken)
    with pytest.raises(MigrationSafetyError, match="implicit adoption"):
        upgrade_schema(postgres_engine, 1, target_version=5)
    assert "priority" not in {
        column["name"] for column in inspect(postgres_engine).get_columns("tasks")
    }
    with postgres_engine.connect() as connection:
        assert not inspect(connection).has_table("workspaces")
        assert connection.scalar(text("SELECT title FROM tasks")) == "Keep existing task"
        assert connection.scalar(text("SELECT password_hash FROM users")) == "preserved-hash"


def test_failed_invitation_migration_rolls_back_v4_and_can_retry(
    postgres_engine, monkeypatch, tmp_path
):
    from backend import migrations

    with Session(postgres_engine) as db, db.begin():
        owner = User(email="v4-owner@example.test", password_hash="preserve")
        db.add(owner)
        db.flush()
        workspace = Workspace(
            name="Preserve", slug="preserve", owner_user_id=owner.id, created_by_id=owner.id
        )
        db.add(workspace)
        db.flush()
        db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=owner.id, role="member"))
        db.flush()
        db.add(Task(workspace_id=workspace.id, owner_id=owner.id, title="Keep task"))
        owner_id, workspace_id = owner.id, workspace.id
    with postgres_engine.begin() as conn:
        conn.execute(text("ALTER TABLE tasks DROP CONSTRAINT fk_task_workspace_project"))
        conn.execute(text("ALTER TABLE tasks DROP COLUMN project_id"))
        conn.execute(text("DROP TABLE project_memberships"))
        conn.execute(text("DROP TABLE projects"))
        conn.execute(text("DROP TABLE workspace_invitations"))
        conn.execute(text("DROP INDEX ix_workspace_memberships_user_id"))
        conn.execute(text("DELETE FROM schema_migrations WHERE version IN (4,5,6)"))
    original = migrations.INVITATION_MIGRATION
    broken = tmp_path / "broken_invitations.sql"
    broken.write_text(original.read_text() + "\nSELECT missing_invitation_upgrade_function();")
    monkeypatch.setattr(migrations, "INVITATION_MIGRATION", broken)
    with pytest.raises(ProgrammingError):
        upgrade_schema(postgres_engine, target_version=5)
    with postgres_engine.connect() as conn:
        assert not inspect(conn).has_table("workspace_invitations")
        assert conn.execute(
            text("SELECT version FROM schema_migrations ORDER BY version")
        ).scalars().all() == [1, 2, 3]
        assert conn.scalar(text("SELECT count(*) FROM users WHERE id=:id"), {"id": owner_id}) == 1
        assert (
            conn.scalar(text("SELECT count(*) FROM workspaces WHERE id=:id"), {"id": workspace_id})
            == 1
        )
        assert (
            conn.scalar(
                text("SELECT count(*) FROM workspace_memberships WHERE workspace_id=:id"),
                {"id": workspace_id},
            )
            == 1
        )
        assert (
            conn.scalar(
                text("SELECT title FROM tasks WHERE workspace_id=:id"), {"id": workspace_id}
            )
            == "Keep task"
        )
    monkeypatch.setattr(migrations, "INVITATION_MIGRATION", original)
    assert upgrade_schema(postgres_engine, target_version=5) == [4, 5]
    assert upgrade_schema(postgres_engine, target_version=5) == []
    with postgres_engine.connect() as conn:
        assert conn.scalar(text("SELECT to_regclass('ix_workspace_memberships_user_id')"))


def _seed_v5_project_migration_data(engine):
    with Session(engine) as db, db.begin():
        owner = User(email="project-migration-owner@example.test", password_hash="preserved")
        member = User(email="project-migration-member@example.test", password_hash="preserved")
        db.add_all([owner, member])
        db.flush()
        workspace = Workspace(
            name="Migration workspace",
            slug="project-migration-workspace",
            owner_user_id=owner.id,
            created_by_id=owner.id,
        )
        db.add(workspace)
        db.flush()
        db.add_all(
            [
                WorkspaceMembership(workspace_id=workspace.id, user_id=owner.id, role="admin"),
                WorkspaceMembership(workspace_id=workspace.id, user_id=member.id, role="member"),
            ]
        )
        category = Category(workspace_id=workspace.id, name="Historical category")
        db.add(category)
        db.flush()
        task = Task(
            workspace_id=workspace.id,
            owner_id=member.id,
            category_id=category.id,
            title="Historical task",
            description="Keep every field",
            status="review",
            priority="critical",
        )
        db.add(task)
        db.flush()
        db.add_all(
            [
                TaskComment(
                    workspace_id=workspace.id,
                    task_id=task.id,
                    author_id=owner.id,
                    body="Historical comment",
                ),
                TaskActivity(
                    workspace_id=workspace.id,
                    task_id=task.id,
                    actor_id=owner.id,
                    kind="created",
                    detail="Historical activity",
                ),
            ]
        )
        identifiers = (workspace.id, owner.id, member.id, task.id, category.id)
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE tasks DROP CONSTRAINT fk_task_workspace_project"))
        conn.execute(text("ALTER TABLE tasks DROP COLUMN project_id"))
        conn.execute(text("DROP TABLE project_memberships"))
        conn.execute(text("DROP TABLE projects"))
        conn.execute(text("DELETE FROM schema_migrations WHERE version=6"))
    return identifiers


def test_project_v6_migration_preserves_data_and_is_repeatable(postgres_engine):
    identifiers = _seed_v5_project_migration_data(postgres_engine)
    assert upgrade_schema(postgres_engine, target_version=6) == [6]
    assert upgrade_schema(postgres_engine, target_version=6) == []
    workspace_id, owner_id, member_id, task_id, category_id = identifiers
    with postgres_engine.connect() as conn:
        assert conn.execute(
            text(
                "SELECT id,workspace_id,project_id,owner_id,category_id,title,description,"
                "status,priority FROM tasks"
            )
        ).one() == (
            task_id,
            workspace_id,
            None,
            member_id,
            category_id,
            "Historical task",
            "Keep every field",
            "review",
            "critical",
        )
        assert (
            conn.execute(text("SELECT body FROM task_comments")).scalar_one()
            == "Historical comment"
        )
        assert (
            conn.execute(text("SELECT detail FROM task_activity")).scalar_one()
            == "Historical activity"
        )
        assert (
            conn.execute(
                text("SELECT count(*) FROM workspace_memberships WHERE workspace_id=:id"),
                {"id": workspace_id},
            ).scalar_one()
            == 2
        )
        assert (
            conn.execute(
                text("SELECT count(*) FROM categories WHERE id=:id"), {"id": category_id}
            ).scalar_one()
            == 1
        )
        assert (
            conn.execute(
                text("SELECT count(*) FROM users WHERE id IN (:owner,:member)"),
                {"owner": owner_id, "member": member_id},
            ).scalar_one()
            == 2
        )
        assert conn.execute(
            text("SELECT version FROM schema_migrations ORDER BY version")
        ).scalars().all() == [1, 2, 3, 4, 5, 6]
        assert conn.execute(text("SELECT count(*) FROM projects")).scalar_one() == 0
        assert conn.execute(text("SELECT count(*) FROM project_memberships")).scalar_one() == 0


def test_failed_project_v6_migration_rolls_back_and_can_retry(
    postgres_engine, monkeypatch, tmp_path
):
    from backend import migrations

    _seed_v5_project_migration_data(postgres_engine)
    broken = tmp_path / "broken_projects.sql"
    broken.write_text(
        migrations.PROJECT_MIGRATION.read_text() + "\nSELECT missing_project_migration_function();"
    )
    original = migrations.PROJECT_MIGRATION
    monkeypatch.setattr(migrations, "PROJECT_MIGRATION", broken)
    with pytest.raises(ProgrammingError):
        upgrade_schema(postgres_engine, target_version=6)
    with postgres_engine.connect() as conn:
        assert not inspect(conn).has_table("projects")
        assert not inspect(conn).has_table("project_memberships")
        assert "project_id" not in {column["name"] for column in inspect(conn).get_columns("tasks")}
        assert conn.execute(
            text("SELECT version FROM schema_migrations ORDER BY version")
        ).scalars().all() == [1, 2, 3, 4, 5]
        assert conn.execute(text("SELECT title FROM tasks")).scalar_one() == "Historical task"
        assert (
            conn.execute(text("SELECT body FROM task_comments")).scalar_one()
            == "Historical comment"
        )
        assert (
            conn.execute(text("SELECT detail FROM task_activity")).scalar_one()
            == "Historical activity"
        )
    monkeypatch.setattr(migrations, "PROJECT_MIGRATION", original)
    assert upgrade_schema(postgres_engine, target_version=6) == [6]
    assert upgrade_schema(postgres_engine, target_version=6) == []
