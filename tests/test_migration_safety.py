"""Safety increment: exclusively disposable SQLite, no configured DB fixtures."""

import json
from hashlib import sha256

import pytest
from sqlalchemy import event, inspect

from backend import manage, migrations
from backend.database import initialize, make_engine
from backend.migration_safety import (
    MigrationSafetyError,
    _sql,
    plan_migrations,
)


@pytest.fixture(autouse=True)
def forbid_network_databases(monkeypatch):
    import psycopg

    def forbidden(*args, **kwargs):
        pytest.fail("PostgreSQL/network connections are forbidden in this test module")

    monkeypatch.setattr(psycopg, "connect", forbidden)
    monkeypatch.setattr(psycopg.Connection, "connect", forbidden)
    monkeypatch.setattr(manage, "Settings", forbidden)


@pytest.fixture
def synthetic(tmp_path):
    path = tmp_path / "synthetic.sqlite"
    engine = make_engine(f"sqlite:///{path}")
    yield engine, path
    engine.dispose()


def snapshot(engine):
    with engine.connect() as connection:
        return tuple(connection.connection.driver_connection.iterdump())


@pytest.mark.parametrize("version", range(1, 7))
def test_fresh_explicit_checkpoint_and_idempotence(synthetic, version):
    engine, _ = synthetic
    assert migrations.upgrade_schema(engine, target_version=version) == list(range(1, version + 1))
    before = snapshot(engine)
    assert migrations.upgrade_schema(engine, target_version=version) == []
    assert snapshot(engine) == before
    plan = plan_migrations(engine, target_version=version)
    assert plan.current_version == version
    assert not plan.incompatibilities
    tables = set(inspect(engine).get_table_names())
    assert ("workspace_invitations" in tables) == (version >= 4)
    assert ("projects" in tables) == (version >= 6)
    assert ("project_memberships" in tables) == (version >= 6)
    assert ("project_id" in {c["name"] for c in inspect(engine).get_columns("tasks")}) == (
        version >= 6
    )


@pytest.mark.parametrize("target", [None, True, 0, -1, 12, "5", 5.5])
def test_invalid_target_rejected_before_connect(monkeypatch, synthetic, target):
    engine, _ = synthetic

    def forbidden():
        pytest.fail("invalid target must be rejected before connecting")

    monkeypatch.setattr(engine, "connect", forbidden)
    for command in (migrations.upgrade_schema, plan_migrations, initialize):
        with pytest.raises(MigrationSafetyError):
            command(engine, target_version=target)
    with pytest.raises(TypeError):
        migrations.upgrade_schema(engine)
    with pytest.raises(TypeError):
        initialize(engine)


