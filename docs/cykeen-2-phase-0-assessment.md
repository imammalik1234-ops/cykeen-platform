# CYKEEN 2.0: Phase 0 discovery and engineering assessment

Assessment date: **14 December 2026, Asia/Singapore**. Scope: discovery, source review, isolated verification and product assessment only. **Phase 1 and implementation have not started.** This assessment requires owner review before subsequent work.

## Decision

CYKEEN has a substantial working collaboration product and a useful AI safety foundation. Preserve its modular FastAPI architecture, React client, authorization policies, transactional task services and explicit AI approval mechanism. A wholesale rewrite is not supported by the evidence.

The immediate priority is a trustworthy engineering baseline. Fresh dependency audits contain a Critical Windows command-injection advisory in development tooling. The full disposable PostgreSQL run is not green: it exposed both fixture startup timeouts and a reproducible in-memory ORM contract mutation. Account recovery, complete account management and production operations remain release blockers. Improve the experience around actual work and scope before adding further features.

No completion percentage or public launch date is justified. Earlier planning estimates are conditional on resolving these newly verified blockers and agreeing the Phase 1 release scope.

## 1. Scope, provenance and preservation

- Baseline commit: `7613048a96af271837f5fe1959073b88cf0183be`, on `main`; latest local commit is the Phase 7 AI implementation from 14 November 2026.
- Initial expanded status: **64 modified files, 3 deleted files and 33 untracked files**. These are pre-existing changes, not Phase 0 implementation. Directory-collapsed `git status` produces a different entry count.
- Captured SHA-256 values for **292 source/protected paths**, including `.env`, the Git index, migrations, frozen schema snapshots, ORM models and all existing nonignored files. The private baseline inventory is `evidence/cykeen2-phase0/baseline.json`; it contains hashes, not environment contents.
- Reviewed current source, documentation and earlier reports. Earlier November results are historical evidence and are explicitly distinguished from today's runs.
- The source inventory identifies **62 decorated API operations** and **19 application ORM tables**, plus the migration ledger. Inventories are retained locally in `source-inventory.json`.
- Runtime exploration used the real React/FastAPI application with a newly owned temporary SQLite database, synthetic users and deterministic fixture AI. PostgreSQL verification created new loopback clusters using the existing disposable fixture. No protected, production, legacy or personal database was selected.
- Provider keys were cleared in audit processes. No real AI request, email, paid service, public deployment, commit, push or repository setting change was performed.

Evidence classifications in this report: **observed** means reproduced in a current check or browser interaction; **source-confirmed** means established from implementation; **inference** means a plausible risk requiring a dedicated acceptance test. Absence of a failure in these checks is not a security or accessibility certification.

## 2. Repository and architecture assessment

| Area | Current implementation and assessment |
|---|---|
| `backend/` | Modular monolith: FastAPI routers, SQLAlchemy sessions and domain policies. `main.py` constructs the app and middleware. Keep one deployable backend until measured workloads justify another service. |
| Authentication | `auth.py`, `security.py`, `request_limits.py`: Argon2id, opaque hashed sessions, Origin/CSRF checks, session rotation, logout invalidation, request bounds and process-local admission limits. Account lifecycle is incomplete. |
| Workspace/project policy | `workspace_api.py`, `workspaces.py`, `projects.py`, `project_api.py`: membership boundary, visibility, ownership and manager/member rules. Workspace locks serialize administrative changes. Server policy remains authoritative. |
| Tasks/collaboration | `tasks.py`, `task_association.py`, `project_metadata.py`, `notifications.py`: CRUD, assignment, discussion, mentions, project movement, events and transactional notifications. Task service/router responsibilities are concentrated in `tasks.py`; extract coherent domain services when changing those workflows, rather than introducing a generic repository framework. |
| AI | Six modules separate API, provider, retrieval, schemas, persistence/approval and admission/usage. The injectable provider boundary is useful; availability and configuration are currently tied to OpenAI. |
| `database/` | Explicit migrations 001–011 and offline schema reference. `schema_v6.py` through `schema_v10.py` preserve historical ORM checkpoints. `migration_safety.py` checks reviewed DDL digests and schema compatibility. Keep historical contracts immutable. |
| `web/` | React 19, TypeScript, Vite, Tailwind 4, Radix UI, React Router, TanStack Query, React Hook Form and Zod. Feature folders and lazy routes are appropriate for the current scale. |
| Frontend contracts | OpenAPI-generated types and offline `api:check` are valuable. Some workspace/member/invitation types in `lib/api/client.ts` remain handwritten; migrate them to generated contracts during relevant feature work. |
| UI state | Workspace-scoped query keys, request cancellation/cache removal on switching, server permission checks and access-revocation handling already exist. Client permission helpers duplicate selected policy for presentation; test against server capabilities and consider explicit capability DTOs instead of expanding parallel authorization logic. |
| Retained material | `frontend/` is a second, vanilla client; `exercises/` and archived reports preserve historical learning work. They are not the primary product. Prominent legacy links expose the second interface throughout the current product. |
| Delivery | `.github/workflows/quality.yml` defines backend and web checks. Local Vite proxying is a development configuration. FastAPI still serves `frontend/`, not `web/dist`; no complete production React deployment/routing design is present. |

