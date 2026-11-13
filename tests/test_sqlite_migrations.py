import sqlite3
from datetime import date

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateTable

from backend import migrations
from backend.database import make_engine
from backend.migration_safety import MigrationSafetyError, checkpoint_metadata
from backend.migrations import upgrade_schema
from backend.schema_v6 import Task, User, Workspace, WorkspaceMembership

# ruff: noqa: E501 -- The legacy schema fixture is literal SQL.

V2 = """
CREATE TABLE users(id INTEGER PRIMARY KEY,email VARCHAR(254) UNIQUE NOT NULL,password_hash VARCHAR(255) NOT NULL,role VARCHAR(10) NOT NULL DEFAULT 'user',demo_key VARCHAR(80) UNIQUE,created_at DATETIME NOT NULL);
CREATE TABLE categories(id INTEGER PRIMARY KEY,name VARCHAR(60) NOT NULL UNIQUE);
CREATE TABLE tasks(id INTEGER PRIMARY KEY,owner_id INTEGER NOT NULL REFERENCES users(id),category_id INTEGER REFERENCES categories(id),title VARCHAR(200) NOT NULL,description TEXT NOT NULL DEFAULT '',status VARCHAR(20) NOT NULL DEFAULT 'todo',priority VARCHAR(10) NOT NULL DEFAULT 'medium',due_date DATE,assignee_id INTEGER REFERENCES users(id),demo_key VARCHAR(80) UNIQUE,created_at DATETIME NOT NULL,updated_at DATETIME NOT NULL);
CREATE TABLE sessions(token_hash VARCHAR(64) PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),csrf_token VARCHAR(64) NOT NULL,expires_at DATETIME NOT NULL);
CREATE TABLE task_comments(id INTEGER PRIMARY KEY,task_id INTEGER NOT NULL REFERENCES tasks(id),author_id INTEGER NOT NULL REFERENCES users(id),body TEXT NOT NULL,created_at DATETIME NOT NULL);
CREATE TABLE task_activity(id INTEGER PRIMARY KEY,task_id INTEGER NOT NULL REFERENCES tasks(id),actor_id INTEGER NOT NULL REFERENCES users(id),kind VARCHAR(20) NOT NULL,detail VARCHAR(250) NOT NULL,created_at DATETIME NOT NULL);
INSERT INTO users VALUES(4,'owner@example.test','hash','admin',NULL,CURRENT_TIMESTAMP);
INSERT INTO users VALUES(8,'demo.admin@apexium.example','preserved','admin','apexium-demo-v1/user/0',CURRENT_TIMESTAMP);
INSERT INTO categories VALUES(12,'Work');
INSERT INTO tasks(id,owner_id,category_id,title,description,status,priority,created_at,updated_at) VALUES(21,4,12,'Keep task','detail','done','high',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
INSERT INTO sessions VALUES('token-hash',4,'csrf-hash',CURRENT_TIMESTAMP);
INSERT INTO task_comments VALUES(31,21,8,'keep comment',CURRENT_TIMESTAMP);
INSERT INTO task_activity VALUES(41,21,8,'created','keep event',CURRENT_TIMESTAMP);
"""


def make_v2(path):
    conn = sqlite3.connect(path)
    conn.executescript(V2)
    conn.close()


