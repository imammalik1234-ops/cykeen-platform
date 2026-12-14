# Repository presentation review - 16 November 2026

Scope: current CYKEEN identity, documentation, explicit configuration, database helper safety, package metadata and GitHub hygiene. Work remains uncommitted and unpushed. Existing Phase 8A/8B work and the five-second PostgreSQL connection timeout are retained.

## Changes

- Rewrote the product README with capabilities, module architecture, setup/quality links, security status and an explicit unselected licence.
- Added the documentation index, architecture, roadmap, asset/legal inventory and GitHub settings review. Updated current setup/database/testing/API/security guidance through schema 011. Archived initial designs and superseded operational guides under neutral names while retaining their content and dated evidence.
- Renamed Python/root npm metadata to cykeen-platform, retained cykeen-web and existing scripts/versions. Updated lock metadata using npm's offline package-lock-only command; dependency entries remain unchanged from the initial dirty working tree.
- Removed the implicit legacy database fallback. Missing/blank DATABASE_URL fails outside explicit isolated test mode; SQLite is test-only. Added focused configuration/test-target safety regressions.
- Disabled the old portable-cluster helper, retaining its source as non-executable historical text. Test wrappers no longer load local .env test URLs; a shared validator rejects protected/non-test/non-loopback targets and libpq target overrides before connection.
- Added CONTRIBUTING, SECURITY, issue forms, a PR template and weekly bounded Dependabot updates. Existing CI permissions/timeouts/audit behavior are preserved, concurrency is added, stable checks/web job names remain, and the disposable service is cykeen_ci_test with a labelled CI-only role.

## Validation

| Check | Actual outcome |
|---|---|
| Backend unit/API/integration, SQLite only | **314 passed, 4 skipped, 107 deselected**; 660.64 seconds. PostgreSQL tests were excluded; four PostgreSQL-only concurrency fixtures skipped with no test URL. |
| Final configuration/test-target regressions | **15 passed**, including added libpq target-override rejection cases after the broader suite began. This overlaps the broader suite; do not sum counts. |
| Retained JavaScript/Jest | **59 passed**, 5 suites; root ESLint passed. |
| React/Vitest | **113 passed**, 7 files, in the final single-worker run (106.12 seconds). An earlier default run also passed 113; a concurrent run had 111 passes and two calendar five-second timeouts. No timeout/assertion changes were made. |
| Python static checks | Ruff lint passed; 134 files already formatted. |
| Web static/contract checks | TypeScript, ESLint, Prettier and offline API type consistency passed. |
| Production frontend build | Passed; existing nonblocking upstream Zod annotation warnings remain. |
| Offline schema export comparison | Passed without database access or changes to the reference. |
| YAML | Workflow, all three issue-form/config files and Dependabot parsed with installed js-yaml; structural guards passed. Remote GitHub acceptance is not claimed. |
| Internal links | 216 local Markdown/HTML links resolve, including anchors; checked across tracked/new nonignored source. |
| Package/lock consistency | Both match; npm offline package-lock-only updates changed no dependency entries versus the initial working copy. |
| Secrets/artifacts/preservation | No local credential value or high-confidence key pattern found in source; no ignored local artifacts tracked; 19 protected baseline hashes and .env unchanged; 15 other pre-existing modified source files outside this task's explicit edit scope are byte-identical. Git index remains empty. |

Backend validation set DATABASE_URL=sqlite:// and ENVIRONMENT=test in the test process, removed both PostgreSQL test selectors, deselected PostgreSQL cases and installed a SQLAlchemy do_connect guard rejecting non-SQLite connections before any driver connection. The normal/legacy databases were never accessed. No PostgreSQL setup/start/stop, operational migration, seed, backfill, test wrapper or browser-acceptance command ran. Temporary SQLite fixtures exercise their own migration behavior; that is not an operational migration of any existing database.

The full backend command was equivalent to `python -m pytest -q -m "not postgres" -k "not postgres" --ignore=tests/test_registration_postgres.py`, with the additional connection guard and an ignored JUnit report. The separate final safety run used `python -m pytest tests/test_config.py -q` under isolated test settings. Backend tests emitted the existing Starlette/httpx TestClient deprecation warning.

API contract/schema comparisons compiled offline. Build outputs and raw logs remain ignored. The final React rerun uses `npm.cmd --prefix web test -- --configLoader runner --maxWorkers=1`, reducing contention without changing assertions or timeouts. Windows sandbox esbuild configuration access initially required a retry with local execution permission; no security/configuration assertion was relaxed.

## Remote settings and outstanding decisions

[GitHub settings](github-settings.md) records the requested description/topics/settings and current authentication limitation. No remote update, privacy check, Dependabot enablement or account-plan/protection inspection can be claimed without authentication. Branch protections are not changed. The badge targets the existing workflow path on main; private remote badge rendering was not authenticated or verified.

No software licence or redistribution rights were added. Brand-reference permission, third-party notices and historical copied-source provenance still need review before any public release. No independent audit, production deployment or advisory remediation is claimed.

## Preservation boundary

The ignored .env (including its protected legacy TEST_DATABASE_URL) is hash-checked unchanged. Frozen migration/schema/model/reference files and the existing timeout implementation are compared with the initial working-copy hashes. No database cluster is operated and no user database is connected to. All previous local changes remain; nothing is staged, committed, pushed, released or deployed.