```mermaid
flowchart LR
    Browser[React feature routes and query cache] --> Dev[Vite loopback proxy in development]
    Dev --> API[FastAPI validation and bounded ingress]
    API --> Auth[Session plus workspace membership]
    Auth --> Policy[Project visibility and domain permissions]
    Policy --> Services[Tasks / projects / workspace lifecycle]
    Services --> DB[(PostgreSQL)]
    Services --> Notifications[Transactional notifications and mentions]
    Notifications --> DB
    Policy --> Retrieval[Bounded authorized AI snapshot]
    Retrieval --> Provider[Optional provider request]
    Provider --> Validate[Schema and evidence validation]
    Validate --> Reauth[Fresh authorization]
    Reauth --> Draft[Reviewable draft or interpretation]
    Draft --> Approval[Explicit atomic approval]
    Approval --> Services
```

### Database relationships and invariants

The 19 application tables cover users/sessions; workspaces, memberships, membership events and invitations; projects, project memberships and events; categories, tasks, comments, task activity and mentions; notifications; and AI conversations, messages, proposals and usage records.

Composite workspace/resource foreign keys, ownership/membership constraints, project-event payload checks and retention guards provide meaningful integrity protection. Project-linked tasks become permanently retained even after detachment. Task movement is a separate transactional operation; it cannot be smuggled through ordinary edits. Notifications are written in the same domain transaction and deduplicated by recipient/event key.

Migrations are forward-only. Fresh test databases do not establish that an existing legacy installation can be upgraded safely. Existing migration checkpoints, owner mappings and backfill decisions remain a separate controlled migration exercise. Future account deletion must reconcile workspace/project ownership, retained task history, attribution, AI conversation deletion and personal-data policy; a generic cascading hard delete is not an acceptable design shortcut.

### Registration and database connection work

The current registration flow hashes credentials, commits a normal user, returns 201, and does not silently create workspace membership. The new PostgreSQL registration regression exercises registration, duplicate/invalid input, Argon2 verification, login and logout against a newly created cluster. Its direct use of `Base.metadata.create_all` has a separate test-isolation defect described below; retain the behavioral coverage while fixing its metadata isolation.

`make_engine` supplies PostgreSQL `connect_timeout=5` and pool pre-ping. A fresh controlled probe pointed registration at an owned TCP listener that never spoke the PostgreSQL protocol: it returned a sanitized **503 in 6.22 seconds**, including request/hash overhead. This confirms bounded initial connection failure for that case. It does not establish pool-exhaustion, statement-timeout or production outage behavior.

## 3. Product, journeys and visual assessment

The existing design is cohesive enough to evolve. Blue/navy, restrained accent colors, consistent cards and Radix dialogs form a usable starting point. Preserve the brand while improving task density, navigation, readability and user-facing language. Much of the dashboard's prominent space is motivational copy and illustration; operational attention, project health and next actions are less prominent.

### Current journey map

