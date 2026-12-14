# API contracts and requests

Current contract through schema 011. React uses the local Vite proxy; FastAPI serves APIs and the retained vanilla client. Use generated OpenAPI as the machine-readable contract.

## Notifications and mentions (Phase 6A)

These endpoints use the selected workspace and current user. Read mutations require
the existing CSRF token. Inaccessible resources are excluded from lists and counts.

| Method | Endpoint | Result |
|---|---|---|
| GET | `/api/notifications?limit=25&before=123&unread=true` | Newest-first array; optional exclusive ID cursor; limit 1–100 |
| GET | `/api/notifications/unread-count` | `{ "count": 3 }` for currently accessible notifications |
| PATCH | `/api/notifications/{id}/read` | 204; ownership/access enforced; repeated reads are safe |
| PATCH | `/api/notifications/read-all?through_id=123` | `{ "updated": 3 }`; optional inclusive snapshot ID |
| GET | `/api/tasks/{id}/mention-candidates?q=name&limit=25&offset=0` | Eligible users only, ordered by email/ID |
| GET | `/api/tasks/{id}/comments/{comment_id}` | Authorized individual comment, including persisted mentions |

Comment POST accepts `mentioned_user_ids` (up to 20 positive IDs) alongside `body`.
Each referenced user must currently be eligible to read the task and have a matching
`@email` token in the body. Invalid access returns 400, missing token returns 422;
neither persists a comment or notifications. Responses include
`mentions: [{ "user_id": 2, "email": "member@example.test" }]`.

Notification objects include recipient/actor IDs, actor email, workspace/project/
task/comment IDs, `kind`, plain-text `content`, `created_at` and nullable `read_at`.
Assignment, comment, mention, project-addition and project-role-change delivery
excludes the actor and deduplicates by recipient/event. Revoked access hides old
previews/counts and returns 404 for individual read attempts. See
[Phase 6A](phase-6a-notifications.md) for transaction and retention details.

The same FastAPI server hosts HTML and JSON. Interactive OpenAPI: `/docs`; schema: `/openapi.json`. Registration/login require JSON and an exact `Origin` matching `APP_ORIGIN`. Every authenticated mutation additionally requires `X-CSRF-Token` from login or `/api/auth/me`. Browsers attach the HttpOnly cookie automatically; JavaScript stores only the CSRF token in memory. Curl needs a cookie jar. `/docs` can explore models, but its built-in mutations do not automatically supply CSRF; use the UI or examples below.

## Current workspace boundary

Task, category, analytics, team and admin-user requests resolve `X-Workspace-ID` through active workspace membership. All "admin" permissions below mean active workspace owner/admin authority, never global `users.role`. Cross-workspace task IDs return 404; inaccessible tasks within a workspace currently return 403. The header is only a selector. Without it, a sole membership is selected; no membership returns 403, multiple memberships require explicit selection (409), invalid header is 400 and inaccessible workspace is 404. Registration creates no membership. See [workspace APIs](workspace-api.md) for creation, onboarding, invitations and membership lifecycle.

Project APIs and project-linked task management are implemented. Tasks accept/return nullable `project_id`; listing supports project filtering. Project access expands task reads, comments and status changes to authorized participants. Project owners/managers and workspace owners/admins manage project tasks and assignments; task owners may edit their own details. Restricted-project assignees require explicit membership. Archived project work is read-only. See [Phase 4D recovery and endpoint rules](phase-4d-recovery.md). Use a separately authorized compatible schema; the normal legacy database remains migration-blocked.

| Method | Path | Result | Authorization |
|---|---|---|---|
| POST | `/api/auth/register` | 201 public user | Anonymous; never accepts role |
| POST | `/api/auth/login` | 200 `{user, csrf_token}`; sets cookie | Valid credentials |
| GET | `/api/auth/me` | 200 `{user, csrf_token}` | Current session |
| POST | `/api/auth/logout` | 204; invalidates session | Session + CSRF |
| GET | `/api/tasks?limit=100&offset=0` | 200 task array, newest first | Workspace owner/assignee/admin scope plus accessible project tasks |
| GET | `/api/tasks/{task_id}` | 200 task | Workspace owner/assignee/admin or project participant |
| POST | `/api/tasks` | 201 task | Session + CSRF; owner set by server |
| PUT | `/api/tasks/{task_id}` | 200 task | Task owner, project owner/manager or workspace admin + CSRF |
| DELETE | `/api/tasks/{task_id}` | 204, no body; 409 if ever project-linked | Existing task management + CSRF |
| PATCH | `/api/tasks/{task_id}/project` | Required `{project_id: ID}` or explicit null; 200 task | Source/destination management + CSRF; schema 009 |
| GET | `/api/categories` | 200 workspace categories | Workspace membership |
| POST | `/api/categories` | 201 category | Admin + CSRF |
| GET | `/api/admin/users` | 200 public users (first 100) | Admin |

