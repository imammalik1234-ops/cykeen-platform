# Historical testing guide

> Superseded; commands below are not current instructions and do not authorize legacy database operations. See [current documentation](../README.md).

# Testing and measured results

Current Phase 4E verification and delivered scope: [verification record](../verification.md). Raw `evidence/` files referenced below are local historical artifacts, excluded from GitHub delivery.

Historical results register: **2 November 2026** for team/weekly acceptance, with later React results separately recorded in the [12 November redesign record](../cykeen-brand.md). Totals below are dated historical claims, not current test results. No database/application tests, browser runs, builds or coverage checks ran during repository-readiness correction. Referenced `evidence/` remains outside the proposed initial baseline. Future test commands below create disposable state and require their own authorized environment; they do not authorize changes to normal `apexium`. Its legacy schema and pending owner/checkpoint decisions are described in the [migration design](../phase-4b-migration-design.md).

## Historical team-planning upgrade — 2 November 2026

The upgrade passed **117 pytest tests on PostgreSQL**, **58 Jest tests**, and **3 real-Chrome acceptance scenarios**, with zero skips in those runs. Python statement coverage is **91.03%** (609/669); JavaScript statement coverage is **90.06%** (426/473). Both Week 2 utilities remain at 100%. Ruff, formatting and ESLint passed. Historical evidence: `evidence/upgrade-pytest.json`, `upgrade-pytest.xml`, `upgrade-python-coverage.json`, `upgrade-jest.json`, `upgrade-javascript-coverage.json`, `upgrade-browser.json` and `upgrade-browser-results.json`.

New tests cover populated-original-schema upgrade/repeatability/rollback, assignment and assignee boundaries, filtering, all-authorized-task analytics, priority/date validation, comments/history authorization and cascade cleanup, and idempotent seeding without credential changes. Original tests remain; schema-count expectations now include the additional assignee foreign key and priority check. Browser regression selectors were narrowed to the task panel, and viewport checks scroll controls into view before measuring visibility. These changes preserve the original behaviors being tested.

Reproduce the upgraded application with `python -m scripts.with_test_database --postgres-all --cov --cov-report=html`, `npm.cmd run coverage`, and `python -m scripts.browser_acceptance --seed-demo`. The browser runner seeds a disposable test schema and uses a private temporary credentials file, never the application's demo users. See [team-upgrade.md](../team-upgrade.md) for complete commands, scope and results. The original baseline measurements below are retained as earlier evidence rather than current totals.

## Earlier internship acceptance

Measurements recorded on **2 November 2026**, from actual continuation command execution. Historical raw output/exit codes are in `evidence/acceptance-pytest-coverage.json`, `acceptance-all-postgres.json`, `acceptance-jest.json`, `acceptance-ruff.json`, `acceptance-format.json` and `acceptance-eslint.json`. Earlier `final-*` records preserve the original run with two skips. No historical internship evidence was reconstructed.

| Check | Observed result |
|---|---|
| pytest full suite with coverage | 95 passed, 0 skipped; 95 collected (SQLite fixtures plus explicit PostgreSQL tests) |
| pytest with all storage fixtures on PostgreSQL | 95 passed, 0 skipped |
| Python combined statement coverage | 405/442 statements, **91.63%** (terminal rounds to 92%) |
| Week 2 Python utility | **100%** statements; 31 tests |
| Jest | 51 passed across 4 suites |
| JavaScript combined statement coverage | **90.15%** |
| Week 2 JavaScript utility | **100%** statements; 31 tests |
| Ruff check / format | Passed |
| ESLint | Passed |
| Original PostgreSQL integration tests | 2 passed, 93 deselected |
| Real-browser acceptance | 2 scenarios passed in Chrome 156.0.8078.79 against Uvicorn/PostgreSQL |
| Responsive layout | Passed at 375, 800 and 1280 pixels; desktop/mobile screenshots inspected |
| Tracked SQL exercise | Executed via psql; CRUD/JOIN/GROUP BY/ORDER BY and rollback passed |
| Screen-reader, physical devices, other browsers, production HTTPS | Not performed |

The Python total deliberately includes the administrative CLI, which has 0% coverage in the measured pytest process. Initialization and administrator promotion were executed separately against PostgreSQL, including promotion from the browser acceptance runner; those subprocesses were not coverage-instrumented. JavaScript coverage is Jest/jsdom coverage, not browser instrumentation. Some error/navigation branches remain uncovered. Week 2's 70% requirement is enforced by explicit pytest/Jest utility coverage commands; each utility measured 100% statements. Branch coverage is distinct and is not claimed to be 100%.

Reproduce from the repository root after installation:

```powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
npm.cmd run lint
.\.venv\Scripts\python.exe -m scripts.local_postgres start
.\.venv\Scripts\python.exe -m scripts.with_test_database --cov --cov-report=term-missing --cov-report=html --cov-report=json:evidence/acceptance-python-coverage.json --junitxml=evidence/acceptance-pytest.xml
.\.venv\Scripts\python.exe -m scripts.with_test_database --postgres-all -v
.\.venv\Scripts\python.exe -m scripts.browser_acceptance
npm.cmd run coverage
# Enforce the Python utility target independently:
.\.venv\Scripts\python.exe -m pytest tests/test_text.py --cov=exercises.week02 --cov-fail-under=70
```