| Journey | Current behavior and assessment |
|---|---|
| Register → sign in → first workspace | Observed end to end. Registration success and validation are explicit; first workspace onboarding works. No password recovery or verified-email journey exists. |
| Return/sign out | Session restoration and invalidation have automated coverage. There is no device/session management or change-password interface. |
| Create/switch/join workspaces | Switching and invitation acceptance exist. Creating another workspace has no discoverable path once a user has membership; the creation UI is confined to the no-workspace onboarding branch. |
| Administer membership | Role changes, invitation token handling, transfer and leave are implemented and covered by existing tests. Native `window.confirm` dialogs in workspace settings differ from Radix confirmation elsewhere. |
| Ordinary member leaves workspace | Observed defect: zero workspace-settings links in member navigation, while direct navigation to `/settings/workspace` exposes the supported leave action. This is a discoverability problem, not an authorization bypass. |
| Create/manage project | Observed restricted-project creation, all six project sections and settings. Archive/restore and restricted assignment rules exist. Keep their integration and test coverage. |
| Create/edit work | Observed task creation, opening/editing and Escape dismissal. List/Board/Calendar share filters and domain policy. Board status changes use controls; drag-and-drop is not an implemented feature and need not be added without evidence of user value. |
| Plan in calendar | Month/week, date navigation, undated tasks and date-only semantics exist. The month view stacks 42 day rows on a narrow viewport: the empty 375px page measured **4,203px high**. Prefer an agenda or compact week default on phones, retaining an explicit month option. |
| Discuss/receive notifications | Comments, eligible mentions, actor exclusion, read controls and access-aware navigation exist. Notifications poll at 30 seconds. Task lists do not implement real-time cross-session synchronization. Define expected freshness rather than promise instant updates. |
| Use AI | Workspace conversation page and project intelligence/planning/conversation tabs exist. The AI experience is separate from everyday task decisions; no application-wide context-aware copilot entry exists. |
| Recover from failures | Observed synthetic task-service 503 presentation and disabled-AI state. Screens have empty/error/loading components and retry actions. These checks do not cover every network partial failure or all destructive confirmations. |

### Browser inspection evidence and findings

The exploratory script captured **64 states/viewports**, including login, registration, onboarding, all eight main application areas, six project sections, task creation/editing, disabled AI, a synthetic service failure, invitation acceptance and not-found handling. Main areas were sampled at **1440, 768, 375 and 320px**; other states at 1440/375px. None of those captures had document-level horizontal overflow; no page runtime errors were recorded. One additional ordinary-member settings screenshot accompanies its navigation probe. These are emulated viewport results, not physical-device acceptance.

An initial exploratory run stopped because the audit script used `Title`/`Create task` instead of the application's actual `Task title`/`Save task` labels. The script was corrected and the complete exploration succeeded. No application selector, assertion or security behavior was changed. Raw initial and final evidence are retained.

Specific product issues:

- **Scope labels:** “My tasks” opens the default all-accessible-work query, with “All assignees”. Either implement a personal-work default or rename the navigation and provide an explicit personal view.
- **Wrong page context:** AI and workspace settings render “Overview” in the desktop header. Observed in the DOM and explained by the fallback route mapping in `app-shell.tsx`.
- **Incomplete progress:** project overview computes from the latest 100 tasks; dashboard deadlines and priority mix use the latest 100 tasks, while its activity samples three tasks. The UI discloses this sampling, so this is an operational usefulness gap rather than an undisclosed fabricated total. Provide server aggregates and an appropriately scoped feed.
- **Member/settings discovery:** expose supported self-service actions independently of administrative navigation. Put workspace creation and joining in one workspace switcher/menu.
- **Readability and density:** existing styles use many 9–11px labels, captions and metadata; phone filters occupy a large share of the viewport. Small text alone is not a proven WCAG failure. Review zoom, text spacing, contrast, target sizes and density against actual tasks.
- **Design system maintenance:** tokens and shared Button/Input/Modal/Feedback components exist, but eight stylesheet files and additional `cykeen.css` overrides spread visual ownership. Consolidate tokens, semantic type/spacing scales and component variants as affected screens are improved.
- **Interface continuity:** project and workspace administration, confirmations, account actions and AI tabs should use common patterns. Replace visible engineering-history links with a deliberate product/support decision; retain the legacy code until that decision is made.