def downgrade_projects_for_test(engine):
    """Return an initialized disposable database to its exact pre-project shape."""
    raw = engine.raw_connection()
    try:
        raw.execute("PRAGMA foreign_keys=OFF")
        raw.execute("BEGIN IMMEDIATE")
        ddl = str(CreateTable(checkpoint_metadata(5).tables["tasks"]).compile(engine))
        raw.execute(ddl.replace("CREATE TABLE tasks (", "CREATE TABLE tasks_v5 (", 1))
        raw.execute("""INSERT INTO tasks_v5
            (id,workspace_id,owner_id,category_id,title,description,status,priority,due_date,
             assignee_id,demo_key,created_at,updated_at)
            SELECT id,workspace_id,owner_id,category_id,title,description,status,priority,due_date,
                   assignee_id,demo_key,created_at,updated_at FROM tasks""")
        raw.execute("DROP TABLE tasks")
        raw.execute("ALTER TABLE tasks_v5 RENAME TO tasks")
        for ddl in (
            "CREATE INDEX ix_tasks_owner_created ON tasks(owner_id,created_at)",
            "CREATE INDEX ix_tasks_category ON tasks(category_id)",
            "CREATE INDEX ix_tasks_assignee ON tasks(assignee_id)",
            "CREATE INDEX ix_tasks_due_date ON tasks(due_date)",
        ):
            raw.execute(ddl)
        raw.execute("DROP TABLE project_memberships")
        raw.execute("DROP TABLE projects")
        raw.execute("DELETE FROM schema_migrations WHERE version=6")
        raw.commit()
        raw.execute("PRAGMA foreign_keys=ON")
    except BaseException:
        raw.rollback()
        raw.execute("PRAGMA foreign_keys=ON")
        raise
    finally:
        raw.close()


def test_sqlite_untracked_v2_is_not_implicitly_adopted(tmp_path):
    path = tmp_path / "v2.sqlite"
    make_v2(path)
    engine = make_engine(f"sqlite:///{path}")
    before = path.read_bytes()
    with pytest.raises(MigrationSafetyError, match="implicit adoption"):
        upgrade_schema(engine, 4, target_version=6)
    assert path.read_bytes() == before
    with engine.connect() as db:
        assert db.scalar(text("SELECT title FROM tasks WHERE id=21")) == "Keep task"
        assert db.scalar(text("SELECT email FROM users WHERE id=8")) == "demo.admin@apexium.example"
    engine.dispose()


def test_sqlite_owner_argument_cannot_authorize_untracked_adoption(tmp_path):
    path = tmp_path / "v2.sqlite"
    make_v2(path)
    engine = make_engine(f"sqlite:///{path}")
    with pytest.raises(TypeError, match="target_version"):
        upgrade_schema(engine)
    with pytest.raises(MigrationSafetyError, match="implicit adoption"):
        upgrade_schema(engine, 99, target_version=6)
    with engine.connect() as db:
        assert "workspace_id" not in {c[1] for c in db.execute(text("PRAGMA table_info(tasks)"))}
        assert db.scalar(text("SELECT title FROM tasks WHERE id=21")) == "Keep task"


def test_sqlite_untracked_collision_fixture_is_not_rebuilt(tmp_path):
    path = tmp_path / "collision.sqlite"
    conn = sqlite3.connect(path)
    conn.executescript(
        V2
        + """
    INSERT INTO users VALUES(9,'demo.admin@cykeen.example','other','user',NULL,CURRENT_TIMESTAMP);
    """
    )
    conn.close()
    engine = make_engine(f"sqlite:///{path}")
    with pytest.raises(MigrationSafetyError, match="implicit adoption"):
        upgrade_schema(engine, 4, target_version=6)
    with engine.connect() as db:
        assert "workspace_id" not in {c[1] for c in db.execute(text("PRAGMA table_info(tasks)"))}
        assert db.scalar(text("SELECT count(*) FROM users")) == 3
        assert db.scalar(text("SELECT title FROM tasks WHERE id=21")) == "Keep task"


