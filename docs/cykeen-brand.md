# CYKEEN brand and application redesign

Historical redesign delivery record: **12 November 2026**. Its verification totals and changes inventory refer to that redesign, not the full current source or freshly verified results. Repository-readiness correction reran no application/database tests. Current backend workspace authorization is described in [workspace API](workspace-api.md); approved future project policy is in the [Phase 4A baseline](phase-4a-design-baseline.md).

## Identity

CYKEEN uses primary blue #124BDB, coral #FF4949, navy #102447, soft background #F5F7FA, and white surfaces. Secondary text uses #5C6B80 for readable small labels. Coral is an expressive accent; dark red is used for destructive text. Green remains in the supplied logo direction and semantic completion indicators. The user explicitly selected a green/blue logo with a blue/coral application.

The vector logo is a clean reconstruction of the supplied raster reference, not an original vector export. Its folded green upper C and blue inner C are reusable assets. The small navy-backed icon uses the reference's light inner C. The horizontal wordmark is uppercase CYKEEN in a system sans serif. No external font dependency or image-generation service was used.

## Assets

All assets live in `web/public/brand/`:

- `cykeen-logo-light.svg`: primary horizontal mark for light surfaces.
- `cykeen-logo-dark.svg`: horizontal mark with a white wordmark for dark surfaces.
- `cykeen-symbol.svg`: transparent green/blue symbol.
- `cykeen-icon-light.svg`: white-backed application icon.
- `cykeen-app-icon.svg`: navy-backed icon and SVG favicon.
- `cykeen-app-icon-180.png`: Apple touch icon.
- `cykeen-app-icon-192.png` and `cykeen-app-icon-512.png`: application manifest icons.

PNG sizes were rendered directly from the SVG using installed Chrome. `web/public/site.webmanifest` supplies app name, theme, icon sizes, and standalone display metadata; it does not promise offline support. The `Brand` React component references the horizontal SVG files.

## Screens and design system

Login and registration use one continuous canvas, offset form composition, blue/coral folded ribbons, strong headings, and a compact responsive card. Mobile uses a stacked composition. The app now has a light sidebar, blue active navigation, compact header search, navy/coral focus panels, distinct KPI treatments, updated charts and legends, deadline tiles, and activity markers. Task tables retain dense rows; boards use subtle status column surfaces and priority edges. Editing, confirmation dialogs, comments, badges, inputs, error/empty/loading states, and account menus use the same system.

`src/styles/cykeen.css` defines CYKEEN colour, chart, spacing, radius, shadow, and responsive composition rules. `design-system.css` has updated base tokens; `work.css` retains task layout foundations. Existing finite page/modal/chart motion, focus management, keyboard interactions, and reduced-motion overrides remain. Buttons and inputs retain shared typed components. There are no added packages or changed dependency versions.

## Implementation inventory

- `web/src/components/layout/brand.tsx`, `brand-art.tsx`, `app-shell.tsx`: shared assets, ribbon art, shell branding.
- `web/src/features/auth/login-page.tsx`, `auth-form.tsx`: single-canvas authentication and current product copy.
- `web/src/styles/design-system.css`, `cykeen.css`, `globals.css`: palette, components, composition, responsive styling.
- `web/src/features/tasks/task-meta.ts`: semantic chart colours shared by charts.
- `web/src/components/ui/modal.tsx`, `web/src/lib/config.ts`: visible identity.
- `web/src/lib/api/client.ts`, auth provider and related tests: coordinated `cykeen:session-expired` event rename and messages.
- `web/index.html`, `web/public/`, package and lock metadata: browser/application identity and assets.
- `web/vite.config.ts`, Playwright configuration, OpenAPI generator, `.env.example`: new environment variable names with legacy fallback support.
- `web/scripts/e2e_backend.py`, `web/tests/e2e/`: disposable fixture identity, title/logo checks, additional authentication and navigation screenshots.
- `backend/main.py`, `backend/__init__.py`: API title/description and package description only; routes and security behavior are unchanged.
- Root/web README and historical report notices: current identity and documentation links.

## Verification

- Strict TypeScript, ESLint, formatting, OpenAPI contract drift check, backend Ruff, and production build passed.
- Frontend: 30 tests passed across 3 files.
- Real Chrome integration: 4 workflows passed in the final 54.3-second run using real FastAPI authentication and disposable SQLite storage on isolated ports 18000/5174.
- Backend: 113 tests passed; 4 PostgreSQL tests skipped because this run deliberately used isolated SQLite. One existing Starlette/httpx deprecation warning remains.
- Original JavaScript suite: 58 tests passed across 4 suites.
- Build includes existing upstream Zod annotation warnings; no added dependency caused them.

Browser flows cover login/registration/session restoration/logout, CSRF and origin rejection, original Task Studio compatibility, real task CRUD, assignment, status, search/filters, comments as plain text, activity, outsider authorization denial, focus restoration, and reduced motion. Screenshots cover authentication, populated/empty dashboards, task lists, boards, desktop/mobile task dialogs, and mobile navigation. Desktop authentication/header and narrow-screen ribbon overlap found during screenshot review was corrected.

Screenshots are generated under ignored `web/test-results/`. The auth scenario captures login at 1440/768/375/320 and registration at 1440/375; work flows exercise board widths 1440/1024/768/375. This verification does not claim physical-device testing, other browsers, production PostgreSQL, live deployment, or a full WCAG audit.

## Retained names and boundaries

Cyrava remains in historical delivery reports (`cyrava-foundation.md`, `cyrava-redesign.md`) and compatibility `CYRAVA_*` aliases. Apexium also remains in learning exercises, fixture labels, exact migration compatibility identities, the existing cookie name and local database/role identifiers; those are not current product branding. Historical report content and filenames remain accurate records and link to this report. Existing ignored screenshots/build artifacts may contain old branding until regenerated.

The local PostgreSQL database and role keep their existing `apexium` identifiers so current development commands and data remain usable. The `apexium_session` cookie also remains stable so active sessions continue to work. Version 3 narrowly transforms exact known legacy demo account/key pairs into CYKEEN identities while preserving user IDs, sessions and task history. New disposable browser accounts use `cykeen.example.test`.

Current source now includes migrations through 009, project/task APIs, explicit ownership and permanent task/history retention, with the React project workflow integrated in [Phase 4E](phase-4e-frontend.md). The earlier visual acceptance in this report is historical. The normal legacy database was not accessed or migrated; its migration decisions still require review.

Brand asset ownership and redistribution rights for the supplied reference remain unverified. Third-party copied-source provenance/notices and repository LICENSE/NOTICE decisions remain unresolved. Assets are retained pending manual review, not silently removed. CI hardening and dependency supply-chain improvements are outside this correction.