Task request: `title` (trimmed, 1–200), `description` (0–4000, default empty), `status` (`todo|in_progress|review|done`, default `todo`), `priority` (`low|medium|high|critical`, default `medium`), `due_date` (ISO date or null), `category_id` (same-workspace ID or null), `project_id` (accessible active same-workspace project ID or null), and `assignee_id` (active eligible workspace member ID or null; project owner/manager or workspace administrator only). PUT preserves an omitted project association and rejects an explicitly different association. PUT resets other omitted optional fields except assignment: omission preserves it; explicit null unassigns and requires workspace administration. Owner/workspace are server-derived, not caller-controlled. Response adds `id`, `owner_id`, timestamps, `is_overdue` and `is_demo`; private seed keys are excluded. Extra fields are rejected.

## Project management contracts (Phase 4E)

The React `/projects` and `/projects/{id}` routes integrate the existing project
APIs. GET `/api/projects?limit=100&offset=0` returns accessible projects only;
there are no server project-search/status filters. POST accepts `name` (1–120),
`description` (up to 4,000) and `access_mode` (`workspace|restricted`). GET/PATCH
`/api/projects/{id}` read/edit metadata; PATCH accepts only `name`/`description`.
Project responses include owner ID, status, visibility, effective role and explicit
membership flag. Workspace administrative authority is separate from effective
project role and is obtained from the selected workspace.

PATCH `/api/projects/{id}/access-mode` accepts `{access_mode}`. POST `archive`
and `restore` subroutes perform lifecycle changes. GET/POST `members` lists/adds
members; PATCH/DELETE `members/{user_id}` changes a stored `manager|member` role
or removes membership. Project managers cannot grant/manage managers. Owner role
is derived from the project owner pointer and cannot be edited through members.
GET `activity?limit=100&offset=0` returns read-only project events; metadata payloads
contain `{field: {before, after}}`. IDs remain valid history references after departure.

Tasks return `project_id` and the output-only `ever_project_linked` retention
flag. `PATCH /api/tasks/{id}/project` requires `{project_id: ID}` or explicit
`{project_id: null}` for detachment. Omitting it is 422. Ordinary PUT preserves an
omitted/unchanged association and rejects a different association (400). Movement
requires source/destination management, active projects and eligible existing
owners/assignees; success preserves task ID/history and records an atomic activity
event. Retention survives detachment and deletion remains 409. See the
[Phase 4E workflows and limits](phase-4e-frontend.md).

## Existing task planning endpoints

| Method | Path | Result / policy |
|---|---|---|
| PATCH | `/api/tasks/{task_id}/status` | `{status}` → task; owner, assignee or admin + CSRF; records an actual transition once |
| GET | `/api/analytics` | Total/completed/overdue/completion_rate/by_status/demo_tasks across all authorized tasks |
| GET | `/api/team` | Active members of the selected workspace, for any workspace member; max 1,000 |
| GET | `/api/tasks/{task_id}/comments?limit=100&offset=0` | Authorized owner/assignee/admin; latest page, returned chronologically |
| POST | `/api/tasks/{task_id}/comments` | `{body}` (trimmed, 1–2,000 characters) → 201 comment; task access + CSRF |
| GET | `/api/tasks/{task_id}/activity?limit=100&offset=0` | Authorized task history, newest first; creation/assignment/status/project-association events |

Task listing includes owned **or assigned** workspace-level tasks plus all tasks in accessible projects for ordinary members; workspace owners/admins see all tasks in that workspace. Full PUT requires task ownership, project management or workspace administration; permanent DELETE is limited to never-linked tasks under the existing owner/admin policy; assignees use status PATCH/comments. Assignment does not confer ownership. Unknown or nonmember assignees produce 400; invalid fields produce 422. `/api/admin/users` requires workspace administration and lists at most 100 workspace members. DELETE removes discussion/history only for tasks that have never been project-linked. Lifetime retention survives detachment; project-linked history is preserved. The workspace-level rules in this section are extended by the project permissions above.

`GET /api/tasks` additionally accepts `q` (literal case-insensitive title/description text, max 200), `status`, `priority`, `category_id`, `assignee_id` (positive ID or `unassigned`), `uncategorized=true`, and `overdue=true`. Limits remain 1–100 with nonnegative offset. Filters always intersect the authorization scope. Dashboard analytics intentionally ignore pagination/filtering and describe all authorized tasks. Completed tasks are never overdue; dates are evaluated against today's UTC date. The stored `done` value remains compatible with older clients and is displayed as Completed.

