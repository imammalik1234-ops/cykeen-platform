"""Manage an isolated Windows PostgreSQL cluster inside ignored .tools; never a service."""

import argparse
import json
import os
import secrets
import subprocess
import tempfile
from pathlib import Path

import psycopg
from psycopg import sql

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / ".tools"
BIN = TOOLS / "postgresql" / "pgsql" / "bin"
DATA = TOOLS / "pgdata"
CONFIG = TOOLS / "local-postgres.json"


def command(name, *arguments, check=True):
    # A detached Windows server can inherit PIPE handles and prevent communicate()
    # from seeing EOF. A temporary output file lets us wait only for pg_ctl itself.
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8", errors="replace") as output:
        result = subprocess.run(
            [str(BIN / f"{name}.exe"), *map(str, arguments)],
            stdout=output,
            stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        output.seek(0)
        print(output.read().strip())
    if check and result.returncode:
        raise SystemExit(f"{name} failed with exit code {result.returncode}")
    return result.returncode


def load_config():
    if not CONFIG.exists():
        raise SystemExit("Run setup first; private configuration is not present.")
    return json.loads(CONFIG.read_text())


def start(config):
    try:
        with psycopg.connect(
            host="127.0.0.1",
            port=config["port"],
            dbname="postgres",
            user=config["admin"],
            password=config["admin_password"],
            connect_timeout=2,
        ):
            print("Project PostgreSQL already accepts authenticated connections.")
        return
    except psycopg.OperationalError:
        pass
    if command("pg_ctl", "-D", DATA, "status", check=False) == 0:
        return
    command(
        "pg_ctl",
        "-D",
        DATA,
        "-l",
        TOOLS / "postgresql.log",
        "-w",
        "-t",
        "30",
        "-o",
        f"-h 127.0.0.1 -p {config['port']}",
        "start",
    )


def setup():
    if not (BIN / "initdb.exe").exists():
        raise SystemExit("Extract the official Windows binaries to .tools/postgresql first.")
    if (ROOT / ".env").exists() and not CONFIG.exists():
        raise SystemExit("Existing .env preserved. Configure that database manually.")
    if not CONFIG.exists():
        TOOLS.mkdir(exist_ok=True)
        CONFIG.write_text(
            json.dumps(
                {
                    "port": 55432,
                    "admin": "apexium_local_admin",
                    "admin_password": secrets.token_urlsafe(32),
                    "app_password": secrets.token_urlsafe(32),
                }
            )
        )
    config = load_config()
    if not (DATA / "PG_VERSION").exists():
        password_file = TOOLS / "initdb-password.tmp"
        try:
            password_file.write_text(config["admin_password"] + "\n")
            command(
                "initdb",
                "-D",
                DATA,
                "-U",
                config["admin"],
                "--pwfile",
                password_file,
                "--auth=scram-sha-256",
                "--encoding=UTF8",
                "--locale=C",
            )
        finally:
            password_file.unlink(missing_ok=True)
    start(config)
    with psycopg.connect(
        host="127.0.0.1",
        port=config["port"],
        dbname="postgres",
        user=config["admin"],
        password=config["admin_password"],
        autocommit=True,
    ) as connection:
        if not connection.execute(
            "SELECT 1 FROM pg_roles WHERE rolname = %s", ("apexium",)
        ).fetchone():
            connection.execute(
                sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(
                    sql.Identifier("apexium"), sql.Literal(config["app_password"])
                )
            )
        for name in ("apexium", "apexium_test"):
            if not connection.execute(
                "SELECT 1 FROM pg_database WHERE datname = %s", (name,)
            ).fetchone():
                connection.execute(
                    sql.SQL("CREATE DATABASE {} OWNER {}").format(
                        sql.Identifier(name), sql.Identifier("apexium")
                    )
                )
    env_path = ROOT / ".env"
    if not env_path.exists():
        # URL-safe generated credentials are written only to ignored local configuration.
        prefix = (
            f"postgresql+psycopg://apexium:{config['app_password']}@127.0.0.1:{config['port']}/"
        )
        env_path.write_text(
            f"DATABASE_URL={prefix}apexium\nTEST_DATABASE_URL={prefix}apexium_test\n"
            "APP_ORIGIN=http://127.0.0.1:8000\nENVIRONMENT=development\n"
            "SECURE_COOKIES=false\nSESSION_HOURS=8\nALLOWED_HOSTS=127.0.0.1,localhost,testserver\n"
        )
        print("Created ignored .env with generated local credentials (not printed).")
    print("Local PostgreSQL ready on 127.0.0.1:55432; application and test databases exist.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["setup", "start", "stop", "status"])
    action = parser.parse_args().action
    if action == "setup":
        setup()
    elif action == "start":
        start(load_config())
    elif action == "stop":
        command("pg_ctl", "-D", DATA, "-m", "fast", "-w", "stop")
    else:
        config = load_config()
        try:
            with psycopg.connect(
                host="127.0.0.1",
                port=config["port"],
                dbname="postgres",
                user=config["admin"],
                password=config["admin_password"],
                connect_timeout=2,
            ) as connection:
                version = connection.execute("SHOW server_version").fetchone()[0]
            print(
                f"PostgreSQL {version} accepts authenticated connections "
                f"on 127.0.0.1:{config['port']}"
            )
        except psycopg.OperationalError:
            raise SystemExit("Project PostgreSQL is not accessible; run start.") from None


if __name__ == "__main__":
    main()
