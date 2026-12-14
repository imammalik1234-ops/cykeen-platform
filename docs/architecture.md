# CYKEEN architecture

CYKEEN is a modular FastAPI application with a React/TypeScript interface and PostgreSQL persistence. The current schema checkpoint is **011**. Modules share transactions and storage; there is no broker, worker service or separately deployed notification service.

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
