"""Foundation parity on fresh SQLite files and a newly initialized PG cluster.

Never uses Settings, .env, TEST_DATABASE_URL, or an existing PostgreSQL server.
"""

# ruff: noqa: E501 -- Synthetic SQL statements remain readable as complete clauses.

import os
import socket
import subprocess
import tempfile
import time
import uuid
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import DBAPIError

from backend.database import make_engine
from backend.migration_safety import MigrationSafetyError, plan_migrations
from backend.migrations import upgrade_schema
from backend.project_foundation import FoundationBackfill


@pytest.fixture(scope="session")
def disposable_pg_url(request):
    # This fixture is imported by several test modules. Their fixture definitions
    # must delegate to one owner instead of starting one cluster per import.
    return request.getfixturevalue("owned_postgres_url")


@contextmanager
def disposable_postgres():
    binaries = Path(os.environ.get("CYKEEN_TEST_PG_BIN", ".tools/postgresql/pgsql/bin")).resolve()
    suffix = ".exe" if os.name == "nt" else ""
    initdb, pg_ctl = (binaries / (name + suffix) for name in ("initdb", "pg_ctl"))
    if not initdb.is_file() or not pg_ctl.is_file():
        pytest.skip("disposable PostgreSQL verification needs initdb/pg_ctl binaries")
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0

    def run(arguments):
        output = root / f"{Path(arguments[0]).stem}.log"
        # Native PostgreSQL helpers can leave inherited Windows pipe handles
        # open after their parent exits. A file captures diagnostics without
        # making completion depend on EOF from every descendant process.
        with output.open("w", encoding="utf-8") as command_log:
            result = subprocess.run(
                [str(a) for a in arguments],
                stdin=subprocess.DEVNULL,
                stdout=command_log,
                stderr=subprocess.STDOUT,
                creationflags=flags,
                timeout=60,
            )
        assert result.returncode == 0, output.read_text(encoding="utf-8", errors="replace")

    with tempfile.TemporaryDirectory(prefix="cykeen_foundation_pg_") as directory:
        root = Path(directory)
        data = root / "data"
        with socket.socket() as reservation:
            reservation.bind(("127.0.0.1", 0))
            port = reservation.getsockname()[1]
        run(
            [
                initdb,
                "-D",
                data,
                "-U",
                "cykeen_foundation_test",
                "-A",
                "trust",
                "--no-locale",
                "--encoding=UTF8",
            ]
        )
        started = False
        try:
            # Direct launch also works under Windows restricted tokens, where
            # pg_ctl start's attempt to restrict an already restricted token fails.
            log = (root / "server.log").open("w")
            process = subprocess.Popen(
                [
                    str(binaries / ("postgres" + suffix)),
                    "-D",
                    str(data),
                    "-h",
                    "127.0.0.1",
                    "-p",
                    str(port),
                    # Every client uses loopback TCP. Debian's default Unix
                    # socket directory belongs to postgres, not this test user.
                    "-c",
                    "unix_socket_directories=",
                ],
                stdout=log,
                stderr=subprocess.STDOUT,
                creationflags=flags,
            )
            started = True
            deadline = time.monotonic() + 20
            while True:
                if process.poll() is not None:
                    log.close()
                    pytest.fail((root / "server.log").read_text())
                pidfile = data / "postmaster.pid"
                if pidfile.exists():
                    lines = pidfile.read_text().splitlines()
                    if len(lines) >= 8 and lines[7].strip() == "ready":
                        assert int(lines[0]) == process.pid
                        break
                assert time.monotonic() < deadline, "new disposable PostgreSQL startup timed out"
                time.sleep(0.1)
            url = f"postgresql+psycopg://cykeen_foundation_test@127.0.0.1:{port}/postgres"
            control = make_engine(url)
            try:
                with control.connect() as connection:
                    actual = connection.scalar(text("SELECT current_setting('data_directory')"))
                    assert Path(actual).resolve() == data.resolve()
            finally:
                control.dispose()
            yield url
        finally:
            if started:
                if process.poll() is None:
                    run([pg_ctl, "-D", data, "-m", "fast", "-w", "stop"])
                process.wait(timeout=20)
                log.close()


