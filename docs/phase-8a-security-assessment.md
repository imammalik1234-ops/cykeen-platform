# Phase 8A security assessment and remediation

Assessment date: 14 November 2026 (Asia/Singapore). Baseline:
`7613048a96af271837f5fe1959073b88cf0183be` (Phase 7). This is a controlled local
assessment with API, ASGI, real HTTP and Chrome tests, not an assessment of a deployed
internet service or a claim that the application has no vulnerabilities.

Only disposable SQLite files, newly initialized PostgreSQL test clusters/schemas,
synthetic accounts, loopback HTTP and fake/mock AI providers were used. Advisory
lookups contacted package registries and published advisory pages; no third-party
service was attacked. No normal user database was opened or migrated. No user-data
backfill, deployment, staging, commit or push is part of this assessment.
Migrations 001–011, frozen ORM snapshots and schema digests are preserved; no new
schema migration is needed.

## Results and interpretation

The 28 checklist entries below have final statuses of **14 PASS, 1 FAIL,
5 NEEDS REVIEW and 8 N/A**, subject to the verification results at the end.
PASS applies to the tested control and stated boundary. FAIL denotes a remaining
known dependency exposure, not a demonstrated remote compromise of CYKEEN.
NEEDS REVIEW explicitly identifies unavailable deployment evidence or unresolved
capacity/identity-policy questions. N/A is supported by route/source inventories
and applicable negative protocol tests, not by missing documentation alone.

Five application findings were reproduced and addressed: two Medium and three Low.
Phase 8B applies compatible tooling updates and CI mitigations, but three distinct
development dependency advisories remain open: two Moderate and one Low. There were no confirmed Critical or High application findings.
Authentication concurrency, per-user REST budgets, explicit local proxy settings,
and JSON depth limits are additional hardening measures; their presence is not
presented as proof that an uncontrolled denial-of-service attack was performed.

## Prioritized findings and fixes

| ID | Severity / state | Affected component | Controlled reproduction and impact | Remediation and regression evidence |
|---|---|---|---|---|
| F-01 | Medium / fixed | `backend/main.py`, new `backend/request_limits.py` | A 524,289-byte body was consumed and reached JSON validation (422); there was no global pre-parser cap. This demonstrated unbounded ingress, not an outage under flood. | Bounded byte buffer before parsing/authentication/DB work; declared and actual size checks, 408 deadline, 413 size/depth limit. `test_api_body_limit_precedes_json_validation`, `test_bounded_asgi_ingress_without_database_or_decoder`. |
| F-02 | Medium / fixed | `backend/tasks.py`, `project_api.py`, `workspace_api.py`, `notifications.py`, `schemas.py`, `security.py` | `GET /api/tasks/{2**100}` raised SQLite `OverflowError` (unhandled server failure); pagination had equivalent unbounded integer inputs. | Positive signed-64-bit bounds on resource paths/input references/query IDs; offset maximum 100,000. Invalid values return 422 before binding. `test_database_identifiers_and_pagination_are_bounded`; full PostgreSQL regression verifies portability. |
| F-03 | Low / fixed | `backend/schemas.py:normalize_email_address` | 247 U+0130 characters plus `@a.test` passed the original 254-character input limit but lowercased to 501 characters. This violated the database contract and allowed SQLite/PostgreSQL behavior to diverge. | Recheck length after existing strip/lower normalization, shared by registration/login/invitations. `test_normalized_email_cannot_exceed_database_boundary`; ordinary Unicode is retained. No canonical-identity rewrite/backfill was attempted. |
| F-04 | Low / fixed | `backend/main.py` | A rejected Origin returned 403 without Cache-Control or the normal security headers. No private response cache leak was reproduced. | Shared header application on normal and early security responses. `test_early_security_rejection_is_never_cacheable`. |
| F-05 | Low / fixed | `backend/main.py:validation_error` | A controlled 17,890-byte request containing 1,000 unknown properties produced 1,002 errors and 95,035 response bytes. Long property names were also reflected without a length bound. | Keep useful feedback, capped at 20 errors, 12 location segments and 120 characters per segment, plus bounded message/type lengths. The same probe now returns 20 errors / 1,827 bytes. `test_validation_error_output_is_bounded_and_never_echoes_values` verifies output below 8 KiB without echoing field values. |
| D-01 | Moderate / partially remediated, OPEN | Transitive Node development dependencies: minimatch 9.0.9 / 10.2.6 | Both post-update lockfile audits still match GHSA-g3hv-75wg-m249. Untrusted patterns can amplify preprocessing at optimization level 2. | ESLint 10.15.0 and config-array 0.23.6 now use patched minimatch 11.0.8. Jest/coverage and TypeScript ESLint paths remain; see Phase 8B disposition below. |
| D-02 | Moderate / partially mitigated, OPEN | Transitive root development dependencies: glob 10.5.0 / 13.0.7 (previously 13.0.6) | In a six-directory-read bounded control, 10.5.0 performed five reads after cancellation; the 13.0.7 backport performed zero. No flood or application endpoint was exercised. | Compatible 13.0.7 backport installed for Jest. Nested 10.5.0 remains; npm still flags both versions. Advisory-listed fix 14.0.2 crosses parent ranges. |
| D-03 | Low / OPEN | Root Jest development dependency: deepmerge 4.3.1 | A tiny local merge into a null-prototype target produced an inherited attacker property on the returned object. `Object.prototype` remained unchanged. No untrusted application path into deepmerge was found. | GHSA-gcqx-w48m-w2h4 lists no patched release. Do not use this library with untrusted objects; track the parent/upstream fix. |

