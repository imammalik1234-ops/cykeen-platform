# Testing and quality

Tests exercise different boundaries; SQLite behavior is not PostgreSQL parity and a production build is not deployment acceptance. Dated outcomes belong in [verification](verification.md) and milestone reports.

## Database safety first

Never run tests against development/user databases or the protected legacy `TEST_DATABASE_URL` in local `.env`. Do not use that value with any wrapper. The standard fixtures use temporary SQLite unless explicitly configured otherwise; some foundation tests independently start disposable PostgreSQL clusters. Inspect the harness before running a suite under a no-database-operations boundary.

For a **SQLite-only** backend run in PowerShell, explicitly override application settings and clear test selectors **in that test process**:

```powershell
$env:ENVIRONMENT = 'test'
$env:DATABASE_URL = 'sqlite://'
Remove-Item Env:TEST_DATABASE_URL,Env:TEST_USE_POSTGRES -ErrorAction SilentlyContinue
.\.venv\Scripts\python.exe -m pytest -m 'not postgres' -k 'not postgresql' --ignore=tests/test_registration_postgres.py
```

This runs unit/API/integration behavior using disposable SQLite files and excludes directly selected PostgreSQL cases/parameters. Remaining PostgreSQL-only concurrency fixtures skip because no test URL is supplied. The settings above are process environment only; never edit the ignored `.env` merely to run tests. Use a separate terminal so overrides do not affect application startup.

## Verification layers

| Layer | Command / scope |
|---|---|
| Python unit tests | `python -m pytest tests/test_text.py tests/test_debugging.py tests/test_config.py` where present, with the isolated environment above |
| API/integration behavior | SQLite-only command above: real cookies, CSRF, authorization, transaction and schema behavior in temporary files |
| PostgreSQL parity | `python -m scripts.verify_backend --postgres` creates/owns a new temporary cluster; requires binaries and separate authorization to create database state |
| Explicit PostgreSQL test service | Set an authorized process `TEST_DATABASE_URL` for a loopback `cykeen_*_test` database, then `python -m scripts.with_test_database -m postgres`; never use local `.env` fallback |
| React components | `npm.cmd --prefix web test` (Vitest) |
| Legacy JavaScript | `npm.cmd test` / `npm.cmd run coverage` (Jest) |
| Chrome browser acceptance | `npm.cmd --prefix web run test:e2e` (Playwright); its owned temporary SQLite backend creates fixture state on isolated ports |
| Retained client acceptance | `python -m scripts.browser_acceptance` requires an explicitly authorized disposable PostgreSQL test URL; legacy client coverage does not replace React coverage |

The test-target validator rejects legacy names, non-CYKEEN/non-test names, non-loopback hosts and protected port 55432 before connecting. A name check is not proof of cluster ownership: provision/authorize the disposable target separately. The test wrappers never read `TEST_DATABASE_URL` from `.env`. PostgreSQL integration and browser acceptance were **not** run during repository presentation work.

## Static checks and builds

```powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -B -m scripts.export_schema --check
npm.cmd run lint
npm.cmd --prefix web run typecheck
npm.cmd --prefix web run lint
npm.cmd --prefix web run format:check
npm.cmd --prefix web run api:check
npm.cmd --prefix web run build
```

`api:check` exports OpenAPI offline under explicit isolated test configuration; it does not connect to a database. Use `api:generate` after intentional API changes, then review generated types. Schema export is also connection-free. Do not modify frozen schemas/migrations to make generated checks pass.

## CI and evidence

The Quality checks workflow retains `checks` and `web` jobs. CI's labelled disposable service uses `cykeen_ci_test`; it is not a local or production credential. Application imports use explicit test settings. CI retains backend/frontend tests, API contracts, lint, formatting and build checks. Production Node audits remain gates; development audits report known unresolved findings. No clean audit or remote CI pass is inferred from local checks.

Keep raw evidence, session cookies, local paths, databases and build output ignored. Record commands, exclusions and actual outcomes in a dated report. A skipped or excluded test is not a pass. For manual acceptance use fresh test identities in the dedicated development database only under authorization; never use a personal account for automation.