@pytest.fixture(params=["sqlite", "postgresql"])
def foundation_engine(request, tmp_path):
    if request.param == "sqlite":
        engine = make_engine(f"sqlite:///{tmp_path / 'foundation.sqlite'}")
        yield engine
        engine.dispose()
        return
    url = request.getfixturevalue("disposable_pg_url")
    schema = "foundation_" + uuid.uuid4().hex
    control = create_engine(url)
    with control.begin() as connection:
        connection.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
    engine = create_engine(url, connect_args={"options": f"-csearch_path={schema}"})
    try:
        yield engine
    finally:
        engine.dispose()
        with control.begin() as connection:
            connection.exec_driver_sql(f'DROP SCHEMA "{schema}" CASCADE')
        control.dispose()


def execute(connection, statement, **parameters):
    return connection.execute(text(statement), parameters)


def populate_workspace(engine):
    with engine.begin() as connection:
        for uid in (1, 2, 3):
            execute(
                connection,
                "INSERT INTO users(id,email,password_hash,created_at) "
                "VALUES(:id,:email,'synthetic-not-a-password',CURRENT_TIMESTAMP)",
                id=uid,
                email=f"user{uid}@example.test",
            )
        execute(
            connection,
            "INSERT INTO workspaces(id,name,slug,owner_user_id,created_by_id,"
            "created_at,updated_at) VALUES(1,'Synthetic','synthetic',1,1,"
            "CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        )
        for uid in (1, 2):
            execute(
                connection,
                "INSERT INTO workspace_memberships(workspace_id,user_id,role,"
                "created_at) VALUES(1,:id,'member',CURRENT_TIMESTAMP)",
                id=uid,
            )


def create_project(connection, pid=10, creator=1):
    execute(
        connection,
        "INSERT INTO projects(id,workspace_id,name,created_by_id,owner_user_id) "
        "VALUES(:id,1,'Synthetic project',:creator,:creator)",
        id=pid,
        creator=creator,
    )
    execute(
        connection,
        "INSERT INTO project_memberships(workspace_id,project_id,user_id,role,"
        "created_at) VALUES(1,:id,:creator,'member',CURRENT_TIMESTAMP)",
        id=pid,
        creator=creator,
    )


def create_task(connection, tid=20, linked=True):
    execute(
        connection,
        "INSERT INTO tasks(id,workspace_id,owner_id,title,project_id,"
        "ever_project_linked,created_at,updated_at) "
        "VALUES(:id,1,1,'Synthetic task',:project,:retained,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        id=tid,
        project=10 if linked else None,
        retained=linked,
    )


def assert_rejected(engine, statement, **parameters):
    with pytest.raises(DBAPIError), engine.begin() as connection:
        execute(connection, statement, **parameters)


def state(engine):
    with engine.connect() as connection:
        return {
            table: connection.execute(text(f'SELECT * FROM "{table}" ORDER BY 1')).all()
            for table in sorted(inspect(connection).get_table_names())
        }


def test_fresh_and_upgrade_schema_parity(foundation_engine):
    engine = foundation_engine
    assert upgrade_schema(engine, target_version=5) == [1, 2, 3, 4, 5]
    assert "projects" not in inspect(engine).get_table_names()
    assert upgrade_schema(engine, target_version=7) == [6, 7]
    assert upgrade_schema(engine, target_version=7) == []
    assert not plan_migrations(engine, target_version=7).incompatibilities
    assert "project_events" in inspect(engine).get_table_names()


def test_fresh_seven_owner_creation_and_deferred_commit(foundation_engine):
    engine = foundation_engine
    upgrade_schema(engine, target_version=7)
    populate_workspace(engine)
    before = state(engine)
    assert_rejected(
        engine,
        "INSERT INTO projects(id,workspace_id,name,created_by_id,owner_user_id) "
        "VALUES(10,1,'Missing membership',1,1)",
    )
    assert state(engine) == before
    with engine.begin() as connection:
        create_project(connection)
    with engine.connect() as connection:
        assert execute(
            connection, "SELECT kind,actor_id,subject_user_id FROM project_events"
        ).one() == ("created", 1, 1)
    assert_rejected(engine, "UPDATE projects SET owner_user_id=NULL")
    assert_rejected(engine, "DELETE FROM project_memberships WHERE project_id=10")
    assert_rejected(engine, "DELETE FROM workspace_memberships WHERE user_id=1")
    assert_rejected(engine, "UPDATE projects SET created_by_id=2")
    assert_rejected(engine, "DELETE FROM projects")


def test_active_creator_and_single_owner_transfer_while_archived(foundation_engine):
    engine = foundation_engine
    upgrade_schema(engine, target_version=7)
    populate_workspace(engine)
    assert_rejected(
        engine,
        "INSERT INTO projects(id,workspace_id,name,created_by_id,owner_user_id) "
        "VALUES(10,1,'Inactive creator',3,3)",
    )
    assert_rejected(
        engine,
        "INSERT INTO projects(id,workspace_id,name,created_by_id,owner_user_id) "
        "VALUES(10,1,'Wrong initial owner',1,2)",
    )
    with engine.begin() as connection:
        create_project(connection)
        execute(connection, "UPDATE projects SET status='archived',archived_at=CURRENT_TIMESTAMP")
        execute(
            connection,
            "INSERT INTO project_memberships(workspace_id,project_id,user_id,role,"
            "created_at) VALUES(1,10,2,'manager',CURRENT_TIMESTAMP)",
        )
        execute(connection, "UPDATE projects SET owner_user_id=2 WHERE id=10")
    with engine.connect() as connection:
        assert execute(connection, "SELECT owner_user_id,created_by_id FROM projects").one() == (
            2,
            1,
        )
        assert (
            execute(connection, "SELECT role FROM project_memberships WHERE user_id=1").scalar()
            == "member"
        )
    assert_rejected(engine, "UPDATE projects SET archived_at=NULL")
    assert_rejected(engine, "UPDATE projects SET status='completed'")
    assert_rejected(engine, "UPDATE projects SET access_mode='secret'")
    with engine.begin() as connection:
        execute(connection, "UPDATE projects SET access_mode='restricted'")
        execute(connection, "UPDATE projects SET access_mode='workspace'")
        execute(connection, "UPDATE projects SET status='active',archived_at=NULL")
    assert state(engine)["project_memberships"]  # Mode changes preserve memberships/roles.


def test_retention_after_detachment_and_child_history_protection(foundation_engine):
    engine = foundation_engine
    upgrade_schema(engine, target_version=7)
    populate_workspace(engine)
    with engine.begin() as connection:
        create_project(connection)
        create_task(connection)
        create_task(connection, 21, linked=False)
        execute(
            connection,
            "INSERT INTO task_comments(id,workspace_id,task_id,author_id,body,created_at) "
            "VALUES(30,1,20,1,'Synthetic comment',CURRENT_TIMESTAMP)",
        )
        execute(
            connection,
            "INSERT INTO task_activity(id,workspace_id,task_id,actor_id,kind,detail,created_at) "
            "VALUES(40,1,20,1,'created','Synthetic event',CURRENT_TIMESTAMP)",
        )
        execute(connection, "UPDATE tasks SET project_id=NULL WHERE id=20")
    for statement in (
        "UPDATE tasks SET ever_project_linked=false WHERE id=20",
        "DELETE FROM tasks WHERE id=20",
        "DELETE FROM task_comments WHERE id=30",
        "DELETE FROM task_activity WHERE id=40",
        "UPDATE task_comments SET task_id=21 WHERE id=30",
        "UPDATE task_activity SET task_id=21 WHERE id=40",
        "DELETE FROM users WHERE id=1",
    ):
        before = state(engine)
        assert_rejected(engine, statement)
        assert state(engine) == before
    with engine.begin() as connection:
        execute(connection, "DELETE FROM tasks WHERE id=21")


def test_event_payload_and_immutability(foundation_engine):
    engine = foundation_engine
    upgrade_schema(engine, target_version=7)
    populate_workspace(engine)
    with engine.begin() as connection:
        create_project(connection)
        execute(
            connection,
            "INSERT INTO project_events(workspace_id,project_id,actor_id,kind,old_value,"
            "new_value) VALUES(1,10,2,'access_mode_changed','workspace','restricted')",
        )
        execute(connection, "DELETE FROM workspace_memberships WHERE user_id=2")
        execute(
            connection,
            "INSERT INTO project_events(workspace_id,project_id,actor_id,kind,"
            "subject_user_id,new_value) VALUES(1,10,1,'member_added',3,'member')",
        )
    assert_rejected(engine, "DELETE FROM users WHERE id=2")
    assert_rejected(engine, "DELETE FROM users WHERE id=3")
    for statement in (
        "UPDATE project_events SET actor_id=2",
        "DELETE FROM project_events",
        "INSERT INTO project_events(workspace_id,project_id,actor_id,kind) VALUES(1,10,1,'unknown')",
        "INSERT INTO project_events(workspace_id,project_id,actor_id,kind) VALUES(1,10,1,'member_added')",
        "INSERT INTO project_events(workspace_id,project_id,actor_id,kind,old_value,new_value) "
        "VALUES(1,10,1,'access_mode_changed','private information','restricted')",
        "INSERT INTO project_events(workspace_id,project_id,actor_id,kind,subject_user_id) "
        "VALUES(999,10,1,'created',1)",
    ):
        assert_rejected(engine, statement)


def test_existing_six_requires_explicit_history_and_owner_inputs(foundation_engine):
    engine = foundation_engine
    upgrade_schema(engine, target_version=6)
    populate_workspace(engine)
    with engine.begin() as connection:
        execute(
            connection,
            "INSERT INTO projects(id,workspace_id,name,created_by_id,created_at,updated_at) "
            "VALUES(10,1,'Existing',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        )
        execute(
            connection,
            "INSERT INTO project_memberships(workspace_id,project_id,user_id,role,created_at) "
            "VALUES(1,10,2,'manager',CURRENT_TIMESTAMP)",
        )
        execute(
            connection,
            "INSERT INTO tasks(id,workspace_id,owner_id,title,created_at,updated_at) "
            "VALUES(20,1,1,'Detached history',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        )
        execute(
            connection,
            "INSERT INTO task_comments(id,workspace_id,task_id,author_id,body,created_at) "
            "VALUES(30,1,20,1,'Preserve comment',CURRENT_TIMESTAMP)",
        )
        execute(
            connection,
            "INSERT INTO task_activity(id,workspace_id,task_id,actor_id,kind,detail,created_at) "
            "VALUES(40,1,20,1,'created','Preserve activity',CURRENT_TIMESTAMP)",
        )
    before = state(engine)
    assert plan_migrations(engine, target_version=7).incompatibilities
    with pytest.raises(MigrationSafetyError, match="approved"):
        upgrade_schema(engine, target_version=7)
    assert state(engine) == before
    incomplete = FoundationBackfill("synthetic approval", 1, owners={10: 2})
    assert plan_migrations(
        engine, target_version=7, foundation_backfill=incomplete
    ).incompatibilities
    invalid_owner = FoundationBackfill(
        "creator is not an approved eligible project member",
        1,
        owners={10: 1},
        retained_task_ids=frozenset({20}),
    )
    with pytest.raises(MigrationSafetyError, match="eligible"):
        upgrade_schema(engine, target_version=7, foundation_backfill=invalid_owner)
    assert state(engine) == before
    approved = FoundationBackfill(
        "synthetic explicit mapping", 1, owners={10: 2}, retained_task_ids=frozenset({20})
    )
    assert not plan_migrations(
        engine, target_version=7, foundation_backfill=approved
    ).incompatibilities
    with engine.connect() as connection:
        original_rows = {
            table: [
                dict(r)
                for r in connection.execute(text(f'SELECT * FROM "{table}" ORDER BY 1')).mappings()
            ]
            for table in before
        }
    assert upgrade_schema(engine, target_version=7, foundation_backfill=approved) == [7]
    with engine.connect() as connection:
        for table, rows in original_rows.items():
            after = connection.execute(text(f'SELECT * FROM "{table}" ORDER BY 1')).mappings().all()
            if table == "schema_migrations":
                after = after[:-1]
            assert [
                {key: row[key] for key in previous}
                for previous, row in zip(rows, after, strict=True)
            ] == rows
        assert execute(connection, "SELECT owner_user_id,created_by_id FROM projects").one() == (
            2,
            1,
        )
        assert execute(connection, "SELECT ever_project_linked FROM tasks WHERE id=20").scalar()
        assert execute(connection, "SELECT kind,new_value FROM project_events").one() == (
            "migration_backfill",
            "approved_owner_mapping",
        )
    assert_rejected(engine, "DELETE FROM tasks WHERE id=20")


def test_transaction_rolls_back_foundation_failure(foundation_engine, monkeypatch):
    from backend import project_foundation

    engine = foundation_engine
    upgrade_schema(engine, target_version=6)
    before = state(engine)
    if engine.dialect.name == "sqlite":
        monkeypatch.setattr(
            project_foundation,
            "install_sqlite_guards",
            lambda c: (_ for _ in ()).throw(RuntimeError("synthetic late failure")),
        )
    else:
        original = project_foundation.pg_guard_sql
        monkeypatch.setattr(
            project_foundation,
            "pg_guard_sql",
            lambda: original() + "\nSELECT nonexistent_synthetic_function();",
        )
    with pytest.raises((RuntimeError, DBAPIError)):
        upgrade_schema(engine, target_version=7)
    assert state(engine) == before
    assert "project_events" not in inspect(engine).get_table_names()


def test_sqlite_replace_and_pg_truncate(foundation_engine):
    engine = foundation_engine
    upgrade_schema(engine, target_version=7)
    populate_workspace(engine)
    with engine.begin() as connection:
        create_project(connection)
        create_task(connection)
        create_task(connection, tid=21, linked=False)
        execute(connection, "UPDATE tasks SET demo_key='synthetic-retained-key' WHERE id=20")
        for cid, task in ((30, 20), (31, 21)):
            execute(
                connection,
                "INSERT INTO task_comments(id,workspace_id,task_id,author_id,body,created_at) "
                "VALUES(:id,1,:task,1,'Synthetic',CURRENT_TIMESTAMP)",
                id=cid,
                task=task,
            )
            execute(
                connection,
                "INSERT INTO task_activity(id,workspace_id,task_id,actor_id,kind,detail,created_at) "
                "VALUES(:id,1,:task,1,'created','Synthetic',CURRENT_TIMESTAMP)",
                id=cid,
                task=task,
            )
    if engine.dialect.name == "postgresql":
        for table in (
            "projects",
            "tasks",
            "task_comments",
            "task_activity",
            "project_events",
            "membership_events",
        ):
            assert_rejected(engine, f"TRUNCATE {table} CASCADE")
        return
    for recursive in (0, 1):
        with engine.begin() as connection:
            connection.exec_driver_sql(f"PRAGMA recursive_triggers={recursive}")
        assert_rejected(
            engine,
            "INSERT OR REPLACE INTO tasks(id,workspace_id,owner_id,title,"
            "created_at,updated_at) VALUES(20,1,1,'Replacement',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        )
        assert_rejected(
            engine,
            "INSERT OR REPLACE INTO projects(id,workspace_id,name,created_by_id,"
            "owner_user_id) VALUES(10,1,'Replacement',1,1)",
        )
        assert_rejected(
            engine,
            "INSERT OR REPLACE INTO project_events(id,workspace_id,project_id,"
            "actor_id,kind,subject_user_id) VALUES(1,1,10,1,'created',1)",
        )
        assert_rejected(engine, "UPDATE OR REPLACE tasks SET id=20 WHERE id=21")
        assert_rejected(
            engine, "UPDATE OR REPLACE tasks SET demo_key='synthetic-retained-key' WHERE id=21"
        )
        assert_rejected(
            engine,
            "INSERT OR REPLACE INTO tasks(id,workspace_id,owner_id,title,demo_key,"
            "created_at,updated_at) VALUES(99,1,1,'Replacement','synthetic-retained-key',"
            "CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        )
        for table in ("task_comments", "task_activity"):
            assert_rejected(engine, f"UPDATE OR REPLACE {table} SET id=30 WHERE id=31")
        assert_rejected(
            engine,
            "INSERT OR REPLACE INTO task_comments(id,workspace_id,task_id,author_id,"
            "body,created_at) VALUES(30,1,21,1,'Replacement',CURRENT_TIMESTAMP)",
        )
        assert_rejected(
            engine,
            "INSERT OR REPLACE INTO task_activity(id,workspace_id,task_id,actor_id,"
            "kind,detail,created_at) VALUES(30,1,21,1,'created','Replacement',CURRENT_TIMESTAMP)",
        )


def test_bulk_association_marker_and_upsert_safety(foundation_engine):
    engine = foundation_engine
    upgrade_schema(engine, target_version=7)
    populate_workspace(engine)
    with engine.begin() as connection:
        create_project(connection)
        create_task(connection, 20, linked=False)
        create_task(connection, 21, linked=False)
        create_task(connection, 22, linked=False)
    statement = "UPDATE tasks SET project_id=10 WHERE id IN (20,21)"
    if engine.dialect.name == "sqlite":
        before = state(engine)
        assert_rejected(engine, statement)
        assert state(engine) == before
        statement = "UPDATE tasks SET project_id=10,ever_project_linked=true WHERE id IN (20,21)"
    with engine.begin() as connection:
        execute(connection, statement)
    before = state(engine)
    assert_rejected(
        engine, "UPDATE tasks SET project_id=NULL,ever_project_linked=false WHERE id IN (20,21)"
    )
    assert_rejected(engine, "DELETE FROM tasks")
    assert_rejected(
        engine,
        "INSERT INTO tasks(id,workspace_id,owner_id,title,ever_project_linked,"
        "created_at,updated_at) VALUES(20,1,1,'Upsert',false,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP) "
        "ON CONFLICT(id) DO UPDATE SET project_id=NULL,ever_project_linked=excluded.ever_project_linked",
    )
    assert state(engine) == before
    assert_rejected(
        engine,
        "INSERT INTO tasks(id,owner_id,title,project_id,ever_project_linked,"
        "created_at,updated_at) VALUES(99,1,'Null workspace',10,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
    )
    assert_rejected(engine, "UPDATE tasks SET ever_project_linked=2 WHERE id=22")
    assert_rejected(engine, "UPDATE tasks SET ever_project_linked=NULL WHERE id=22")


def test_archived_backfill_needs_approved_timestamp_and_actor(foundation_engine):
    engine = foundation_engine
    upgrade_schema(engine, target_version=6)
    populate_workspace(engine)
    with engine.begin() as connection:
        execute(
            connection,
            "INSERT INTO projects(id,workspace_id,name,status,created_by_id,created_at,updated_at) "
            "VALUES(10,1,'Archived','archived',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        )
        execute(
            connection,
            "INSERT INTO project_memberships(workspace_id,project_id,user_id,role,created_at) "
            "VALUES(1,10,2,'member',CURRENT_TIMESTAMP)",
        )
    invalid = FoundationBackfill("synthetic approval", owners={10: 2})
    problems = plan_migrations(
        engine, target_version=7, foundation_backfill=invalid
    ).incompatibilities
    assert any("archive metadata" in p for p in problems)
    assert any("actor" in p for p in problems)
    timestamp = datetime(2025, 5, 1, tzinfo=UTC)
    approved = FoundationBackfill(
        "synthetic approved archive metadata", 1, owners={10: 2}, archived_at={10: timestamp}
    )
    upgrade_schema(engine, target_version=7, foundation_backfill=approved)
    with engine.connect() as connection:
        assert execute(connection, "SELECT count(*) FROM project_events").scalar_one() == 2
        archive = execute(connection, "SELECT archived_at FROM projects").scalar_one()
        assert str(archive).startswith("2025-05-01")
    with engine.begin() as connection:
        execute(connection, "UPDATE projects SET status='active',archived_at=NULL")
        recorded = execute(
            connection,
            "SELECT archive_timestamp FROM project_events "
            "WHERE new_value='approved_archive_metadata'",
        ).scalar_one()
        assert str(recorded).startswith("2025-05-01")


def test_owner_transfer_event_and_old_membership_cleanup(foundation_engine):
    engine = foundation_engine
    upgrade_schema(engine, target_version=7)
    populate_workspace(engine)
    with engine.begin() as connection:
        create_project(connection)
        execute(connection, "UPDATE projects SET status='archived',archived_at=CURRENT_TIMESTAMP")
        execute(
            connection,
            "INSERT INTO project_memberships(workspace_id,project_id,user_id,role,"
            "created_at) VALUES(1,10,2,'member',CURRENT_TIMESTAMP)",
        )
        execute(connection, "UPDATE projects SET owner_user_id=2")
        execute(
            connection,
            "INSERT INTO project_events(workspace_id,project_id,actor_id,kind,"
            "subject_user_id,old_value,new_value) VALUES(1,10,1,'owner_transferred',2,'1','2')",
        )
        execute(connection, "DELETE FROM project_memberships WHERE user_id=1")
    with engine.connect() as connection:
        assert execute(connection, "SELECT owner_user_id FROM projects").scalar_one() == 2


def test_pre_project_upgrade_has_verified_never_linked_provenance(foundation_engine):
    engine = foundation_engine
    upgrade_schema(engine, target_version=5)
    populate_workspace(engine)
    with engine.begin() as connection:
        execute(
            connection,
            "INSERT INTO tasks(id,workspace_id,owner_id,title,created_at,updated_at) "
            "VALUES(20,1,1,'Pre-project',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        )
    assert upgrade_schema(engine, target_version=7) == [6, 7]
    with engine.connect() as connection:
        assert not execute(connection, "SELECT ever_project_linked FROM tasks").scalar_one()
        assert execute(connection, "SELECT count(*) FROM projects").scalar_one() == 0


def test_existing_task_delete_rejects_before_history_cleanup(monkeypatch):
    from types import SimpleNamespace

    from fastapi import HTTPException

    from backend import tasks

    context = SimpleNamespace(workspace_id=1)
    monkeypatch.setattr(tasks, "locked_workspace_context", lambda *a: context)
    monkeypatch.setattr(
        tasks,
        "authorized_task",
        lambda *a, **k: SimpleNamespace(ever_project_linked=True, project_id=None),
    )

    class NoWrites:
        def execute(self, *args):
            pytest.fail("retention must be checked before child-history cleanup")

    with pytest.raises(HTTPException) as error:
        tasks.delete_task(20, user=SimpleNamespace(), db=NoWrites(), context=context)
    assert error.value.status_code == 409


def test_orm_models_round_trip_foundation_fields(foundation_engine):
    from sqlalchemy.orm import Session

    from backend.models import Project, ProjectMembership, Task
    from backend.schema_v7 import ProjectEvent

    engine = foundation_engine
    upgrade_schema(engine, target_version=7)
    populate_workspace(engine)
    with Session(engine) as session, session.begin():
        project = Project(workspace_id=1, name="ORM synthetic", created_by_id=1, owner_user_id=1)
        session.add(project)
        session.flush()
        session.add(
            ProjectMembership(workspace_id=1, project_id=project.id, user_id=1, role="member")
        )
        task = Task(
            workspace_id=1,
            owner_id=1,
            title="ORM retained",
            project_id=project.id,
            ever_project_linked=True,
        )
        session.add(task)
        session.flush()
        assert session.query(ProjectEvent).one().kind == "created"
        task_id = task.id
    with Session(engine) as session:
        assert session.get(Task, task_id).ever_project_linked is True


def test_offline_schema_export_deterministic_and_connection_free(monkeypatch):
    import sqlite3

    import psycopg
    import sqlalchemy

    from scripts.export_schema import OUTPUT, render_schema

    def forbidden(*args, **kwargs):
        pytest.fail("offline schema export must not construct engines or connect")

    monkeypatch.setattr(sqlalchemy, "create_engine", forbidden)
    monkeypatch.setattr(sqlite3, "connect", forbidden)
    monkeypatch.setattr(psycopg, "connect", forbidden)
    monkeypatch.setattr(psycopg.Connection, "connect", forbidden)
    assert render_schema() == render_schema() == OUTPUT.read_text(encoding="utf-8")
    assert "ever_project_linked" in render_schema()
    assert "trg7_project_events_truncate" in render_schema()
    from backend.migration_safety import checkpoint_metadata

    assert "projects" in checkpoint_metadata(7).tables
