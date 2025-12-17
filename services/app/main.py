from __future__ import annotations

import os
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, Query, Request, Response, UploadFile
from fastapi.security.api_key import APIKeyHeader
from fastapi.staticfiles import StaticFiles

from db import _dt_from_db, _dt_to_db, cleanup_expired_confirmations, db, init_db, now_db_timestamp, purge_trashed_items, to_bool_int
from schemas import (
    ConfirmationRequired,
    DeleteResult,
    FeedMemo,
    FeedTodo,
    FeedItem,
    Folder,
    FolderCreate,
    FolderUpdate,
    Memo,
    MemoCreate,
    MemoUpdate,
    RestoreResult,
    TagConfig,
    TagSummary,
    Todo,
    TodoCreate,
    TodoUpdate,
    TrashResult,
    tags_from_json,
    tags_to_json,
)

api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)


def _require_api_key(request: Request, api_key: str | None = Depends(api_key_header)) -> None:
    expected = os.getenv("APP_API_KEY")
    if not expected:
        return
    candidate = api_key or request.cookies.get("goorm_api_key")
    if candidate != expected:
        raise HTTPException(status_code=401, detail="Invalid API key")


def _delete_confirm_ttl_seconds() -> int:
    raw = os.getenv("DELETE_CONFIRM_TTL_SECONDS", "600").strip()
    try:
        value = int(raw)
    except ValueError:
        value = 600
    return max(60, min(value, 3600))


def _trash_retention_days() -> int:
    raw = os.getenv("TRASH_RETENTION_DAYS", "15").strip()
    try:
        value = int(raw)
    except ValueError:
        value = 15
    return max(1, min(value, 3650))


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _app_tzinfo() -> ZoneInfo:
    name = (os.getenv("APP_TIMEZONE") or os.getenv("TZ") or "Asia/Seoul").strip() or "Asia/Seoul"
    try:
        return ZoneInfo(name)
    except Exception:
        return ZoneInfo("UTC")


app = FastAPI(title="goorm", version="0.1.0")

frontend_dir = Path(os.getenv("FRONTEND_DIST_DIR") or os.path.join(os.path.dirname(__file__), "static"))

uploads_dir = os.getenv("UPLOAD_DIR", "/data/uploads")
os.makedirs(uploads_dir, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=uploads_dir), name="uploads")

@app.middleware("http")
async def _ui_api_key_cookie(request: Request, call_next):  # type: ignore[no-untyped-def]
    response = await call_next(request)

    expected = (os.getenv("APP_API_KEY") or "").strip()
    if not expected:
        return response

    enabled = (os.getenv("GOORM_UI_SET_API_KEY_COOKIE", "true") or "").strip().lower()
    if enabled not in {"1", "true", "t", "yes", "y", "on"}:
        return response

    path = request.url.path
    if path.startswith("/api") or path.startswith("/uploads") or path.startswith("/docs") or path.startswith("/openapi"):
        return response

    content_type = (response.headers.get("content-type") or "").lower()
    if "text/html" not in content_type:
        return response

    if request.cookies.get("goorm_api_key") == expected:
        return response

    response.set_cookie(
        "goorm_api_key",
        expected,
        httponly=True,
        samesite="lax",
        secure=(request.url.scheme == "https"),
        path="/",
    )
    return response


@app.on_event("startup")
def _startup() -> None:
    init_db()
    with db() as conn:
        purge_trashed_items(conn, retention_days=_trash_retention_days())


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok"}


router = APIRouter(prefix="/api", dependencies=[Depends(_require_api_key)])


@router.get("/stats")
def get_stats() -> dict[str, object]:
    now_local = datetime.now(_app_tzinfo())
    start_local = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end_utc = (start_local + timedelta(days=1)).astimezone(UTC).isoformat()
    week_end_utc = (start_local + timedelta(days=7)).astimezone(UTC).isoformat()
    start_utc = start_local.astimezone(UTC).isoformat()

    with db() as conn:
        purge_trashed_items(conn, retention_days=_trash_retention_days())

        todos_active = conn.execute(
            "SELECT COUNT(*) AS c FROM todos WHERE deleted_at IS NULL AND archived_at IS NULL"
        ).fetchone()["c"]
        memos_active = conn.execute(
            "SELECT COUNT(*) AS c FROM memos WHERE deleted_at IS NULL AND archived_at IS NULL"
        ).fetchone()["c"]

        todos_trashed = conn.execute("SELECT COUNT(*) AS c FROM todos WHERE deleted_at IS NOT NULL").fetchone()["c"]
        memos_trashed = conn.execute("SELECT COUNT(*) AS c FROM memos WHERE deleted_at IS NOT NULL").fetchone()["c"]

        todos_archived = conn.execute(
            "SELECT COUNT(*) AS c FROM todos WHERE deleted_at IS NULL AND archived_at IS NOT NULL"
        ).fetchone()["c"]
        memos_archived = conn.execute(
            "SELECT COUNT(*) AS c FROM memos WHERE deleted_at IS NULL AND archived_at IS NOT NULL"
        ).fetchone()["c"]

        todos_today = conn.execute(
            """
            SELECT COUNT(*) AS c
            FROM todos
            WHERE deleted_at IS NULL AND archived_at IS NULL AND completed = 0 AND due_at IS NOT NULL
              AND due_at >= ? AND due_at < ?
            """,
            (start_utc, today_end_utc),
        ).fetchone()["c"]
        todos_week = conn.execute(
            """
            SELECT COUNT(*) AS c
            FROM todos
            WHERE deleted_at IS NULL AND archived_at IS NULL AND completed = 0 AND due_at IS NOT NULL
              AND due_at >= ? AND due_at < ?
            """,
            (start_utc, week_end_utc),
        ).fetchone()["c"]
        todos_past = conn.execute(
            """
            SELECT COUNT(*) AS c
            FROM todos
            WHERE deleted_at IS NULL AND archived_at IS NULL AND completed = 0 AND due_at IS NOT NULL
              AND due_at < ?
            """,
            (start_utc,),
        ).fetchone()["c"]

        uncategorized_todos = conn.execute(
            "SELECT COUNT(*) AS c FROM todos WHERE deleted_at IS NULL AND archived_at IS NULL AND folder_id IS NULL"
        ).fetchone()["c"]
        uncategorized_memos = conn.execute(
            "SELECT COUNT(*) AS c FROM memos WHERE deleted_at IS NULL AND archived_at IS NULL AND folder_id IS NULL"
        ).fetchone()["c"]

    return {
        "all": int(todos_active) + int(memos_active),
        "today": int(todos_today),
        "week": int(todos_week),
        "past": int(todos_past),
        "uncategorized": int(uncategorized_todos) + int(uncategorized_memos),
        "archived": int(todos_archived) + int(memos_archived),
        "trash": int(todos_trashed) + int(memos_trashed),
        "todos": {
            "active": int(todos_active),
            "archived": int(todos_archived),
            "trashed": int(todos_trashed),
            "today": int(todos_today),
            "week": int(todos_week),
            "past": int(todos_past),
        },
        "memos": {
            "active": int(memos_active),
            "archived": int(memos_archived),
            "trashed": int(memos_trashed),
        },
    }


