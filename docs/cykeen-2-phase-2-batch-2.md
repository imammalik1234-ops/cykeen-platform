# CYKEEN 2.0 — Phase 2 Batch 2

## Initial repository state

Recorded 15 December 2026. Started on `design/phase-2-batch-1`, with a clean index and working tree at approved checkpoint `0373f5bb6fd524aca1009c342520f42521cea333`. Fetched origin without changing source. Local and remote Batch 1 heads match; local/remote `main` remain `7613048a96af271837f5fe1959073b88cf0183be`. Origin is `https://github.com/imammalik1234-ops/cykeen-platform.git`.

The baseline's [CI run 49369201679](https://github.com/imammalik1234-ops/cykeen-platform/actions/runs/49369201679) has successful `checks`, `web` and `acceptance` jobs. Created `design/phase-2-batch-2` directly from that checkpoint. There is no uncommitted owner work to incorporate. An ignored SHA-256 inventory records initial tracked files and `.env` without copying secrets into reports.

## Scope and design decisions

Follow the approved [PRD](cykeen-2-prd-v1.md), [design system](cykeen-2-design-system.md), owner-closed [Batch 1](cykeen-2-phase-2-batch-1.md), [Phase 0 journey findings](cykeen-2-phase-0-assessment.md#3-product-journeys-and-visual-assessment) and [Phase 0.5 risks](cykeen-2-phase-0.5-stabilization-report.md#11-remaining-risks-and-limitations). Batch 2 owns shell composition, navigation, workspace discovery, project context and responsive interactions. It does not authorize domain expansion or a public release.

Use a persistent desktop sidebar and a Radix modal drawer below 1024px. Retain the existing SVG brand and all Batch 1 shared controls/tokens. Consolidate shell CSS ownership instead of layering another set of legacy overrides. A compact desktop sidebar is optional and is omitted: a readable fixed-width navigation fits the supported desktop widths without adding another interaction mode.

## Navigation reconciliation

| PRD destination | Existing destination and Batch 2 treatment |
| --- | --- |
| Overview | `/`, retain existing dashboard |
| My Work | Deferred; `/tasks` remains the all-assignee **Tasks** view |
| Inbox | `/notifications`, existing notification centre |
| Calendar | `/calendar`, existing calendar |
| Projects | `/projects` and nested project detail |
| Team | Deferred; existing permission-filtered membership actions remain in workspace settings |
| Reports | Deferred; no report route or placeholder |
| Intelligence | `/ai`, dedicated section with accurate header context |
| Settings | `/settings/workspace`, existing role-aware administration and self-service membership actions |

Board remains an existing task view at `/board`. No unsupported destination, global copilot or future project section is added. Workspace creation and invitation acceptance reuse existing services. Ordinary members can discover settings and leave actions; administrative controls retain their existing policy checks.

## Verification, checkpoints and final state

Desktop shell milestone: extracted one navigation definition and sidebar composition; replaced superseded shell rules in both legacy stylesheets with `shell.css`. Navy navigation uses the approved SVG dark-surface variant, 44px links, readable secondary text, and a blue selected state with a shape indicator and `aria-current`. Removed decorative promotional panels, legacy links, redundant profile/footer content and the account menu's ambiguous platform-role label. The authenticated email and sign-out/error/retry behavior remain. Workspace settings are discoverable to members because the existing page already enforces administrative versus self-service controls. Nested projects remain selected. Intelligence and workspace-settings direct routes now have accurate context. The three existing browser locators for the intentionally renamed Tasks link were updated; scenario assertions are unchanged.

Targeted navigation tests: **5 passed**, no skips/failures (8.18s recorder). These cover both known header defects, Inbox, project/history navigation, honest task labeling, member settings discovery and retained sign out.

Desktop Chrome milestone: **1 passed**, no retries/skips (41.5s Playwright), with actual overview/sidebar/Intelligence/account-menu captures preserved under ignored `evidence/cykeen2-phase2-batch2/desktop-milestone/`. Reviewed the overview capture. Targeted ESLint/Prettier and TypeScript passed. TypeScript initially caught two unsupported `exact` options in the new Testing Library tests; removed those options (string names are exact by default), preserving assertions. No implementation error was suppressed.

The desktop checkpoint is `2a9595d0bbe78983970625324fca853dd1ba2928`; pushed to `origin/design/phase-2-batch-2`, with matching local and remote SHA verified immediately afterward.

Workspace/project milestone: the header retains a native, labelled workspace selector and adds a shared Radix actions menu for creation, invitation acceptance and existing settings. Extracted the existing first-workspace form for reuse in the additional-workspace dialog; API calls, refresh/selection order, input limits and failure recovery are preserved. Settings links expose self-service actions to members; invitations, role changes and owner-only operations remain guarded by the existing page/server policies. Account role does not grant workspace authority.

Project sections now use ordinary URL links, retaining existing `?tab=` values, direct navigation and back/forward behavior. A single permission-aware section definition drives navigation and contextual breadcrumbs. Unsupported/unauthorized section parameters fall back to Overview, as before. Project names come from the existing tenant-scoped detail cache; errors conceal stale names. Workspace switching from a project navigates to the new workspace's project list, existing provider cancellation/removal clears the previous tenant cache, and the shell's content/notification boundary resets on workspace identity.

Relevant React verification: **32 passed**, three files, zero failed/skipped (28.27s recorder), including all existing project regressions and eight shell/workspace cases. New cases verify creation failure/retry, actual provider selection/persistence/cache removal, member versus owner actions and unauthorized-section fallback. Existing project test locators now target section links with their visible names; permission-negative assertions are retained against the new link role.

Context Chrome verification: **2 passed**, zero retries/skips (38.0s Playwright; 39.87s recorder), including additional-workspace creation through visible UI, project section/history navigation, clearing project context on switching, and invitation-route discovery. Preserved actual captures in ignored `evidence/cykeen2-phase2-batch2/context-milestone/`; reviewed project navigation. Targeted lint/format and type checks pass. An earlier run overlapped the project helper export move and reached the route error boundary in its second case; the unchanged scenarios passed after source edits stopped. A Fast Refresh export warning was resolved by separating the section helper from the component, without disabling lint.

The context checkpoint is `1efac1e79cdcf1a3066e41b58085d59839eef1c7`; pushed with matching local and remote SHA verified.

## Responsive and accessibility decisions

At 1024px and above, keep the readable 240px sidebar. Below 1024px, use the existing Radix Dialog primitive in a separate `MobileNavigation` component. Its lifecycle follows the React Router location key, so route changes and back/forward cannot retain or resurrect an open drawer. Crossing into desktop closes it. Escape, close control and backdrop dismissal retain focus return; resizing returns focus to main content when the trigger becomes hidden. Radix owns focus trapping and background isolation. Overlay/dialog layering uses the established semantic z-index values.

Below 768px the header deliberately uses two rows: workspace selection/actions above, contextual location and account/notifications below. Desktop/tablet retain inline task search; phones use the existing Tasks destination and its search controls. Workspace and project names truncate within constrained boundaries; the full values remain in the selector/title. Existing dense project section links scroll inside their navigation region, including keyboard focus scrolling, rather than extending document width. The shell uses Batch 1 spacing, 44px controls, focus indicators, motion durations and reduced-motion override. Browser titles now identify the current section and workspace, including project context without retaining failed query data.

The shared Modal accepts an optional explicit return-focus ref, used by the workspace dialog to return to its actions trigger after its originating menu item has unmounted. All previous callers retain the original fallback behavior.

Targeted responsive Chrome result: **8 passed**, no failures/skips/retries (89.30s recorder). The five viewport cases each navigate Overview, Tasks, Calendar, Intelligence, Projects and workspace settings, check document overflow and measure every visible header button/selector at least 44px in both dimensions. The member case verifies actual self-service visibility and absent admin controls, workspace-dialog focus return, repeated Tab/Shift+Tab containment, background `aria-hidden`, overlay hit testing, attempted background-focus interception, Escape/close/backdrop dismissal, route/history dismissal without reopening, desktop-resize cleanup and reduced-motion styles. Project navigation separately proves keyboard focus scrolls the section region at 375px while document width stays bounded.

### Synthetic visual evidence

The actual application captures below are ignored local review artifacts, regenerated by `web/tests/e2e/app-shell.spec.ts` and included under `web/test-results/` in the existing CI acceptance artifact. They are not the isolated Batch 1 showcase. All users/workspaces/projects are disposable fixtures; no protected database or real provider is used.

| Review | Local capture |
| --- | --- |
| Desktop overview and expanded sidebar | Populated admin overview (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-populated-desktop.png`), member empty overview (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-desktop.png`), sidebar (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/sidebar-expanded.png`) |
| Project context | Desktop (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/project-navigation.png`), 375px sections (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/project-mobile-375.png`) |
| Workspace operations and account | Workspace menu (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/workspace-switcher.png`), account menu (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/account-menu.png`) |
| Dedicated Intelligence | Desktop (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/intelligence-desktop.png`), 320px (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/intelligence-320.png`) |
| Tablet / small desktop | 768px (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-768.png`), 1024px (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-1024.png`) |
| Mobile navigation | Open (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/mobile-navigation-open.png`), closed (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/mobile-navigation-closed.png`) |
| Narrow application pages | 320px Overview (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-320.png`), 375px Overview (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-375.png`), 320px Tasks (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/tasks-320.png`), 375px Tasks (local-only evidence: `../evidence/cykeen2-phase2-batch2/responsive-milestone/tasks-375.png`) |

Reviewed the overview, desktop/mobile project context, narrow Intelligence, tablet and open drawer captures. Historical 1440px shell (local-only evidence: `../evidence/cykeen2-phase0/ui/overview-empty-1440.png`) and 375px shell (local-only evidence: `../evidence/cykeen2-phase0/ui/overview-empty-375.png`) provide a before comparison; their empty data and earlier foundation colors differ, so compare navigation/header structure rather than metrics or exact content. No compact sidebar was implemented.

This is bounded Chrome/keyboard engineering evidence, not a WCAG certification. Screen-reader, zoom/text-spacing, physical-device and other-browser acceptance remain open. Existing page-specific small typography, dashboard promotional content, native workspace confirmations and the long mobile month calendar remain later page/journey work. No claim of their redesign or release acceptance is made.

Responsive milestone regression checks: complete React suite **129 passed across ten files**, zero failed/skipped (66.79s recorder); TypeScript/production build **passed** (30.56s), with the development showcase excluded from **30 production assets**; complete web ESLint **passed**, no warnings (15.75s). Existing component/feature assertions remain enabled. No timeout or retry policy was raised.

## Changed-file inventory

**28 frontend/test-harness/documentation files relative to the approved Batch 1 baseline: 15 existing files and 13 additions.**

| Prefix | Files |
| --- | --- |
| `docs/` | `cykeen-2-phase-2-batch-2.md` |
| `web/src/components/layout/` | `account-menu.tsx`, `app-shell.tsx`, `app-shell.test.tsx`, `navigation.ts`, `sidebar.tsx`, `location-context.tsx`, `workspace-switcher.tsx`, `workspace-navigation.test.tsx`, `mobile-navigation.tsx` |
| `web/src/components/ui/` | `modal.tsx` optional focus-return contract |
| `web/src/features/workspaces/` | `workspace-onboarding.tsx`, `create-workspace-form.tsx` |
| `web/src/features/projects/` | `project-detail-page.tsx`, `project-navigation.tsx`, `project-sections.ts`, `projects.test.tsx` |
| `web/src/styles/` | `shell.css`, `tokens.css`, `globals.css`, `design-system.css`, `cykeen.css`, `projects.css` |
| `web/tests/e2e/` | `app-shell.spec.ts`, `projects.spec.ts`, `work.spec.ts`, `workspace-security.spec.ts` |
| `web/scripts/` | `e2e_backend.py` independent synthetic shell accounts |

Backend, database models/migrations, authentication/authorization policies, generated contracts, lockfiles, dependencies, SVG assets and CI workflow are unchanged. Existing CI gates automatically include the new shell cases through the complete application suite. The design showcase and its strict eight-case gate remain intact.

The preservation audit checked **311 initial paths: 296 remain byte-identical**, and 15 changed existing paths match the inventory above. `.env`, all backend/frozen contracts and both Node lockfiles are unchanged. No unexpected modification was found. The 13 additions contain frontend code, regression tests and this report; raw evidence is ignored.

## Recovery checkpoints

| Milestone | Commit | Remote backup |
| --- | --- | --- |
| Shell architecture and desktop navigation | `2a9595d0bbe78983970625324fca853dd1ba2928` | Pushed; local/remote SHA matched |
| Workspace/project context | `1efac1e79cdcf1a3066e41b58085d59839eef1c7` | Pushed; local/remote SHA matched |
| Responsive shell and accessibility | `af244d1e8968a98f0b331657fcf8016bb3af8c73` | Pushed; local/remote SHA matched |
| Browser locator correction and initial verification report | `e56d96914a40f8e4fbf896a44b04f0341c472b71` | Pushed; local/remote SHA matched; CI identified fixture budget contention |
| Independent browser fixture accounts and closure evidence | `f674245d10ca6c022db80f22d92c7ff1f40db332` | Pushed; local/remote SHA matched; final CI acceptance pending at shutdown |

## Final verification and closure gate

Complete local application Chrome ran all **22 cases**: **21 passed, one failed, zero skipped/flaky or suite errors** (305.86s recorder). The failing existing project scenario used an unscoped Tasks link locator after section buttons became links; it matched both main navigation and project navigation. Scoped all four project-section locators to the named Project sections region, retaining every task-move, history, archive, permission and overflow assertion. The focused correction result and complete final-head CI acceptance are recorded below/in the handoff. No application behavior was changed to satisfy this locator failure.

Actual rendered shell measurements: inactive navigation **11.11:1**, selected navigation **5.17:1**, workspace selector **17.07:1**. Keyboard focus is an opaque white **3px** outline with **3px** offset against navy; state selection includes text, a shape marker and `aria-current`. The final browser JSON attachment retains the raw color/focus measurements. These three shell text pairs supplement, rather than replace, the Batch 1 design-system measurements.

The first [closure-checkpoint CI run](https://github.com/imammalik1234-ops/cykeen-platform/actions/runs/49433639644) passed `web` and `checks`, including 129 React cases, 339 backend cases / 92 scoped skips and 59 legacy JavaScript cases. Complete PostgreSQL also passed **430 / one justified SQLite-catalog skip** in 184.80s. Chrome ran all 22 with **18 passed / four failed**; the design step correctly did not run after that failure. Its retained snapshots show “Workspaces could not be loaded — API request limit reached,” rather than a slow successful overview. All four traces confirm `GET /api/workspaces` returned 429. The faster Linux worker exhausted the shared admin user's unchanged **300-request rolling-minute budget** during the new viewport matrix, affecting subsequent original scenarios.

The disposable browser fixture now creates a distinct ordinary-member account for each of the eight new shell scenarios, retaining the synthetic demo workspace and the original admin/member/outsider fixtures. Each scenario has its own real per-user budget and existing resource visibility. New members see their permitted empty overview; the populated admin capture comes from the retained original work scenario. This fixes cross-scenario admission contention without increasing or resetting rate limits, introducing delays, changing production configuration, altering authentication, or weakening any assertion. Existing rate-budget security regressions remain in the complete backend gate. The complete local and final-head CI acceptance results after this correction are recorded in the handoff.

After fixture isolation, the complete local application Chrome suite passed **all 22 together**, zero failed/skipped/flaky or suite errors (292.50s recorder). Refreshed the 18 shell captures with the final fixture accounts. Existing read-budget and user-scoped mutation-budget regressions passed **all four parameterized cases** (14.36s pytest; 29.60s recorder), retaining the existing upstream Starlette warning. The changed browser file passes ESLint/Prettier; the fixture script passes Ruff lint/format. Application code is unchanged by this correction. Cleanup again confirmed zero listeners on owned browser ports.

All inherited [PRD risks and release gates](cykeen-2-prd-v1.md#inherited-risks-and-release-gates) remain in force. This batch improves workspace discovery, truthful task labels, header context and shell reflow; it does not close the complete personal-work, account lifecycle, concurrency, aggregate/reporting, dependency/Python reproducibility, capacity, real-provider quality/cost, asset/legal, repository protection, staging/HTTPS, backup/restore, observability or broader accessibility gates. No public-release readiness is implied.

| Final local check | Exact result |
| --- | --- |
| Complete React unit/integration | **129 passed**, ten files, zero failures/skips; 66.79s recorder |
| Complete application Chrome after fixture isolation | **22 passed**, zero failures/skips/flaky/errors; 292.50s |
| Corrected project scenario and final shell measurements | **2 passed**, zero failures/skips/flaky/errors; 45.77s; no product-code change after the full run |
| Design-system Chrome | **8 passed**, zero failures/skips/flaky/errors; 24.79s |
| Existing rate-budget security regressions | **4 passed**, zero failures/skips; 14.36s pytest / 29.60s recorder |
| TypeScript and production build | **Passed**, 30.56s; showcase excluded from 30 production assets |
| Complete web ESLint | **Passed**, zero warnings, 15.75s; final changed browser files checked again |
| Complete web Prettier | **Passed**, 8.70s; final changed browser files explicitly rechecked |
| Generated API contract | **Passed**, 11.38s; no contract change |
| Preservation / cleanup | 296 initial paths byte-identical, 15 reviewed modifications, no unexpected change; zero listeners on owned ports 18000/5174/5175/5176 |

Counts overlap and are not additive. Local browser suites use one worker and zero retries. The earlier locator collision was corrected by selecting the intended navigation region; CI-only quota contention was corrected through distinct fixture identities. No assertions, behavior, timeout or retry policy was weakened. All 22 now pass together locally; the complete final-head CI suite must independently pass all 22 together as well.

### Final repository and CI handoff

Final branch: `design/phase-2-batch-2`. `main` remains `7613048a96af271837f5fe1959073b88cf0183be`. The report's final commit SHA, matching remote SHA, clean working-tree status, actual final-head CI run/jobs, backend/browser counts and artifact link are recorded in the ignored local verified handoff (local-only evidence: `../evidence/cykeen2-phase2-batch2/handoff.json`), written after the checkpoint exists. Remote reviewers can inspect the [branch CI runs](https://github.com/imammalik1234-ops/cykeen-platform/actions?query=branch%3Adesign%2Fphase-2-batch-2); the final response supplies the exact run link.

The unchanged three-job workflow retains complete owned PostgreSQL acceptance and strict skip validation, SQLite/backend coverage, legacy JavaScript tests, clean installs/audits, all web checks, complete application Chrome and all eight design cases. Earlier superseded runs may be cancelled by the existing branch concurrency policy; they are not substituted for final-head success. The final handoff must confirm `checks`, `web` and `acceptance` all succeed on the exact backed-up commit before closure is recommended. CI regenerates screenshots and retains the acceptance artifact for seven days; ignored local screenshots/logs remain available after artifact expiry.

**Recommend Batch 2 for owner closure once that final-head gate is satisfied.** No other Batch 2 implementation blocker remains from the scoped checks. Preserve the release risks above. Stop here: no merge into `main`, public deployment, Batch 3 or Phase 3.

## Owner-requested shutdown recovery checkpoint

Development stopped on 15 December 2026 at the owner's request. Inspection at **01:20:59 UTC** found branch `design/phase-2-batch-2` clean at source checkpoint **`f674245d10ca6c022db80f22d92c7ff1f40db332`**, already pushed with matching remote SHA. No uncommitted application work remained. This documentation-only checkpoint records the stop; its exact commit is available through the branch head, Git history and final backup confirmation. No credentials, environment files or temporary evidence are included.

**Completed:** responsive application shell, workspace actions, permission-aware project navigation, accessible mobile drawer, synthetic browser fixture isolation and the regression coverage described above. Local verification passed: **129 React tests, 22 application Chrome cases, eight design Chrome cases and four rate-budget security cases**, plus type checking, production build, lint, formatting and API-contract checks. The changed-file inventory above covers all 28 batch files; this shutdown checkpoint changes only this report.

**Verification still open:** [source-checkpoint CI run 49436224196](https://github.com/imammalik1234-ops/cykeen-platform/actions/runs/49436224196) had successful `web` and `checks` jobs at inspection. The `acceptance` job had passed the complete isolated PostgreSQL suite and strict skip gate, and was running the complete Chrome suite; its browser/design gates and artifact were not yet verified. The successful `checks` job recorded **339 backend tests passed / 92 existing scoped skips**, and **59 legacy JavaScript tests**. Do not interpret the pending acceptance result as success or closure. Pushing this documentation checkpoint starts another normal CI run and may cancel the earlier run under the existing concurrency policy; no CI gate is bypassed.

**Exact continuation point:** inspect the working tree and branch, fetch without altering local work, and verify the published `design/phase-2-batch-2` shutdown checkpoint before proceeding. Inspect all three CI jobs (`web`, `checks`, `acceptance`) for that exact final branch-head SHA, including the complete PostgreSQL result, strict skip validation, all 22 application Chrome cases, all eight design cases and retained diagnostics. Record the final results and artifact link; investigate actual failures if present. Do not cherry-pick or repeat the five completed implementation checkpoints. No further Batch 2 feature work is planned. Owner review and a verified final-head CI gate remain necessary before recommending closure; all inherited release risks remain open.

`main` remains at `7613048a96af271837f5fe1959073b88cf0183be`. No merge, deployment or subsequent batch is authorized by this shutdown request. Local screenshots, logs and the machine-readable handoff remain under ignored `evidence/cykeen2-phase2-batch2/`; they are not part of the GitHub backup. The implementation, tests and this recovery report are tracked in the development branch.