Status meanings: 400 unknown category/assignee or invalid host; 401 absent/invalid/expired session or credentials; 403 inaccessible task, administrator restriction, missing/bad CSRF or origin; 404 missing task; 409 duplicate email/category or relational conflict; 415 wrong content type; 422 request validation; 429 auth throttle; 503 database unavailable. No request bodies, passwords or database details are returned with validation/service errors. An inaccessible existing task returns 403 (and thus reveals existence); this is a documented educational tradeoff.

The examples below write data and are only for a separately authorized dedicated development/test environment, never implicit permission to change the normal legacy database. The interactive walkthrough is a legacy helper; do not assume it handles multi-workspace selection:

```powershell
.\.venv\Scripts\python.exe -m scripts.api_demo
```

For curl (Bash/Git Bash), keep the ignored cookie jar private:

```bash
BASE=http://127.0.0.1:8000
# Register/login with JSON supplied over stdin to avoid passwords in shell history.
# Enter {"email":"your-email","password":"your-chosen-password"}, then EOF.
curl -i "$BASE/api/auth/register" -H "Origin: $BASE" -H 'Content-Type: application/json' --data-binary @-
curl -c .cookies.txt "$BASE/api/auth/login" -H "Origin: $BASE" -H 'Content-Type: application/json' --data-binary @-
curl -b .cookies.txt "$BASE/api/auth/me"
read -r -p 'Paste csrf_token from the login/me response: ' CSRF
curl -b .cookies.txt "$BASE/api/workspaces"
# Select an ID from your own membership list; onboard first if it is empty.
read -r -p 'Workspace ID from your memberships: ' WORKSPACE_ID
curl -b .cookies.txt -H "X-Workspace-ID: $WORKSPACE_ID" "$BASE/api/tasks"
curl -b .cookies.txt -H "X-Workspace-ID: $WORKSPACE_ID" -H "Origin: $BASE" -H "X-CSRF-Token: $CSRF" -H 'Content-Type: application/json' \
  -d '{"title":"Explain REST","status":"todo"}' "$BASE/api/tasks"
# Replace 1 with the ID returned above.
curl -b .cookies.txt -H "X-Workspace-ID: $WORKSPACE_ID" "$BASE/api/tasks/1"
curl -X PUT -b .cookies.txt -H "X-Workspace-ID: $WORKSPACE_ID" -H "Origin: $BASE" -H "X-CSRF-Token: $CSRF" -H 'Content-Type: application/json' \
  -d '{"title":"Explain REST","status":"done"}' "$BASE/api/tasks/1"
curl -X DELETE -b .cookies.txt -H "X-Workspace-ID: $WORKSPACE_ID" -H "Origin: $BASE" -H "X-CSRF-Token: $CSRF" "$BASE/api/tasks/1"
curl -X POST -b .cookies.txt -H "Origin: $BASE" -H "X-CSRF-Token: $CSRF" "$BASE/api/auth/logout"
```

Executable acceptance tests: `tests/test_api.py` isolates CRUD using an explicit dependency override. `tests/test_auth.py` exercises real registration, login, cookies, CSRF and owner/admin boundaries; it does not use an authentication override. `tests/test_postgres.py` separately verifies PostgreSQL behavior when configured.

## Calendar read filters (Phase 5A)

GET `/api/tasks` adds optional `due_from` and `due_to` (inclusive ISO dates),
`undated=true` (null due dates only) and `workspace_only=true` (null project only).
These intersect all existing filters and task visibility. The API returns 422 for
invalid dates, reversed bounds, undated plus either bound, or workspace-only plus
`project_id`. Existing callers retain the same unfiltered response and pagination.
Archived-project tasks remain readable when authorized. Selecting a project never
grants access to it.

The calendar uses these optional filters on the existing endpoint and traverses
100-row pages for its visible scheduled period. This is the smallest backend
correction needed to avoid incomplete client-side date filtering of a single page.
It changes neither storage nor mutation permissions. Scheduling uses the existing
PUT `/api/tasks/{id}` contract: send the current editable metadata with the new
`due_date`, omit `project_id` and preserve unchanged assignment. Association changes
still require PATCH `/api/tasks/{id}/project`. Date-only scheduling preserves existing
comments/activity; the existing PUT records status/assignment changes, not a separate
due-date activity event. No migration or new event kind is added.


## AI planning and intelligence (Phase 7)

The `/api/ai` endpoints provide opt-in status, private usage/limits, project proposals and approval,
project intelligence, and creator-scoped workspace/project conversation history.
They retain existing cookie, workspace, Origin and CSRF rules. Machine output is
validated; approval uses the shared transactional task policy and never accepts
model-assigned users. See the [complete AI API and access rules](phase-7-ai.md#api).
GET `/api/tasks/{id}/activity/{activity_id}` applies existing task visibility to one
activity record for evidence deep links.
