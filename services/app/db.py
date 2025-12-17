from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from typing import Any, Iterator


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _dt_to_db(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat()


def _dt_from_db(value: str | None) -> datetime | None:
    if value is None:
        return None
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed


def db_path() -> str:
    return os.getenv("SQLITE_PATH", "/data/app.db")


def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    conn.execute("PRAGMA busy_timeout=5000;")
    return conn


@contextmanager
def db() -> Iterator[sqlite3.Connection]:
    conn = connect()
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    schema = """
    CREATE TABLE IF NOT EXISTS folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      color_var TEXT,
      icon TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS todos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      completed INTEGER NOT NULL DEFAULT 0,
      due_at TEXT,
      ticktick_id TEXT,
      ticktick_etag TEXT,
      source TEXT NOT NULL DEFAULT 'local',
      folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      pinned INTEGER NOT NULL DEFAULT 0,
      sort_order REAL,
      archived_at TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_todos_completed ON todos(completed);
    CREATE INDEX IF NOT EXISTS idx_todos_created_at ON todos(created_at);
    CREATE INDEX IF NOT EXISTS idx_todos_ticktick_id ON todos(ticktick_id);

    CREATE TABLE IF NOT EXISTS memos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT,
      content TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      sort_order REAL,
      archived_at TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_memos_created_at ON memos(created_at);

    CREATE TABLE IF NOT EXISTS tag_configs (
      tag_name TEXT PRIMARY KEY,
      color_var TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS delete_confirmations (
      token TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_delete_confirmations_expires_at ON delete_confirmations(expires_at);
    """
    with db() as conn:
        conn.executescript(schema)
        # Simple migration for existing DBs
        try:
            conn.execute("ALTER TABLE folders ADD COLUMN color_var TEXT;")
        except sqlite3.OperationalError:
            pass  # Already exists
        try:
            conn.execute("ALTER TABLE folders ADD COLUMN icon TEXT;")
        except sqlite3.OperationalError:
            pass  # Already exists
        try:
            conn.execute("ALTER TABLE todos ADD COLUMN folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL;")
        except sqlite3.OperationalError:
            pass  # Already exists
        try:
            conn.execute("ALTER TABLE memos ADD COLUMN folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL;")
        except sqlite3.OperationalError:
            pass  # Already exists
        try:
            conn.execute("ALTER TABLE todos ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';")
        except sqlite3.OperationalError:
            pass # Already exists

        try:
            conn.execute("ALTER TABLE todos ADD COLUMN deleted_at TEXT;")
        except sqlite3.OperationalError:
            pass  # Already exists
        try:
            conn.execute("ALTER TABLE memos ADD COLUMN deleted_at TEXT;")
        except sqlite3.OperationalError:
            pass  # Already exists

        try:
            conn.execute("ALTER TABLE todos ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;")
        except sqlite3.OperationalError:
            pass  # Already exists

        try:
            conn.execute("ALTER TABLE todos ADD COLUMN sort_order REAL;")
        except sqlite3.OperationalError:
            pass  # Already exists

        try:
            conn.execute("ALTER TABLE todos ADD COLUMN archived_at TEXT;")
        except sqlite3.OperationalError:
            pass  # Already exists

        try:
            conn.execute("ALTER TABLE memos ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;")
        except sqlite3.OperationalError:
            pass  # Already exists

        try:
            conn.execute("ALTER TABLE memos ADD COLUMN sort_order REAL;")
        except sqlite3.OperationalError:
            pass  # Already exists

        try:
            conn.execute("ALTER TABLE memos ADD COLUMN archived_at TEXT;")
        except sqlite3.OperationalError:
            pass  # Already exists
        
        # Create tag_configs if not exists (handled by schema but good for explicit check if needed, though schema script handles IF NOT EXISTS)
        
        # Create indices for folder_id after ensuring columns exist
        conn.execute("CREATE INDEX IF NOT EXISTS idx_todos_folder_id ON todos(folder_id);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_memos_folder_id ON memos(folder_id);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_todos_deleted_at ON todos(deleted_at);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_memos_deleted_at ON memos(deleted_at);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_todos_pinned ON todos(pinned);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_todos_sort_order ON todos(sort_order);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_todos_archived_at ON todos(archived_at);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_memos_pinned ON memos(pinned);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_memos_sort_order ON memos(sort_order);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_memos_archived_at ON memos(archived_at);")

        # Backfill sort_order for existing rows (shared scale across todos/memos)
        todo_rows = conn.execute("SELECT id, created_at FROM todos WHERE sort_order IS NULL").fetchall()
        todo_updates: list[tuple[float, int]] = []
        for row in todo_rows:
            try:
                created_at = datetime.fromisoformat(row["created_at"])
                if created_at.tzinfo is None:
                    created_at = created_at.replace(tzinfo=UTC)
                todo_updates.append((created_at.timestamp(), int(row["id"])))
            except Exception:
                continue
        if todo_updates:
            conn.executemany("UPDATE todos SET sort_order = ? WHERE id = ?", todo_updates)

        memo_rows = conn.execute("SELECT id, created_at FROM memos WHERE sort_order IS NULL").fetchall()
        memo_updates: list[tuple[float, int]] = []
        for row in memo_rows:
            try:
                created_at = datetime.fromisoformat(row["created_at"])
                if created_at.tzinfo is None:
                    created_at = created_at.replace(tzinfo=UTC)
                memo_updates.append((created_at.timestamp(), int(row["id"])))
            except Exception:
                continue
        if memo_updates:
            conn.executemany("UPDATE memos SET sort_order = ? WHERE id = ?", memo_updates)


def now_db_timestamp() -> str:
    return _utcnow().isoformat()


def cleanup_expired_confirmations(conn: sqlite3.Connection) -> int:
    now = now_db_timestamp()
    cur = conn.execute("DELETE FROM delete_confirmations WHERE expires_at <= ?", (now,))
    return cur.rowcount


def purge_trashed_items(conn: sqlite3.Connection, retention_days: int = 15) -> dict[str, int]:
    days = int(retention_days)
    if days <= 0:
        return {"todos": 0, "memos": 0}

    cutoff = (_utcnow() - timedelta(days=days)).isoformat()
    todo_cur = conn.execute("DELETE FROM todos WHERE deleted_at IS NOT NULL AND deleted_at <= ?", (cutoff,))
    memo_cur = conn.execute("DELETE FROM memos WHERE deleted_at IS NOT NULL AND deleted_at <= ?", (cutoff,))
    return {"todos": todo_cur.rowcount, "memos": memo_cur.rowcount}


def to_bool_int(value: bool) -> int:
    return 1 if value else 0


def row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return dict(row)


__all__ = [
    "_dt_from_db",
    "_dt_to_db",
    "cleanup_expired_confirmations",
    "connect",
    "db",
    "db_path",
    "init_db",
    "now_db_timestamp",
    "purge_trashed_items",
    "row_to_dict",
    "to_bool_int",
]
