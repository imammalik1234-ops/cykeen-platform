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
| Desktop overview and expanded sidebar | [Overview](../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-desktop.png), [sidebar](../evidence/cykeen2-phase2-batch2/responsive-milestone/sidebar-expanded.png) |
| Project context | [Desktop](../evidence/cykeen2-phase2-batch2/responsive-milestone/project-navigation.png), [375px sections](../evidence/cykeen2-phase2-batch2/responsive-milestone/project-mobile-375.png) |
| Workspace operations and account | [Workspace menu](../evidence/cykeen2-phase2-batch2/responsive-milestone/workspace-switcher.png), [account menu](../evidence/cykeen2-phase2-batch2/responsive-milestone/account-menu.png) |
| Dedicated Intelligence | [Desktop](../evidence/cykeen2-phase2-batch2/responsive-milestone/intelligence-desktop.png), [320px](../evidence/cykeen2-phase2-batch2/responsive-milestone/intelligence-320.png) |
| Tablet / small desktop | [768px](../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-768.png), [1024px](../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-1024.png) |
| Mobile navigation | [Open](../evidence/cykeen2-phase2-batch2/responsive-milestone/mobile-navigation-open.png), [closed](../evidence/cykeen2-phase2-batch2/responsive-milestone/mobile-navigation-closed.png) |
| Narrow application pages | [320px Overview](../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-320.png), [375px Overview](../evidence/cykeen2-phase2-batch2/responsive-milestone/overview-375.png), [320px Tasks](../evidence/cykeen2-phase2-batch2/responsive-milestone/tasks-320.png), [375px Tasks](../evidence/cykeen2-phase2-batch2/responsive-milestone/tasks-375.png) |

Reviewed the overview, desktop/mobile project context, narrow Intelligence, tablet and open drawer captures. Historical [1440px shell](../evidence/cykeen2-phase0/ui/overview-empty-1440.png) and [375px shell](../evidence/cykeen2-phase0/ui/overview-empty-375.png) provide a before comparison; their empty data and earlier foundation colors differ, so compare navigation/header structure rather than metrics or exact content. No compact sidebar was implemented.

This is bounded Chrome/keyboard engineering evidence, not a WCAG certification. Screen-reader, zoom/text-spacing, physical-device and other-browser acceptance remain open. Existing page-specific small typography, dashboard promotional content, native workspace confirmations and the long mobile month calendar remain later page/journey work. No claim of their redesign or release acceptance is made.

Responsive milestone regression checks: complete React suite **129 passed across ten files**, zero failed/skipped (66.79s recorder); TypeScript/production build **passed** (30.56s), with the development showcase excluded from **30 production assets**; complete web ESLint **passed**, no warnings (15.75s). Existing component/feature assertions remain enabled. No timeout or retry policy was raised.

Implementation, exact verification results, synthetic screenshots, reviewed file inventory, checkpoint/remote hashes and final-head CI evidence will be recorded as milestones complete. All inherited PRD release risks remain open unless explicitly supported by scoped evidence. Stop after Batch 2; no merge into `main`, deployment, Batch 3 or Phase 3.
