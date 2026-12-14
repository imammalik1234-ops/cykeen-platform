# Historical security guide and Phase 8A context

> Preserved before the repository presentation update. Dated acceptance statements are historical. See [current security guide](../security.md).

# Security design and limits

Current behavior below is source-based, not a new runtime/security test result. Historical acceptance claims are from 2 November 2026 and were not rerun during repository-readiness correction. The normal legacy database remains migration-blocked pending the [migration design](../phase-4b-migration-design.md); no database operations are authorized by this guide.

Passwords are hashed with Argon2id (64 MiB, time cost 3, parallelism 4), never encrypted for later retrieval. Each password retains exact whitespace. Login verifies a dummy hash for unknown accounts and gives the same 401 message for unknown email and wrong password. Hash parameters are checked on login and upgraded when necessary. Passwords are 12–128 characters; this teaching application has no breached-password screening or email verification.

Sessions use 32 random bytes encoded as an opaque URL-safe token. Only its SHA-256 digest is stored in PostgreSQL; SHA-256 is appropriate here because this is a high-entropy random token, not a human password. Session rows include a separate random CSRF token, user foreign key and absolute expiry. Login rotates an existing browser session. Logout deletes its row; replay of the old cookie fails. Sessions expire after eight hours by default and do not slide. Roles are read from the database on every request, so permission changes take effect immediately. Use `python -m backend.manage prune-sessions` to remove expired rows.

Cookies are host-only, HttpOnly, SameSite=Strict and path `/`. Secure is false only for local HTTP development. Production settings require `SECURE_COOKIES=true` and an HTTPS `APP_ORIGIN`; set `ALLOWED_HOSTS` explicitly. Terminate TLS at a correctly configured trusted proxy and prevent direct public access to the development server. This repository does not configure a production proxy or deploy any service.

Every API mutation requires an exact Origin header. Registration/login require JSON, preventing ordinary cross-origin HTML form submissions; explicit `Sec-Fetch-Site: cross-site` is rejected. Authenticated task/category/logout mutations also compare `X-CSRF-Token` against the session's token. SameSite is defense in depth, consistent with [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet/) and [OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html). There is no permissive CORS middleware. API clients must send Origin as well as cookie/token.

Active workspace membership is the outer boundary. `X-Workspace-ID` selects a workspace, never grants access; global user role does not bypass membership. Workspace owners/admins can view/edit/delete current workspace tasks, create workspace categories and list up to 100 workspace users. Ordinary members list owned/assigned tasks and may fully edit/delete tasks they own. Owner/workspace IDs and roles cannot be injected through task/registration input. Global CLI promotion does not create workspace authority. Public responses omit password hashes, session tokens and internals; validation/logging avoid submitted secrets. SQLAlchemy binds values and uses transactions.

Assignees can read/comment/change status but assignment is not ownership. Only workspace owners/admins can explicitly set/clear assignment, and targets must be active members of the same workspace. Listing/search/analytics/comments/activity apply the workspace plus owner-or-assignee visibility scope, with workspace-admin oversight. `/api/team` returns workspace members (up to 1,000), not a self/participant-only directory. Registration creates no workspace membership. Mutations retain Origin/CSRF checks. User content is rendered as text rather than interpreted HTML. Authentication changes and workspace switches cancel/remove scoped caches; backend membership checks remain authoritative.

Workspace writes lock the workspace and reload current membership; owner transfer/member removal also validate lifecycle rules. The deferred workspace-owner membership FK protects the current owner. Read the [workspace API guide](../workspace-api.md) for invitation and departure policy. Project APIs and task endpoints enforce backend project access, explicit owner/manager authority, restricted assignment eligibility and archived-work restrictions. Tasks ever linked to a project and their history are permanently retained, including after detachment. Ordinary PUT preserves project association; the dedicated transactional operation performs movement. React reflects workspace authority and backend effective project roles, clears revoked project/task caches after access failure, and never uses global user roles for workspace administration. Workload audience rules remain design policy; no project-specific analytics endpoint currently exists. See [Phase 4E workflows](../phase-4e-frontend.md).

React's task editor and legacy controls still contain global-role UI checks, which can disagree with workspace authority; this correction does not change them. They do not override backend enforcement. Capability-based project controls and project-only revocation cleanup remain future work.

Frontend task content uses textContent instead of HTML insertion. A restrictive CSP protects application assets, with no inline scripts/styles, object embedding or framing. API responses are no-store; headers also prevent MIME sniffing and framing. FastAPI's documentation UI uses its usual external resources and is excluded from the application CSP. Restrict/disable interactive docs before a public production deployment if required.

