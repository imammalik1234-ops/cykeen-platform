# CYKEEN 2.0 — Phase 0.5 stabilization report

Assessment date: **14 December 2026, Asia/Singapore**. Working branch: `stabilization/phase-0.5`. Scope: baseline stabilization and security remediation only. **Phase 1 has not started.**

Sections 1–12 record the initial baseline. The subsequent repository reconciliation, fresh checks and CI coverage corrections are recorded in [section 13](#13-finalisation-and-closure-14-december-2026).

**Phase 0.5 local acceptance checks pass.** The complete PostgreSQL suite is green, all 14 Chrome scenarios finish and clean up, and the identified cross-spawn advisory is absent from both dependency trees. Recommend owner review of this branch. This is an engineering baseline, not approval for a public release, merge or Phase 1.

## 1. Original defects and reproduction

Phase 0 is recorded in [the assessment](cykeen-2-phase-0-assessment.md). Its complete disposable PostgreSQL run collected 430 cases: **190 passed, 1 failed, 1 skipped and 238 setup errors**, in 984.16 seconds. The standard Chrome run stalled without a final report; exploratory screenshots were separate evidence, not a suite pass.

The registration test called `Base.metadata.create_all(engine)` against the shared ORM metadata. The following connection-free sequence reproduces the contamination with the original implementation:

1. Call `checkpoint_metadata(11)`; the frozen contract guard passes.
2. Emit PostgreSQL DDL using `Base.metadata.create_all(create_mock_engine("postgresql+psycopg://", ...))`.
3. Call `checkpoint_metadata(11)` again; the guard fails.

The added regression failed with the original schema-creation helper and passed after the correction. This red/green check made no database connection.

Both npm lockfiles resolved `cross-spawn` to 7.0.6. Fresh Phase 0 audits reported the identified Critical advisory in both development trees. Root findings totaled 20; web findings totaled 8. Both production-only audits already reported zero findings.

## 2. Root causes

### Shared SQLAlchemy metadata

PostgreSQL emits cyclic foreign keys using separate `ALTER TABLE` statements. During this DDL process SQLAlchemy installs compiler rules on the constraint objects. Applying that operation directly to `Base.metadata` alters later SQLite DDL compilation used by the v11 fingerprint check. The guard correctly rejects the altered in-memory contract.

This was test contamination, not evidence that frozen files changed or that a user database was corrupt. The runtime here is SQLAlchemy 2.1.6 / Python 3.14.7.

### Native PostgreSQL fixture lifecycle

Of the original setup errors, 223 propagated from one 60-second `initdb` timeout; the remaining 15 setup errors and one failure involved the ORM guard. They were not 238 independent application bugs.

The fixture captured native helper output through `subprocess.PIPE`. Inherited Windows pipe handles can keep completion waiting for EOF after a parent exits. It now records stdout/stderr to an owned temporary log file, with stdin closed and the same 60-second command timeout. This removes the pipe-dependent completion path while preserving diagnostics and return-code checks.

The session fixture was also imported by several modules. Pytest registers those imported definitions separately: the setup-plan diagnostic showed multiple session setups. The imported fixture now delegates to one central session owner in `conftest.py`. Every consumer uses that one newly created cluster. The suite plugin still creates its own test database inside it, and individual foundation tests retain temporary-schema isolation.

### Chrome execution environment and selector drift

A debug run under the restricted Windows execution sandbox reproduced a startup problem: esbuild reported `Cannot read directory "../../..": Access is denied`, followed by dependency-resolution errors. The referenced dependency files existed. Server readiness did not finish normally. The owned diagnostic process tree was explicitly stopped before retrying outside the sandbox.

With the necessary execution permissions, both owned servers became ready and Chrome ran the scenarios. That exposed an independent, stale Calendar test selector: the task was visible on the Board, but the assertion reused the Calendar/List-only `Open task:` accessible label. The Board button derives its name from the task heading and description. The failure snapshot confirmed the task, filters and status column were present.

The earlier Phase 0 run lacked this debug trace, so its precise blocking stage cannot be proven retrospectively. The access-denied startup failure is a reproduced environmental limitation, not an inferred product defect.

## 3. Implemented corrections

- Registration schema creation uses `checkpoint_metadata(11)`, which first validates the unchanged frozen contract and returns independent cloned metadata. PostgreSQL DDL mutates only the clone.
- A connection-free regression asserts the shared contract before and after the actual registration schema helper. Existing real PostgreSQL registration, duplicate validation, password hash, login, CSRF and logout assertions remain.
- A central session fixture owns the temporary PostgreSQL cluster. Imported compatibility fixtures delegate to it. Native command logs use files instead of pipes; failure diagnostics and existing time limits remain.
- Playwright explicitly starts its backend with test settings, a SQLite application URL and cleared provider configuration. The fixture's explicit `Settings` instance also disables `.env` loading. Its owned temporary SQLite storage and synthetic AI provider remain in use.
- The Calendar scenario locates the Board task button by its exact task heading. Calendar/List assertions, persistence checks, permission revocation and responsive assertions remain enabled. No test was removed or marked skipped and no configured test/readiness timeout was increased.

No product feature, application schema, migration, historical fingerprint or protected database was changed.

## 4. Security remediation and dependency changes

Both lockfiles now resolve **`cross-spawn` 7.1.2**, staying within all existing parent ranges. Manifests are unchanged. The available 8.x major was deliberately unnecessary for this correction; no forced upgrade, dependency removal, override or direct dependency was added.

| Tree | Existing dependency paths into cross-spawn | Change |
|---|---|---|
| Root development tooling | ESLint 9.39.5 (`^7.0.6`), execa 5.1.1 (`^7.0.3`), foreground-child 3.3.1 (`^7.0.6`) | One lock entry: 7.0.6 → 7.1.2 |
| React development tooling | ESLint 10.15.0 (`^7.0.6`) | One lock entry: 7.0.6 → 7.1.2 |

The version choice covers the [identified advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) and its [follow-up advisory](https://github.com/advisories/GHSA-w3gc-668g-rf8f). Fresh audits contain neither advisory nor a `cross-spawn` vulnerability entry. This does not establish that the deployed application was exploitable through its development tooling.

| Fresh npm audit | Phase 0 | Phase 0.5 | Exit |
|---|---|---|---|
| Root, all dependencies | 18 Moderate, 1 High, 1 Critical | **18 Moderate, 1 High, 0 Critical** | 1, remaining findings |
| Web, all dependencies | 7 Moderate, 1 Critical | **7 Moderate, 0 High, 0 Critical** | 1, remaining findings |
| Root, production only | 0 | **0** | 0 |
| Web, production only | 0 | **0** | 0 |

The remaining development advisories, including root `ws` and glob/minimatch-related findings, are still open. This phase does not claim a clean full dependency inventory. Phase 0's Python-tooling findings were not remediated or re-audited; `pip check` is a consistency check, not a vulnerability audit.

Both clean installs passed using the changed lockfiles: root `npm ci --no-audit` in 82.75 seconds and web `npm --prefix web ci --no-audit` in 72.84 seconds. The reviewed lockfiles and unchanged manifests were verified again afterward. Installation warnings about deprecated tooling or optional install scripts not covered by npm's allow list remain visible; the installed platform binaries supported the successful build and tests. No manifest change or additional lock-entry change occurred.

## 5. Isolation and preservation verification

The focused PostgreSQL run covering registration, security assessment and API behavior completed with **46 passed, 1 skipped, zero failures/errors** (166.36 seconds in pytest; 195.62 seconds including its recorder). The skip is the SQLite parameter of a PostgreSQL catalog inventory test; that catalog query is inapplicable to SQLite.

The metadata regression also passes independently. The registration module passes independently as **2 passed** in 13.52 seconds (24.21 seconds including startup/recording), using `scripts.verify_backend tests/test_registration_postgres.py -q -rs --setup-show`. Setup output shows one owned cluster setup and teardown. The full suite below is the additional shared-process/order check; focused and complete-suite counts overlap and must not be added together.

The native cluster uses a new temporary directory, random loopback port and synthetic test role. Startup verifies the postmaster PID and queries the owned server's actual data directory before yielding it. Engines are disposed, temporary schemas are dropped only on that newly owned server, and teardown stops that cluster. The wrappers clear test database selectors and never select a database from `.env`.

Before Phase 0.5, 293 paths were fingerprinted, including `.env` and the Git index. The final comparison confirms **283 paths byte-identical**; the exceptions are exactly nine intentionally modified existing source/documentation files and the authorized Git index change. This new report is an additional path. `.env`, frozen models/contracts, schema exports, migrations and all other pre-existing working content remain unchanged. The index exception is required by the owner's updated commit policy. `main` still points to its original SHA.

## 6. Complete PostgreSQL results

Command:

```powershell
.\.venv\Scripts\python.exe -B -m scripts.verify_backend --postgres -q -rs --tb=short --junitxml=evidence/cykeen2-phase0.5/postgres-full-retry.xml
```

**430 passed, 1 skipped, zero failures and zero setup errors**, across 431 collected cases. Pytest elapsed **1024.27 seconds**; including startup/recording, **1037.25 seconds**, exit 0. The extra case relative to Phase 0 is the new metadata regression. JUnit independently records `tests=431`, `failures=0`, `errors=0`, `skipped=1`.

The sole skip is `test_isolated_postgres_view_function_and_rls_inventory[sqlite]`: PostgreSQL catalog inventory is not applicable to SQLite. Its PostgreSQL parameter passed. No new skip was introduced. Existing pytest assertion-rewrite and Starlette/httpx deprecation warnings remain visible.

The first Phase 0.5 full-run attempt lost its runner before a final result was recorded. Its partial log is retained and is not counted as a pass. The replacement complete run above has its own log and JUnit output. After it exited, the process check recorded **zero remaining PostgreSQL processes**; normal temporary-directory teardown completed without an error.

## 7. Standard Chrome results and repeatable procedure

Use Node 24 (verified here: 24.21.0), an installed Google Chrome, the project virtual environment and dependencies installed with `npm ci` in both roots. Close any earlier owned test run first. The config refuses to reuse existing servers on ports 18000 and 5174; do not terminate an unrelated process occupying either port.

Run in a normal permitted local terminal. When using a restricted coding-agent sandbox on Windows, approve the browser/server command outside that sandbox after an access-denied diagnostic; modifying application code or increasing timeouts does not fix a filesystem permission denial.

```powershell
npm.cmd --prefix web run test:e2e
```

For a saved diagnostic report without changing test selection or timeout settings:

```powershell
New-Item -ItemType Directory -Force evidence/cykeen2-phase0.5 | Out-Null
$env:DEBUG = 'pw:webserver'
$env:PLAYWRIGHT_JSON_OUTPUT_NAME = Join-Path (Get-Location) 'evidence/cykeen2-phase0.5/chrome-final-results.json'
npm.cmd --prefix web run test:e2e -- --reporter=line,json
```

Readiness, test progress, final report, exit code and release of both owned ports are all required. JSON output alone does not establish cleanup. The suite uses one worker, zero retries, real browser authentication/authorization and an owned synthetic backend. It makes no paid-provider request.

An intermediate diagnostic added an external five-minute suite bound solely to obtain failure evidence. It recorded **9 passed, 1 failed, 4 not completed**, plus suite/teardown deadline errors, and exited 1 in 304.67 seconds. The stale Board selector was the assertion failure. That short diagnostic bound is not a configured acceptance timeout and is absent from the final standard run. It is not represented as a pass.

**Final complete result: 14 passed, zero skipped, zero failed, zero flaky tests and zero suite errors.** Playwright recorded 226.63 seconds; the recorder exited **0 in 228.49 seconds**. Debug output confirms both readiness checks completed and both servers terminated normally. The final process/port assertion found **zero listeners on 18000/5174 and zero PostgreSQL processes**. No manual process termination was needed for the successful final run.

## 8. Before-and-after baseline

| Check | Phase 0 | Phase 0.5 |
|---|---|---|
| Metadata mutation regression | Reproduced contract failure | Independent regression passes; original code failed the same assertion |
| Targeted PostgreSQL | API diagnostic 13 passed; separate mixed diagnostic 3 passed | Broader registration/security/API selection: 46 passed, 1 justified skip |
| Full PostgreSQL | 190 passed, 1 failed, 1 skipped, 238 errors | **430 passed, 1 justified skip, 0 failures/errors** |
| Focused backend configuration/HTTP checks | 20 selected checks passed | **21 passed** across `test_config.py` and `test_security_http.py`; selection differs from Phase 0 |
| React components | 113 passed, 7 files | **113 passed, 7 files**, after clean installation |
| Retained JavaScript | 59 passed, 5 suites | **59 passed, 5 suites**, after clean installation |
| Frontend build / TypeScript | Passed | **Passed**, after clean installation; upstream annotation warnings remain nonblocking |
| Ruff lint/format | Passed | **Passed** |
| Root/web ESLint and web Prettier | Passed | **Passed** |
| Offline schema and API type checks | Passed | **Passed** |
| Python package consistency | Passed | **Passed** |
| Identified cross-spawn advisory | Present in both development trees | **Absent in both fresh audits** |
| Production-only Node audits | Zero findings in both | **Zero findings in both** |
| Standard Chrome | Inconclusive stalled run | **14 passed**, normal exit and owned-server cleanup verified |

One intermediate Jest run discovered duplicate copies of the five test files inside the ignored recovery backup and reported 118 passes. Those copies were renamed to non-executable snapshot extensions while the ZIP retains their original names. The authoritative rerun discovered the intended five suites and 59 tests. No application test was removed or changed for this correction, and the inflated count is not used as coverage evidence.

## 9. Git recovery and checkpoints

The owner explicitly superseded the attachment's original no-commit/no-push restriction. All checkpoints stay on `stabilization/phase-0.5`; `main` remains at `7613048a96af271837f5fe1959073b88cf0183be`. No merge, force push, history rewrite, branch deletion or deployment is authorized or performed.

There were **101 expanded pre-existing status entries**, including the Phase 0 report. An ignored recovery archive preserves their original bytes without `.env`, Git index, dependencies or raw operational evidence. The original contents were staged through a dedicated alternate index, leaving current working files untouched and excluding Phase 0.5 fixes. One status entry (`docs/standards.md`) normalized to the existing HEAD content; the baseline commit therefore contains 100 changed paths before rename detection, displayed as 97 files with three renames. That checkpoint is explicitly labelled WIP and documents the failing baseline.

| Checkpoint | Commit | Remote verification |
|---|---|---|
| Pre-stabilization WIP recovery | `8f9f59e4417c6b81290fae5e95ce369f4f1b95e2` | Pushed; local and remote SHA matched |
| Registration isolation and regression | `cfb020be423f388072d9afd33fe42f1fee1afc67` | Pushed; local and remote SHA matched |
| Minimal cross-spawn remediation | `075f89867fe965195a93b290068737e89e96600b` | Pushed; local and remote SHA matched |
| PostgreSQL suite reliability | `528800e310c99fd349eb6b12427efb4563f37b82` | Pushed; local and remote SHA matched |
| Chrome acceptance stabilization | `43b42dd1aca9c7ea8d4228d76a4a4c5598b8d523` | Pushed; local and remote SHA matched |
| Initial baseline documentation | `45131ca36f5983d9d1d004a45b628b6e023fc77c` | Pushed; local and remote SHA matched; subsequent finalisation below |

Only explicit paths are staged for each subsequent unit after relevant checks and diff review. The earlier WIP snapshot preserves existing owner work; it is not a claim that all those pre-existing edits were newly implemented or completed in Phase 0.5.

All source corrections are checkpointed. Only the two Phase 0.5 documentation paths remained for the final documentation commit. Raw evidence and recovery snapshots remain ignored; no unrelated working source changes remain. Remote Quality checks were still in progress at the latest observation of the PostgreSQL checkpoint. Do not infer a final-commit CI pass from the local results; check the latest branch workflow before approving a merge.

## 10. Changed-file inventory

These are changes relative to the protected pre-stabilization working state, separate from the 101 inventoried pre-existing entries:

| File | Reason |
|---|---|
| `tests/test_registration_postgres.py` | Clone validated checkpoint metadata; add a regression that detects shared-contract contamination |
| `tests/conftest.py` | Own one session PostgreSQL cluster for all fixture consumers |
| `tests/test_project_foundation.py` | Delegate imported fixture definitions; separate cluster lifecycle context; capture native helper output in files; bound the control connection |
| `package-lock.json` | Patch the single root cross-spawn resolution and its integrity metadata |
| `web/package-lock.json` | Patch the single web cross-spawn resolution and its integrity metadata |
| `web/playwright.config.ts` | Explicit isolated backend process environment for standard browser acceptance |
| `web/scripts/e2e_backend.py` | Disable `.env` loading in synthetic fixture settings |
| `web/tests/e2e/calendar.spec.ts` | Correct the Board-specific semantic locator while preserving the scenario assertions |
| `docs/testing.md` | Repeatable isolated-cluster and Windows browser procedure |
| This report | Reproductions, corrections, measured outcomes, remaining risks and recovery inventory |

Raw command logs, recorder JSON, JUnit, traces, synthetic screenshots and recovery snapshots remain ignored under `evidence/cykeen2-phase0.5/` or the existing ignored browser output directories. They are not application source or committed secrets.

## 11. Remaining risks and limitations

Completion of this phase establishes a testable engineering baseline; it does not make CYKEEN ready for a professional public release. The Phase 0 risk register remains applicable, including:

- Remaining development supply-chain advisories and Python build/runtime reproducibility work.
- Account recovery, verified email, password/session lifecycle and retention/export/deletion policies.
- Production React/API routing, HTTPS/proxy configuration, staging, backups and demonstrated restore, monitoring, incident ownership and rollback.
- Concurrent-edit conflict handling and complete workspace/project aggregates beyond current sampling limits.
- Cross-browser coverage, accessibility acceptance, capacity/performance measurements, legal/asset review and real-provider quality/cost acceptance.

Chrome coverage is one browser, not Firefox/WebKit or WCAG conformance. Synthetic AI acceptance does not verify a real provider's quality, latency or billing. Local results do not establish that remote CI has passed this final commit. Remaining advisory exits are preserved rather than treated as zero findings. The exact descendant retaining native helper pipe handles was not instrumented; the pipe-dependent completion path and duplicate fixture ownership were removed, and both targeted and complete Windows PostgreSQL runs now pass.

## 12. Recommendation and stop point

**Recommend Phase 0.5 for owner review.** The complete PostgreSQL suite and standard Chrome run pass, the frozen/protected-file checks remain intact, and the identified advisory is remediated in both trees. The final handoff supplies the documentation checkpoint and remote hash confirmation. Latest-commit CI remains an owner merge gate, not an assumed result.

The next authorized planning gate is the Phase 1 PRD and acceptance scope, after the owner reviews this report and the stabilization branch. There is no evidence-based completion percentage or release date until that scope and the remaining release blockers are resolved. **Do not merge, deploy or begin Phase 1 from this report.**

## 13. Finalisation and closure (14–15 December 2026)

**Recommend Phase 0.5 for owner closure review once all three CI jobs pass on the final checkpoint.** The [corrected CI run](https://github.com/imammalik1234-ops/cykeen-platform/actions/runs/49305135906) passed on source checkpoint `28a391e575d018bce965fc6982cbb99cd96a511f`. A subsequent run exposed a mention-editor timing defect, described below. The final handoff records the final checkpoint, its actual CI result and matching remote backup; a prior green run is not substituted for that gate.

### Reconciliation

Fetched `origin` without changing the working tree. Both stabilization heads started at `45131ca36f5983d9d1d004a45b628b6e023fc77c`; the tree and index were clean. `git merge-base --is-ancestor 8f9f59e 45131ca` succeeds and `git rev-list --left-right --count 8f9f59e...45131ca` reports **0 / 5**. All recovered work is already included. There is no outstanding recovered branch or uncommitted change to cherry-pick or merge. Local/remote `main` remain at `7613048a96af271837f5fe1959073b88cf0183be`.

### Outstanding gaps addressed

- The earlier [successful baseline CI run](https://github.com/imammalik1234-ops/cykeen-platform/actions/runs/49294774166) actually ran **339 backend cases with 92 skips**, and its two jobs did not run Chrome. Its success was not complete PostgreSQL/browser acceptance. The new supplemental `acceptance` job runs the existing complete PostgreSQL suite and Chrome scenarios, retaining the original SQLite/coverage and web jobs.
- Enabling that coverage exposed a real Linux fixture startup defect. Debian's PostgreSQL attempted a Unix-socket lock under `/var/run/postgresql`, which the unprivileged CI runner cannot write. The [first acceptance run](https://github.com/imammalik1234-ops/cykeen-platform/actions/runs/49303931107) correctly failed with **431 propagated setup errors**, all from that shared startup failure; Chrome was consequently not run. The fixture now disables Unix sockets and uses its existing random loopback TCP port. No host permission change or database privilege expansion is needed.
- Acceptance gates reject unexpected backend skips, empty reports and skipped/flaky/failed browser results. Ten positive/negative checks verified the gate logic against saved passing reports and deliberately invalid reports. No existing test, assertion, retry policy or test timeout was weakened. Synthetic diagnostics are retained as seven-day CI artifacts rather than committed files.
- The [documentation-checkpoint CI run](https://github.com/imammalik1234-ops/cykeen-platform/actions/runs/49307223094) passed backend and browser acceptance (**430 passed / 1 justified skip**, **14 Chrome passed**) but failed React with **112 passed / 1 failed**. The complete-token removal test exposed a delayed `requestAnimationFrame` moving the mention editor's caret after subsequent typing. A deterministic regression reproduced reordered text (`cdab` instead of `abcd`) on the old implementation. Restoring the caret in a layout effect after the controlled textarea update removes that delayed callback. The new regression and all existing mention assertions are retained; this is a correction to existing input behavior.

Authentication/session and tenant-boundary findings were reviewed against the existing implementations and regressions. Password hashing, token hashing/rotation/expiry/logout, secure cookie settings, membership-derived authority, cross-workspace IDs, CSRF, required Origin, ingress framing and forwarding-header enforcement remain covered. No additional application security defect was demonstrated in this scoped review; application authentication and authorisation code was not rewritten.

### Exact verification

| Check | Finalisation result |
|---|---|
| Local PostgreSQL auth, workspace API, registration and real HTTP security modules | **40 passed, 0 skipped/failures/errors**, pytest 175.81 seconds |
| Local owned PostgreSQL startup and metadata/registration regressions after the socket correction | **2 passed, 0 skipped/failures/errors**, pytest 7.91 seconds |
| React unit/integration suite after the mention correction | **114 passed**, seven files; no failures/skips, exit 0 in 98.30 seconds |
| Mention regression and notification integration module | Old implementation fails the deterministic caret regression; corrected module **20 passed**, including all existing cases |
| Legacy JavaScript | **59 passed**, five suites; no failures/skips |
| Local standard Chrome after the mention correction | **14 passed**, no skipped/flaky cases or suite errors, exit 0 in 424.04 seconds; both servers terminated normally |
| Type checking and production build | **Passed**, exit 0 |
| Root/web ESLint, web Prettier, Ruff lint/format | **Passed**, exit 0 |
| Generated API and offline schema checks | **Passed**, exit 0 |
| Complete Linux PostgreSQL acceptance | **430 passed, 1 justified SQLite catalog skip, 0 failures/errors**, pytest 240.62 seconds; strict skip gate passed |
| Complete Linux Chrome acceptance | **14 passed** in 2.9 minutes; empty/skip/flaky/error gate passed |
| Retained CI SQLite/coverage job | **339 passed, 92 scoped skips**, pytest 229.79 seconds; PostgreSQL-oriented cases are exercised by the complete acceptance job |
| CI clean npm installs / production audits | Both trees installed successfully; both production audits report **0 findings**; full development findings remain **19 root / 7 web** |

The focused suites and CI jobs overlap; counts are not additive. An intermediate local React run alongside build/lint/format work had **112 passed / 2 calendar timeouts** at the existing five-second limit. Running the unchanged complete suite alone passed all 114 cases; no test timeout, retry, assertion or calendar code was changed. A formatting check also caught the new regression's line wrapping; the explicit file was formatted and the full check passed. These failed intermediate runs remain in the ignored evidence.

The earlier full Windows PostgreSQL result remains recorded in section 6 and was not rerun unnecessarily. Final local cleanup found zero owned browser listeners and zero PostgreSQL processes. Preservation checks found **280 inventoried paths byte-identical** outside approved changes, including `.env` and the frozen contracts. Existing upstream deprecation/annotation warnings remain visible. The successful acceptance [artifact](https://github.com/imammalik1234-ops/cykeen-platform/actions/runs/49305135906/artifacts/16760782571) contains JUnit, browser JSON and synthetic diagnostics, retained until 21 December 2026.

### Files and checkpoints

Six files change during finalisation:

| File | Finalisation change |
|---|---|
| `.github/workflows/quality.yml` | Supplemental complete PostgreSQL/Chrome acceptance job, strict report gates and retained diagnostics |
| `tests/test_project_foundation.py` | Disable Unix sockets for the owned TCP-only test server |
| `web/src/features/tasks/mention-composer.tsx` | Restore the caret during the DOM commit before subsequent user input |
| `web/src/features/notifications/notifications.test.tsx` | Reproduce continued typing before a delayed animation frame and assert intact text |
| `docs/testing.md` | Explain the unprivileged Linux fixture and CI acceptance procedure |
| This report | Reconciliation, actual missing/skipped coverage, failure diagnosis and closure evidence |

| Checkpoint | Commit | Remote backup |
|---|---|---|
| New CI acceptance coverage | `e52c7acf717a84d6cc6d8a14c40901790fe6afda` | Pushed; local/remote SHA matched; initial Linux failure recorded above |
| Linux fixture correction | `28a391e575d018bce965fc6982cbb99cd96a511f` | Pushed; local/remote SHA matched |
| Finalisation documentation | `ed1ab46a3ca7a398a909b5f497a33b75710ab3b7` | Pushed; local/remote SHA matched; React failure recorded above |
| Mention timing correction and updated evidence | SHA supplied in final handoff | Verify after push and require all three CI jobs |

No dependency manifest or lockfile changed. Node installations remain locked and are checked through `npm ci`; the previously remediated cross-spawn resolution remains 7.1.2 in both trees. Python version ranges still lack a production deployment lock, as already tracked in Phase 0; no new package manager or speculative dependency upgrade was introduced. Remaining development advisories and the public-release risks in section 11 remain open. `.env`, models, contracts, schema exports, migrations and pre-existing owner work are preserved.

**Phase 0.5 closure requires owner review and a green final-checkpoint CI run.** Recovered work is reconciled, the Linux fixture and mention timing defects are addressed, and complete PostgreSQL/Chrome acceptance is now enforced in CI. The public-release blockers in section 11 remain outside this baseline closure. Final handoff supplies the final SHA, matching remote confirmation, latest CI status and any remaining uncommitted work. Owner review remains required before merging. No Phase 1 work, product feature, redesign or deployment is included.
