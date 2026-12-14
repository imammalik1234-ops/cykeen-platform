# Phase 7: AI project intelligence and planning

> Milestone record: verification counts and checkpoint-specific commands below belong to this phase. Current setup uses schema 011; consult [setup](setup.md), [database safety](database.md) and the [verification register](verification.md). No historical command authorizes legacy database operations.

CYKEEN AI is an opt-in part of the existing React application. Open a project's
**AI** tab for project intelligence, draft planning and a project conversation.
The **CYKEEN AI** navigation item opens private conversation history for the
selected workspace, including project conversations. Resuming a project
conversation retains its original project scope. No task is created by generation.

## Configuration and provider

Install the backend dependencies from `pyproject.toml`. Set these backend-only
variables in your ignored local environment:

```dotenv
CYKEEN_AI_ENABLED=true
OPENAI_API_KEY=REPLACE_LOCALLY
CYKEEN_AI_MODEL=YOUR_STRUCTURED_OUTPUT_CAPABLE_MODEL
CYKEEN_AI_TIMEOUT_SECONDS=45
CYKEEN_AI_REQUESTS_PER_MINUTE=12
CYKEEN_AI_MAX_CONCURRENT_REQUESTS=4
CYKEEN_AI_MAX_CONCURRENT_PER_USER=1
CYKEEN_AI_MAX_INPUT_CHARS=60000
CYKEEN_AI_MAX_INPUT_TOKENS=24000
CYKEEN_AI_MAX_OUTPUT_TOKENS=6000
```

The default is disabled. Both a key and an explicitly selected model are required;
there is no automatic model substitution. The status endpoint provides a clear
configuration message without exposing credentials. Normal tasks, projects and
notifications continue working while AI is disabled or the provider is unavailable.
Do not put keys in React, `VITE_*` variables, source control or test evidence.
The AI storage requires schema version 11. New disposable development databases
can be initialised explicitly at that target as documented in the README. Existing
installations require separately reviewed migration rehearsal and authorization;
setting the feature flag never runs a migration automatically.

The small `OpenAIProvider` boundary uses the official Python SDK's asynchronous
`responses.parse`, Pydantic structured output, `store=False`, a configured timeout
(1–120 seconds), zero automatic retries and a configurable 6,000 output token cap.
Provider input defaults to a 60,000 character cap and a conservative 24,000 token
budget. The input budget counts UTF-8 bytes of content, instructions and schema,
plus 1,024 bytes of envelope headroom, as a model-independent upper estimate rather
than a billing estimate. Large snapshots may require a narrower question or an
administrator-adjusted budget. Requests contain a fresh authorised snapshot,
bounded local history excerpts and the user's question/instructions. No remote
conversation IDs, tools, shell execution, browsing or agent frameworks are enabled.
Refusals, incomplete/invalid outputs, rate limits, timeouts, SDK dependency failures
and provider outages produce safe messages. Provider error bodies and keys are
never returned. Configurable admission controls default to 12 generations per user
per minute across workspaces, four simultaneous provider calls per process and one
per user. Excess requests fail fast with 429 and Retry-After; there is no waiting
queue or automatic retry. Limits use the application's bounded in-process limiter
pattern. Multiple workers multiply the process-local allowance; this is not a
distributed quota or a daily spending cap. Configuration changes take effect on
restart. Allowed ranges are validated by backend settings.

Before each provider attempt, a content-free usage row records its owner, scope,
operation, limits and timestamps. Completion records status, duration, safe HTTP
error code and actual input/output token usage when reported by OpenAI. A response
discarded by post-provider permission or validation checks still counts as usage.
Failed attempts may lack token usage; unknown usage is explicitly reported, never
treated as a proven zero cost. Usage and limits are visible in both AI panels via
the owner-scoped `/api/ai/usage` endpoint. No prompt, response, key or provider debug
payload goes into this ledger or application logs. Conversation deletion removes
turns, while minimal usage metadata remains until its user/workspace is deleted;
the view covers the last 30 days. A process crash can leave an in-progress attempt;
the ledger cannot establish whether the provider billed an interrupted call.

