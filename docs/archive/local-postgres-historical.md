# Historical local-postgres guide

> Superseded; commands below are not current instructions and do not authorize legacy database operations. See [current documentation](../README.md).

# Local PostgreSQL verification setup

The continuation check found no PostgreSQL installation/service, no listener on 5432 and no `.env`. To verify this project without changing Windows services, a separate portable PostgreSQL cluster is provisioned under ignored `.tools/`, bound to **127.0.0.1:55432**. This is local development infrastructure, not a production installation.

PostgreSQL's [Windows download page](https://www.postgresql.org/download/windows/) links to [EDB binary archives](https://www.enterprisedb.com/download-postgresql-binaries). The archive selected for this verification is `postgresql-17.11-3-windows-x64-binaries.zip` from EDB's HTTPS download host. Download provenance and observed version are recorded when provisioning succeeds; no vendor checksum is invented.

The extracted binary layout is `.tools/postgresql/pgsql/bin`. The helper creates a new cluster in `.tools/pgdata`, with SCRAM password authentication, a generated local administrator password and a separate application role without superuser privileges. Passwords are written only to ignored local configuration. The application and test databases are `apexium` and `apexium_test`. Existing `.env` files are preserved. No existing database server or account is modified.

From the repository root in PowerShell, once binaries are extracted:

```powershell
.\.venv\Scripts\python.exe -m scripts.local_postgres setup
.\.venv\Scripts\python.exe -m backend.manage init-db
.\.venv\Scripts\python.exe -m scripts.database_report
```

`setup` writes `.env` only if absent; the file contains generated URLs for both databases and the existing development cookie/origin settings. Do not paste this file, the private `.tools/local-postgres.json`, or raw session cookies into chat/evidence. Both paths are ignored by Git. No password appears in command arguments. The server uses port 55432 to avoid conflicting with a conventional PostgreSQL installation on 5432.

Subsequent launch:

```powershell
.\.venv\Scripts\python.exe -m scripts.local_postgres start
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000 --no-proxy-headers --http h11 --limit-concurrency 64 --timeout-keep-alive 5
```

Open **http://127.0.0.1:8000**. To stop the application, press Ctrl+C in its terminal. Then stop only this project's database with:

```powershell
.\.venv\Scripts\python.exe -m scripts.local_postgres stop
```

Run verification without displaying credentials:

```powershell
# The two original PostgreSQL checks:
.\.venv\Scripts\python.exe -m scripts.with_test_database -m postgres -v -rs
# Every existing storage-backed test against a fresh PostgreSQL schema:
.\.venv\Scripts\python.exe -m scripts.with_test_database --postgres-all -v
# Existing suite with coverage (SQLite behavioral fixtures plus explicit PostgreSQL tests):
.\.venv\Scripts\python.exe -m scripts.with_test_database --cov --cov-report=term-missing --cov-report=html
# Real installed Chrome, disposable PostgreSQL schema, owned Uvicorn server:
.\.venv\Scripts\python.exe -m scripts.browser_acceptance --seed-demo
```

The wrapper loads `TEST_DATABASE_URL` from ignored `.env` only if the shell has not already supplied one. Tests require a database name ending in `_test`, create generated schemas and remove those schemas after each run. The browser runner uses a generated schema and passes the URL privately in the child process environment. It does not use the normal application's tables. Playwright controls the [installed Chrome channel](https://playwright.dev/docs/browsers), using a fresh browser profile and no personal browser state.

For a new machine, install PostgreSQL normally using the main setup guide, or download/extract the official Windows binaries to the layout above and run `setup`. This helper does not silently download executables, install a Windows service or overwrite an existing configuration. The database files and credentials remain local after stopping, so application data persists across restarts.
