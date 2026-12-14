# Team project management upgrade

> Historical learning milestone. For current CYKEEN capabilities through schema 011 use the [architecture](architecture.md), [setup](setup.md) and [manual demonstration](supervisor-demo.md). Commands and verification counts below describe the original scope, not current setup approval.

Historical team-upgrade record: **2 November 2026**. Results and screenshots below are dated claims, not freshly verified results or current suite totals. React was added later; see [web guide](../web/README.md). Historical `evidence/` records are excluded from the proposed initial baseline. Current project behavior is implemented through [Phase 4E](phase-4e-frontend.md); this older report remains a historical record.

This focused extension keeps FastAPI, PostgreSQL, vanilla HTML/CSS/JavaScript, Argon2id sessions and CSRF protection. That historical extension added no frontend framework, external integration, notification service or real-time infrastructure; the current product also has React. Seeded examples are explicitly demonstration data, not internship records.

## Implemented behavior

- A four-column board (To Do, In Progress, Review, Completed) and list view share the same task API. Keyboard-accessible status selectors update tasks without requiring drag-and-drop. The stored `done` value is retained for compatibility and displayed as Completed.
- Low/Medium/High/Critical priorities, optional due dates and overdue indicators. A task is overdue before today's UTC calendar date unless completed; due today is not overdue.
- Current backend assignment requires active workspace owner/admin authority and a same-workspace assignee. The team API lists workspace members. Registration alone creates no membership; React provides workspace onboarding. Older UI role checks can disagree with backend workspace authority.
- Dashboard totals, completion percentage, overdue count and an accessible meter chart aggregate **all authorized tasks**, independently of the current page and filters.
- Server-side literal-text search and status, priority, category, assignee, unassigned, uncategorized and overdue filters. Search previews the current page while typing; press Enter or Apply filters to query all authorized tasks. Board and list display the current page of at most 100 results.
- Authorized comments and read-only activity history for creation, assignment and status transitions. Comments are rendered as text, limited to 2,000 characters, and never interpreted as HTML. The UI shows the latest 100 comments chronologically and latest 100 activity entries; API pagination supports older records.

## Authorization rules

| Operation within an active workspace | Workspace owner/admin | Task owner | Assigned member | Unrelated member |
|---|---|---|---|---|
| Read task/comments/history | Yes | Yes | Yes | No |
| Change status via PATCH | Yes | Yes | Yes | No |
| Add a comment | Yes | Yes | Yes | No |
| Edit task fields via PUT | Yes | Yes | No | No |
| Delete task | Yes | Yes | No | No |
| Assign/unassign a task | Yes | No | No | No |

Ownership is never transferred by assignment. Ordinary users cannot set `assignee_id`, including clearing it. Omitting that field during PUT preserves an existing assignment. Unassignment/reassignment immediately removes the previous assignee's access unless they own the task or hold workspace administration. Workspace owners/admins see all tasks in that workspace; ordinary members see owned/assigned tasks. The current team API lists active workspace members. Global roles do not bypass workspace membership. All new routes require a valid session; mutations use the existing Origin/CSRF checks.

## Migration and genuine results

At that milestone the runner supported 001–006, locks PostgreSQL transactionally and applies all pending versions; fresh initialization stamps 1–6. SQL 001/002 alone does not create comments/activity; the audited legacy source already contains both tables. Approved future compatibility preflight must verify their shape/content before writes. Those historical checkpoint limits were later replaced by the explicit-target runner through 011; see the current database guide. Do not run migrate/init/seed on normal `apexium`: owner selection, user 1 inclusion, role mapping and demo conversion remain unresolved. Backup/rehearsal and execution need separate approval. See the [migration design](phase-4b-migration-design.md).

The live migration applied `[2]` and a repeat applied `[]`, preserving the existing user, credential/role values and session exactly. There were no pre-existing tasks in the live database. Separate PostgreSQL tests upgraded a populated original schema, preserving its user, task and session, and deliberately injected an error to verify schema/data rollback. Results: `evidence/upgrade-migration.json` and migration cases in `upgrade-pytest.json`.