The integration follows the official [structured-output documentation](https://developers.openai.com/api/docs/guides/structured-outputs)
and [Responses migration guidance](https://developers.openai.com/api/docs/guides/migrate-to-responses).
`store=False` disables Responses storage; it does not establish a contractual
zero-data-retention arrangement. Enabling AI permits the selected snapshot to be
sent to OpenAI. User interfaces explain this before generation.

## Draft planning and approval

Planning includes the actual project name/description, existing work, objectives,
additional instructions and an optional deadline. The validated proposal has a
summary, explicit assumptions and at most 20 tasks, each with a workstream, title,
description, priority, acceptance criteria, optional date and earlier-task
dependency keys. Dates require a supplied deadline and cannot exceed it. No model
output can specify an assignee or arbitrary operation.

Proposals are persisted as private drafts. Reviewers can edit titles/descriptions,
priorities and dates, remove tasks, select a subset and clear suggested sequencing.
Selecting a successor without its predecessor requires selecting that predecessor
or clearing the dependency. Fields have the same bounded validation on the server.
Only an explicit approval request creates tasks; AI availability is not required
to approve an already saved draft.

Approval locks the workspace using the established SQLite/PostgreSQL mechanism,
rechecks membership, project access, source access and active project status, then
calls the shared task creation service. It creates only selected tasks in one
transaction with their normal creation history and permanent project-retention
flag. Tasks start unassigned; existing assignment/notification policy remains in
the service. Workstreams, criteria and predecessor task IDs are recorded in task
descriptions. They are advisory, not new enforced milestone/dependency models.
Failure rolls back the entire batch and draft status. A unique generation request
ID plus input hash makes generation retryable; approval status and a normalized
payload hash make identical approvals idempotent and reject changed repeats.
Concurrent approval cannot create another batch. No automatic task/project edits,
assignment, approvals or business commitments are offered to the model.

## Retrieval, measurements and evidence

Retrieval always starts with existing workspace/project/task visibility predicates.
Project metrics are aggregate SQL queries over every authorised project task:
total, completed, in progress, overdue, unassigned and priority counts. Outstanding
workload is grouped by assignee (top 20 groups, with a truncation indicator).
The next 10 dated outstanding tasks are measured separately. UTC date rules match
the existing task application. The server supplies the as-of timestamp.

Workspace conversations use a bounded sample, not all workspace data. Common
overdue/unassigned/outstanding/week questions apply deterministic filters before
retrieval. Literal title/description terms (including quoted names) rank matching
tasks first; recent-activity questions prefer recently updated work. Week questions
use today through the next six UTC dates. At most 40 primary task records,
10 upcoming tasks for project summaries,
10 comments, 10 task activities and 10 project events are included. Project
descriptions and task/comment text are truncated. Up to eight project summaries
and metadata for retrieved tasks' projects are included; no unrestricted database,
password/session tables, vector database or entire workspace is sent. Workspace
metrics explicitly cover the retrieved task sample. Project metrics cover the full
project even when detail/history samples are limited. Samples are not proofs that
no other matching work exists. These coverage differences are shown in the UI.

The server constructs evidence IDs and internal links. Pydantic validates the
interpretation and rejects references absent from the supplied snapshot. Each
observation must cite evidence. Responses distinguish measured facts from AI
interpretations, concerns, possible bottlenecks, priorities and suggested next
steps. Instructions require uncertainty and insufficient-information disclosures,
and prohibit unsupported delay/blockage/risk claims. These instructions and typed
references reduce hallucination; they cannot prove every model sentence correct.
Users should inspect the evidence. Model text renders as escaped React text.

Evidence navigation checks current task/project/comment/activity access before
opening the existing screen. Task activity evidence has an authorised single-record
endpoint and highlights the referenced activity even outside the loaded history
page. Project events open the existing project activity view.

## Conversation privacy and transaction boundaries

Conversation metadata and turns are creator- and workspace-scoped. A project
conversation also requires current project access. Each conversation accumulates
the project/task identifiers used by its snapshots (at most 500 source IDs).
Reading or continuing checks access to all sources again. Losing access to any
source, including after reassignment or a project restriction, suppresses the
whole history rather than returning cached text or sending it back to the provider.
Generic metadata (ID, scope ID, creation time and turn count) remains visible to
the creator for deletion; it contains no generated preview/title. Deletion remains
available within the workspace even after project/source access is lost.

The full local history is retained up to 50 question/answer turns. Only the latest
six bounded excerpts accompany a fresh snapshot on continuation. Request UUIDs
deduplicate retries. Optimistic revision checks reject concurrent different turns
that would otherwise save answers based on the wrong conversation history.
Provider failures never persist half a turn. Conversation identifiers are not
reused after deletion, including on SQLite, so
in-flight requests cannot attach old turns to a replacement thread.
All AI mutations retain cookie auth,
Origin and CSRF checks; IDs, ownership and workspace selection are server-validated.

Database read transactions end before provider awaits. After the response, the
server reacquires the workspace lock and rechecks access before saving or returning
output. Access revoked while the provider was working cannot yield a new answer or
proposal. As with any already-delivered data, permission changes cannot erase text
already seen by a user; active views refresh on focus and every 30 seconds.

Migration **011** was confirmed unused and adds `ai_conversations`, `ai_messages`,
`ai_proposals` and `ai_usage_records` with foreign keys, indexes, timestamps,
status/token constraints and request uniqueness. Conversations/proposals/usage have
creation and update timestamps; message turns are immutable with creation timestamps.
The migration runner compiles portable
SQLAlchemy metadata for SQLite/PostgreSQL; the SQL artifact is an offline PostgreSQL
reference. A new frozen v10 snapshot pins the previous ORM contract exactly.
Migrations 001–010 and existing frozen schema files/digests are preserved. No legacy
backfill or migration of an existing user database was performed.

## API

Every endpoint uses existing authentication and `X-Workspace-ID` resolution.
Mutations require Origin, CSRF and JSON as appropriate.

| Endpoint | Behaviour |
|---|---|
| `GET /api/ai/status` | Safe availability/configuration message |
| `GET /api/ai/usage` | Own workspace usage over 30 days and safe configured limits |
| `POST /api/ai/projects/{id}/plans` | Generate private draft; UUID, objectives, optional instructions/deadline |
| `GET /api/ai/projects/{id}/plans` | Own accessible proposals, descending ID with `before`/`limit` |
| `GET /api/ai/plans/{id}` | Reauthorised private proposal |
| `POST /api/ai/plans/{id}/approve` | Explicit selected/edited task list; atomic, idempotent approval |
| `POST /api/ai/projects/{id}/intelligence` | Fresh exact metrics and cited interpretation |
| `POST /api/ai/conversations` | Create private conversation, optional project ID |
| `GET /api/ai/conversations` | Own generic metadata, optional project filter, `before`/`limit` |
| `GET /api/ai/conversations/{id}/messages` | Reauthorised local history, up to 50 turns |
| `POST /api/ai/conversations/{id}/messages` | UUID and question; fresh retrieval and local history |
| `DELETE /api/ai/conversations/{id}` | Delete own conversation and all turns |
| `GET /api/tasks/{id}/activity/{activity_id}` | Existing task policy applied to one activity record |

Missing/foreign resources return 404; changed source access or conversation/approval
conflicts return 409; invalid input returns 422. Provider rate limits return 429,
invalid output 502, unavailable/configuration failures 503 and timeouts 504.

## Local development and verification

No credentials are needed for tests: HTTP transports and a deterministic
provider fixture isolate provider behaviour, while all application authentication,
permissions, persistence and approval logic remain real.

```powershell
.venv\Scripts\python -m scripts.verify_backend tests/test_ai.py tests/test_ai_provider.py -q
.venv\Scripts\python -m scripts.verify_backend -q
.venv\Scripts\python -m scripts.verify_backend --postgres -q
.venv\Scripts\python -m ruff check backend tests scripts web/scripts
.venv\Scripts\python -m ruff format --check backend tests scripts web/scripts
.venv\Scripts\python -m scripts.export_schema --check
cd web
npm.cmd test -- --configLoader runner --maxWorkers=1
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd run api:check
npm.cmd run build
npm.cmd run test:e2e
```

Test setup targets only disposable databases, explicitly upgraded to v11. The
PostgreSQL wrapper creates and stops its own temporary cluster. Browser tests use
a deterministic provider installed only by `web/scripts/e2e_backend.py`, synthetic
accounts and a disposable SQLite file; they never call OpenAI or select a user
database. The official SDK wire tests use `httpx.MockTransport` and exercise the
real Responses parsing and error mapping. Windows here blocked the jiter 0.19
native wheel; installing the SDK-compatible `jiter==0.11.1` resolved that environment
issue without altering security controls. Tested SDK: openai 2.54.0.

Live paid OpenAI generation, model-account availability, output quality against
real project data, non-Chrome browsers and production deployment remain unverified.
No streaming, external tools, automatic writes, assignment suggestions, vector
retrieval, AI notification type or team-shared AI history is implemented.

## Verification results — 14 November 2026 (Asia/Singapore)

| Check | Result |
|---|---|
| Full default backend regression (final source) | 358 passed, 14 PostgreSQL-only skips |
| Full isolated PostgreSQL regression (final source) | 372 passed, zero skips |
| Focused final AI/provider tests (SQLite and PostgreSQL) | 49 passed, zero skips |
| Complete React regression | 107 passed, zero skips |
| Retained JavaScript regression | 58 passed |
| Complete Chrome acceptance | 13 passed, zero skips/retries; final disclosure copy also passed the focused AI scenario |
| TypeScript and production build | Passed |
| Root/web ESLint, Prettier, Ruff lint and formatting | Passed |
| Generated API and offline schema consistency | Passed |
| Existing migrations 001–010 and frozen v6–v9 files | Unchanged |
| New frozen v10 snapshot vs preceding ORM source | Exact match |
| Changed/new source credential-pattern scan and whitespace check | Passed |

The final suites include usage accounting, missing configuration, input budgets,
rate/concurrency admission, provider errors and invalid output, source revocation,
ownership, restricted retrieval, deterministic metrics, editable/partial approval,
idempotence, transaction rollback and the manager-to-task-to-notification scenario.
React retains its original five-second test deadline. No test was removed or relaxed.
All 14 cases skipped in default mode passed in the isolated PostgreSQL run.
Both complete backend runs verified the final backend source and migration 011.
Windows Playwright teardown required stopping only the exact servers owned by
each test run after every scenario finished, then exited successfully. The mobile
AI screenshot was inspected and horizontal overflow assertions passed. Ignored raw
screenshots/results remain under `evidence/` and `web/test-results/`.

Nonblocking notices remain from Starlette's HTTPX test client, pytest's already
imported AnyIO plugin, and Zod/Rollup comment annotations. Live provider/model access
and real-model output quality were not tested; the wire and browser provider paths
were isolated as described above. No deploy, user-database migration, Git staging,
commit or push was performed for Phase 7.

The existing GitHub Actions workflow automatically discovers the new backend and
React tests. Standard tests inject fake providers or HTTP mock transports, require
no provider credential and incur no model charges. Its lint, formatting, test,
contract and build commands passed locally. No workflow change, remote CI run or
real provider smoke test is claimed for these uncommitted changes.