def test_sqlite_v3_to_v4_adds_invitations_without_changing_workspace_data(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'v3.sqlite'}")
    assert upgrade_schema(engine, target_version=6) == [1, 2, 3, 4, 5, 6]
    with Session(engine) as db, db.begin():
        user = User(email="owner@example.test", password_hash="fixture-only")
        db.add(user)
        db.flush()
        workspace = Workspace(
            name="Preserved workspace",
            slug="preserved-workspace",
            owner_user_id=user.id,
            created_by_id=user.id,
        )
        db.add(workspace)
        db.flush()
        db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=user.id, role="member"))
        workspace_id = workspace.id
    downgrade_projects_for_test(engine)
    with engine.begin() as db:
        db.exec_driver_sql("DROP TABLE workspace_invitations")
        db.exec_driver_sql("DROP INDEX ix_workspace_memberships_user_id")
        db.execute(text("DELETE FROM schema_migrations WHERE version IN (4,5,6)"))
    assert upgrade_schema(engine, target_version=6) == [4, 5, 6]
    assert upgrade_schema(engine, target_version=6) == []
    with engine.connect() as db:
        assert db.scalar(text("SELECT count(*) FROM users")) == 1
        assert db.scalar(text("SELECT count(*) FROM workspaces")) == 1
        assert (
            db.scalar(
                text("SELECT count(*) FROM workspace_memberships WHERE workspace_id=:id"),
                {"id": workspace_id},
            )
            == 1
        )
        assert db.execute(text("PRAGMA foreign_key_check")).all() == []
        assert db.scalar(text("SELECT count(*) FROM schema_migrations WHERE version=4")) == 1


def test_failed_sqlite_invitation_migration_rolls_back_and_can_retry(tmp_path, monkeypatch):
    from backend import migrations

    engine = make_engine(f"sqlite:///{tmp_path / 'v4-rollback.sqlite'}")
    assert upgrade_schema(engine, target_version=6) == [1, 2, 3, 4, 5, 6]
    with Session(engine) as db, db.begin():
        owner = User(email="rollback-owner@example.test", password_hash="preserve")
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
    downgrade_projects_for_test(engine)
    with engine.begin() as conn:
        conn.exec_driver_sql("DROP TABLE workspace_invitations")
        conn.exec_driver_sql("DROP INDEX ix_workspace_memberships_user_id")
        conn.execute(text("DELETE FROM schema_migrations WHERE version IN (4,5,6)"))
    original = migrations.CreateIndex

    def fail_invitation_index(index):
        if index.name == "uq_pending_workspace_invitee":
            raise RuntimeError("injected v4 index failure")
        return original(index)

    monkeypatch.setattr(migrations, "CreateIndex", fail_invitation_index)
    with pytest.raises(RuntimeError, match="injected v4"):
        upgrade_schema(engine, target_version=6)
    with engine.connect() as conn:
        assert (
            conn.scalar(
                text(
                    "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='workspace_invitations'"
                )
            )
            == 0
        )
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
        assert conn.exec_driver_sql("PRAGMA foreign_key_check").all() == []
    monkeypatch.setattr(migrations, "CreateIndex", original)
    assert upgrade_schema(engine, target_version=6) == [4, 5, 6]
    assert upgrade_schema(engine, target_version=6) == []
    with engine.connect() as conn:
        assert (
            conn.scalar(
                text(
                    "SELECT count(*) FROM sqlite_master "
                    "WHERE type='index' AND name='ix_workspace_memberships_user_id'"
                )
            )
            == 1
        )