The utility-only command overwrites default `.coverage`; rerun the full coverage command to restore a complete report. Open `htmlcov/index.html` and `coverage/index.html` in a browser. Green/red annotations indicate executed/missed statements. Historical summaries are `evidence/acceptance-python-coverage.json` and `evidence/acceptance-javascript-coverage.json`; generated HTML directories are ignored and reproducible.

Tests are divided into isolated text utilities, representative debugging regressions, CRUD/validation, schema constraints/transactions, real-session authentication, safe logging, frontend assets and JavaScript UI/transport tests. Python uses pytest parameterization and shared fixtures. Fresh temporary SQLite storage is created per test; foreign keys are enabled. Week 5 tests override authentication intentionally to isolate CRUD; Week 8 tests use real Argon2 passwords, cookie sessions and CSRF. JavaScript uses jsdom and mocked fetch/API transports to test error/empty/loading transitions and task form actions, including failed pagination retry. [FastAPI's TestClient documentation](https://fastapi.tiangolo.com/tutorial/testing/) describes the in-process HTTP testing approach.

Run genuine PostgreSQL checks separately after creating a dedicated `apexium_test` database:

```powershell
# Generic installation example, not the audited Windows instance on 55432.
# Replace locally with a separately authorized test URL; never commit credentials.
$env:TEST_DATABASE_URL = 'postgresql+psycopg://apexium:YOUR_URL_ENCODED_PASSWORD@127.0.0.1:5432/apexium_test'
.\.venv\Scripts\python.exe -m pytest -m postgres -v -rs
```

The configured workspace can instead run `.venv\Scripts\python.exe -m scripts.with_test_database -m postgres -v -rs`, loading the URL privately from ignored `.env`. Add `--postgres-all` without the marker filter to run every existing storage fixture in a fresh PostgreSQL schema. Plain pytest retains its original skip behavior if no shell URL is supplied.

Each PostgreSQL test uses a fresh randomly named schema, cleans up that schema and rejects database names not ending in `_test`. A configured but inaccessible server fails. Tests verify persistence, FK/CHECK/UNIQUE/NOT NULL constraints, category RESTRICT, task CASCADE, parameterized JOIN/GROUP BY queries and API CRUD. The all-PostgreSQL run also executed the existing real-session authentication/security tests: registration, login, logout, password hashes, exact password handling, invalid credentials, throttle, expiry/rotation, CSRF/origin, ownership and admin boundaries.

The real-Chrome run uses a separate disposable PostgreSQL schema and owned Uvicorn process. Browser scripts exercise registration/login, task/category actions, refresh persistence, counts/filtering, offline recovery, three viewport widths, keyboard skip/dialog focus, CSRF rejection, owner isolation, admin promotion and logout-cookie replay rejection. Stored expiry is moved into the past only for a test user; no eight-hour wall-clock wait or system-clock change is claimed. Reports and inspected screenshots are in `evidence/acceptance-browser-results.json`, `acceptance-browser-first.json`, `acceptance-dashboard-1280.png` and `acceptance-dashboard-375.png`. No personal browser profile was used.

`python -m scripts.smoke_http` launches a temporary real Uvicorn process, requests frontend assets/OpenAPI and checks anonymous task access returns 401, then stops only its owned server. It performs no database writes and cannot verify PostgreSQL persistence or browser execution. `python -m scripts.api_demo` instead runs a real authenticated CRUD walkthrough against your running, configured application.

To retain your own current command record:

```powershell
.\.venv\Scripts\python.exe scripts/verify.py my-postgres-check PYTHON -m pytest -m postgres -v -rs
```

Only run the recorder with commands whose output is safe to retain; it is an intentional local development command runner, not an HTTP endpoint. It records actual current UTC start/end timestamps, executable arguments, output and exit code. Do not pass credentials on command lines. Initial failure records and final success records remain distinguishable. One upstream Starlette/httpx TestClient deprecation warning appears in pytest; it is documented, not suppressed. GitHub CI is prepared but not executed or represented as passing remotely.

## Repository-readiness checks (offline boundary)

Schema export and `--check` compile DDL offline; see [database reference boundary](../database.md). They do not validate a live schema or migration execution. Determinism, table/FK/index/guard coverage and relative links can be checked without a database. API type drift can be checked with an in-memory FastAPI instance using explicit settings and a dummy engine; no request or database connection is required. The production application import is not necessary for this audit technique. These checks do not replace PostgreSQL/SQLite migration tests or current test-suite execution.

Project owner representation, lifetime retention, member project creation, access-mode transitions and workload audiences remain approved design awaiting implementation. Do not interpret schema compilation or historical test totals as Phase 4 feature acceptance. Brand/copy provenance, repository LICENSE/NOTICE and CI/dependency supply-chain improvements remain manual-review items.
