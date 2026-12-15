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

Implementation, exact verification results, synthetic screenshots, reviewed file inventory, checkpoint/remote hashes and final-head CI evidence will be recorded as milestones complete. All inherited PRD release risks remain open unless explicitly supported by scoped evidence. Stop after Batch 2; no merge into `main`, deployment, Batch 3 or Phase 3.