def make_v5_with_project_history(engine):
    assert upgrade_schema(engine, target_version=6) == [1, 2, 3, 4, 5, 6]
    with Session(engine) as db, db.begin():
        owner = User(email="projects-owner@example.test", password_hash="preserved")
        db.add(owner)
        db.flush()
        workspace = Workspace(
            name="Projects workspace",
            slug="projects-workspace",
            owner_user_id=owner.id,
            created_by_id=owner.id,
        )
        db.add(workspace)
        db.flush()
        db.add(WorkspaceMembership(workspace_id=workspace.id, user_id=owner.id, role="admin"))
        db.flush()
        from backend.schema_v6 import Category, Task, TaskActivity, TaskComment

        category = Category(workspace_id=workspace.id, name="Existing")
        db.add(category)
        db.flush()
        task = Task(
            workspace_id=workspace.id,
            owner_id=owner.id,
            category_id=category.id,
            title="Historical task",
            description="preserve me",
            status="review",
            priority="critical",
            due_date=date(2030, 1, 2),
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
    downgrade_projects_for_test(engine)


def test_sqlite_v6_projects_migration_preserves_task_history_and_is_repeatable(tmp_path):
    from sqlalchemy import text

    engine = make_engine(f"sqlite:///{tmp_path / 'projects-v5.sqlite'}")
    make_v5_with_project_history(engine)
    with engine.connect() as conn:
        before = {
            table: conn.execute(text(f'SELECT * FROM "{table}" ORDER BY id')).all()
            for table in ("tasks", "task_comments", "task_activity", "categories")
        }
        before_task_columns = [row[1] for row in conn.execute(text("PRAGMA table_info(tasks)"))]
    assert upgrade_schema(engine, target_version=6) == [6]
    assert upgrade_schema(engine, target_version=6) == []
    with engine.connect() as conn:
        for table, rows in before.items():
            if table == "tasks":
                assert conn.execute(text("SELECT project_id FROM tasks")).scalar_one() is None
                after_columns = [row[1] for row in conn.execute(text("PRAGMA table_info(tasks)"))]
                after_task = dict(
                    zip(after_columns, conn.execute(text("SELECT * FROM tasks")).one(), strict=True)
                )
                before_task = dict(zip(before_task_columns, rows[0], strict=True))
                assert {
                    key: value for key, value in after_task.items() if key != "project_id"
                } == before_task
            else:
                assert conn.execute(text(f'SELECT * FROM "{table}" ORDER BY id')).all() == rows
        assert conn.execute(text("PRAGMA foreign_keys")).scalar_one() == 1
        assert conn.execute(text("PRAGMA foreign_key_check")).all() == []
        assert conn.execute(
            text("SELECT version FROM schema_migrations ORDER BY version")
        ).scalars().all() == [1, 2, 3, 4, 5, 6]
    engine.dispose()


def test_failed_sqlite_v6_migration_rolls_back_and_can_retry(tmp_path, monkeypatch):
    engine = make_engine(f"sqlite:///{tmp_path / 'projects-rollback.sqlite'}")
    make_v5_with_project_history(engine)
    original = migrations.CreateIndex

    def fail_project_index(index):
        if index.name == "ix_projects_workspace_status":
            raise RuntimeError("injected v6 project index failure")
        return original(index)

    monkeypatch.setattr(migrations, "CreateIndex", fail_project_index)
    with pytest.raises(RuntimeError, match="injected v6"):
        upgrade_schema(engine, target_version=6)
    with engine.connect() as conn:
        assert not {"projects", "project_memberships"} & set(
            conn.execute(text("SELECT name FROM sqlite_master WHERE type='table'")).scalars()
        )
        assert "project_id" not in {
            row[1] for row in conn.execute(text("PRAGMA table_info(tasks)"))
        }
        assert conn.execute(
            text("SELECT version FROM schema_migrations ORDER BY version")
        ).scalars().all() == [
            1,
            2,
            3,
            4,
            5,
        ]
        assert conn.execute(text("SELECT title FROM tasks")).scalar_one() == "Historical task"
        assert (
            conn.execute(text("SELECT body FROM task_comments")).scalar_one()
            == "Historical comment"
        )
        assert (
            conn.execute(text("SELECT detail FROM task_activity")).scalar_one()
            == "Historical activity"
        )
        assert conn.execute(text("PRAGMA foreign_keys")).scalar_one() == 1
        assert conn.execute(text("PRAGMA foreign_key_check")).all() == []
    monkeypatch.setattr(migrations, "CreateIndex", original)
    assert upgrade_schema(engine, target_version=6) == [6]
    assert upgrade_schema(engine, target_version=6) == []
    engine.dispose()