The pre-remediation focused run recorded the input/header failures above. An
adversarial-regex fixture initially assumed the permissive email format validator
would reject a dotted domain; it was corrected to an unambiguously invalid double
`@` input and rerun. That fixture correction is not counted as a vulnerability fix.
Deeply nested input already failed safely with 422 on the installed parser; the
new explicit depth bound is hardening, not a claimed decoder-crash reproduction.

## Twenty reference checks

Evidence names refer to repository tests; primary paths are `tests/`,
`web/src/features/ai/ai.test.tsx`, `tests/js/security.test.js`, and
`web/tests/e2e/security.spec.ts`. Existing security tests were rerun, not accepted
solely because a previous report said they passed.

| ID | Attack category | Applicability | Status | Severity | Affected component | Test method | Evidence | Finding | Remediation | Remaining limitation |
|---|---|---|---|---|---|---|---|---|---|---|
| REF-01 | HTTP/2 Rapid Reset | Conditional | NEEDS REVIEW | Unrated infrastructure | Uvicorn/local launch commands; unknown ingress | Inspect installed server/config; launch owned h11 listener; no reset flood | `test_local_chunked_json_remains_supported_and_http2_is_not_enabled`; Uvicorn 0.54.0, h11 0.16.0 | Tested local listener uses HTTP/1.1/h11. No deployed HTTP/2 termination evidence exists. | Local commands explicitly select h11, disable forwarded-header trust and cap concurrency at 64. | CDN/LB/proxy versions, stream/reset budgets and CVE-2023-44487 mitigations must be verified at deployment. |
| REF-02 | Identifier/email length | Applicable; email, no username | PASS | F-02 Medium; F-03 Low, fixed | `schemas.py`, resource routes | Register 52/254/255-character identifiers; duplicate case variants; Unicode expansion; oversized IDs | `test_email_boundaries_and_unicode_identity_consistency`, `test_normalized_email_cannot_exceed_database_boundary`, `test_database_identifiers_and_pagination_are_bounded` | There is no username field. Post-normalization length and DB-bound integer validation required correction. | F-02/F-03. | Email syntax is intentionally a basic bounded format check, not delivery/domain-ownership verification. |
| REF-03 | SAML bypass | Not applicable | N/A | — | Authentication routes | Inventory routes and source; request absent SAML path | `test_unimplemented_protocols_are_not_hidden_authentication_paths`; `auth.py` | Only local password/session authentication exists. | None; SAML was not introduced. | Reassess if federated authentication is added. |
| REF-04 | OAuth/nOAuth identity spoofing | Not applicable | N/A | — | `auth.py`, router inventory | Inspect account linking/identity code; call absent callback | Same negative-protocol test; no OAuth linking route | OpenAI backend credentials do not implement user OAuth login or Microsoft account linking. | None. | Future OAuth must validate immutable issuer/subject and account-linking claims. |
| REF-05 | GraphQL aliases / REST amplification | REST applicable; GraphQL absent | PASS | F-01 Medium, fixed | `request_limits.py`, API pagination, AI controls | Negative GraphQL request; small repeated read/write cases; ingress and AI quota tests | `test_user_request_budget_rejects_repeated_expensive_reads`, `test_api_mutation_budget_is_user_scoped_and_cannot_amplify_notifications`, AI usage/concurrency tests | GraphQL aliases are N/A. REST lacked general admission controls; pagination and bodies now have explicit bounds. | Per-user total/write budgets and F-01/F-02; retain AI-specific controls. | Process-local limits are not a global quota. Very large-tenant query/fan-out capacity is CYK-G NEEDS REVIEW. |
| REF-06 | MFA replay | Not applicable | N/A | — | Authentication inventory | Inventory routes; negative MFA request | Negative-protocol test; `auth.py` | No MFA/OTP feature exists. Invitation tokens are not MFA. | None. | Lack of MFA remains an account-security limitation. |
| REF-07 | ReDoS | Applicable | PASS | None reproduced | `schemas.py`, `notifications.py`, frontend mention regex | 50 bounded adversarial email/slug/escaped-mention trials; inspect other regex length bounds | `test_adversarial_validation_and_mention_patterns_are_bounded`; mention tests | Dynamic emails are escaped; email/slug/search/comment sizes are bounded. No application catastrophic pattern was reproduced. | Preserve length limits; add ingress size/depth bound. | Controlled cases are not an exhaustive regex/performance proof; development minimatch advisory is DEP-01. |
| REF-08 | JWT algorithm confusion | Not applicable | N/A | — | `security.py:current_user` | Submit an unsigned-looking JWT as session cookie; inspect auth paths | Negative-protocol test returns 401; session tests | Authentication looks up SHA-256 digests of random opaque tokens; there is no JWT decoder/algorithm path. | None. | Reassess any future JWT integration. |
| REF-09 | Request smuggling | Conditional | NEEDS REVIEW | No direct-listener exploit reproduced | Local Uvicorn/h11; unknown proxy chain | Raw loopback duplicate CL, CL+TE, malformed chunk terminators; valid chunked control | `test_local_http_rejects_ambiguous_framing_and_malformed_chunks` (three cases), chunked control | Direct listener returns one 400 for ambiguity/malformed framing; valid chunked JSON still works. | h11 minimum 0.16; ingress framing checks; explicit local protocol/trust flags. | No deployed proxy or HTTP/2-to-HTTP/1 translation chain was available. |
| REF-10 | Cache poisoning / private caching | Applicable application boundary | PASS | F-04 Low, fixed | `main.py`, trusted hosts, authenticated API | Check normal and early failure headers; cross-user API requests; forged hosts/headers | `test_security_headers_and_content_type`, F-04 test, tenant and HTTP forwarding tests | Authenticated API responses use no-store; early rejections now do too. Untrusted Host does not grant authority. | F-04; no shared cache was added. | A future CDN/proxy must honor no-store and be tested for cache-key/forwarded-host behavior. |
| REF-11 | Spoofed forwarding/IP headers | Applicable local configuration | PASS | Informational hardening | Local Uvicorn launch configuration; `auth.py:throttle` | Three real local logins with different forged XFF/Forwarded values under a two-attempt budget | `test_forged_forwarding_headers_cannot_rotate_authentication_budget` yields 401,401,429; limiter key stays 127.0.0.1 | Hardened local entrypoints use socket identity rather than client forwarding headers. | Add `--no-proxy-headers` / `proxy_headers=False`. | Operators can change server flags; a real proxy needs explicit trusted networks and sanitization, never wildcard trust by default. |
| REF-12 | Database views and tenant isolation | Applicable / conditional | NEEDS REVIEW | No application BOLA reproduced | ORM policy, guard functions, unavailable deployment grants | Direct cross-workspace/project/task/inbox/AI calls; inspect catalog only in isolated PG schema | `test_isolated_postgres_view_function_and_rls_inventory`, workspace/project/notification/AI suites | Test schema has no application views, RLS or SECURITY DEFINER functions. Isolation is application policy plus integrity guards. API negative cases reject access. | Retain existing policy; validate IDs before DB binding. | A disposable test DBA cannot establish production least privilege, grants, network exposure or DB role separation. |
| REF-13 | Secure random tokens | Applicable | PASS | None reproduced | `auth.py`, `workspace_api.py`, `security.py` | Inspect generation/storage; exercise rotation, expiry, logout/invitation replay | `test_expiration_and_rotation`, `test_register_login_logout`, workspace lifecycle/invitation tests | Session/invitation tokens use `secrets.token_urlsafe(32)` and hashed storage; CSRF uses `token_hex(32)`. UUIDs are request IDs, not authorization. No password-reset feature exists. | Preserve existing cryptographic generation and transactional consumption. | Entropy-source review is source-backed; statistical randomness tests would not prove cryptographic security. No real user tokens were sampled. |
| REF-14 | Timing attacks | Applicable | PASS | No timing exploit claimed | Login verification; CSRF comparison | Instrument known/unknown-user verification and secret comparison calls; compare safe error responses | `test_dummy_verification_and_secret_comparison_control_flow`, generic-login tests | Unknown users still verify the dummy Argon2 hash; CSRF compares bytes using compare_digest. Failed credentials share a message. | Retain existing logic; bound concurrent password work. | This proves control flow, not network-level timing indistinguishability; no small-sample averages are represented as a proof. Registration duplicate responses intentionally reveal an already-used address. |
| REF-15 | Padding oracle | Not applicable | N/A | — | Crypto inventory | Inspect encryption/decryption and error paths | Password/session/token source inventory | No application CBC/decryption/custom padding endpoint exists. Argon2 and hashes are not decryptable ciphertext formats. TLS belongs to transport. | None. | Deployment TLS configuration is separately unverified. |
| REF-16 | JavaScript prototype pollution | Applicable | PASS | Application: none; tooling: D-03 | Strict JSON contracts; React/legacy client | Submit protected prototype keys; render parsed malicious object; inspect merging paths | `test_json_prototype_keys_are_rejected_without_assignment`, `tests/js/security.test.js` | Application payloads reject unknown fields and global prototypes stay unchanged. No untrusted deep-merge path exists in product code. | Retain strict input contracts; add regression. | Development deepmerge has a separately reproduced returned-object flaw, tracked in DEP-01; this PASS does not clear that library. |
| REF-17 | SSTI / XSS | Applicable content; no server template engine | PASS | None reproduced | Project/task/comments, notifications, AI, React and legacy rendering | Persist local markup/template strings; inspect browser DOM; render malicious AI text; test navigation destinations | `web/tests/e2e/security.spec.ts`, AI hostile-content test, legacy security test, notification tests | Literal markup and `{{7*7}}` remain text; no image/error-handler execution or template evaluation was observed. API serialization is not template compilation. | Preserve escaped rendering; new cross-surface/browser regressions. | Installed Chrome only; browser CSP is defense in depth, not a substitute for escaping. |
| REF-18 | XXE | Not applicable | N/A | — | Application parser/import inventory | Inspect imports/routes; send controlled XML/DOCTYPE input with application/xml | Negative-protocol test returns 415 | There is no XML parser/import endpoint in application code. The audit tool's XML dependency is not an application parser. | None. | Reassess if XML/file import is introduced. |
| REF-19 | WebSocket hijacking | Not applicable product API | N/A | — | Product routes/networking; Vite development HMR | Route/source inventory; absent API socket path; verify production build | Negative-protocol test; route inventory | No product WebSocket route/session exists. Vite HMR is development tooling, not the deployed workspace API. | Do not expose the development server as production ingress. | Any future socket or externally exposed HMR needs its own Origin/authentication review. |
| REF-20 | Unicode identity/confusables | Applicable | NEEDS REVIEW | Identity-policy limitation | `schemas.py`, ID-based memberships and UI display | Unicode registration/case duplicates; normalized length expansion; sign in to Latin/Cyrillic lookalikes and NFC/NFD accounts | `test_unicode_confusables_and_normalization_forms_do_not_share_authority`, boundary/Unicode and F-03 tests | Strip/lower is shared and authorization uses user IDs. Four distinct fixture identities sign in only to their own account and obtain no workspace authority. NFC/NFD and visually confusable strings are not silently merged. | Fix expansion length only; preserve historical identity semantics. | Email ownership verification, IDNA/NFC identity policy, existing-identity collision analysis and confusable UI guidance remain unresolved. No destructive canonicalization/backfill was attempted. |

