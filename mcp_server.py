from __future__ import annotations

import argparse
import os
from typing import Any

import httpx
from mcp.server.fastmcp import FastMCP


def _base_url() -> str:
    return os.getenv("HOME_TODO_MEMO_BASE_URL", "http://localhost:8088").rstrip("/")


def _api_key() -> str | None:
    value = os.getenv("HOME_TODO_MEMO_API_KEY", "").strip()
    return value or None


async def _request(method: str, path: str, *, params: dict[str, Any] | None = None, json: Any | None = None) -> Any:
    url = f"{_base_url()}{path}"
    headers: dict[str, str] = {}
    api_key = _api_key()
    if api_key:
        headers["X-API-Key"] = api_key

    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.request(method, url, params=params, json=json, headers=headers)

    try:
        data = res.json()
    except Exception:
        data = res.text

    if res.is_error:
        raise RuntimeError(f"API {method} {path} failed ({res.status_code}): {data}")
    return data


def build_server(*, host: str = "127.0.0.1", port: int = 8090) -> FastMCP:
    mcp = FastMCP(
        name="home-todo-memo",
        instructions=(
            "Manage todos and memos via home-todo-memo API. "
            "Deletion is trash-first: call trash_* to move an item to Trash, then restore_* to undo. "
            "Permanent deletion is two-step: call request_delete_* to get confirm_token, "
            "then call confirm_delete_* with that token (items must already be in Trash)."
        ),
        host=host,
        port=port,
    )

    @mcp.tool(description="List todos (optionally filter by completed or search query).")
    async def list_todos(  # noqa: PLR0913
        completed: bool | None = None,
        q: str | None = None,
        trashed: bool = False,
        archived: bool = False,
        limit: int = 100,
        offset: int = 0,
    ) -> Any:
        params: dict[str, Any] = {"limit": limit, "offset": offset}
        if completed is not None:
            params["completed"] = completed
        if q:
            params["q"] = q
        if trashed:
            params["trashed"] = True
        if archived:
            params["archived"] = True
        return await _request("GET", "/api/todos", params=params)

    @mcp.tool(description="Create a todo.")
    async def create_todo(title: str, description: str | None = None, due_at: str | None = None) -> Any:
        payload: dict[str, Any] = {"title": title}
        if description is not None:
            payload["description"] = description
        if due_at is not None:
            payload["due_at"] = due_at
        return await _request("POST", "/api/todos", json=payload)

    @mcp.tool(description="Update a todo (partial update).")
    async def update_todo(  # noqa: PLR0913
        todo_id: int,
        title: str | None = None,
        description: str | None = None,
        completed: bool | None = None,
        due_at: str | None = None,
        pinned: bool | None = None,
        archived: bool | None = None,
    ) -> Any:
        payload: dict[str, Any] = {}
        if title is not None:
            payload["title"] = title
        if description is not None:
            payload["description"] = description
        if completed is not None:
            payload["completed"] = completed
        if due_at is not None:
            payload["due_at"] = due_at
        if pinned is not None:
            payload["pinned"] = pinned
        if archived is not None:
            payload["archived"] = archived
        return await _request("PATCH", f"/api/todos/{todo_id}", json=payload)

    @mcp.tool(description="Move a todo to Trash (soft delete).")
    async def trash_todo(todo_id: int) -> Any:
        return await _request("DELETE", f"/api/todos/{todo_id}")

    @mcp.tool(description="Restore a todo from Trash.")
    async def restore_todo(todo_id: int) -> Any:
        return await _request("POST", f"/api/todos/{todo_id}/restore")

    @mcp.tool(description="Request a deletion confirmation token for a todo (does not delete).")
    async def request_delete_todo(todo_id: int) -> Any:
        url = f"{_base_url()}/api/todos/{todo_id}/permanent"
        headers: dict[str, str] = {}
        api_key = _api_key()
        if api_key:
            headers["X-API-Key"] = api_key

        async with httpx.AsyncClient(timeout=15.0) as client:
            res = await client.delete(url, headers=headers)

        data = res.json()
        if res.status_code != 409 or not isinstance(data, dict) or not data.get("confirm_token"):
            raise RuntimeError(f"Expected 409 confirmation response, got {res.status_code}: {data}")
        return data

    @mcp.tool(description="Confirm deletion of a todo using confirm_token.")
    async def confirm_delete_todo(todo_id: int, confirm_token: str) -> Any:
        return await _request("DELETE", f"/api/todos/{todo_id}/permanent", params={"confirm_token": confirm_token})

    @mcp.tool(description="List memos (optionally search query).")
    async def list_memos(
        q: str | None = None, trashed: bool = False, archived: bool = False, limit: int = 100, offset: int = 0
    ) -> Any:
        params: dict[str, Any] = {"limit": limit, "offset": offset}
        if q:
            params["q"] = q
        if trashed:
            params["trashed"] = True
        if archived:
            params["archived"] = True
        return await _request("GET", "/api/memos", params=params)

    @mcp.tool(description="Create a memo.")
    async def create_memo(title: str | None, content: str, tags: list[str] | None = None) -> Any:
        payload: dict[str, Any] = {"content": content, "tags": tags or []}
        if title is not None:
            payload["title"] = title
        return await _request("POST", "/api/memos", json=payload)

    @mcp.tool(description="Update a memo (partial update).")
    async def update_memo(
        memo_id: int,
        title: str | None = None,
        content: str | None = None,
        tags: list[str] | None = None,
        pinned: bool | None = None,
        archived: bool | None = None,
    ) -> Any:
        payload: dict[str, Any] = {}
        if title is not None:
            payload["title"] = title
        if content is not None:
            payload["content"] = content
        if tags is not None:
            payload["tags"] = tags
        if pinned is not None:
            payload["pinned"] = pinned
        if archived is not None:
            payload["archived"] = archived
        return await _request("PATCH", f"/api/memos/{memo_id}", json=payload)

    @mcp.tool(description="Move a memo to Trash (soft delete).")
    async def trash_memo(memo_id: int) -> Any:
        return await _request("DELETE", f"/api/memos/{memo_id}")

    @mcp.tool(description="Restore a memo from Trash.")
    async def restore_memo(memo_id: int) -> Any:
        return await _request("POST", f"/api/memos/{memo_id}/restore")

    @mcp.tool(description="Request a deletion confirmation token for a memo (does not delete).")
    async def request_delete_memo(memo_id: int) -> Any:
        url = f"{_base_url()}/api/memos/{memo_id}/permanent"
        headers: dict[str, str] = {}
        api_key = _api_key()
        if api_key:
            headers["X-API-Key"] = api_key

        async with httpx.AsyncClient(timeout=15.0) as client:
            res = await client.delete(url, headers=headers)

        data = res.json()
        if res.status_code != 409 or not isinstance(data, dict) or not data.get("confirm_token"):
            raise RuntimeError(f"Expected 409 confirmation response, got {res.status_code}: {data}")
        return data

    @mcp.tool(description="Confirm deletion of a memo using confirm_token.")
    async def confirm_delete_memo(memo_id: int, confirm_token: str) -> Any:
        return await _request("DELETE", f"/api/memos/{memo_id}/permanent", params={"confirm_token": confirm_token})

    _ = (
        list_todos,
        create_todo,
        update_todo,
        trash_todo,
        restore_todo,
        request_delete_todo,
        confirm_delete_todo,
        list_memos,
        create_memo,
        update_memo,
        trash_memo,
        restore_memo,
        request_delete_memo,
        confirm_delete_memo,
    )
    return mcp


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="home-todo-memo MCP server")
    parser.add_argument("--transport", choices=["stdio", "sse", "streamable-http"], default="stdio")
    parser.add_argument("--host", default=os.getenv("FASTMCP_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.getenv("FASTMCP_PORT", "8090")))
    return parser.parse_args()


def main() -> None:
    args = _parse_args()
    server = build_server(host=args.host, port=args.port)
    server.run(transport=args.transport)


if __name__ == "__main__":
    main()
