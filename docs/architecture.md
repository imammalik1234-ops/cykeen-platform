# CYKEEN architecture

CYKEEN is a modular FastAPI application with a React/TypeScript interface and PostgreSQL persistence. The portfolio candidate retains schema checkpoint **011**; Phase 2 changes frontend presentation, not backend contracts. See [candidate verification](portfolio-release.md). Modules share transactions and storage; there is no broker, worker service or separately deployed notification service.

```mermaid
flowchart TD
    Browser[React + TanStack Query] --> Proxy[Vite loopback proxy in development]
    Proxy --> API[FastAPI routers + request limits]
    API --> Session[Session + Origin + CSRF checks]
    Session --> Scope[Active workspace membership + project access]
    Scope --> Domain[Workspace / project / task policies]
    Domain --> Collaboration[Comments / mentions / notifications]
    Domain --> Store[(PostgreSQL via SQLAlchemy)]
    Collaboration --> Store
    Scope --> AI[AI snapshot / validation / approval]
    AI --> Store
    AI -. Optional external request .-> Provider[OpenAI provider]
```

## Frontend and backend boundary

`web/` owns navigation, forms, list/board/calendar views and scoped query caches. Relative `/api` requests use browser-managed cookies; CSRF tokens live in memory. Workspace switches cancel and remove previous workspace queries. Generated TypeScript contracts come from FastAPI OpenAPI. The backend remains authoritative for permissions.

Vite validates the frontend Origin before translating it to `APP_ORIGIN` for mutations. It binds `127.0.0.1:5173`; FastAPI binds `127.0.0.1:8000`. No permissive CORS middleware is required. Vite is a development tool. Production React hosting, trusted reverse-proxy/TLS configuration and operational hosting remain deployment work. FastAPI currently mounts the retained vanilla `frontend/` client, not the React build.

## Authentication and sessions

Registration validates credentials and stores an Argon2id hash; it creates no workspace membership. Login verifies the password and issues an opaque random HttpOnly/SameSite session cookie. Only its hash is stored in `sessions`; login rotates an existing session presented by the client. `/api/auth/me` restores the current user and CSRF token. Authenticated mutations require an exact trusted Origin and session-bound CSRF token. Logout deletes the session, invalidating replay. Production settings require HTTPS and Secure cookies. The existing internal cookie identifier is retained for compatibility, not branding.

## Workspace and project authorization

Active membership is the outer tenant boundary. `X-Workspace-ID` selects a workspace, never grants authority. Ownership and membership roles establish workspace authority; a legacy global user role cannot bypass membership. Invitations, member departure and ownership changes use workspace locking.

Projects are workspace-visible or restricted. Explicit membership, derived ownership and manager/member roles govern reads and mutations. Restricted assignment requires eligible project membership. Archived projects remain readable to authorized users but their work is read-only. API queries, notifications and AI context reapply current permissions.

## Task lifecycle and retention

Tasks support todo, in-progress, review and done states, priorities, date-only scheduling, assignment, comments and activity. List/board/calendar share backend policy. Project movement is a dedicated transactional PATCH; ordinary edits cannot silently change association. Once a task has ever been project-linked, permanent retention survives detachment. Database guards protect retained tasks/history and append-only project events. Never-linked deletion uses the narrower existing owner/admin policy.

## Notifications and collaboration

Assignment, comments/mentions and project membership events create in-app notifications in the domain transaction. Actors are excluded and duplicate recipient/event delivery is avoided. Mention candidates and recipients must be eligible to read the resource. Lists, unread counts, read mutations and navigation check current access; old previews disappear after revocation. No email delivery, push channel or background queue is implemented.

## AI request and approval flow

AI is disabled until backend configuration supplies a key and explicit model. The existing OpenAI provider boundary sends bounded, permission-filtered snapshots and private conversation context without model tools. Read transactions are released before provider waits; source access is rechecked before saving/returning output. Structured output is validated and rendered as text.