## Additional mandatory CYKEEN checks

| ID | Attack category | Applicability | Status | Severity | Affected component | Test method | Evidence | Finding | Remediation | Remaining limitation |
|---|---|---|---|---|---|---|---|---|---|---|
| CYK-A | Multi-tenant BOLA/BFLA | Applicable | PASS | None reproduced | `security.py`, project/task/workspace policy, inbox/AI ownership | Real cookie/CSRF calls with swapped workspace/resource IDs, role changes, removed members and task moves | `test_complete_project_acceptance`, `test_cross_workspace_inactive_and_validation`, workspace isolation, notification read ownership, AI ownership/revocation tests | Members cannot obtain unrelated workspace/restricted project data or cross-user AI/inbox content. Intended workspace-admin oversight remains bounded to membership. Movement checks both projects. | Preserve shared policy and add integer bounds. | UI restrictions are not relied on; database deployment privileges are REF-12. |
| CYK-B | Property authorization/mass assignment | Applicable | PASS | None reproduced | Request models, task service, AI approval | Inject owner/workspace/role/retention/timestamp and approval metadata fields | `test_mass_assignment_never_reaches_task_mutation`, `test_proposal_approval_metadata_cannot_be_mass_assigned`, existing project/mention validation tests | Unexpected/protected fields return 422; no tasks are created or reassigned. Project association still uses its dedicated service. | Maintain `extra=forbid`; new regression matrix. | Deliberately mutable fields still require normal resource permissions. |
| CYK-C | Sessions and CSRF | Applicable | PASS | None reproduced | `auth.py`, `security.py`, cookie/Origin middleware | Real login/rotation/logout/expired replay, missing/wrong CSRF/Origin/Fetch Metadata; production Secure flag | Complete `tests/test_auth.py`; dummy/secret comparison test; HTTP spoof test | HttpOnly/Strict cookies, hashed opaque sessions, expiry, rotation, logout revocation and Origin/CSRF checks work in controlled tests. | Password-work slots; consistent rejection headers; explicit local proxy trust. | MFA/email ownership verification absent; no deployed HTTPS/Secure-cookie/HSTS acceptance or distributed auth quota is claimed. |
| CYK-D | Cross-surface content injection | Applicable | PASS | None reproduced | Project/task/comment/notification/AI rendering | Store inert local payload, exercise React/legacy DOM and AI result/previews | Browser security case, AI hostile result test, legacy security test; existing notification rendering tests | No execution/template interpolation observed; source links are permission checked and external destinations rejected. | New regressions; no raw-HTML rendering introduced. | Real model semantics and non-Chrome browsers remain unverified. |
| CYK-E | SSRF | No user-controlled backend URL retrieval | N/A | — | Provider boundary and API/network inventory | Inspect all backend outbound calls, schemas and fixed Responses transport tests | `test_official_async_responses_schema_store_timeout_and_model`; `ai_provider.py`; no URL-import/fetch route | User text is supplied as provider data; it cannot choose a tool, issue HTTP/SQL or select an arbitrary fetch destination. Browser evidence navigation rejects external URLs. | No speculative URL-fetch feature was added. | Operator-controlled provider/base-URL/proxy environment must be trusted; this is not an SSRF validator for a future fetch feature. |
| CYK-F | AI security and explicit approval | Applicable | PASS | None reproduced | AI retrieval, schemas/provider, approval transactions, React disclosure | Inject instructions into actual project/task/comment content; attempt hidden retrieval, foreign IDs/metadata, stale/archived/duplicate approvals; provider failures/quotas | New injected-context/approval-metadata tests; all `tests/test_ai.py` / `test_ai_provider.py`; AI React/Chrome tests | Context stays permission filtered, untrusted text is data, server evidence IDs are validated, and task creation requires explicit authorized approval through the normal service. Failures cannot grant writes or save half turns. | Preserve Phase 7 boundary; add adversarial regression cases and general ingress/admission controls. | Mocked providers establish application boundaries, not real-model jailbreak resistance or factual accuracy. AI limits remain process-local and external provider retention is not promised to be zero. |
| CYK-G | Resource exhaustion/concurrency | Applicable / conditional | NEEDS REVIEW | F-01/F-02/F-05 fixed; capacity residual | Ingress, pagination, validation output, auth/AI slots, database/notification paths | Bounded streaming/deadline/depth/error-output cases, three-request budgets, fail-fast slots, concurrent approvals and notification dedupe | New ingress/limiter/error-output tests; AI concurrent approval/rollback tests; notification duplicate-event tests | Bodies/offsets/validation output/concurrent password and provider work now have local bounds. Concurrent draft approval remains atomic/idempotent. | F-01/F-02/F-05; process-local 300 total/60 writes per user/minute; two password slots; local server concurrency 64. | No destructive load/pool-exhaustion test. Workspace/member listing, large task-history participant collection and notification fan-out need large-tenant capacity policy; worker counts multiply quotas. No background queue is claimed. |
| DEP-01 | Dependency/configuration exposure | Applicable | FAIL | Two Moderate, one Low tooling advisories remain open | Python environment and both Node lockfiles; CI | Phase 8B post-update pip/npm audits, production-only audits and bounded dependency probes | D-01/D-02/D-03; Phase 8B versions, audit counts and results below | ESLint paths patched and Jest glob cancellation backported, but all three advisory IDs still occur. Production-only audits remain clean. | Compatible updates; read-only CI token, no persisted checkout credential, job timeouts, mandatory production audit and visible non-blocking development audits. | Partial remediation does not establish a clean development supply chain; remaining parent ranges and unpatched deepmerge need follow-up. |