def test_empty_plan_does_not_bootstrap_tracker_or_write(synthetic):
    engine, path = synthetic
    with engine.connect():
        pass  # Materialize only this new disposable file before hashing it.
    before = sha256(path.read_bytes()).hexdigest()
    statements = []
    event.listen(engine, "before_cursor_execute", lambda c, u, s, p, x, m: statements.append(s))
    plan = plan_migrations(engine, target_version=5)
    assert plan.as_dict() == {
        "current_version": 0,
        "target_version": 5,
        "migrations": (1, 2, 3, 4, 5),
        "incompatibilities": (),
    }
    assert inspect(engine).get_table_names() == []
    assert sha256(path.read_bytes()).hexdigest() == before
    assert not any(
        s.lstrip()
        .upper()
        .startswith(("CREATE", "INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "REPLACE"))
        for s in statements
    )


def test_plan_does_not_create_missing_database_file(synthetic):
    engine, path = synthetic
    assert not path.exists()
    plan = plan_migrations(engine, target_version=5)
    assert plan.current_version == 0
    assert plan.migrations == (1, 2, 3, 4, 5)
    assert not path.exists()


def test_plan_database_read_only_guard_and_connection_restoration(monkeypatch, synthetic):
    engine, _ = synthetic
    migrations.upgrade_schema(engine, target_version=5)
    original = snapshot(engine)
    from backend import migration_safety

    real = migration_safety.inspect_plan

    def attempt_write(connection, version, backfill=None):
        from sqlalchemy.exc import DBAPIError

        with pytest.raises(DBAPIError, match="readonly"):
            connection.exec_driver_sql("DELETE FROM schema_migrations")
        return real(connection, version)

    monkeypatch.setattr(migration_safety, "inspect_plan", attempt_write)
    assert not plan_migrations(engine, target_version=5).incompatibilities
    assert snapshot(engine) == original
    with engine.connect() as connection:
        assert connection.exec_driver_sql("PRAGMA query_only").scalar_one() == 0
        assert connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one() == 1


def test_range_stops_at_five_then_separately_applies_six(synthetic):
    engine, _ = synthetic
    migrations.upgrade_schema(engine, target_version=3)
    with engine.begin() as connection:
        connection.exec_driver_sql(
            "INSERT INTO users(id,email,password_hash,role,created_at) "
            "VALUES(1,'synthetic@example.test','not-a-credential','user',CURRENT_TIMESTAMP)"
        )
        connection.exec_driver_sql(
            "INSERT INTO tasks(id,owner_id,title,created_at,updated_at) "
            "VALUES(42,1,'Preserve this task',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"
        )
        old_tracker = connection.exec_driver_sql(
            "SELECT * FROM schema_migrations ORDER BY version"
        ).all()
    plan = plan_migrations(engine, target_version=5)
    assert plan.migrations == (4, 5)
    assert not plan.incompatibilities
    assert migrations.upgrade_schema(engine, target_version=5) == [4, 5]
    assert "projects" not in inspect(engine).get_table_names()
    assert migrations.upgrade_schema(engine, target_version=6) == [6]
    with engine.connect() as connection:
        assert connection.exec_driver_sql(
            "SELECT title, project_id FROM tasks WHERE id=42"
        ).one() == ("Preserve this task", None)
        assert (
            connection.exec_driver_sql(
                "SELECT * FROM schema_migrations WHERE version<=3 ORDER BY version"
            ).all()
            == old_tracker
        )
        assert not connection.exec_driver_sql("PRAGMA foreign_key_check").all()


@pytest.mark.parametrize(
    "corruption, message",
    [
        ("DELETE FROM schema_migrations WHERE version=2", "contiguous"),
        ("DELETE FROM schema_migrations WHERE version=1", "contiguous"),
        ("INSERT INTO schema_migrations(version) VALUES(12)", "future"),
        ("DELETE FROM schema_migrations WHERE version=6", "schema"),
        ("ALTER TABLE tasks ADD COLUMN unexpected INTEGER", "column set"),
        ("DROP INDEX ix_workspace_memberships_user_id", "index"),
        ("DROP TRIGGER trg_projects_no_delete", "trigger"),
        ("DROP TABLE workspace_invitations", "table set"),
        ("DROP TABLE schema_migrations", "implicit adoption"),
        ("UPDATE schema_migrations SET applied_at='' WHERE version=1", "applied_at"),
        ("UPDATE schema_migrations SET applied_at='not-a-date' WHERE version=1", "applied_at"),
        ("CREATE VIEW custom_view AS SELECT id FROM users", "views"),
    ],
)
def test_schema_or_history_mismatch_rejected_without_changes(synthetic, corruption, message):
    engine, path = synthetic
    migrations.upgrade_schema(engine, target_version=6)
    with engine.begin() as connection:
        connection.exec_driver_sql(corruption)
    before = snapshot(engine)
    digest = sha256(path.read_bytes()).hexdigest()
    plan = plan_migrations(engine, target_version=6)
    assert message in "; ".join(plan.incompatibilities)
    with pytest.raises(MigrationSafetyError, match=message):
        migrations.upgrade_schema(engine, target_version=6)
    assert snapshot(engine) == before
    assert sha256(path.read_bytes()).hexdigest() == digest


def test_downgrade_and_legacy_conversion_blocked(synthetic):
    engine, _ = synthetic
    migrations.upgrade_schema(engine, target_version=2)
    before = snapshot(engine)
    plan = plan_migrations(engine, target_version=5)
    assert plan.current_version == 2
    assert plan.migrations == (3, 4, 5)
    assert "policy approval" in "; ".join(plan.incompatibilities)
    with pytest.raises(MigrationSafetyError, match="policy approval"):
        migrations.upgrade_schema(engine, 123, target_version=5)
    with pytest.raises(MigrationSafetyError, match="downgrades"):
        migrations.upgrade_schema(engine, target_version=1)
    assert snapshot(engine) == before


@pytest.mark.parametrize(
    "definition",
    [
        "version INTEGER, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP",
        "version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP",
        "version INTEGER PRIMARY KEY, applied_at TEXT",
        "version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL DEFAULT 1",
        "version INTEGER PRIMARY KEY, wrong_column TEXT",
    ],
)
def test_malformed_tracker_is_reported_without_adoption(synthetic, definition):
    engine, _ = synthetic
    with engine.begin() as connection:
        connection.exec_driver_sql(f"CREATE TABLE schema_migrations ({definition})")
    before = snapshot(engine)
    plan = plan_migrations(engine, target_version=5)
    assert plan.current_version is None
    assert "tracker structure" in "; ".join(plan.incompatibilities)
    with pytest.raises(MigrationSafetyError, match="tracker structure"):
        migrations.upgrade_schema(engine, target_version=5)
    assert snapshot(engine) == before


def test_range_rolls_back_schema_and_tracker_on_failure(monkeypatch, synthetic):
    engine, _ = synthetic
    migrations.upgrade_schema(engine, target_version=3)
    before = snapshot(engine)
    real = migrations._apply_increment

    def fail_after_ddl(connection, version):
        real(connection, version)
        if version == 5:
            raise RuntimeError("synthetic failure after version 5 DDL")

    monkeypatch.setattr(migrations, "_apply_increment", fail_after_ddl)
    with pytest.raises(RuntimeError, match="synthetic failure"):
        migrations.upgrade_schema(engine, target_version=5)
    assert snapshot(engine) == before
    monkeypatch.setattr(migrations, "_apply_increment", real)
    assert migrations.upgrade_schema(engine, target_version=5) == [4, 5]


@pytest.mark.parametrize("action", ["migrate", "init-db"])
def test_cli_requires_target_before_settings_or_engine(action):
    with pytest.raises(SystemExit) as error:
        manage.main([action])
    assert error.value.code == 2
    with pytest.raises(SystemExit) as error:
        manage.main([action, "--target-version", "12"])
    assert error.value.code == 2


def test_cli_plan_and_execution_output(monkeypatch, synthetic, capsys):
    engine, _ = synthetic

    class SyntheticSettings:
        database_url = "synthetic-only"

    monkeypatch.setattr(manage, "Settings", SyntheticSettings)
    monkeypatch.setattr(manage, "make_engine", lambda url: engine)
    manage.main(["migrate", "--target-version", "5", "--plan"])
    output = json.loads(capsys.readouterr().out)
    assert output["current_version"] == 0
    assert output["target_version"] == 5
    assert output["migrations"] == [1, 2, 3, 4, 5]
    manage.main(["init-db", "--target-version", "5"])
    assert "Schema version 5 ready" in capsys.readouterr().out
    with pytest.raises(SystemExit) as error:
        manage.main(["migrate", "--target-version", "4", "--plan"])
    assert error.value.code == 1
    assert "downgrades" in capsys.readouterr().out


def test_literal_case_and_whitespace_are_not_erased():
    assert _sql("status IN ('member')") != _sql("status IN ('Member')")
    assert _sql("' '") != _sql("''")
    assert _sql("CAST(CAST(old_value AS INTEGER) AS VARCHAR) = old_value") != _sql(
        "old_value = old_value"
    )
    # Representative pg_get_constraintdef spellings, checked entirely offline.
    assert _sql(
        "(role)::text = ANY ((ARRAY['admin'::character varying, "
        "'member'::character varying])::text[])"
    ) == _sql("role IN ('admin', 'member')")
    assert _sql("(length((email)::text) >= 3) AND (length((email)::text) <= 254)") == _sql(
        "length(email) BETWEEN 3 AND 254"
    )


def test_demo_seed_cannot_implicitly_initialize_or_upgrade(synthetic):
    from backend.seed_demo import seed_demo

    engine, _ = synthetic
    with pytest.raises(MigrationSafetyError, match="explicitly targeted migration"):
        seed_demo(engine)
    assert inspect(engine).get_table_names() == []
    migrations.upgrade_schema(engine, target_version=5)
    before = snapshot(engine)
    with pytest.raises(MigrationSafetyError, match="explicitly targeted migration"):
        seed_demo(engine)
    assert snapshot(engine) == before
