# Initial foundation delivery report

> Historical record; use [current documentation](../README.md) for CYKEEN setup and status. Commands and counts below belong to that milestone.

Historical delivery record. Current product identity: [CYKEEN](../cykeen-brand.md).
This is the historical Phase 0/1 record. See [the current CYKEEN redesign report](../cykeen-brand.md)
and [web/README.md](../../web/README.md) for the expanded React task experience and current commands.

Verified on 12 November 2026 (Asia/Singapore).

## Outcome

Added an independent React 19 frontend in `web/`: login, registration, real
cookie-session restoration, CSRF-protected logout, protected routes, loading/error
states, responsive sidebar/header/account menu, and a clearly labelled dashboard
placeholder. Routes load separate page bundles. No workspace or project features
were implemented.

Tailwind 4 uses its Vite plugin. Source-owned Button/Input components, Radix Slot
and DropdownMenu, CSS variables, `cn`, aliases, and `components.json` provide the
shadcn/ui foundation. There is no shadcn runtime version: components live in source.

## Existing application changes

Modified existing files:

- `.gitignore`: ignore web builds/local configuration; preserve the example file.
- `README.md`: link to the new frontend guide.
- `.github/workflows/quality.yml`: add an independent web verification job.

No backend, database model, migration, legacy frontend, root dependency manifest,
root lockfile, or existing test configuration was edited. Existing application
records were not used for tests. No commits, pushes, deployment, or branch changes
were performed. The repository still has no commits, so Git shows source files as
untracked rather than providing a normal tracked-file diff.

## Exact new files

- `docs/cyrava-foundation.md` (this report)
- `web/.env.example`
- `web/.prettierignore`
- `web/.prettierrc.json`
- `web/README.md`
- `web/components.json`
- `web/eslint.config.js`
- `web/index.html`
- `web/package-lock.json`
- `web/package.json`
- `web/playwright.config.ts`
- `web/scripts/e2e_backend.py`
- `web/scripts/generate-api.mjs`
- `web/src/app/providers/app-providers.tsx`
- `web/src/app/router/app-router.tsx`
- `web/src/app/router/routes.tsx`
- `web/src/components/layout/app-shell.tsx`
- `web/src/components/layout/brand.tsx`
- `web/src/components/layout/loading-screen.tsx`
- `web/src/components/ui/button.tsx`
- `web/src/components/ui/input.tsx`
- `web/src/features/auth/auth-context.ts`
- `web/src/features/auth/auth-provider.tsx`
- `web/src/features/auth/auth.test.tsx`
- `web/src/features/auth/login-page.tsx`
- `web/src/features/auth/protected-route.tsx`
- `web/src/features/dashboard/dashboard-page.tsx`
- `web/src/lib/api/client.test.ts`
- `web/src/lib/api/client.ts`
- `web/src/lib/config.ts`
- `web/src/lib/utils.ts`
- `web/src/main.tsx`
- `web/src/styles/globals.css`
- `web/src/test/setup.ts`
- `web/src/types/api.generated.ts`
- `web/tests/e2e/auth.spec.ts`
- `web/tsconfig.json`
- `web/vite.config.ts`
- `web/vitest.config.ts`


Generated local output: `web/node_modules`, `web/dist`, and `web/test-results`
(including four browser screenshots). These are ignored, not source files.

## Architecture

- `src/app/providers`: TanStack Query and authentication lifecycle.
- `src/app/router`: public/protected routes and route-based code splitting.
- `src/features/auth`: validation, session state, login/registration/logout.
- `src/features/dashboard`: overview without fabricated task metrics.
- `src/components/layout`: brand, loading, responsive shell, account menu.
- `src/components/ui`: reusable source-owned components.
- `src/lib/api`: typed cookie/CSRF transport and safe API errors.
- `src/types/api.generated.ts`: actual FastAPI OpenAPI contract.
- `src/styles`: Tailwind theme and responsive styling.
- `scripts` and `tests/e2e`: type generation and isolated browser verification.

The development proxy rejects unexpected/missing mutation Origins and cross-site
Fetch Metadata before translating only the trusted Vite Origin to the backend's
configured Origin. It binds loopback on port 5173. Backend Origin/CSRF/cookie rules
remain unchanged; the old app continues at port 8000. Production requires a
same-origin HTTPS gateway; development Origin translation is not production policy.

## Dependencies

All direct dependencies are pinned. `web/package-lock.json` retains the complete
transitive graph. Python and root JavaScript dependency management remain separate.
Node requirement: `^22.22.2 || ^24.15.0 || >=26.0.0`.

| Dependency | Version | Scope |
| --- | --- | --- |
| `@hookform/resolvers` | `7.0.5` | Runtime |
| `@tanstack/react-query` | `5.107.1` | Runtime |
| `class-variance-authority` | `0.7.1` | Runtime |
| `clsx` | `2.1.1` | Runtime |
| `lucide-react` | `1.72.0` | Runtime |
| `radix-ui` | `1.8.1` | Runtime |
| `react` | `19.3.1` | Runtime |
| `react-dom` | `19.3.1` | Runtime |
| `react-hook-form` | `7.92.0` | Runtime |
| `react-router-dom` | `7.18.5` | Runtime |
| `tailwind-merge` | `3.7.0` | Runtime |
| `zod` | `4.6.7` | Runtime |
| `@eslint/js` | `10.0.1` | Development |
| `@playwright/test` | `1.65.0` | Development |
| `@tailwindcss/vite` | `4.3.5` | Development |
| `@testing-library/jest-dom` | `7.0.1` | Development |
| `@testing-library/react` | `16.3.3` | Development |
| `@testing-library/user-event` | `14.6.9` | Development |
| `@types/node` | `26.6.6` | Development |
| `@types/react` | `19.3.0` | Development |
| `@types/react-dom` | `19.3.0` | Development |
| `@vitejs/plugin-react` | `5.2.0` | Development |
| `eslint` | `10.14.0` | Development |
| `eslint-plugin-react-hooks` | `7.1.1` | Development |
| `eslint-plugin-react-refresh` | `0.5.7` | Development |
| `jsdom` | `31.0.0` | Development |
| `openapi-typescript` | `7.13.0` | Development |
| `prettier` | `3.10.0` | Development |
| `tailwindcss` | `4.3.5` | Development |
| `typescript` | `5.9.3` | Development |
| `typescript-eslint` | `8.72.2` | Development |
| `vite` | `7.3.8` | Development |
| `vitest` | `4.1.12` | Development |