## Dependency audit disposition: Phase 8B

Review date: 14 November 2026. The original Phase 8A root audit reported **19
package entries** (16 Moderate, 3 Low), and the React audit **9 Moderate entries**.
These are propagated dependency counts, not distinct vulnerabilities. Post-update
root audit still reports **19** (16 Moderate, 3 Low); React reports **7 Moderate**.
Both full audits exit **1**. There are still exactly **three distinct advisories**;
no finding has been changed to PASS. Checklist totals remain **14 PASS, 1 FAIL,
5 NEEDS REVIEW, 8 N/A**. DEP-01 remains FAIL.

### Advisory inventory, root causes and reachability

All three packages are **transitive development dependencies**, used locally and
in CI, and excluded from the Node production dependency graphs. They are not
imported by CYKEEN application code. This limits current exposure but does not
make development or CI execution harmless.

| Finding | Advisory / CVE | Severity | Vulnerable range | Published patched version | Installed before -> after |
|---|---|---|---|---|---|
| D-01 minimatch | GHSA-g3hv-75wg-m249 / CVE-2026-118764 | Moderate | `>=7.0.0 <11.0.1` | `11.0.1` first listed fix; latest `11.0.8` | Root `9.0.9` / `10.2.6` unchanged; React ESLint paths `10.2.6` -> `11.0.8`, TypeScript ESLint path remains `10.2.6`. Unaffected legacy `3.1.5` / `5.1.9` retained. |
| D-02 glob | GHSA-3g3m-2fjr-6pw4 / CVE-2026-118773 | Moderate | `>=9.0.0 <=14.0.1` | `14.0.2` first listed fix; latest `14.0.6`; `13.0.7` contains a cancellation backport but is still in the published affected range | Root Jest `13.0.6` -> `13.0.7`; nested coverage `10.5.0` unchanged. |
| D-03 deepmerge | GHSA-gcqx-w48m-w2h4 / CVE-2026-93753 | Low | `>=4.2.0 <=4.3.1` | **None**; npm latest remains `4.3.1` | Root `4.3.1` unchanged; not installed in React tree. |

