# Contributing to CYKEEN

This is a private development repository. Coordinate work with its maintainer;
access does not imply acceptance of unsolicited contributions or a software
licence grant. See [setup](docs/setup.md) and [architecture](docs/architecture.md).

## Development conventions

- Keep changes focused, typed and consistent with existing modules and UI patterns.
- Enforce authorization on the backend; never treat a workspace selector, global
  role, UI state or model output as permission.
- Keep secrets and local URLs containing credentials out of source, screenshots,
  request logs and review descriptions. Preserve `.env` and ignored local data.
- Retain existing work in a dirty checkout. Do not reset/clean unrelated changes.
- Use Ruff for Python and the existing ESLint/Prettier/TypeScript commands for web.

## Verification and API contracts

Follow [testing](docs/testing.md). Run checks appropriate to the change and report
commands, outcomes, exclusions and remaining failures. Use temporary SQLite or a
separately authorized disposable PostgreSQL cluster. Never use development/user
databases or a protected legacy test URL. Browser acceptance creates fixture state
and needs its own isolated environment.

After intentional API changes, run `npm.cmd --prefix web run api:generate`, review
the generated TypeScript diff and run `api:check`. Generation uses offline test
configuration, not a user database. Run the offline schema comparison when relevant;
do not rewrite frozen contracts merely to satisfy a check.

## Migration safety

Migrations 001-011 and frozen schema contracts are immutable. New migrations need
an explicit target, read-only plan, reviewed compatibility/retention implications
and disposable fresh/upgrade/rollback tests. Existing-data operations need separate
authorization, backup/rehearsal and explicit mappings. Never start `.tools/pgdata`
or connect to `apexium`/`apexium_test`; see [database safety](docs/database.md).

## Pull requests

Explain the concrete problem, resulting behavior, implementation and validation.
Include documentation, API/generated-type, security and database implications.
Do not weaken tests, remove retention constraints or add provider/dependency changes
outside the agreed scope. Leave known failures visible. Use the PR checklist and
request review before merging; external contributions are considered individually.

Report vulnerabilities privately using [SECURITY.md](SECURITY.md), not ordinary
feature or bug issues. Production deployment and public licensing remain separate
decisions.