Planning returns editable proposals. Explicit atomic, idempotent approval creates tasks through shared task policy; the model cannot assign arbitrary users or authorize writes. Conversations are creator-scoped and hidden when tracked source access is revoked. Usage records omit prompts/answers. Process-local rate/concurrency budgets are not a distributed spending cap. See [AI contracts](phase-7-ai.md).

## Persistence and operations

SQLAlchemy owns session lifetimes and parameterized operations. Writes are transactional; cleanup rolls back incomplete work. PostgreSQL constraints, composite foreign keys and triggers enforce additional tenant/history invariants. The explicit migration runner plans before writes, locks operations and rejects unsupported history. No migration runs during API startup.

Development requires an explicit PostgreSQL URL. SQLite is supported only in explicit isolated test mode. Engines pre-ping pooled connections and apply a five-second PostgreSQL connection timeout. Database errors return sanitized 503 responses. See [database](database.md), [local cluster boundaries](local-postgres.md), [security](security.md) and [roadmap](roadmap.md).

## Authentication and authorization workflow

```mermaid
sequenceDiagram
    actor User
    participant UI as React client
    participant API as FastAPI
    participant DB as PostgreSQL
    User->>UI: Register / sign in
    UI->>API: Credentials + trusted Origin
    API->>DB: Verify password / rotate session
    API-->>UI: HttpOnly cookie + CSRF token
    UI->>API: GET /api/auth/me (cookie)
    API-->>UI: Current user + CSRF token
    UI->>API: Mutation + cookie + Origin + CSRF + workspace selector
    API->>DB: Resolve active session and workspace membership
    API->>DB: Apply project/task policy and lifecycle checks
    alt Authorized
        API->>DB: Transactional mutation + history/notifications
        API-->>UI: Resource / success
    else Denied or unavailable
        API-->>UI: Sanitized error, no unauthorized write
    end
    User->>UI: Sign out
    UI->>API: POST /api/auth/logout + CSRF
    API->>DB: Delete session
    API-->>UI: Clear cookie
```

Registration creates the account only; workspace creation/invitation acceptance is a separate authenticated step. Roles are scoped: workspace owner/admin/member and project owner/manager/member. Frontend affordances reflect these policies while the API enforces them on every request.

## Retrieval, proposal and approval workflow

```mermaid
flowchart TD
    Request[Authenticated project/workspace request] --> Scope[Current tenant and resource authorization]
    Scope --> Retrieve[Bounded SQL retrieval over authorized work]
    Retrieve --> Snapshot[Measured facts + evidence IDs + coverage limits]
    Snapshot --> Release[Release read transaction]
    Release --> Admission[Provider request under process-local budgets]
    Admission --> Provider[OpenAI structured output]
    Provider --> Validate[Validate output and evidence references]
    Validate --> Recheck[Recheck current source access]
    Recheck --> Kind{Request type}
    Kind -->|Summary / question| Answer[Return evidence-linked answer / save private turn]
    Kind -->|Planning| Draft[Persist editable proposal]
    Draft --> Human[User edits and selects tasks]
    Human --> Approve[Explicit approval request]
    Approve --> Policy[Revalidate proposal / permissions / task policy]
    Policy --> Commit[Atomic task creation and approved proposal state]
    Commit --> Repeat[Repeated approval returns existing outcome]
```

Retrieval uses deterministic, authorization-filtered SQL and bounded text matching in `backend/ai_context.py`. Snapshots disclose their coverage; server-computed facts and model interpretation remain distinct. `ai_service.py` validates proposals and coordinates persistence/approval; `ai_runtime.py` and `ai_provider.py` own admission and external calls. There is no model-controlled SQL, vector store or autonomous write agent. Provider failures leave retryable UI states. The portfolio recording injects `web/scripts/e2e_ai.py` only in the disposable acceptance server.