* **D-01:** preprocessing clones glob path alternatives and can amplify CPU/memory
  use when `optimizationLevel >= 2`. Remaining root paths are
  `jest -> @jest/reporters / jest-config / jest-runtime -> glob` and
  `jest -> @jest/transform -> babel-plugin-istanbul -> test-exclude -> glob/minimatch`.
  Glob enables level 2 internally. CYKEEN's checked-in Jest/coverage patterns are
  fixed repository configuration, not HTTP/user inputs; they do not contain the
  adversarial `**/../` sequence. The remaining React path is
  `typescript-eslint -> typescript-estree -> minimatch`, used for project-service
  `allowDefaultProject` patterns. CYKEEN does not enable that project-service
  configuration; the upstream call also uses the default optimization level, not
  level 2. Arbitrary unreviewed configuration or repository changes could alter
  these conditions. The vulnerable packages remain installed and audited.
* **D-02:** missing early returns in abort branches permit filesystem traversal
  after cancellation. Current Jest consumers use synchronous `glob.sync` calls;
  coverage `test-exclude` supplies no AbortSignal, so this cancellation-dependent
  path is not exercised by the current configuration. A tiny synthetic local tree
  demonstrated one read before abort and **zero subsequent reads** with `13.0.7`,
  versus one before and **five subsequent reads** with nested `10.5.0`. These
  bounded checks establish partial mitigation, not a full vulnerability clearance.