Local security acceptance passed against PostgreSQL: Argon2id hashes and exact password handling, generic failed-credential responses, session-token hashing/rotation/expiry, logout replay rejection, CSRF/origin policy, user/admin permissions and owner isolation. Real Chrome additionally exercised browser cookies, missing CSRF, private-task rejection and role changes. Evidence: `acceptance-all-postgres.json` and `acceptance-browser-results.json` under `evidence/`.

Known limits:

- Browser acceptance covers installed Chrome and three emulated viewport widths. No physical-device, screen-reader, other-browser or production HTTPS/proxy acceptance is claimed. Expiry was forced only in the test schema; no eight-hour waiting test was performed. HTTPS Secure-cookie configuration was checked with TestClient, not a deployed TLS service.
- Authentication is throttled to ten registration/login attempts per minute per client IP, in a bounded in-process store. Multiple workers/proxies need a shared limiter and careful trusted proxy configuration; no forwarded client-IP headers are trusted here.
- No MFA, email confirmation, password reset, account deletion, session-management UI, breached-password lookup, tamper-resistant audit store or independent security audit.
- Active workspace owners/admins intentionally see all tasks in their workspace; global administrators outside it gain no access. An inaccessible same-workspace task returns 403, while a task ID outside the selected workspace returns 404.
- Concurrent task edits use last-write-wins; no revision conflict detection. Offset pagination and per-page counts suit a small project, not very large datasets.
- Reviewed forward-only PostgreSQL migrations now preserve rows and record committed versions. Populated-original-schema, repeatability and failure rollback were tested. No destructive downgrade, backup/restore drill, deployment or load test was performed.
- Resource limits, HTTPS/HSTS, access-log retention, monitoring and production dependency scanning need deployment configuration. TestClient currently emits an upstream deprecation warning; tests still pass.

Do not put credentials in Git, screenshots, shell arguments or evidence files. `.env`, cookie jars, virtual environments, caches and databases are ignored. `.env.example` contains placeholders; the GitHub workflow has a clearly labeled disposable CI-only database credential. CI has not been run on GitHub.


## AI access boundary (Phase 7)

AI is disabled unless explicitly configured on the backend. Only permission-filtered,
bounded project/task/comment/activity snapshots are sent to OpenAI. No model tools
or automatic mutations are exposed. Private AI history tracks all snapshot source
IDs; revoked source access hides the whole history. Requests release read
transactions before provider waits and reauthorize under the workspace lock before
saving or returning output. Explicit draft approval is atomic and idempotent and
reuses task policy/history/retention. Credentials remain SecretStr backend settings,
provider errors are sanitized, and generated text is escaped. `store=False` is used;
it does not itself promise contractual zero retention. See [AI privacy and limits](../phase-7-ai.md).

Both AI panels disclose external processing before generation controls. Per-user
rate limits, global/per-user concurrency limits, timeout and configurable input/output
budgets bound provider calls. The owner-scoped usage ledger contains counts, token
usage where known, operation, scope, status, duration and timestamps; it excludes
prompts, answers, keys and provider debug payloads. Limits are process-local and
are not a distributed spending cap. Standard tests use fake providers/HTTP transport
and do not require an API key or incur model charges.

## Phase 8A assessment

The [evidence-backed assessment](../phase-8a-security-assessment.md) covers all twenty
reference categories and CYKEEN-specific authorization, content and AI boundaries.
API ingress now limits bodies to 512 KiB, a ten-second read deadline and 64 JSON
nesting levels before decoding or database access. Database identifiers and offset
pagination are bounded; normalized email length is validated again after lowercasing.
Early Origin/Fetch Metadata/content-type rejections also receive no-store and
security headers. Authenticated requests have process-local per-user rolling-minute
budgets of 300 total requests and 60 writes; password work has two fail-fast slots.
Limits are configurable except fixed JSON nesting, pagination and validation-output
bounds (at most 20 errors with bounded locations/messages).
Existing AI-specific budgets remain independently enforced.

These are not distributed quotas or deployment load-test results. Workspace/member
lists and comment participant fan-out still need capacity review for very large
tenants. Production proxy/cache/TLS/database-role verification remains outstanding.
Phase 8B updates ESLint to 10.15.0 and the compatible Jest glob path to 13.0.7.
Three development-tool advisories remain open under the remaining parent dependency
ranges, including unpatched deepmerge. CI now bounds job duration, limits token
permissions, gates production Node audits and reports development audit failures.
See the assessment's Phase 8B inventory, verification and follow-up deadline;
these partial mitigations do not establish a clean development dependency audit.
