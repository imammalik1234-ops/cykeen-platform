# Historical demonstration guide

> Superseded; commands/results below belong to the original milestone. Use [current manual acceptance](../supervisor-demo.md).

# Supervisor demonstration and technical questions

Historical acceptance/results record: **2 November 2026**, not freshly verified. Current source is newer than the normal legacy database audited at versions 1/2 on 12 November 2026. Do not run migrate/init/seed there. Legacy owner, user 1 inclusion, role mapping, demo transformations and a target-005 checkpoint remain unresolved; the [migration design](../phase-4b-migration-design.md) requires separate backup/rehearsal/execution approvals. React runs in development on 5173; the retained vanilla client/API on 8000. Registration creates no membership; use React onboarding. Backend authority comes from active workspace membership, not global user role. Project policy remains design-only.

For the upgraded demonstration, start with the [team project management walkthrough](../team-upgrade.md): sign in as `demo.admin@cykeen.example`, show dashboard totals, board/list and filters, assign a critical overdue task, add discussion, then use a separate profile as Alex to complete the assigned work. Generated passwords are in ignored `.tools/demo-accounts.json`; open it privately. The week-by-week sequence below remains available for explaining the learning progression.

Before a future session, obtain a separately approved compatible environment and record checks actually run. Do not initialize or migrate the normal legacy database as a setup shortcut. Use demonstration accounts, never production credentials. Disclose which checks have actually run. The code/report were created on 2 November 2026; do not present module numbers as historical work dates.

The historical/audited Windows PostgreSQL target is 17.11 on 55432, distinct from WSL 5432; no service state was checked here. With an already prepared compatible environment:

```powershell
# Only with a separately approved compatible schema/environment:
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000 --no-proxy-headers --http h11 --limit-concurrency 64 --timeout-keep-alive 5
```

Open **http://127.0.0.1:8000**. In another terminal, show verified acceptance:

```powershell
.\.venv\Scripts\python.exe -m scripts.with_test_database -m postgres -v
.\.venv\Scripts\python.exe -m scripts.with_test_database --postgres-all
.\.venv\Scripts\python.exe -m scripts.sql_acceptance
.\.venv\Scripts\python.exe -m scripts.browser_acceptance --seed-demo
```

Historical upgrade results, 2 November 2026: all 117 Python tests passed with PostgreSQL; 58 Jest tests passed; three real-Chrome scenarios passed. Coverage is 91.03% Python and 90.06% JavaScript, with 100% statements for both Week 2 utilities. Show `evidence/upgrade-*` records and board screenshots. Earlier `acceptance-*` and two-skip records remain as historical implementation evidence.

Suggested demonstration order (about 20–25 minutes):

1. **Week 1 (2 min):** Show the repository layout/setup guide and run both Hello World files. Explain the virtual environment and ignored configuration.
2. **Week 2 (2 min):** Read the small Python/JS text utilities side by side; explain whitespace and capitalization contracts. Run Ruff and ESLint.
3. **Week 3 (3 min):** Run utility pytest/Jest tests and measured coverage. Open HTML reports. Point out invalid/empty/boundary tests and the Python fixture.
4. **Week 4 (3 min):** Show the clearly labeled representative broken fixtures and corrected functions. Run regression tests. Explain the real AUTH-001 bug and retained failure evidence. Demonstrate VS Code breakpoints only if actually doing so live.
5. **Week 5 (3 min):** Show OpenAPI models/routes and run `python -m scripts.api_demo` against the real server. Explain status codes and full-replacement PUT.
6. **Week 6 (3 min):** Show ER diagram, generated DDL and live schema evidence. Run the two now-passing PostgreSQL tests and the tracked SQL exercise; explain constraints, joins and rollback. Demonstrate a persisted task after restarting the application live if desired.
7. **Week 7 (4 min):** Register/login, create/edit/filter/delete, resize to mobile, navigate with keyboard and demonstrate an offline/retry state. Show actual Chrome screenshots/results at 375/800/1280px. Broader screen-reader and physical-device checks remain unperformed.
8. **Week 8 (4 min):** Use separate accounts to show isolation, promote an existing account with the CLI, explain admin access and cookie/CSRF design. Run real-session tests and show logout replay rejection in test code. Never display raw passwords/cookies to an audience.

| Likely question | Concise explanation |
|---|---|
| Why one integrated project? | Exercises teach small concepts independently; API/database/frontend/auth apply them in one understandable system. |
| What is a virtual environment? | An isolated Python interpreter/package environment so project dependencies do not replace global packages. |
| Why both linting and tests? | Linting checks style and common mistakes; tests check observable behavior. Neither proves the other. |
| What does 100% utility coverage mean? | Every measured statement executed; it does not prove every possible input or every security property is correct. |
| Unit vs integration test? | A utility test isolates a function; an API test crosses HTTP/application/storage layers; a PostgreSQL test checks the actual database engine. |
| Why is SQLite insufficient? | It differs in types, constraints, SQL semantics and concurrency. The separate PostgreSQL checks and the all-tests-on-PostgreSQL run now pass. |
| Why Pydantic models? | They define validated inputs and explicit public outputs, rejecting extra role/owner fields and generating OpenAPI. |
| Why 401 vs 403? | 401 means no valid authentication; 403 means the request is understood but authorization/CSRF/origin policy denies it. |
| What stops SQL injection? | SQLAlchemy binds values separately from SQL syntax. Dynamic test-schema names are generated internally, never user supplied. |
| What is a transaction? | Related writes commit together or roll back together. Session close rolls back uncommitted changes after errors. |
| Why foreign keys and checks? | They protect relational integrity even if a write bypasses HTTP validation. |
| Why these indexes? | Owner/time supports private task listing; category and session indexes support lookups/cleanup. Indexes cost write/storage overhead. |
| Why hash passwords with Argon2id? | A salted, memory-hard password hash slows offline guessing; plaintext is never stored or recoverable. |
| Why SHA-256 for session tokens but not passwords? | Tokens contain cryptographic random entropy; human passwords do not and require slow password hashing. |
| How does CSRF work here? | A malicious site cannot read the per-session token; mutations require it plus the exact Origin. SameSite adds another layer. |
| What does HttpOnly do? | It prevents JavaScript from reading the session cookie; it does not by itself stop CSRF or all effects of XSS. |
| How is logout enforced? | Delete the server-side session row, so replaying the old browser cookie fails. |
| Can registration create an admin? | No. Inputs forbid extra fields and role defaults to user; only a local administrator CLI can promote an existing account. |
| How do you prevent task XSS? | Create DOM elements and set textContent; the application's CSP disallows inline scripts. |
| Why no localStorage token? | The browser manages an HttpOnly session cookie; JavaScript only holds the separate CSRF token in memory. |
| How was expiry verified quickly? | Only the acceptance user's stored session expiry was moved into the past in a disposable schema; the next real browser request was rejected. No eight-hour wait was claimed. |
| What is still unverified? | Screen readers, physical devices, other browsers, remote CI, production HTTPS/deployment and production operations. Local PostgreSQL/Chrome acceptance passed. |
| What would you improve next? | Complete broader acceptance if required, then consider migrations, shared rate limiting, account recovery and revision conflict handling according to actual project needs. |