* **D-03:** insufficient filtering of special object keys can poison the returned
  object's prototype. The repeated local null-prototype-target probe still shows
  an inherited attacker property; global `Object.prototype` stays unchanged.
  `jest-config` imports deepmerge for configuration/default/preset/global merging.
  CYKEEN uses its checked-in `package.json` Jest configuration with no external
  preset or untrusted globals. Runtime project/task/AI content cannot reach it.
  Untrusted test configuration is still unsafe to execute, and this finding stays
  open rather than removing the library needed by the existing 59-test Jest suite.

### Targeted changes and compatibility decision

* `web/package.json`: **ESLint 10.14.0 -> 10.15.0**, the first available compatible
  parent release after 10.14.0 containing the minimatch security update (10.14.1
  does not exist). Its supported dependency ranges select **config-array 0.23.6**
  and **minimatch 11.0.8**. The latter is npm's normal resolution of the parent's
  `^11.0.5` range, not a cross-major override. The only additional package is
  **@isaacs/nonrecursive-glob-match 1.1.0**, required by patched minimatch; two
  patched minimatch copies coexist with the remaining 10.2.6 copy. No production
  package or other lint/test parent version changed.
* Root `package-lock.json`: **glob 13.0.6 -> 13.0.7** through the existing `^13.0.6`
  parent ranges. This patch contains early-return cancellation guards. Root
  `package.json` needs no change because glob is transitive and already permitted.
  Both lockfiles retain registry URLs and integrity hashes.
* No `audit fix --force`, blanket override, Jest downgrade, package removal or
  incompatible parent major upgrade was used. The current latest Jest 30.5.2,
  TypeScript ESLint 8.72.2 and test-exclude dependency ranges do not provide a
  complete in-range fix. Minimatch 11 removes `makeRe`, `regexp`, AST and other
  APIs and changes pattern semantics; glob 14 changes matcher internals and ignore
  semantics. Forcing them beneath all older consumers would bypass their declared
  compatibility. A future upstream parent update needs its own verification.
* Deepmerge has no published patched release. Downgrading the testing stack or
  substituting an unrelated merging implementation is not a justified safe fix.

### Mitigations and open residual risk

The checked-in workflow now grants only `contents: read`, disables checkout
credential persistence and bounds the backend/legacy job to 30 minutes and React
job to 20 minutes. Both use hosted disposable runners and the PostgreSQL service
credential is explicitly ephemeral. There are no application/provider secrets in
these jobs. CI uses `npm ci` with integrity-locked dependencies. Keep test, lint
and coverage configuration under review; do not feed application uploads, remote
patterns or untrusted presets/globals into these tools, or run unreviewed branches
on a credential-bearing developer machine.

Both CI jobs now **fail on production Node audit findings**. Full development
audits run visibly with `continue-on-error: true` while D-01 through D-03 are open; their
nonzero status is not hidden or described as a successful audit. A green workflow
therefore does not clear DEP-01, and the informational development step does not
block newly published development advisories either: maintainers must review its
output. No advisory suppression or automatic risk acceptance was introduced.
These controls reduce credential and unbounded-job exposure; they do not repair
remaining package code or bound all local developer execution. Maintainers should
review compatible upstream releases and all three open findings **by 14 December
2026, or when a relevant parent fix is released, whichever comes first**.

Both post-update `npm audit --omit=dev` runs exit **0**, with **zero advisories**.
The repeated `pip-audit` 2.10.1 scan reports **zero known vulnerabilities** across
65 auditable installed entries; the local editable first-party
`apexium-task-studio` 1.0.0 is the one non-PyPI skip (66 entries total). Python
packages were not upgraded in Phase 8B. The Phase 8A `h11>=0.16,<1` floor remains;
installed h11 is 0.16.0. Audit coverage is point-in-time and does not prove absence
of unknown vulnerabilities or establish a production deployment inventory.

