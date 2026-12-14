# Dedicated CYKEEN development PostgreSQL

## Identity and protected boundaries

| Property | Dedicated development environment |
|---|---|
| Binaries | `.tools/postgresql/pgsql/bin` |
| Version | PostgreSQL 17.11 |
| Data directory | `.tools/cykeen-dev-pgdata` |
| Listener | `127.0.0.1:55433`, loopback only |
| Database | `cykeen_dev` |
| Application role | `cykeen_app`, database owner without superuser/role/database creation privileges |
| Administrator | Separate `cykeen_dev_admin` role |
| Authentication | SCRAM-SHA-256 |
| Schema | 011 |

This is a workstation inventory from dedicated provisioning, not proof of current readiness on every checkout. Verify identity before starting or connecting. PostgreSQL is portable and not registered as a Windows service. Tools/data/private credentials are ignored; do not publish them.

**Protected:** `.tools/pgdata`, port 55432, `apexium` and `apexium_test`. Never start, connect to, migrate or test against them. Port 5432 belongs to an unidentified WSL relay on this workstation and is not a CYKEEN development target.

`scripts.local_postgres` is retired and fails without performing any operation. Its original source is retained as [historical reference text](archive/initial-portable-postgres-helper.py.txt). Do not use the older setup/start instructions in archived reports.

## Inspect before operating

These commands do not authenticate or modify database contents:

```powershell
& .\.tools\postgresql\pgsql\bin\postgres.exe --version
Get-Content .\.tools\cykeen-dev-pgdata\PG_VERSION
Get-Content .\.tools\cykeen-dev-pgdata\postmaster.opts
& .\.tools\postgresql\pgsql\bin\pg_ctl.exe -D .\.tools\cykeen-dev-pgdata status
netstat -ano -p tcp | Select-String ':55433\s'
```

If no cluster exists, port 55433 is occupied by something else, or identity is unclear, stop and provision/review a **new dedicated** environment under separate authorization. Never initialize over existing files or redirect to a convenient listener.

For an already identified dedicated cluster, an authorized local start is:

```powershell
& .\.tools\postgresql\pgsql\bin\pg_ctl.exe -D .\.tools\cykeen-dev-pgdata -l .\.tools\cykeen-dev-server.log -w -t 30 start
```

This is an operational instruction, not a command run during documentation review. Windows restricted-process sandboxes may prevent token creation/process visibility; do not reinterpret a sandbox status failure as permission to start another cluster. PostgreSQL's restricted process needs access to its log path; keep the server log outside the credential-only directory.

## Credentials and connectivity

Use the private ignored local credential store established during provisioning; do not display it. Only `DATABASE_URL` in the root ignored `.env` selects the normal application database. Preserve other values. Never paste a complete URL containing a password.

Verify readiness on **55433** and authenticate as `cykeen_app` to **cykeen_dev** using credentials privately supplied by the application environment. Read-only checks should confirm `current_database()`, `current_user()`, server version and recorded migration 011 before application use. An administrator can verify `data_directory` when needed. Application connections to other database names are rejected by this cluster's `pg_hba.conf`; the role has no superuser bypass.

Do not use `.env`'s existing protected `TEST_DATABASE_URL`. PostgreSQL integration needs a separately authorized disposable cluster and explicit process environment. No test cluster has been provisioned by the repository presentation task. See [testing](testing.md) and [migration safety](database.md).
