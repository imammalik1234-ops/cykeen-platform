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

Implementation, exact verification results, synthetic screenshots, reviewed file inventory, checkpoint/remote hashes and final-head CI evidence will be recorded as milestones complete. All inherited PRD release risks remain open unless explicitly supported by scoped evidence. Stop after Batch 2; no merge into `main`, deployment, Batch 3 or Phase 3.