## Start commands

At the repository root, with the existing PostgreSQL environment available:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload --no-proxy-headers --http h11 --limit-concurrency 64 --timeout-keep-alive 5
```

In another terminal:

```powershell
cd web
npm.cmd ci
npm.cmd run dev
```

Open `http://127.0.0.1:5173`; the old frontend remains at
`http://127.0.0.1:8000`. See [web/README.md](../../web/README.md) for database startup,
configuration overrides, type generation, and production gateway requirements.

## Actual verification

| Verification | Command | Result |
| --- | --- | --- |
| New frontend tests | `cd web; npm.cmd test -- --reporter=dot` | 20 passed, 0 failed/skipped; 2 files |
| Browser integration | `cd web; npm.cmd run test:e2e` | 1 scenario passed; real Chrome/Vite/FastAPI, disposable SQLite |
| TypeScript | `cd web; npm.cmd run typecheck` | Passed strict checks |
| Production build | `cd web; npm.cmd run build` | Passed; output in `web/dist` |
| Web lint | `cd web; npm.cmd run lint` | Passed without warnings |
| Web formatting | `cd web; npm.cmd run format:check` | Passed |
| Type generation | `cd web; npm.cmd run api:generate` | Generated actual FastAPI contract |
| Contract drift | `cd web; npm.cmd run api:check` | Passed |
| Existing Jest | `.\node_modules\.bin\jest.cmd --runInBand --no-cache --coverage=false` | 58 passed; 4 suites |
| Existing Python | Exact isolated wrapper below | 113 passed, 4 PostgreSQL tests skipped; 1 warning |
| Root Ruff | `.\.venv\Scripts\python.exe -B -m ruff check . --no-cache` | Passed |
| Harness formatting | `.\.venv\Scripts\python.exe -B -m ruff format --check web/scripts/e2e_backend.py` | Passed |
| Existing ESLint | `.\node_modules\.bin\eslint.cmd frontend exercises tests/js tests/browser playwright.config.cjs` | Passed |
| Runtime audit | `cd web; npm.cmd audit --omit=dev` | 0 vulnerabilities reported |
| Full audit | `cd web; npm.cmd audit --json` | 10 moderate development-tool findings through minimatch |

The Python suite was invoked with PostgreSQL-test variables removed, ensuring its
storage fixtures used new temporary SQLite files:

```powershell
@'
import os, pytest
os.environ.pop('TEST_DATABASE_URL', None)
os.environ.pop('TEST_USE_POSTGRES', None)
raise SystemExit(pytest.main(['-q', '-p', 'no:cacheprovider', '-p', 'no:cov']))
'@ | .\.venv\Scripts\python.exe -B -
```

Browser acceptance checks registration, rejected/successful login, session
restoration on reload, HttpOnly/SameSite cookies, missing-CSRF rejection, hostile
and missing Origin rejection, responsive widths, mobile navigation, legacy task
creation with the same session, logout, protected navigation, and invalidated
cookie replay rejection. No page errors were observed. Desktop/mobile screenshots
were captured; desktop login, desktop overview, and settled mobile overview were
visually inspected. Screenshots are under `web/test-results/`.

The browser harness refuses existing servers and constructs an explicit temporary
SQLite engine. It does not use the configured application database or override
authentication. PostgreSQL-specific tests were not run. The existing root
Playwright configuration/tests were preserved; the new configuration is separate.
Coverage was not measured. GitHub Actions was edited, not executed remotely.

## Production build

Vite 7.3.8 completed after strict TypeScript checks. Output includes separate login,
shell, and dashboard chunks. Largest JS chunk: 392.60 kB (125.25 kB gzip); CSS:
27.44 kB (6.27 kB gzip). These are build sizes, not performance benchmarks. Two
upstream Zod PURE-comment annotation warnings remain; the build succeeds and has
no final chunk-size warning.

## Issues and verification limits

- Vite 8's native Rolldown binding was blocked by Windows Application Control,
  including an elevated attempt. Maintained Vite 7.3 and its compatible React
  plugin build and run successfully here.
- Vite configuration loading required elevated execution in this sandbox because
  its resolver inspects parent directories. Verification was rerun with tool
  approval. No Windows security policy was disabled.
- TypeScript 5.9.3 satisfies openapi-typescript 7 and typescript-eslint. Installing
  the newest TypeScript major produced incompatible peer requirements.
- Full npm audit reports 10 moderate development-tool findings from minimatch
  through ESLint/typescript-eslint. Runtime-only audit reports zero. No forced
  dependency overrides or transitive major replacements were applied.
- The existing Starlette/httpx TestClient deprecation warning remains.
- Live PostgreSQL, production HTTPS, and hosted deployment were not verified.
  The documented backend command still requires the existing database server.
- Workspaces, projects, calendar, notifications, advanced task migration, and
  production hosting integration remain outside this phase.
