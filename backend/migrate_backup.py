
import re
from pathlib import Path

import sqlglot
from sqlalchemy import text

from database import engine

# Backup file location
BACKUP_FILE = Path(__file__).parent / "backup" / "symptom_journal_backup.sql"

# Parent table must be migrated first
TABLE_ORDER = [
    "users",
    "symptom_logs",
    "vitals",
    "anomaly_flags"
]


def migrate():
    if not BACKUP_FILE.exists():
        raise FileNotFoundError(f"Backup not found: {BACKUP_FILE}")

    dump = BACKUP_FILE.read_text(encoding="utf-8")

    # Extract INSERT statements from the MySQL dump
    statements = re.findall(
        r"INSERT\s+INTO\s+.*?;",
        dump,
        flags=re.IGNORECASE | re.DOTALL
    )

    if not statements:
        raise ValueError("No INSERT statements found in backup.")

    parsed_statements = {table: [] for table in TABLE_ORDER}

    for statement in statements:
        parsed = sqlglot.parse_one(statement, read="mysql")
        table = parsed.this.name.lower()

        if table not in parsed_statements:
            raise ValueError(f"Unexpected table in backup: {table}")

        postgres_sql = sqlglot.transpile(
            statement,
            read="mysql",
            write="postgres"
        )[0]

        parsed_statements[table].append(postgres_sql)

    # Check destination tables before inserting anything
    with engine.begin() as connection:
        for table in TABLE_ORDER:
            count = connection.execute(
                text(f"SELECT COUNT(*) FROM {table}")
            ).scalar_one()

            if count != 0:
                raise RuntimeError(
                    f"Table '{table}' is not empty ({count} rows). "
                    "Migration stopped to prevent duplicate data."
                )

        total = 0

        # Insert records in foreign-key order
        for table in TABLE_ORDER:
            for statement in parsed_statements[table]:
                connection.execute(text(statement))
                total += 1

            print(
                f"{table}: {len(parsed_statements[table])} INSERT statement(s)"
            )

        # Reset PostgreSQL auto-increment sequences
        for table in TABLE_ORDER:
            connection.execute(
                text(
                    f"""
                    SELECT setval(
                        pg_get_serial_sequence('{table}', 'id'),
                        COALESCE(MAX(id), 1),
                        MAX(id) IS NOT NULL
                    )
                    FROM {table}
                    """
                )
            )

        print(f"\nMigration completed: {total} INSERT statements processed.")

        # Verify migrated record counts
        print("\nFinal record counts:")
        for table in TABLE_ORDER:
            count = connection.execute(
                text(f"SELECT COUNT(*) FROM {table}")
            ).scalar_one()
            print(f"{table}: {count}")


if __name__ == "__main__":
    migrate()