The full PostgreSQL run passed **117 pytest tests**, with no skips. Jest passed **58 tests**. Measured statement coverage is **91.03% Python** (609/669 statements) and **90.06% JavaScript** (426/473); both Week 2 utilities remain at 100%. Coverage includes the CLI modules even though separately executed CLI/browser subprocesses are not coverage-instrumented.

All **three Chrome acceptance scenarios passed** against real Uvicorn/PostgreSQL, including the earlier registration/login/logout/expiry/privacy cases and the new admin-assignment/member-completion/discussion workflow. Board layouts were checked at 375, 800 and 1280 pixels. Actual screenshots were inspected: `evidence/upgrade-board-1280.png` and `upgrade-board-375.png`. Reports: `upgrade-browser.json` and `upgrade-browser-results.json`. Initial selector/scroll-position failures in the retained browser regression were corrected without dropping its checks; initial failure output is retained separately. Ruff, formatting and ESLint results are recorded under `evidence/upgrade-*`.

## Demonstration accounts and launch

```powershell
# Only with a separately approved compatible schema/environment:
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000 --no-proxy-headers --http h11 --limit-concurrency 64 --timeout-keep-alive 5
```

Open **http://127.0.0.1:8000**. The local PostgreSQL instance uses port 55432 and ignored `.env`. A normal PostgreSQL installation can use the existing setup instructions instead.

| Seeded email | Role |
|---|---|
| `demo.admin@cykeen.example` | Administrator |
| `demo.alex@cykeen.example` | Team member |
| `demo.maya@cykeen.example` | Team member |
| `demo.sam@cykeen.example` | Team member |

Passwords are generated randomly and stored only in ignored `.tools/demo-accounts.json`. Open that file locally to obtain them; do not paste it into evidence, chat, Git or presentation screenshots. No passwords are included in these instructions. The actual first seed created four accounts and twelve tasks, twelve comments and thirty-three activity entries. The second seed created zero accounts and zero tasks. Existing users, credentials and edited demo tasks are not overwritten. An email collision with an unrelated account aborts rather than promoting or resetting it. If the private password file is lost, rerunning deliberately does not reset existing users.

Sample deadlines are relative to the first seed's current UTC date; reruns do not shift them. Activity entries state they were initialized as demo scenarios and are timestamped when seeded, never backdated.

In another terminal:

```powershell
.\.venv\Scripts\python.exe -m scripts.with_test_database --postgres-all --cov --cov-report=term-missing --cov-report=html
npm.cmd run coverage
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
npm.cmd run lint
.\.venv\Scripts\python.exe -m scripts.browser_acceptance --seed-demo
```

The browser runner seeds only its disposable test schema, uses a separate private credentials file, and removes that schema/file/server afterward. It never rewrites the normal demonstration accounts.

## Suggested supervisor walkthrough

1. Sign in as the demo administrator. Explain the demo banner and all-task dashboard totals/chart.
2. Open the board, inspect four statuses, priorities and due dates, then switch to list view.
3. Create a critical overdue task and assign it to Alex. Show filtering by assignee/priority and search with Apply filters.
4. Change its status to Review, open Discussion, add a comment and inspect the creation/assignment/status history.
5. In a separate browser profile, sign in as Alex. Complete the assigned task and add a reply; point out the absence of owner-only edit/delete and assignment controls.
6. Show migration repeatability and the PostgreSQL/browser test records. Existing authentication and privacy regressions remain in the suite.

## Known limitations

This is one lightweight workspace, not a multi-organization/project tenancy system. There is no drag-and-drop; accessible selectors are the chosen alternative. Board/list pagination is 100 tasks per page, team-directory results are capped at 1,000, and comments/history display 100 entries with API pagination available. Search requires Enter/Apply for the full server query. UTC dates determine overdue status. Concurrent edits remain last-write-wins; refresh to see other members' changes. Task history is removed with its task and is not a tamper-resistant security audit log. Migrations are forward-only; use database backups for operational recovery, not a destructive downgrade. No physical-device, screen-reader, other-browser, load or production HTTPS/deployment acceptance is claimed. GitHub was not pushed and nothing was deployed publicly.