Primary sources:
[minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249),
[glob advisory](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4),
[deepmerge advisory](https://github.com/advisories/GHSA-gcqx-w48m-w2h4),
[ESLint 10.15.0 release](https://github.com/eslint/eslint/releases/tag/v10.15.0),
[minimatch 11 compatibility changes](https://github.com/isaacs/minimatch/blob/v11.0.0/changelog.md),
[glob 14 compatibility changes](https://github.com/isaacs/node-glob/blob/v14.0.0/changelog.md),
[glob 13.0.7 cancellation guards](https://github.com/isaacs/node-glob/blob/v13.0.7/src/walker.ts),
[h11 maintainer advisory](https://github.com/python-hyper/h11/security/advisories/GHSA-vqfr-h8mv-ghfj),
and [Uvicorn settings](https://uvicorn.dev/settings/). Version ranges, dependency
paths and integrity metadata were also checked against npm registry metadata and
both installed trees on the review date.

## Configuration and deployment review still required

Safe backend examples now document:

```dotenv
API_BODY_LIMIT_BYTES=524288
API_BODY_TIMEOUT_SECONDS=10
API_REQUESTS_PER_MINUTE=300
API_MUTATIONS_PER_MINUTE=60
AUTH_MAX_CONCURRENT=2
```

The body limit accommodates valid 20-task proposal approvals including Unicode.
JSON nesting is capped at 64 and offset pagination at 100,000. Validation output
contains at most 20 bounded errors while preserving the existing detail-list shape. 400/408/413/429
responses have generic messages and no-store/security headers. Request/AI budgets
are rolling-minute and per user across workspaces **within one process**. They
reset on restart and multiply across workers. Authentication's IP budget and the
new password-work slots are also process-local. No distributed quota, daily spend
cap or global database connection budget is implied. All rate-limit failures are
fail-fast; frontend/provider operations do not automatically retry model requests.

Before any deployment, obtain and test evidence for:

1. Actual reverse proxy/CDN/load balancer versions, HTTP/2 enablement and
   CVE-2023-44487 mitigations; stream/reset/connection/slow-client limits.
2. Every HTTP framing/translation hop, including duplicate-header handling,
   connection reuse and HTTP/2-to-HTTP/1 translation. A local h11 result is insufficient.
3. Trusted proxy addresses and sanitization of client forwarding headers. Local
   entrypoints explicitly disable proxy-header trust; do not replace that with `*`.
4. CDN/private-cache policy, Host handling, TLS termination, HSTS, Secure cookie
   behavior under the real scheme, access-log retention and public docs exposure.
5. Application DB roles/grants/network access; no superuser/table-owner assumption
   should be inferred from a disposable migration-test DBA. API policy is not RLS.
6. Multi-instance rate coordination, connection-pool/worker sizing, notification
   fan-out, very large tenant lists/history and expected legitimate polling volume.
7. Email ownership verification/canonicalization/confusable policy and a safe
   existing-identity collision analysis before any migration. No identity backfill
   is authorized or required for the length-only correction here.
8. Live-provider privacy/account configuration and real-model prompt-injection/
   output-quality assessment using separately authorized, bounded non-private fixtures.

## Reproduction and verification

Run only these test wrappers with disposable fixtures; never point them at the
normal application database. The PostgreSQL wrapper creates its own cluster and
separate test database; protocol tests bind only a reserved loopback port and stop
their owned server. The browser harness uses its own disposable SQLite database,
synthetic accounts and deterministic provider; no OpenAI charges are incurred.

```powershell
.venv\Scripts\python -m scripts.verify_backend tests/test_security_assessment.py tests/test_security_http.py tests/test_ai.py tests/test_ai_provider.py -q
.venv\Scripts\python -m scripts.verify_backend -q
.venv\Scripts\python -m scripts.verify_backend --postgres -q
.venv\Scripts\python -m ruff check .
.venv\Scripts\python -m ruff format --check .
.venv\Scripts\python -m scripts.export_schema --check
npm.cmd run lint
npm.cmd run coverage
cd web
npm.cmd test -- --configLoader runner --maxWorkers=1
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd run api:check
npm.cmd run build
npm.cmd run test:e2e
```

Dependency checks (read advisory metadata; do not perform network attacks):

```powershell
.venv\Scripts\python -m pip_audit --progress-spinner off
npm.cmd audit
npm.cmd audit --omit=dev
npm.cmd audit --prefix web
npm.cmd audit --prefix web --omit=dev
```

Raw local audit output, Playwright traces and screenshots remain ignored under
`evidence/` and `web/test-results/`. Reviewed conclusions and reproducible test names
are provided here instead of raw credentials, prompt logs or private data.

### Phase 8A execution results (retained baseline evidence)

| Verification | Result |
|---|---|
| Focused authentication/security/real-HTTP suite | 61 passed, 1 SQLite-inapplicable catalog skip |
| Final validation-output and Unicode-identity targeted cases | 2 passed |
| Full SQLite/default backend suite, final application source | 398 passed, 15 skipped |
| Full isolated PostgreSQL suite, final application source | 412 passed, 1 skipped |
| Complete React regression and hostile-AI rendering | 108 passed |
| Legacy JavaScript regression and hostile-object rendering | 59 passed; coverage threshold passed |
| Real Chrome complete regression/security acceptance | 14 passed, zero skips/retries |
| TypeScript compilation, root/web ESLint, Prettier | Passed |
| Ruff lint and formatting | Passed |
| Generated API consistency, offline schema reference and production build | Passed |
| pip dependency consistency | Passed |
| Existing migration/frozen schema/model/contract preservation and whitespace review | Passed |

The default-mode skips are **14 existing PostgreSQL-only cases** because default
mode clears external test-database URLs, plus **one SQLite parameterization of the
PostgreSQL-only catalog inventory**. The isolated PostgreSQL run supplies its own
cluster/database for the former cases; the SQLite catalog parameter remains N/A.
No optional skip is counted as a passed security test.

The backend additions comprise 41 collected cases relative to Phase 7, including
parameterizations. React, legacy JavaScript and Chrome each add one security case;
existing authentication, workspace, project, task, notification and AI regressions
remain enabled. The final validation-output cap also has focused and full backend
coverage after its reproduction. Chrome exercises the final frontend fixtures;
its full run preceded that last backend error-response-only refinement, which
preserves the detail-list response contract.

Browser fixtures now give the new content-injection scenario and owner-CRUD
scenario their own synthetic accounts/workspaces. This avoids aggregating unrelated
scenarios into one user's legitimate API quota; the new API controls stay enabled
at their default values. A single-workspace fixture uses automatic selection rather
than waiting for the multi-workspace switcher. Existing assertion deadlines and
zero retry policy were retained. Windows Playwright teardown required stopping only
the two exact test-owned listeners after all assertions finished; the final runner
then exited successfully. No unknown PostgreSQL process was stopped during cleanup.

Nonblocking warnings remain from the upstream HTTPX/Starlette TestClient integration,
pytest's already imported AnyIO plugin, and Rollup's handling of Zod comments.
The uncommitted source has not been run in remote CI. The existing workflow's
equivalent local lint/test/contract/build checks passed; this does not verify a
deployment, a live provider, another browser, or the infrastructure checklist above.


### Phase 8B post-update verification

The following checks ran after the targeted dependency changes on 14 November
2026. No application source, Python dependency, migration or frozen contract was
changed by Phase 8B. The full SQLite/default and isolated PostgreSQL results above
are retained Phase 8A evidence, not claimed as fresh Phase 8B runs. The narrower
backend regression below was rerun because the checkpoint also changes CI controls.

| Verification | Post-update result |
|---|---|
| Auth, security assessment/real HTTP, AI service/provider, project API/tasks and scheduling (`scripts.verify_backend`, eight test modules) | **171 passed, 1 skipped**; SQLite parameter of PostgreSQL catalog inventory is N/A |
| React Vitest (`--configLoader runner --maxWorkers=1`) | **108 passed**, 7 files |
| Legacy Jest and coverage | **59 passed**, 5 suites; 90.06% statements overall; configured threshold passed |
| Real Chrome acceptance (`npm run test:e2e`) | **14 passed**, zero skips/retries; runner exit 0 |
| TypeScript (`tsc --noEmit`, included in build), root/web ESLint, web Prettier | Passed |
| Ruff lint and formatting | Passed; 115 files already formatted |
| Generated API consistency and offline schema reference | Passed; no generated type or schema changes |
| Production Vite build | Passed; existing nonblocking Zod comment-annotation warnings |
| Root and web `npm ci --dry-run --ignore-scripts --no-audit --no-fund` | Passed; both manifests and locks agree |
| Post-update root/web full Node audits | **Exit 1**; 19 / 7 affected package entries; three distinct advisories remain open |
| Post-update root/web production-only Node audits | **Exit 0**, zero advisories in both |
| Python `pip-audit` | **Exit 0**, zero vulnerabilities; 65 auditable entries, one first-party skip |
| Bounded glob cancellation and deepmerge probes | 13.0.7: zero reads after abort; 10.5.0: five; deepmerge returned-object poisoning still reproduced, global prototype unchanged |
| Transitive lockfile review | Root changes only glob patch; React changes only ESLint/config-array, their two patched minimatch copies and required matcher package; all development-only |
| CI workflow configuration | YAML parsed; both jobs have finite timeouts, read-only contents token and no persisted checkout credential |
| Protected history, Git index and whitespace | Migrations 001-011, frozen contracts/models and schema unchanged; index empty; diff check passed |

The first sandboxed Chrome attempt could not start the Vite/esbuild dependency
optimizer: Windows denied directory reads, then the frontend listener exited
(12 failed cases and two serial dependents not run). No result from that attempt
is counted as passed. After verifying the expected module files existed, the same
unchanged command was rerun with the required local permissions: all 14 passed
and the runner exited 0. Only the failed attempt's exact test-owned backend was
stopped; the successful run cleaned up both listeners normally. No application
security setting or assertion was relaxed to obtain the passing result.

No remote GitHub Actions run was triggered or verified for these uncommitted
changes. Production audit gates and development audit reporting were checked
locally; development audit failures are deliberately visible and non-blocking in
CI while the findings remain open. No deploy, staging, commit or push occurred.
