# Verification register

Current implementation extends through migration 011. The results below are historical milestone records, not current checkout results. See [Phase 7](phase-7-ai.md), [Phase 8A](phase-8a-security-assessment.md) and [repository review](repository-review.md) for their separately scoped evidence.

Phase 4E verification completed on **13 November 2026 (Asia/Singapore)**.
Repository preparation reuses these results rather than rerunning expensive
suites when application source is unchanged.

| Verification | Recorded result |
|---|---|
| React/Vitest | 59 passed, zero failures/skips |
| Project-specific React coverage | 24 cases within the complete React run |
| Legacy JavaScript/Jest | 58 passed |
| Focused backend project/task APIs | 36 passed on SQLite/disposable PostgreSQL |
| Complete default backend fixtures | 253 passed, 14 PostgreSQL-only skips |
| Complete disposable PostgreSQL fixtures | 267 passed, zero skips |
| Chrome end-to-end | 9 passed, zero skips, no retries/flaky results |
| TypeScript, Vite build, generated API consistency | Passed |
| Root/web ESLint, Prettier, Ruff lint/format | Passed |

The default mode also includes explicit disposable PostgreSQL parity cases.
All 14 PostgreSQL-only checks skipped there passed in the separate PostgreSQL
run. Tests used temporary storage and verified newly created clusters; the
normal user database was not accessed.

Browser scenarios covered real cookies, CSRF, workspace boundaries, project
creation/settings/membership, scoped tasks, assignment, retained movement and
detachment, metadata history, archival and live project revocation from an
already-mounted task list. Revocation removed stale rows without removing
workspace access. Desktop/mobile screenshots and overflow checks were included.
A Windows sandbox teardown issue was handled by stopping only owned test servers
after scenarios finished; see the [Phase 4E report](phase-4e-frontend.md).

## Retained evidence and exclusions

Local verification produced machine-readable reports including
`phase4e-vitest-verified.json`, `phase4e-backend-default.xml`,
`phase4e-backend-postgres.xml`, `phase4e-browser-final.json` and
`phase4e-summary.json`. Raw output and screenshots remain under ignored
`evidence/` and are not bundled with GitHub source: older records may contain
absolute workstation paths, generated session data or fixture details.
This reviewed summary and the implementation reports retain the factual scope
without publishing local artifacts. Historical coverage measurements are not
represented as newly measured Phase 4E coverage.

Migrations 001–009 and frozen schema contracts v6/v7/v8 were hash-checked unchanged
during repository preparation. No application code is altered for packaging.
Environment examples use placeholders; CI/tests use labelled disposable fixture
credentials rather than user credentials.

Repository whitespace review identified 184 existing trailing-space lines in
SQLAlchemy-generated DDL: migration 001 (30), migration 007 (16) and the offline
schema export (138). These files are preserved rather than rewritten for delivery.
`.gitattributes` disables only the `blank-at-eol` check on those three exact paths;
default whitespace checks remain enabled elsewhere. The staged `git diff --check`
uses that documented policy. This is not a change to SQL, migrations or schema
contracts.

## Limits

These results do not establish normal legacy database compatibility, production
deployment/HTTPS, other browsers, physical devices or assistive technology.
GitHub Actions requires its own remote run; local results do not establish a
green GitHub check. No production readiness, attendance, supervisor approval or
external submission is claimed.