Accessibility positives include labels, skip navigation, focus outlines, Radix focus trapping and calendar keyboard handling. Full WCAG 2.2 AA assessment, screen-reader behavior, contrast measurements, zoom/reflow and touch target review remain outstanding. The target standard is [WCAG 2.2](https://www.w3.org/TR/WCAG22/), not an inferred certification from overflow checks.

## 4. Security and functional risk register

Priority is a delivery decision, distinct from an advisory's published severity. P0 blocks a trustworthy baseline or safe development/release; P1 is required for the agreed initial release; P2 follows measured scope. No new cross-tenant exploit was demonstrated in Phase 0.

| ID | Priority / evidence | Finding and consequence | Required follow-up / acceptance |
|---|---|---|---|
| R01 | P0; current audit | `cross-spawn` 7.0.6 has a published **Critical** Windows command-injection advisory in both Node development trees; root also has High `ws` findings. This is tooling exposure, not a demonstrated HTTP exploit. | Review compatible parent/transitive updates; verify both lockfiles, Windows execution and full regressions. Do not run `audit fix --force` blindly. |
| R02 | P0; reproduced | PostgreSQL DDL emission on live `Base.metadata` mutates later SQLite DDL compilation, breaking the v11 digest guard. The registration test performs this operation. | Isolate test metadata or use an appropriate disposable migration path. Keep the frozen files and digest checks unchanged. Run order-sensitive regressions and the complete database suite. |
| R03 | P0; observed verification blocker | The full PostgreSQL run had widespread 60-second `initdb` fixture setup timeouts; isolated API and small mixed-module probes passed. | Make cluster ownership, fixture reuse, process handles, startup and teardown deterministic. Separate environmental startup failures from application failures; do not increase timeouts merely to hide a defect. |
| R04 | P1; source-confirmed | Password reset/change, email verification, account deletion/export and active-session controls are absent. | Define identity, ownership/retention and delivery policies in Phase 1; implement secure single-use token and revocation workflows with abuse tests. Sending real email/new paid service requires owner approval. |
| R05 | P1; source-confirmed | Production React serving/API routing, HTTPS/proxy trust and environment automation are incomplete. | Reproducible staging deployment with browser history fallback, same-origin API policy, secure cookies and proxy/header tests; deploy publicly only with owner approval. |
| R06 | P1; source-confirmed | Backups, restore rehearsal, monitoring, readiness, incident and rollback procedures are not established. | Demonstrate restore into a separate environment, define recovery objectives, alert ownership and release rollback. No protected database access is authorized by this assessment. |
| R07 | P1 before scaling; source-confirmed | Authentication/API/AI limits are per-process. Worker scaling multiplies quotas; usage tokens are not a durable spending cap. | Choose a bounded single-worker beta or coordinated admission/budget design, test both concurrency and restart semantics. Do not add infrastructure without workload justification. |
| R08 | P1; source-confirmed risk | Concurrent task edits use last-write-wins; a stale editor can overwrite a colleague's changes. | Add version/conflict semantics and a user recovery flow; test two sessions editing the same task and retry behavior. |
| R09 | P1; observed/source-confirmed | Member leave settings, second workspace creation and personal-work navigation are difficult to discover or mislabeled. | Test novice/member/owner journeys from visible navigation at desktop and phone widths. |
| R10 | P1; observed | Mobile month view is extremely tall; operational tasks and filters have weak information hierarchy. | Deliver responsive agenda/week navigation, shared filters and accessible controls with stable date behavior. |
| R11 | P1; source-confirmed | Project and dashboard summaries sample task pages. | Add authorized aggregate/attention endpoints and distinguish complete metrics from samples in every UI and AI answer. |
| R12 | P1; current audit | Python environment reports 30 advisory records against `filelock` 4.2.10. It is a CacheControl tooling dependency, absent from the declared runtime closure in this environment. | Triage individual advisory applicability and compatible fixes; audit a reproducible production environment separately. Do not describe 30 records as 30 proven application exploits. |
| R13 | P1; current remote/source check | Main is unprotected. Rulesets endpoint reports that the current private-repository plan lacks the feature. Development npm audits are informational even with new Critical findings; no Python advisory gate or browser job exists locally. | Define supported repository controls without changing visibility or buying a plan; gate critical/high tooling findings with documented exceptions, add Python/browser coverage and verify actual CI contexts. |
| R14 | P1; source-confirmed | Real-model quality, citation relevance and retrieval recall are not evaluated. Schema/evidence-ID validity does not prove that an answer is correct. | Offline representative evaluation corpus and deterministic boundary checks first; owner-approved provider experiments later, with scope and budgets. |
| R15 | P1; source-confirmed | Asset provenance, software licensing and bundled third-party notices are unresolved. | Resolve ownership/permission questions and distribution terms before public distribution. See [legal inventory](legal-and-assets.md). |
| R16 | P2; source-confirmed/inference | Large tenant directories/fan-out, offset pagination and per-project fetches need capacity testing. Team lookup caps at 100; calendar accumulates date-range pages. | Define supported sizes; profile query counts, pagination stability, assignment completeness and bounded rendering using synthetic data. |
| R17 | P2; source-confirmed | Python dependencies have broad ranges and no reproducible deployment lock; editable environment metadata still uses the old package name. | Define tested runtime versions, locked build/install artifacts and a fresh-environment installation check. `pip check` alone does not prove reproducibility. |
| R18 | P2; source-confirmed | Handwritten API types and client permission helpers can drift; global-role labels can be confused with workspace authority. | Generate contracts consistently and describe capabilities/scope accurately. Keep all decisions enforced server-side. |
| R19 | P2; source-confirmed/inference | A worker killed during AI generation can leave an `in_progress` usage row; there is no recovery/reconciliation worker. | Define stale-attempt reconciliation and unambiguous retry/outcome behavior before proactive/background AI. |
| R20 | P1; verification gap | Standard browser runner completion and broad PostgreSQL acceptance are not yet established by this assessment's full-suite runs. | Record actual exit/results, fix owned-process lifecycle if needed, and rerun the unchanged scenarios before release. Exploratory captures do not replace the complete suite. |

### Current dependency evidence

All following results are fresh registry lookups, following a retry outside the network sandbox. The initial blocked attempts are retained and are not counted as clean scans.

| Audit | Actual result |
|---|---|
| Root npm, full | Exit 1: **20 affected package entries**: 18 Moderate, 1 High, 1 Critical. Counts include propagation through parent packages, not distinct vulnerabilities. |
| Web npm, full | Exit 1: **8 affected package entries**: 7 Moderate, 1 Critical. |
| Root npm, production-only | Exit 0; zero findings. Root is chiefly tooling, so this is a narrow result. |
| Web npm, production-only | Exit 0; zero findings. This is not a Python/deployment inventory or proof of absence of unknown vulnerabilities. |
| Installed Python environment | Exit 1: `filelock` 4.2.10, 30 advisory records; editable first-party package is a non-PyPI skip. No filelock package appears in the current 32-package closure of declared runtime requirements. |

Installed root paths include ESLint/Jest tooling → `cross-spawn` 7.0.6 and Jest's jsdom environment → `ws` 8.22.1. Current advisories supersede the November record of only three remaining tooling findings. The Critical [cross-spawn batch-file advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) and its [follow-up bypass advisory](https://github.com/advisories/GHSA-w3gc-668g-rf8f) require Windows execution and relevant untrusted arguments; application reachability has not been demonstrated. The [ws advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) concerns automatic Pong buffering. No command-injection or resource-exhaustion payload was executed during this assessment.

The existing control review should become a traceable [OWASP ASVS 5.0](https://asvs.owasp.org/) and [API object-authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/) acceptance matrix in Phase 7. This assessment is not an ASVS conformance claim. Preserve Origin/CSRF, tenant query filters, active access checks, escaped rendering, request limits, sanitized errors and transactional approval while refactoring.

## 5. AI capability assessment

### What works architecturally

`OpenAIProvider` uses a configured server-side model, structured output parsing, no model tools, explicit timeout, no SDK retries and `store=False`. Disabled/missing configuration returns clear availability states. Provider storage configuration does not promise zero contractual retention.

Retrieval uses ordinary permission-filtered SQL, not model-controlled SQL. It selects a bounded task/project sample with keyword/date heuristics, comments, task activity and project events. The initial task sample is 40, with up to 10 additional deadline tasks where required; project selection starts at eight, and additional metadata may follow retrieved task references. Context and schema bytes have a conservative input budget; conversations use six bounded prior turns, a 50-turn ceiling and a 500-resource scope ceiling. Project metrics cover the full authorized project; workspace metrics cover retrieved tasks and are labeled accordingly.

Read transactions are released before the provider wait. Finalizers reacquire current membership/project access and recheck source scope. Private conversation/proposal ownership, revision checks, request fingerprints, proposal locks, idempotent approval and rollback protect consequential actions. Approved tasks are created through the ordinary task service. Suggested dependencies are saved as advisory description text, not enforced task relationships.

The provider-attempt ledger records metadata/tokens/duration without prompts or answers. This is a useful basis for reliability measurements. It does not establish a distributed currency budget, provider/model choice UI, cost estimation, billing correctness or semantic quality.

### What is missing

- Application-wide context-aware entry points and cohesive handoff between work, evidence and proposals.
- Full-scope operational metrics outside individual project intelligence.
- Retrieval/evaluation coverage for large, multilingual or ambiguous workspaces.
- Evidence support checking beyond valid identifier membership; fabricated interpretations can cite real but irrelevant evidence.
- Owner-visible provider configuration, spend controls and usage policy appropriate to the eventual deployment.
- Real-model evaluation, measured latency/failure distributions and controlled cost experiments. Existing provider and browser tests use mocks; no provider was activated for this audit.

### Opportunities worth evaluating in Phases 5–6

| Capability / value | Data and authorization boundary | Failure behavior | Acceptance and recommendation |
|---|---|---|---|
| Context-aware copilot: ask a useful question without leaving work | Reuse current workspace/project route and creator-private history; server resolves every referenced resource. | Preserve the user's task/route, show unavailable/retry state, never fall back to another scope. | Verify workspace switches/revocation during requests and cite navigable current evidence. **High value; extend existing conversations.** |
| Project attention briefing: understand overdue/unassigned work and meaningful changes | Complete authorized project aggregates plus bounded relevant events/comments; date and coverage explicit. | Always retain deterministic metrics; label unavailable/stale interpretation. Never infer blockers solely from lateness. | Numeric facts equal backend aggregates; each interpretation cites relevant evidence; empty/stale/large projects included. **High value after aggregate work and evaluation.** |
| Better planning review: turn objectives into reviewable work | Existing drafts, eligible project members and explicit approved fields. Dependency relations require a separate domain model if adopted. | Any invalid/revoked/duplicate approval is rejected or returns the original outcome atomically. | No tasks before approval; no duplicate batch on replay; edited drafts respect permissions and dates. **High value; preserve current safety design.** |
| Discussion summary/action items: reduce missed follow-through | User-selected authorized discussions with bounded history and comment evidence. No unrestricted document/URL ingestion. | Explain incomplete coverage; produce drafts rather than committing actions. | Every extracted action links to supporting content; injected instructions cannot grant authority; approval required. **Useful focused extension, following evaluation.** |
| Proactive summaries: surface changes at the right time | Opt-in briefing trigger, authorized current facts and a durable usage/deduplication policy. | Suppress unavailable/no-change content, avoid repeated notifications and paid retry loops. | Verify recipient access at delivery, budget limits and duplicate suppression. **Defer until on-demand briefings prove useful; no scheduler was created.** |

Provider alternatives and current costs belong to Phase 5 discovery. Reuse the existing injectable boundary first. Do not add a provider framework, vector database, autonomous agent loop or paid provider merely to make the architecture appear more sophisticated.

## 6. Baseline verification report

| Check | Scope and actual outcome |
|---|---|
| React components | **113 passed, 7 files**, run earlier today in this same session against the unchanged source with `npm.cmd --prefix web test -- --configLoader runner --maxWorkers=1`. |
| Retained JavaScript | **59 passed, 5 suites**, earlier today against unchanged source; `npm.cmd test`. |
| Focused backend safety | **20 passed**, earlier today: configuration/test-target validation and five selected ingress/header/validation cases. These overlap the full suite and must not be added to it as unique coverage. |
| Frontend production build and TypeScript | Passed earlier today via `npm.cmd --prefix web run build`; upstream Zod annotation warnings remain nonblocking. This is a build, not deployment acceptance. |
| Fresh static/contract checks | Ruff lint/format, root/web ESLint, web Prettier, offline schema export comparison, generated API consistency and `pip check` all exited 0 in Phase 0. |
| Full disposable PostgreSQL | **190 passed, 1 failed, 1 skipped, 238 setup errors**, 430 collected cases; pytest elapsed **984.16 seconds**, wrapper exit 1. Not a passing baseline. |
| PostgreSQL startup error grouping | **223 errors** shared one 60-second `initdb` setup timeout. Session fixture setup failure propagated to downstream cases; this is not 223 independently reproduced application defects. |
| PostgreSQL ORM error grouping | **15 setup errors and 1 failure** report the v11 ORM contract guard after PostgreSQL DDL emission on live metadata. See connection-free reproduction below. |
| Isolated PostgreSQL API diagnostic | `scripts.verify_backend --postgres tests/test_api.py -x -q --tb=short`: **13 passed**; separate newly owned cluster. This diagnoses availability of the path and does not cancel full-suite failures. |
| Small mixed-module diagnostic | Migration 011 idempotence/frozen-v10 case plus API CRUD: **3 passed**, including SQLite/PostgreSQL parameterizations. Full-run startup instability is not established as a deterministic cross-module failure. |
| Connection-free ORM mutation probe | Before PostgreSQL schema emission the v11 checkpoint guard passes. After `Base.metadata.create_all(create_mock_engine('postgresql+psycopg://', ...))`, DDL changes and the guard fails. Zero database connections; no source files changed. |
| Registration outage probe | Owned non-protocol TCP sink: sanitized 503 in **6.22 seconds**. No real PostgreSQL or protected database connection. |
| Exploratory live UI | **64 captures**, all completed, zero document overflow in sampled widths and zero page runtime errors. Registration, workspace/project/task creation and error/disabled states exercised against the temporary fixture. |
| Member navigation probe | Confirmed zero settings links for an ordinary member while direct settings navigation exposes Leave workspace. |
| Standard Chrome acceptance | The full unchanged suite was invoked with an isolated environment and JSON reporter. It produced screenshot artifacts but did not produce a final JSON report or exit normally. The stalled owned run was interrupted. **Inconclusive; no complete-suite pass is claimed.** Separate live UI exploration completed successfully. |
| Dependency audits | Completed; findings and nonzero exits reported above. No package versions/lock entries were changed. |
| Remote repository | Private repository, `main` at the baseline SHA, active Quality checks workflow. Latest committed CI run is [successful](https://github.com/imammalik1234-ops/cykeen-platform/actions/runs/43542563385), from 14 November; it excludes current uncommitted work. Main reports `protected: false`. Ruleset listing returns a plan-related 403; no visibility/plan/protection change attempted. No published release was listed. |

### ORM failure interpretation

The new registration regression creates PostgreSQL schema directly from the global ORM metadata. SQLAlchemy's PostgreSQL DDL handling for cyclic foreign keys changes which constraints are subsequently emitted in SQLite `CREATE TABLE` compilation. The frozen v11 guard then correctly refuses the altered in-memory DDL. The connection-free probe reproduces the change without database state, application requests or editing a frozen contract. Its before digest matches the reviewed v11 digest; the after-DDL diff omits cyclic relationship constraints.

This establishes a test metadata-isolation defect and explains the later contract failures; it does **not** establish that frozen source files were changed or that existing user data is corrupt. Fix the test setup rather than weaken the guard or regenerate historical digests.

### Unverified areas

Firefox/WebKit/bundled Chromium executables are absent locally; installed Chrome was used for exploration. The existing Playwright configuration selects Chrome only. No cross-browser pass, screen-reader acceptance, WCAG conformance, fresh full SQLite pass, new coverage percentage, real-provider quality benchmark, production performance number or Core Web Vitals score is claimed. Build artifacts from the earlier same-session build include an approximately 150kB gzip main JS chunk; this is an asset measurement, not a user-experience performance metric.

The isolated full PostgreSQL run and startup diagnostics used no production/user database. A skipped catalog parameter is not a passed security case. Existing Starlette/httpx deprecation and pytest import-rewrite warnings remain visible. The full SQLite suite was not run in Phase 0; earlier full-suite totals remain historical.

## 7. Prioritized transformation backlog and dependencies

These are recommended future task groups, not implemented Phase 1 requirements. Acceptance criteria below make the recommendations reviewable without expanding the current assignment.

| Group | Phase / priority | Substantial integrated work | Exit criteria / dependencies |
|---|---|---|---|
| G0 | Baseline follow-up; P0 | Targeted tooling advisory remediation; isolate registration-test metadata; stabilize disposable PostgreSQL/browser lifecycle; review the pre-existing change set. | Full database/browser checks have reliable outcomes; frozen contracts and registration behavior preserved; fresh audits triaged with severity-aware gates. Owner approval is required to begin implementation and separately to commit/push. |
| G1 | Phase 1; P1 | PRD covering contributors, project leads and workspace owners; define personal/team work, first/second workspace journeys, retention/account lifecycle, AI value and initial release boundaries. | Each primary journey has persona, scope, success/failure/revocation behavior and measurable acceptance; explicit non-goals. G0 critical defects resolved before advancing into implementation. |
| G2 | Phase 2; P1 | Evolve the shared design system, navigation/workspace menu, operational dashboard hierarchy, phone calendar and shared confirmation/form patterns. | Desktop/tablet/phone routes form one coherent product; keyboard/focus/reflow checks; current task/project permissions still enforced. Depends on G1; preserve existing brand assets pending rights review. |
| G3 | Phase 3; P1 | Integrated account recovery/verification/session management; discoverable workspace creation/join/leave; clear personal/team task scope, consistent editing/filtering and failure recovery. | End-to-end journeys for each role, token replay/expiry/abuse checks, ownership/history preservation and two-session checks. Depends on G1 policy and G2 patterns. Delivery provider activation remains an owner decision. |
| G4 | Phase 4; P1 | Complete project/workspace aggregates, meaningful activity/attention reporting, collaboration freshness and optimistic concurrency. Assess dependency/automation need from actual workflows. | Summaries remain correct beyond 100 tasks; conflict recovery prevents silent overwrite; no stale access disclosure. Depends on G3 domain decisions; structured dependency work only if justified. |
| G5 | Phase 5; P1 | AI evaluation corpus, bounded retrieval/citation checks, usage/budget ownership and provider configuration boundary. Document alternatives/costs without activating services. | Permission, injection, evidence and failure evals pass; semantic-quality protocol and spend limits are agreed before paid experiments. Depends on G4 complete metrics and G1 data policy. |
| G6 | Phase 6; P1/P2 | Context-aware copilot, project attention briefing, improved planning review and selective discussion action items. Defer speculative autonomous/proactive work. | Each feature has the data/auth/failure/acceptance contract in section 5; real-provider evaluations only when approved. Depends on G5; task dependency proposals depend on any approved G4 domain model. |
| G7 | Phase 7; P1 | ASVS/API security review across finished workflows; tenant isolation, token lifecycle, transactions, migrations, coordinated abuse limits and privacy. | Traceable control/evidence matrix, no unresolved critical/high exposed path, approved operational residual risks. Depends on G3–G6; safety regressions run throughout earlier groups too. |
| G8 | Phase 8; P1 | Reproducible PostgreSQL and three-engine browser CI, multi-user/failure/concurrency testing, WCAG 2.2 AA assessment, synthetic capacity profiling and measured web performance. | Actual supported browser/device/tenant-size targets met; thresholds and measured results recorded; failures block release. Depends on G7, with component tests maintained alongside all work. |
| G9 | Phase 9; P1 | Separate environments, reproducible hosting, managed database choice, secrets/TLS, backup/restore, observability, rollback, staging acceptance, legal notices and controlled beta. | Staging journeys and recovery rehearsal pass, owner approves external costs/public deployment/contact, beta feedback resolved and distribution rights confirmed. Depends on G8 and legal/provider decisions. |

```mermaid
flowchart TD
    G0[G0: recover trustworthy baseline] --> G1[G1: Phase 1 scope and policies]
    G1 --> G2[G2: coherent design and navigation]
    G2 --> G3[G3: complete core journeys]
    G3 --> G4[G4: collaboration facts and consistency]
    G4 --> G5[G5: AI foundation and evaluation]
    G5 --> G6[G6: integrated AI experience]
    G6 --> G7[G7: security and integrity acceptance]
    G7 --> G8[G8: quality and measured reliability]
    G8 --> G9[G9: staging, recovery and release]
    G1 -. ownership and retention policy .-> G3
    G4 -. complete permission-filtered facts .-> G6
    Legal[Licence and asset permissions] --> G9
    Owner[Owner approval for costs, provider, publication and real-user contact] --> G9
```

Execute **G0 first**, after review of this assessment, then produce the Phase 1 PRD and acceptance backlog. Do not begin the large frontend transformation while the baseline has unresolved critical defects. This preserves the requested phase order and avoids building more features on an unreliable verification process.

## 8. Phase closure and changed-file inventory

Objectives completed: repository/data/API review; actual UI and journey inspection; security/dependency assessment; registration/connection and frozen-contract investigation; AI architecture/capability review; test/CI/operations gap assessment; prioritized backlog and dependency map.

Application functionality implemented: **none**. No redesign, new library, model/schema migration, authentication change or AI activation was part of Phase 0.

Nonignored repository change from this assignment: **this file, `docs/cykeen-2-phase-0-assessment.md`**, added as repository engineering documentation. Pre-existing modifications/deletions/untracked work are outside this assignment's changes and remain preserved.

Ignored local audit helpers: `evidence/cykeen2-phase0/audit_runner.py`, `serve_audit.py`, `explore_ui.cjs`, `probe_member_navigation.cjs`, `probe_database_timeout.py`, `probe_orm_contract.py`. The same directory contains the baseline/source inventories, preservation/result JSON, PostgreSQL JUnit report, captured audit/static/browser logs, ORM DDL diff and `ui/` screenshots. These are local evidence, not a proposed distribution bundle; do not commit raw logs, fixture state or screenshots automatically.

Final preservation check: **all 292 baseline paths are byte-identical**, including `.env`, the Git index, migrations, frozen snapshots, models and the pre-existing working changes. Owned browser/development processes were stopped and a read-only process inspection confirmed no matching audit helpers remained. `artifact-inventory.json` records the local evidence files; raw evidence stays ignored.

Security implications: discovery did not grant new authority to the application. Real secrets were not printed; existing security controls and frozen files were preserved. The assessment exposes newly published tooling findings and a test metadata-isolation bug that require explicit follow-up. No finding is silently accepted as a release exception.

Remaining work: resolve G0 and the risk register through authorized implementation, then proceed in programme order. Operational, legal, real-provider, cross-browser and accessibility acceptance remain open.

**Stop point: Phase 0 complete; owner review is required before implementation or Phase 1 begins.**
