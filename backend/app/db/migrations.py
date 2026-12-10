from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine


def run_safe_additive_migrations(engine: Engine) -> None:
    """
    Safely adds Batch 2 columns to existing SQLite tables without ever
    dropping, recreating, or modifying existing rows.
    """
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    additive_columns: dict[str, list[tuple[str, str]]] = {
        "alerts": [
            ("assigned_at", "DATETIME"),
            ("assignment_note", "TEXT"),
            ("metadata_edited", "INTEGER NOT NULL DEFAULT 0"),
            ("last_edited_at", "DATETIME"),
            ("last_edited_by_id", "INTEGER"),
        ],
        "ai_analyses": [
            ("validation_passed", "INTEGER NOT NULL DEFAULT 1"),
            ("unsupported_claims_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("redacted_fields_count", "INTEGER NOT NULL DEFAULT 0"),
            ("is_mock", "INTEGER NOT NULL DEFAULT 0"),
            ("prompt_snapshot_json", "TEXT NOT NULL DEFAULT '{}'"),
        ],
        "analyst_reviews": [
            ("previous_status", "VARCHAR(32)"),
            ("new_status", "VARCHAR(32)"),
        ],
    }

    with engine.begin() as conn:
        for table_name, columns in additive_columns.items():
            if table_name not in existing_tables:
                continue
            existing_cols = {c["name"] for c in inspector.get_columns(table_name)}
            for col_name, col_def in columns:
                if col_name not in existing_cols:
                    conn.execute(
                        text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")
                    )