@router.get("/feed", response_model=list[FeedItem])
def list_feed(
    types: str | None = None,
    completed: bool | None = None,
    q: str | None = None,
    folder_id: int | None = None,
    tag: str | None = None,
    trashed: bool = False,
    archived: bool = False,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> list[FeedItem]:
    allowed = {"todo", "memo"}
    selected: set[str] = set()
    if types:
        selected = {t.strip().lower() for t in types.split(",") if t.strip()}
        selected = selected & allowed
    if not selected:
        selected = allowed

    fetch_limit = min(500, limit + offset)

    todo_items: list[FeedTodo] = []
    memo_items: list[FeedMemo] = []

    with db() as conn:
        purge_trashed_items(conn, retention_days=_trash_retention_days())

        if "todo" in selected:
            clauses: list[str] = ["1=1"]
            params: list[object] = []
            clauses.append("deleted_at IS NOT NULL" if trashed else "deleted_at IS NULL")
            if not trashed:
                clauses.append("archived_at IS NOT NULL" if archived else "archived_at IS NULL")
            if completed is not None:
                clauses.append("completed = ?")
                params.append(to_bool_int(completed))
            if folder_id is not None:
                if folder_id == 0:
                    clauses.append("folder_id IS NULL")
                else:
                    clauses.append("folder_id = ?")
                    params.append(folder_id)
            if q:
                clauses.append("(title LIKE ? OR COALESCE(description, '') LIKE ?)")
                like = f"%{q}%"
                params.extend([like, like])
            if tag:
                clean = tag.strip().lstrip("#")
                if clean:
                    clauses.append("tags_json LIKE ?")
                    params.append(f'%"{clean}"%')

            todo_rows = conn.execute(
                f"""
                SELECT id, title, description, completed, due_at, folder_id,
                       tags_json, pinned, sort_order, archived_at, deleted_at, created_at, updated_at
                FROM todos
                WHERE {' AND '.join(clauses)}
                ORDER BY pinned DESC, sort_order DESC, created_at DESC
                LIMIT ?
                """,
                (*params, fetch_limit),
            ).fetchall()

            for row in todo_rows:
                todo_items.append(
                    FeedTodo(
                        id=row["id"],
                        title=row["title"],
                        description=row["description"],
                        completed=bool(row["completed"]),
                        due_at=_dt_from_db(row["due_at"]),
                        folder_id=row["folder_id"],
                        tags=tags_from_json(row["tags_json"]),
                        pinned=bool(row["pinned"]),
                        sort_order=row["sort_order"],
                        archived_at=_dt_from_db(row["archived_at"]),
                        deleted_at=_dt_from_db(row["deleted_at"]),
                        created_at=_dt_from_db(row["created_at"]) or _utcnow(),
                        updated_at=_dt_from_db(row["updated_at"]) or _utcnow(),
                    )
                )

        if "memo" in selected:
            clauses = ["1=1"]
            params = []
            clauses.append("deleted_at IS NOT NULL" if trashed else "deleted_at IS NULL")
            if not trashed:
                clauses.append("archived_at IS NOT NULL" if archived else "archived_at IS NULL")
            if folder_id is not None:
                if folder_id == 0:
                    clauses.append("folder_id IS NULL")
                else:
                    clauses.append("folder_id = ?")
                    params.append(folder_id)
            if q:
                clauses.append("(COALESCE(title, '') LIKE ? OR content LIKE ?)")
                like = f"%{q}%"
                params.extend([like, like])
            if tag:
                clean = tag.strip().lstrip("#")
                if clean:
                    clauses.append("tags_json LIKE ?")
                    params.append(f'%"{clean}"%')

            memo_rows = conn.execute(
                f"""
                SELECT id, title, content, tags_json, folder_id, pinned, sort_order,
                       archived_at, deleted_at, created_at, updated_at
                FROM memos
                WHERE {' AND '.join(clauses)}
                ORDER BY pinned DESC, sort_order DESC, created_at DESC
                LIMIT ?
                """,
                (*params, fetch_limit),
            ).fetchall()

            for row in memo_rows:
                memo_items.append(
                    FeedMemo(
                        id=row["id"],
                        title=row["title"],
                        content=row["content"],
                        tags=tags_from_json(row["tags_json"]),
                        folder_id=row["folder_id"],
                        pinned=bool(row["pinned"]),
                        sort_order=row["sort_order"],
                        archived_at=_dt_from_db(row["archived_at"]),
                        deleted_at=_dt_from_db(row["deleted_at"]),
                        created_at=_dt_from_db(row["created_at"]) or _utcnow(),
                        updated_at=_dt_from_db(row["updated_at"]) or _utcnow(),
                    )
                )

    items: list[FeedItem] = [*todo_items, *memo_items]

    def sort_key(it: FeedItem) -> tuple[int, float, float]:
        pinned = 1 if it.pinned else 0
        created_ts = it.created_at.timestamp()
        order_val = float(it.sort_order) if it.sort_order is not None else created_ts
        return (pinned, order_val, created_ts)

    items.sort(key=sort_key, reverse=True)
    return items[offset : offset + limit]


def _multipart_available() -> bool:
    try:
        import multipart  # type: ignore[import-not-found]  # noqa: F401
    except Exception:
        return False
    return True


if _multipart_available():

    @router.post("/uploads")
    async def upload_file(file: UploadFile = File(...)) -> dict[str, object]:
        original_name = (file.filename or "upload").strip() or "upload"
        ext = Path(original_name).suffix
        stored_name = f"{uuid.uuid4().hex}{ext}"
        stored_path = os.path.join(uploads_dir, stored_name)

        size = 0
        with open(stored_path, "wb") as f:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                f.write(chunk)

        return {
            "url": f"/uploads/{stored_name}",
            "filename": original_name,
            "content_type": file.content_type or "application/octet-stream",
            "size": size,
        }

else:

    @router.post("/uploads")
    async def upload_file_unavailable() -> None:
        raise HTTPException(
            status_code=501,
            detail='File uploads require "python-multipart" (rebuild the app container after updating requirements).',
        )


@router.get("/todos", response_model=list[Todo])
def list_todos(
    completed: bool | None = None,
    q: str | None = None,
    folder_id: int | None = None,
    tag: str | None = None,
    trashed: bool = False,
    archived: bool = False,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> list[Todo]:
    clauses: list[str] = ["1=1"]
    params: list[object] = []
    clauses.append("deleted_at IS NOT NULL" if trashed else "deleted_at IS NULL")
    if not trashed:
        clauses.append("archived_at IS NOT NULL" if archived else "archived_at IS NULL")
    if completed is not None:
        clauses.append("completed = ?")
        params.append(to_bool_int(completed))
    if folder_id is not None:
        if folder_id == 0:  # Special case for "Uncategorized" if needed, or strict filtering
            clauses.append("folder_id IS NULL")
        else:
            clauses.append("folder_id = ?")
            params.append(folder_id)
    if q:
        clauses.append("(title LIKE ? OR COALESCE(description, '') LIKE ?)")
        like = f"%{q}%"
        params.extend([like, like])
    if tag:
        clean = tag.strip().lstrip("#")
        if clean:
            clauses.append("tags_json LIKE ?")
            params.append(f'%"{clean}"%')

    sql = f"""
      SELECT id, title, description, completed, due_at, folder_id, tags_json, pinned, sort_order, archived_at, deleted_at, created_at, updated_at
      FROM todos
      WHERE {' AND '.join(clauses)}
      ORDER BY pinned DESC, sort_order DESC, created_at DESC
      LIMIT ? OFFSET ?
    """
    params.extend([limit, offset])

    with db() as conn:
        purge_trashed_items(conn, retention_days=_trash_retention_days())
        rows = conn.execute(sql, params).fetchall()

    todos: list[Todo] = []
    for row in rows:
        todos.append(
            Todo(
                id=row["id"],
                title=row["title"],
                description=row["description"],
                completed=bool(row["completed"]),
                due_at=_dt_from_db(row["due_at"]),
                folder_id=row["folder_id"],
                tags=tags_from_json(row["tags_json"]),
                pinned=bool(row["pinned"]),
                sort_order=row["sort_order"],
                archived_at=_dt_from_db(row["archived_at"]),
                deleted_at=_dt_from_db(row["deleted_at"]),
                created_at=_dt_from_db(row["created_at"]) or _utcnow(),
                updated_at=_dt_from_db(row["updated_at"]) or _utcnow(),
            )
        )
    return todos


@router.post("/todos", response_model=Todo, status_code=201)
def create_todo(payload: TodoCreate) -> Todo:
    created_at = now_db_timestamp()
    sort_order = datetime.fromisoformat(created_at).timestamp()
    with db() as conn:
        cur = conn.execute(
            """
            INSERT INTO todos (title, description, completed, due_at, folder_id, tags_json, sort_order, created_at, updated_at)
            VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.title,
                payload.description,
                _dt_to_db(payload.due_at),
                payload.folder_id,
                tags_to_json(payload.tags),
                sort_order,
                created_at,
                created_at,
            ),
        )
        todo_id = int(cur.lastrowid)
        row = conn.execute(
            """
            SELECT id, title, description, completed, due_at, folder_id, tags_json, pinned, sort_order, archived_at, deleted_at, created_at, updated_at
            FROM todos WHERE id = ?
            """,
            (todo_id,),
        ).fetchone()
        assert row is not None

    return Todo(
        id=row["id"],
        title=row["title"],
        description=row["description"],
        completed=bool(row["completed"]),
        due_at=_dt_from_db(row["due_at"]),
        folder_id=row["folder_id"],
        tags=tags_from_json(row["tags_json"]),
        pinned=bool(row["pinned"]),
        sort_order=row["sort_order"],
        archived_at=_dt_from_db(row["archived_at"]),
        deleted_at=_dt_from_db(row["deleted_at"]),
        created_at=_dt_from_db(row["created_at"]) or _utcnow(),
        updated_at=_dt_from_db(row["updated_at"]) or _utcnow(),
    )


@router.get("/todos/{todo_id}", response_model=Todo)
def get_todo(todo_id: int) -> Todo:
    with db() as conn:
        row = conn.execute(
            """
            SELECT id, title, description, completed, due_at, folder_id, tags_json, pinned, sort_order, archived_at, deleted_at, created_at, updated_at
            FROM todos WHERE id = ?
            """,
            (todo_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Todo not found")

    return Todo(
        id=row["id"],
        title=row["title"],
        description=row["description"],
        completed=bool(row["completed"]),
        due_at=_dt_from_db(row["due_at"]),
        folder_id=row["folder_id"],
        tags=tags_from_json(row["tags_json"]),
        pinned=bool(row["pinned"]),
        sort_order=row["sort_order"],
        archived_at=_dt_from_db(row["archived_at"]),
        deleted_at=_dt_from_db(row["deleted_at"]),
        created_at=_dt_from_db(row["created_at"]) or _utcnow(),
        updated_at=_dt_from_db(row["updated_at"]) or _utcnow(),
    )


@router.patch("/todos/{todo_id}", response_model=Todo)
def update_todo(todo_id: int, payload: TodoUpdate) -> Todo:
    fields: list[str] = []
    params: list[object] = []

    fields_set = payload.model_fields_set

    if "title" in fields_set:
        if payload.title is None:
            raise HTTPException(status_code=422, detail="title cannot be null")
        fields.append("title = ?")
        params.append(payload.title)
    if "description" in fields_set:
        fields.append("description = ?")
        params.append(payload.description)
    if "completed" in fields_set:
        if payload.completed is None:
            raise HTTPException(status_code=422, detail="completed cannot be null")
        fields.append("completed = ?")
        params.append(to_bool_int(payload.completed))
    if "due_at" in fields_set:
        fields.append("due_at = ?")
        params.append(_dt_to_db(payload.due_at))
    if "folder_id" in fields_set:
        fields.append("folder_id = ?")
        params.append(payload.folder_id)
    if "tags" in fields_set:
        fields.append("tags_json = ?")
        params.append(tags_to_json(payload.tags or []))
    if "pinned" in fields_set:
        if payload.pinned is None:
            raise HTTPException(status_code=422, detail="pinned cannot be null")
        fields.append("pinned = ?")
        params.append(to_bool_int(payload.pinned))
    if "sort_order" in fields_set:
        fields.append("sort_order = ?")
        params.append(payload.sort_order)
    if "archived" in fields_set:
        if payload.archived is None:
            raise HTTPException(status_code=422, detail="archived cannot be null")
        fields.append("archived_at = ?")
        params.append(now_db_timestamp() if payload.archived else None)

    if not fields:
        return get_todo(todo_id)

    updated_at = now_db_timestamp()
    fields.append("updated_at = ?")
    params.append(updated_at)
    params.append(todo_id)

    with db() as conn:
        cur = conn.execute(f"UPDATE todos SET {', '.join(fields)} WHERE id = ?", params)
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Todo not found")
        row = conn.execute(
            """
            SELECT id, title, description, completed, due_at, folder_id, tags_json, pinned, sort_order, archived_at, deleted_at, created_at, updated_at
            FROM todos WHERE id = ?
            """,
            (todo_id,),
        ).fetchone()
        assert row is not None

    return Todo(
        id=row["id"],
        title=row["title"],
        description=row["description"],
        completed=bool(row["completed"]),
        due_at=_dt_from_db(row["due_at"]),
        folder_id=row["folder_id"],
        tags=tags_from_json(row["tags_json"]),
        pinned=bool(row["pinned"]),
        sort_order=row["sort_order"],
        archived_at=_dt_from_db(row["archived_at"]),
        deleted_at=_dt_from_db(row["deleted_at"]),
        created_at=_dt_from_db(row["created_at"]) or _utcnow(),
        updated_at=_dt_from_db(row["updated_at"]) or _utcnow(),
    )


@router.delete("/todos/{todo_id}", response_model=TrashResult)
def trash_todo(todo_id: int) -> TrashResult:
    trashed_at = now_db_timestamp()
    with db() as conn:
        row = conn.execute("SELECT id, deleted_at FROM todos WHERE id = ?", (todo_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Todo not found")
        if row["deleted_at"] is None:
            conn.execute(
                "UPDATE todos SET deleted_at = ?, updated_at = ? WHERE id = ?",
                (trashed_at, trashed_at, todo_id),
            )
    return TrashResult(trashed=True)


@router.post("/todos/{todo_id}/restore", response_model=RestoreResult)
def restore_todo(todo_id: int) -> RestoreResult:
    restored_at = now_db_timestamp()
    with db() as conn:
        row = conn.execute("SELECT id, deleted_at FROM todos WHERE id = ?", (todo_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Todo not found")
        if row["deleted_at"] is not None:
            conn.execute(
                "UPDATE todos SET deleted_at = NULL, updated_at = ? WHERE id = ?",
                (restored_at, todo_id),
            )
    return RestoreResult(restored=True)


@router.delete(
    "/todos/{todo_id}/permanent",
    response_model=DeleteResult | ConfirmationRequired,
    responses={409: {"model": ConfirmationRequired}},
)
def permanent_delete_todo(
    todo_id: int, response: Response, confirm_token: str | None = None
) -> DeleteResult | ConfirmationRequired:
    with db() as conn:
        cleanup_expired_confirmations(conn)
        row = conn.execute("SELECT id, deleted_at FROM todos WHERE id = ?", (todo_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Todo not found")
        if row["deleted_at"] is None:
            raise HTTPException(status_code=400, detail="Todo must be in trash before permanent deletion")

        if not confirm_token:
            token = str(uuid.uuid4())
            expires_at = _utcnow() + timedelta(seconds=_delete_confirm_ttl_seconds())
            conn.execute(
                """
                INSERT INTO delete_confirmations (token, entity_type, entity_id, expires_at, created_at)
                VALUES (?, 'todo_permanent', ?, ?, ?)
                """,
                (token, todo_id, expires_at.isoformat(), now_db_timestamp()),
            )
            response.status_code = 409
            return ConfirmationRequired(
                entity_type="todo_permanent", entity_id=todo_id, confirm_token=token, expires_at=expires_at
            )

        confirm_row = conn.execute(
            """
            SELECT token FROM delete_confirmations
            WHERE token = ? AND entity_type = 'todo_permanent' AND entity_id = ? AND expires_at > ?
            """,
            (confirm_token, todo_id, now_db_timestamp()),
        ).fetchone()
        if confirm_row is None:
            raise HTTPException(status_code=409, detail="Confirmation required (invalid/expired token)")

        conn.execute("DELETE FROM todos WHERE id = ?", (todo_id,))
        conn.execute("DELETE FROM delete_confirmations WHERE token = ?", (confirm_token,))
        return DeleteResult(deleted=True)


@router.get("/memos", response_model=list[Memo])
def list_memos(
    q: str | None = None,
    folder_id: int | None = None,
    tag: str | None = None,
    trashed: bool = False,
    archived: bool = False,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> list[Memo]:
    clauses: list[str] = ["1=1"]
    params: list[object] = []
    clauses.append("deleted_at IS NOT NULL" if trashed else "deleted_at IS NULL")
    if not trashed:
        clauses.append("archived_at IS NOT NULL" if archived else "archived_at IS NULL")
    if folder_id is not None:
        if folder_id == 0:
            clauses.append("folder_id IS NULL")
        else:
            clauses.append("folder_id = ?")
            params.append(folder_id)
    if q:
        clauses.append("(COALESCE(title, '') LIKE ? OR content LIKE ?)")
        like = f"%{q}%"
        params.extend([like, like])
    if tag:
        clean = tag.strip().lstrip("#")
        if clean:
            clauses.append("tags_json LIKE ?")
            params.append(f'%"{clean}"%')

    sql = f"""
      SELECT id, title, content, tags_json, folder_id, pinned, sort_order, archived_at, deleted_at, created_at, updated_at
      FROM memos
      WHERE {' AND '.join(clauses)}
      ORDER BY pinned DESC, sort_order DESC, created_at DESC
      LIMIT ? OFFSET ?
    """
    params.extend([limit, offset])

    with db() as conn:
        purge_trashed_items(conn, retention_days=_trash_retention_days())
        rows = conn.execute(sql, params).fetchall()

    memos: list[Memo] = []
    for row in rows:
        memos.append(
            Memo(
                id=row["id"],
                title=row["title"],
                content=row["content"],
                tags=tags_from_json(row["tags_json"]),
                folder_id=row["folder_id"],
                pinned=bool(row["pinned"]),
                sort_order=row["sort_order"],
                archived_at=_dt_from_db(row["archived_at"]),
                deleted_at=_dt_from_db(row["deleted_at"]),
                created_at=_dt_from_db(row["created_at"]) or _utcnow(),
                updated_at=_dt_from_db(row["updated_at"]) or _utcnow(),
            )
        )
    return memos


@router.post("/memos", response_model=Memo, status_code=201)
def create_memo(payload: MemoCreate) -> Memo:
    created_at = now_db_timestamp()
    sort_order = datetime.fromisoformat(created_at).timestamp()
    with db() as conn:
        cur = conn.execute(

            """
            INSERT INTO memos (title, content, tags_json, folder_id, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (payload.title, payload.content, tags_to_json(payload.tags), payload.folder_id, sort_order, created_at, created_at),
        )
        memo_id = int(cur.lastrowid)
        row = conn.execute(
            "SELECT id, title, content, tags_json, folder_id, pinned, sort_order, archived_at, deleted_at, created_at, updated_at FROM memos WHERE id = ?",
            (memo_id,),
        ).fetchone()
        assert row is not None

    return Memo(
        id=row["id"],
        title=row["title"],
        content=row["content"],
        tags=tags_from_json(row["tags_json"]),
        folder_id=row["folder_id"],
        pinned=bool(row["pinned"]),
        sort_order=row["sort_order"],
        archived_at=_dt_from_db(row["archived_at"]),
        deleted_at=_dt_from_db(row["deleted_at"]),
        created_at=_dt_from_db(row["created_at"]) or _utcnow(),
        updated_at=_dt_from_db(row["updated_at"]) or _utcnow(),
    )


@router.get("/memos/{memo_id}", response_model=Memo)
def get_memo(memo_id: int) -> Memo:
    with db() as conn:
        row = conn.execute(
            "SELECT id, title, content, tags_json, folder_id, pinned, sort_order, archived_at, deleted_at, created_at, updated_at FROM memos WHERE id = ?",
            (memo_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Memo not found")

    return Memo(
        id=row["id"],
        title=row["title"],
        content=row["content"],
        tags=tags_from_json(row["tags_json"]),
        folder_id=row["folder_id"],
        pinned=bool(row["pinned"]),
        sort_order=row["sort_order"],
        archived_at=_dt_from_db(row["archived_at"]),
        deleted_at=_dt_from_db(row["deleted_at"]),
        created_at=_dt_from_db(row["created_at"]) or _utcnow(),
        updated_at=_dt_from_db(row["updated_at"]) or _utcnow(),
    )


@router.patch("/memos/{memo_id}", response_model=Memo)
def update_memo(memo_id: int, payload: MemoUpdate) -> Memo:
    fields: list[str] = []
    params: list[object] = []

    fields_set = payload.model_fields_set

    if "title" in fields_set:
        fields.append("title = ?")
        params.append(payload.title)
    if "content" in fields_set:
        if payload.content is None:
            raise HTTPException(status_code=422, detail="content cannot be null")
        fields.append("content = ?")
        params.append(payload.content)
    if "tags" in fields_set:
        fields.append("tags_json = ?")
        params.append(tags_to_json(payload.tags or []))
    if "folder_id" in fields_set:
        fields.append("folder_id = ?")
        params.append(payload.folder_id)
    if "pinned" in fields_set:
        if payload.pinned is None:
            raise HTTPException(status_code=422, detail="pinned cannot be null")
        fields.append("pinned = ?")
        params.append(to_bool_int(payload.pinned))
    if "sort_order" in fields_set:
        fields.append("sort_order = ?")
        params.append(payload.sort_order)
    if "archived" in fields_set:
        if payload.archived is None:
            raise HTTPException(status_code=422, detail="archived cannot be null")
        fields.append("archived_at = ?")
        params.append(now_db_timestamp() if payload.archived else None)

    if not fields:
        return get_memo(memo_id)

    updated_at = now_db_timestamp()
    fields.append("updated_at = ?")
    params.append(updated_at)
    params.append(memo_id)

    with db() as conn:
        cur = conn.execute(f"UPDATE memos SET {', '.join(fields)} WHERE id = ?", params)
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Memo not found")
        row = conn.execute(
            "SELECT id, title, content, tags_json, folder_id, pinned, sort_order, archived_at, deleted_at, created_at, updated_at FROM memos WHERE id = ?",
            (memo_id,),
        ).fetchone()
        assert row is not None

    return Memo(
        id=row["id"],
        title=row["title"],
        content=row["content"],
        tags=tags_from_json(row["tags_json"]),
        folder_id=row["folder_id"],
        pinned=bool(row["pinned"]),
        sort_order=row["sort_order"],
        archived_at=_dt_from_db(row["archived_at"]),
        deleted_at=_dt_from_db(row["deleted_at"]),
        created_at=_dt_from_db(row["created_at"]) or _utcnow(),
        updated_at=_dt_from_db(row["updated_at"]) or _utcnow(),
    )


@router.delete("/memos/{memo_id}", response_model=TrashResult)
def trash_memo(memo_id: int) -> TrashResult:
    trashed_at = now_db_timestamp()
    with db() as conn:
        row = conn.execute("SELECT id, deleted_at FROM memos WHERE id = ?", (memo_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Memo not found")
        if row["deleted_at"] is None:
            conn.execute(
                "UPDATE memos SET deleted_at = ?, updated_at = ? WHERE id = ?",
                (trashed_at, trashed_at, memo_id),
            )
    return TrashResult(trashed=True)


@router.post("/memos/{memo_id}/restore", response_model=RestoreResult)
def restore_memo(memo_id: int) -> RestoreResult:
    restored_at = now_db_timestamp()
    with db() as conn:
        row = conn.execute("SELECT id, deleted_at FROM memos WHERE id = ?", (memo_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Memo not found")
        if row["deleted_at"] is not None:
            conn.execute(
                "UPDATE memos SET deleted_at = NULL, updated_at = ? WHERE id = ?",
                (restored_at, memo_id),
            )
    return RestoreResult(restored=True)


@router.delete(
    "/memos/{memo_id}/permanent",
    response_model=DeleteResult | ConfirmationRequired,
    responses={409: {"model": ConfirmationRequired}},
)
def permanent_delete_memo(
    memo_id: int, response: Response, confirm_token: str | None = None
) -> DeleteResult | ConfirmationRequired:
    with db() as conn:
        cleanup_expired_confirmations(conn)
        row = conn.execute("SELECT id, deleted_at FROM memos WHERE id = ?", (memo_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Memo not found")
        if row["deleted_at"] is None:
            raise HTTPException(status_code=400, detail="Memo must be in trash before permanent deletion")

        if not confirm_token:
            token = str(uuid.uuid4())
            expires_at = _utcnow() + timedelta(seconds=_delete_confirm_ttl_seconds())
            conn.execute(
                """
                INSERT INTO delete_confirmations (token, entity_type, entity_id, expires_at, created_at)
                VALUES (?, 'memo_permanent', ?, ?, ?)
                """,
                (token, memo_id, expires_at.isoformat(), now_db_timestamp()),
            )
            response.status_code = 409
            return ConfirmationRequired(
                entity_type="memo_permanent", entity_id=memo_id, confirm_token=token, expires_at=expires_at
            )

        confirm_row = conn.execute(
            """
            SELECT token FROM delete_confirmations
            WHERE token = ? AND entity_type = 'memo_permanent' AND entity_id = ? AND expires_at > ?
            """,
            (confirm_token, memo_id, now_db_timestamp()),
        ).fetchone()
        if confirm_row is None:
            raise HTTPException(status_code=409, detail="Confirmation required (invalid/expired token)")

        conn.execute("DELETE FROM memos WHERE id = ?", (memo_id,))
        conn.execute("DELETE FROM delete_confirmations WHERE token = ?", (confirm_token,))
        return DeleteResult(deleted=True)


@router.post("/todos/{todo_id}/permanent-token", response_model=ConfirmationRequired)
def request_todo_permanent_delete_token(todo_id: int) -> ConfirmationRequired:
    with db() as conn:
        cleanup_expired_confirmations(conn)
        row = conn.execute("SELECT id, deleted_at FROM todos WHERE id = ?", (todo_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Todo not found")
        if row["deleted_at"] is None:
            raise HTTPException(status_code=400, detail="Todo must be in trash before permanent deletion")

        token = str(uuid.uuid4())
        expires_at = _utcnow() + timedelta(seconds=_delete_confirm_ttl_seconds())
        conn.execute(
            """
            INSERT INTO delete_confirmations (token, entity_type, entity_id, expires_at, created_at)
            VALUES (?, 'todo_permanent', ?, ?, ?)
            """,
            (token, todo_id, expires_at.isoformat(), now_db_timestamp()),
        )

    return ConfirmationRequired(
        entity_type="todo_permanent", entity_id=todo_id, confirm_token=token, expires_at=expires_at
    )


@router.post("/memos/{memo_id}/permanent-token", response_model=ConfirmationRequired)
def request_memo_permanent_delete_token(memo_id: int) -> ConfirmationRequired:
    with db() as conn:
        cleanup_expired_confirmations(conn)
        row = conn.execute("SELECT id, deleted_at FROM memos WHERE id = ?", (memo_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Memo not found")
        if row["deleted_at"] is None:
            raise HTTPException(status_code=400, detail="Memo must be in trash before permanent deletion")

        token = str(uuid.uuid4())
        expires_at = _utcnow() + timedelta(seconds=_delete_confirm_ttl_seconds())
        conn.execute(
            """
            INSERT INTO delete_confirmations (token, entity_type, entity_id, expires_at, created_at)
            VALUES (?, 'memo_permanent', ?, ?, ?)
            """,
            (token, memo_id, expires_at.isoformat(), now_db_timestamp()),
        )

    return ConfirmationRequired(
        entity_type="memo_permanent", entity_id=memo_id, confirm_token=token, expires_at=expires_at
    )


@router.get("/folders", response_model=list[Folder])
def list_folders() -> list[Folder]:
    with db() as conn:
        rows = conn.execute("SELECT id, name, color_var, icon, created_at FROM folders ORDER BY name").fetchall()
    return [
        Folder(
            id=row["id"],
            name=row["name"],
            color_var=row["color_var"],
            icon=row["icon"],
            created_at=_dt_from_db(row["created_at"])
        )
        for row in rows
    ]

@router.get("/tags/configs", response_model=list[TagConfig])
def list_tag_configs():
    with db() as conn:
        rows = conn.execute("SELECT tag_name, color_var FROM tag_configs").fetchall()
    return [
        TagConfig(tag_name=row["tag_name"], color_var=row["color_var"])
        for row in rows
    ]

@router.post("/tags/config", response_model=TagConfig)
def set_tag_config(payload: TagConfig):
    with db() as conn:
        conn.execute(
            """
            INSERT INTO tag_configs (tag_name, color_var) VALUES (?, ?)
            ON CONFLICT(tag_name) DO UPDATE SET color_var = excluded.color_var
            """,
            (payload.tag_name, payload.color_var)
        )
    return payload


@router.get("/tags", response_model=list[TagSummary])
def list_tags(include_trashed: bool = False, include_archived: bool = False) -> list[TagSummary]:
    clauses: list[str] = ["1=1"]
    if not include_trashed:
        clauses.append("deleted_at IS NULL")
    if not include_archived:
        clauses.append("archived_at IS NULL")
    where = " AND ".join(clauses)

    counts: dict[str, dict[str, int]] = {}
    with db() as conn:
        config_rows = conn.execute("SELECT tag_name, color_var FROM tag_configs").fetchall()
        tag_configs = {row["tag_name"]: row["color_var"] for row in config_rows}

        todo_rows = conn.execute(f"SELECT tags_json FROM todos WHERE {where}").fetchall()
        for row in todo_rows:
            for tag in set(tags_from_json(row["tags_json"])):
                entry = counts.setdefault(tag, {"todo": 0, "memo": 0})
                entry["todo"] += 1

        memo_rows = conn.execute(f"SELECT tags_json FROM memos WHERE {where}").fetchall()
        for row in memo_rows:
            for tag in set(tags_from_json(row["tags_json"])):
                entry = counts.setdefault(tag, {"todo": 0, "memo": 0})
                entry["memo"] += 1

    summaries: list[TagSummary] = []
    for tag_name, entry in counts.items():
        todo_count = entry.get("todo", 0)
        memo_count = entry.get("memo", 0)
        summaries.append(
            TagSummary(
                tag_name=tag_name,
                color_var=tag_configs.get(tag_name),
                total_count=todo_count + memo_count,
                todo_count=todo_count,
                memo_count=memo_count,
            )
        )

    summaries.sort(key=lambda x: x.tag_name.lower())
    return summaries


@router.delete("/tags/{tag_name}")
def delete_tag(tag_name: str) -> dict[str, object]:
    clean = tag_name.strip().lstrip("#")
    if not clean:
        raise HTTPException(status_code=422, detail="tag_name cannot be empty")

    like = f'%"{clean}"%'
    now_ts = now_db_timestamp()

    updated_todos = 0
    updated_memos = 0

    with db() as conn:
        conn.execute("DELETE FROM tag_configs WHERE tag_name = ?", (clean,))

        todo_rows = conn.execute(
            "SELECT id, tags_json FROM todos WHERE tags_json LIKE ?",
            (like,),
        ).fetchall()
        for row in todo_rows:
            tags = [t for t in tags_from_json(row["tags_json"]) if t != clean]
            conn.execute(
                "UPDATE todos SET tags_json = ?, updated_at = ? WHERE id = ?",
                (tags_to_json(tags), now_ts, row["id"]),
            )
            updated_todos += 1

        memo_rows = conn.execute(
            "SELECT id, tags_json FROM memos WHERE tags_json LIKE ?",
            (like,),
        ).fetchall()
        for row in memo_rows:
            tags = [t for t in tags_from_json(row["tags_json"]) if t != clean]
            conn.execute(
                "UPDATE memos SET tags_json = ?, updated_at = ? WHERE id = ?",
                (tags_to_json(tags), now_ts, row["id"]),
            )
            updated_memos += 1

    return {"deleted": True, "tag_name": clean, "updated_todos": updated_todos, "updated_memos": updated_memos}


@router.post("/folders", response_model=Folder, status_code=201)
def create_folder(payload: FolderCreate) -> Folder:
    created_at = now_db_timestamp()
    icon = (payload.icon or "").strip() or "folder"
    color_var = (payload.color_var or "").strip() or None
    with db() as conn:
        cur = conn.execute(
            "INSERT INTO folders (name, color_var, icon, created_at) VALUES (?, ?, ?, ?)",
            (payload.name, color_var, icon, created_at),
        )
        folder_id = int(cur.lastrowid)
        row = conn.execute("SELECT id, name, color_var, icon, created_at FROM folders WHERE id = ?", (folder_id,)).fetchone()
        assert row is not None

    return Folder(
        id=row["id"],
        name=row["name"],
        color_var=row["color_var"],
        icon=row["icon"],
        created_at=_dt_from_db(row["created_at"]) or _utcnow(),
    )


@router.patch("/folders/{folder_id}", response_model=Folder)
def update_folder(folder_id: int, payload: FolderUpdate) -> Folder:
    with db() as conn:
        updates: list[str] = []
        params: list[object] = []
        fields = payload.model_fields_set

        if "name" in fields:
            if payload.name is None:
                raise HTTPException(status_code=422, detail="name cannot be null")
            updates.append("name = ?")
            params.append(payload.name)

        if "color_var" in fields:
            color_var = (payload.color_var or "").strip() or None
            updates.append("color_var = ?")
            params.append(color_var)

        if "icon" in fields:
            icon = (payload.icon or "").strip() or None
            updates.append("icon = ?")
            params.append(icon)

        if not updates:
            raise HTTPException(status_code=400, detail="No fields to update")

        params.append(folder_id)
        curr = conn.execute(f"UPDATE folders SET {', '.join(updates)} WHERE id = ?", params)
        if curr.rowcount == 0:
            raise HTTPException(status_code=404, detail="Folder not found")
        row = conn.execute("SELECT id, name, color_var, icon, created_at FROM folders WHERE id = ?", (folder_id,)).fetchone()
        assert row is not None

    return Folder(
        id=row["id"],
        name=row["name"],
        color_var=row["color_var"],
        icon=row["icon"],
        created_at=_dt_from_db(row["created_at"]) or _utcnow(),
    )


@router.delete("/folders/{folder_id}")
def delete_folder(folder_id: int) -> dict[str, str]:
    with db() as conn:
        # Check if exists
        row = conn.execute("SELECT id FROM folders WHERE id = ?", (folder_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Folder not found")
        
        # NOTE: On delete, linked todos/memos have folder_id set to NULL via DB constraints
        conn.execute("DELETE FROM folders WHERE id = ?", (folder_id,))
    return {"status": "ok"}


app.include_router(router)

# Frontend SPA (mount last so /api and /uploads take precedence)
if frontend_dir.exists():
    app.mount("/", StaticFiles(directory=str(frontend_dir), html=True), name="frontend")
