# Testing and quality

Tests exercise different boundaries; SQLite behavior is not PostgreSQL parity and a production build is not deployment acceptance. Dated outcomes belong in [verification](verification.md) and milestone reports.

## Portfolio candidate verification

[Candidate report](portfolio-release.md) records the selected commits and exact CI evidence. The workflow preserves `checks`, `web` and `acceptance`: SQLite/default backend behavior and coverage; complete owned-cluster PostgreSQL parity; legacy JavaScript; React; generated API types; lint/format; build; production Node audits; full Chrome application scenarios; and eight isolated design-system cases. Development dependency advisories are reported without claiming remediation.

`web/tests/e2e/design-integration.spec.ts` reviews every routed application destination and project section at 375/768/1440px, checks page headings/document overflow, measures selected rendered metadata contrast/type sizes, exercises calendar keyboard scrolling/creation/focus return and reduced motion, and verifies error/retry/loading UI. This bounded Chrome evidence does not replace assistive-technology, real-device or cross-browser acceptance.

`web/tests/e2e/portfolio.spec.ts` creates an independent four-member studio, three projects and 12 tasks through existing APIs, captures the real UI and records a short signed-in tour. Its AI response uses the explicit deterministic acceptance provider. No real external model or customer account is used. Run it with the existing isolated browser configuration:

```powershell
npm.cmd --prefix web run test:e2e -- portfolio.spec.ts
```

Outputs remain under ignored `web/test-results/`. Review captures and copy only selected PNGs/video into `docs/media/`; do not commit storage state, cookies, raw traces or invitation tokens. [Curated inventory](screenshot-inventory.md).

## Database safety first

Never run tests against development/user databases or the protected legacy `TEST_DATABASE_URL` in local `.env`. Do not use that value with any wrapper. The standard fixtures use temporary SQLite unless explicitly configured otherwise; foundation tests use one newly owned disposable PostgreSQL cluster per pytest session. Inspect the harness before running a suite under a no-database-operations boundary.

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

## Owned PostgreSQL baseline

When disposable database creation is authorized, use the complete suite wrapper:

```powershell
.\.venv\Scripts\python.exe -B -m scripts.verify_backend --postgres -q -rs
```

It clears configured test selectors and creates a fresh cluster with the binaries in `.tools/postgresql/pgsql/bin` (or `CYKEEN_TEST_PG_BIN`). All imported fixture definitions delegate to one session owner. Startup verifies the postmaster PID and actual data directory before tests connect; temporary schemas and databases exist only inside that owned cluster. The server uses loopback TCP only and disables Unix sockets, so an unprivileged Linux test user needs no access to the system PostgreSQL socket directory. Native helpers write diagnostics to temporary files rather than inherited Windows pipes. Existing startup/command deadlines remain bounded, and teardown stops the cluster and removes its temporary directory. Missing binaries produce an explicit skip, which must not be reported as PostgreSQL acceptance.

The registration fixture creates schema from the independently cloned, validated v11 checkpoint. Its connection-free regression checks the frozen contract both before and after PostgreSQL DDL emission. Never replace that clone with shared `Base.metadata` or regenerate historical fingerprints to make a test pass.

## Windows Chrome acceptance

After `npm.cmd ci` and `npm.cmd --prefix web ci`, with Google Chrome installed and the project virtual environment available:

```powershell
npm.cmd --prefix web run test:e2e
```

Playwright owns the backend on loopback port 18000 and Vite on port 5174. Both must be free; `reuseExistingServer` remains false. The backend process receives explicit test settings, clears provider configuration and uses a newly owned temporary SQLite database with synthetic identities and an injected AI fixture. Its explicit settings do not load `.env`. One worker and zero retries preserve deterministic scenario ordering.

For lifecycle diagnostics and a machine-readable result:

```powershell
New-Item -ItemType Directory -Force evidence/cykeen2-phase0.5 | Out-Null
$env:DEBUG = 'pw:webserver'
$env:PLAYWRIGHT_JSON_OUTPUT_NAME = Join-Path (Get-Location) 'evidence/cykeen2-phase0.5/chrome-final-results.json'
npm.cmd --prefix web run test:e2e -- --reporter=line,json
```

Under the restricted Windows coding-agent sandbox, esbuild can fail while scanning ancestor directories with `Access is denied`, then report unresolved dependency files that exist on disk. If this is reproduced, rerun the same command through the environment's approved unrestricted execution path or a normal local terminal. Do not change application imports, skip scenarios or raise readiness/test timeouts to mask the denial. Verify both server readiness messages, all scenario results, a final exit code and release of both owned ports. Stop only a verified owned process tree if an interrupted diagnostic leaves servers behind.

The [Phase 0.5 report](cykeen-2-phase-0.5-stabilization-report.md) records measured results and any failed/interrupted diagnostics. It is the dated evidence; these commands alone do not assert a pass or cross-browser coverage.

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

The Quality checks workflow retains `checks` and `web` jobs and adds an `acceptance` job. The original checks retain SQLite behavior/coverage and a labelled disposable `cykeen_ci_test` service; its credentials are not local or production credentials. The acceptance job installs PostgreSQL 16 native binaries on Ubuntu 24.04, runs the complete owned-cluster `--postgres` suite, installs the configured Google Chrome channel and runs the existing Playwright suite with one worker and zero retries. It uses no external database URL or real provider key.

Acceptance fails on an empty report, a backend skip other than the explicitly inapplicable SQLite PostgreSQL-catalog case, a skipped/flaky/failed browser case or a browser suite error. Existing tests and test timeouts remain unchanged. The job has a 20-minute deadline and retains JUnit, browser JSON and synthetic failure traces as CI artifacts for seven days, including on failure. Browser setup follows the [Playwright CI procedure](https://playwright.dev/docs/ci).

Application imports use explicit test settings. CI retains backend/frontend tests, API contracts, lint, formatting and build checks. Production Node audits remain gates; development audits report known unresolved findings. No clean audit or remote CI pass is inferred from local checks.

Keep raw evidence, session cookies, local paths, databases and build output ignored. Record commands, exclusions and actual outcomes in a dated report. A skipped or excluded test is not a pass. For manual acceptance use fresh test identities in the dedicated development database only under authorization; never use a personal account for automation.
