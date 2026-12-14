# CYKEEN security controls and limitations

Security hardening is in progress. CYKEEN has not undergone an independent third-party security audit and has not been deployed to production. See [private reporting](../SECURITY.md) and the [Phase 8A assessment](phase-8a-security-assessment.md) for evidence-backed findings and unresolved dependency work.

## Implemented controls

- Argon2id password hashing and bounded concurrent password work; generic failed-credential responses.
- Opaque random HttpOnly/SameSite session cookies, hashed server-side tokens, expiry, login rotation and logout invalidation. Production configuration requires HTTPS and Secure cookies.
- Exact Origin validation and session-bound CSRF tokens on authenticated mutations. Vite validates local development Origin/Fetch Metadata before proxy translation; it is not a public gateway.
- Active workspace membership and current project/task permissions enforced on the backend. Selectors, global roles and frontend controls cannot grant authority. Archived project writes are rejected; retained task/history and append-only event guards supplement authorization.
- Parameterized SQLAlchemy operations, atomic writes, rollback cleanup, generic 409 conflicts and sanitized 503 database failures. PostgreSQL connections use a five-second timeout and pool pre-ping.
- Explicit runtime DATABASE_URL outside isolated test mode; no implicit legacy target. SQLite is restricted to test mode. Test helpers require an explicit validated disposable CYKEEN target and do not read local .env test credentials.
- Request-body/read-time/nesting bounds, bounded validation output, in-process authentication/API rate limits and fail-fast concurrency slots. Configurable defaults are documented in .env.example.
- User content rendered as text, application security headers/CSP, no-store API responses and host validation. The documentation UI has its own resource requirements.
- Permission-filtered bounded AI context, creator-scoped private history, access rechecks after provider waits, structured output validation and explicit atomic task approval. No model tools or autonomous task writes. Backend-only keys and sanitized provider errors; usage records exclude prompts/answers.

## Limits and outstanding work

Rate/concurrency limits are process-local; multiple workers need coordinated budgets and trusted proxy design. Provider store=False does not promise contractual zero retention. AI external-processing disclosure and configured budgets do not establish a distributed spending cap.

MFA, email verification, password reset, account deletion, session-management UI, breached-password checking and a tamper-resistant audit store are not implemented. Concurrent task edits use last-write-wins. Large tenant lists, fan-out and offset pagination need capacity review. Within-workspace task denials may reveal existence via 403; cross-workspace IDs use 404.

Production TLS/proxy/cache behavior, secret rotation, logging retention, monitoring, backup/restore rehearsal, load testing and database-role acceptance remain deployment requirements. Browser/assistive-technology coverage is bounded by the dated reports. Current UI authorization should always be assessed against backend policy; historical frontend limitations are not a claim that project controls are missing today.

Dependency hardening is incomplete. Preserve the Phase 8A/8B findings and follow-up rather than claiming a clean audit or performing broad upgrades in this pass. CI retains its existing production Node audit gates and reports development advisories; no new failing audit gate was introduced.

## Evidence and safe handling

Historical acceptance and partial dependency remediation are recorded in the [Phase 8A assessment](phase-8a-security-assessment.md), [Phase 7 AI report](phase-7-ai.md), [verification register](verification.md) and [archived security context](archive/security-assessment-context.md). Their dated test counts are not a fresh audit of this checkout.

Do not commit credentials, database files, cookie jars, virtual environments, build output or raw evidence. Local .env and .tools are ignored. Tracked examples use placeholders; CI credentials are labelled disposable service fixtures. Never test against protected legacy or personal user data. Report exploitable findings privately before public disclosure.
