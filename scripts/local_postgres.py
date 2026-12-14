"""Retired legacy cluster helper; deliberately performs no database operations."""


def main():
    raise SystemExit(
        "Legacy PostgreSQL helper disabled. No database operation performed. "
        "Use docs/local-postgres.md for the dedicated CYKEEN environment; "
        "never start .tools/pgdata or use a legacy test database."
    )


if __name__ == "__main__":
    main()
