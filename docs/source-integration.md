# Original repository release integration - 20 December 2026

Destination: `https://github.com/imammalik1234-ops/cykeen-platform`.

The owner corrected the destination to the original development repository. This integration preserves its development history and advances `main` from `7613048a96af271837f5fe1959073b88cf0183be` through verified checkpoint `885d063adb47805e60a5f027503381f267d7daf6`. Relevant presentation, documentation and packaging changes are reused from the prepared local release `af0cdcf875f8265a47885e5d8aba0b3a05aefe7a`; showcase Git ancestry is not imported. The newer `cykeen` repository is not modified.

## Preserved application and presentation

The actual React frontend, FastAPI backend, AI retrieval/proposals/approval implementation, migrations 001-011, security policies, tests, lockfiles and CI workflows are retained. Application code and schema definitions remain at the verified checkpoint. No Phase 3 work, feature development, redesign, dependency upgrade or open-source licence is included.

The professional README, all 18 screenshots, branding SVG, two architecture diagrams and demonstration video are transferred byte-for-byte from the approved presentation, with the verified setup and copyright sections appended. Existing development documentation and media are retained. The packaging-only fix includes backend-required legacy client resources and migrations in the Python wheel.

## Reused verification

The isolated verification already completed for `af0cdcf` remains applicable because its tested runtime/tooling files and package configuration are unchanged:

- Fresh isolated Python installation, both clean npm installations and `pip check` passed.
- Corrected wheel build, installation outside the source checkout, backend import and required resource checks passed.
- New disposable PostgreSQL databases passed migration plans and migrations 001-011 using both source and installed wheel.
- Backend/Vite startup, registration, login, session and a persisted workspace write passed.
- TypeScript, Vite production build and development-preview exclusion passed (33 production assets).
- Windows native driver loading required the documented supported Python psycopg implementation with an approved PostgreSQL runtime. No machine security policy was disabled.

Existing full-suite CI evidence is reused: 430 PostgreSQL passes with one SQLite-specific skip, 129 React passes, 59 JavaScript passes, 26 application browser passes and eight design-system browser passes. No manual full-suite rerun is performed. A new main-branch push follows the preserved automatic CI workflow; its status must be reported separately from the reused successful evidence. Development advisories remain at the documented root 20 and web seven; no dependency-clean or production-readiness claim is made.

## Distribution and visibility

The [owner declaration](owner-declaration.md) covers the corrected destination and original project materials. Third-party copyright/licence notices remain intact. No specific conflicting external material was identified in the reviewed source. Existing [copyright and usage terms](legal-and-assets.md) grant no open-source licence.

The prior complete 386-file release-tree scan is reused, with new destination-specific changes checked separately. An additional batch scan covers all reachable original Git history: 606 unique blobs and 31 commit/tag objects before integration. No high-confidence token/private-key or configured-secret matches were found. The two credential-URL review locations are explicitly labelled `YOUR_URL_ENCODED_PASSWORD` examples. No historical local credential/database/dependency/raw-evidence file paths were found. This is a scoped evidence-based review, not an absolute guarantee of undiscovered secrets.

Repository metadata confirms the original destination remains private and defaults to `main`. Description and topics are updated as requested. No issues, releases, wiki or discussions were present during inspection. All 20 retained Actions artifacts and 32 completed-run log archives were additionally scanned, including nested trace archives: 2,028 files, with no high-confidence credential/private-key or configured-secret matches and no unavailable archives. These are synthetic CI diagnostics from isolated disposable test environments. Their local review record is retained under ignored `.tools`. Repository visibility will not change without explicit owner approval.
