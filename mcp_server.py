from __future__ import annotations

import argparse
import os
from typing import Any

import httpx
from mcp.server.fastmcp import FastMCP
from mcp.server.auth.provider import AccessToken, TokenVerifier
from mcp.server.auth.settings import AuthSettings


def _base_url() -> str:
    return os.getenv("HOME_TODO_MEMO_BASE_URL", "http://localhost:8088").rstrip("/")


def _api_key() -> str | None:
    value = os.getenv("HOME_TODO_MEMO_API_KEY", "").strip()
    return value or None


def _mcp_bearer_token() -> str | None:
    value = os.getenv("GOORM_MCP_BEARER_TOKEN", "").strip()
    return value or None


def _mcp_public_url(host: str, port: int) -> str:
    value = os.getenv("GOORM_MCP_PUBLIC_URL", "").strip()
    if value:
        return value.rstrip("/")
    # Best-effort default (auth metadata requires a valid URL)
    safe_host = "localhost" if host in {"0.0.0.0", "::"} else host
    return f"http://{safe_host}:{port}"


class _StaticTokenVerifier(TokenVerifier):
    def __init__(self, token: str):
        self._token = token

    async def verify_token(self, token: str) -> AccessToken | None:
        if token != self._token:
            return None
        return AccessToken(token=token, client_id="goorm", scopes=[])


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
    token = _mcp_bearer_token()
    auth: AuthSettings | None = None
    token_verifier: TokenVerifier | None = None
    if token:
        public_url = _mcp_public_url(host, port)
        auth = AuthSettings(
            issuer_url=public_url,
            # Resource URL should point to the MCP endpoint (default: /mcp)
            resource_server_url=f"{public_url}/mcp",
        )
        token_verifier = _StaticTokenVerifier(token)

    mcp = FastMCP(
        name="goorm",
        instructions=(
            "Manage todos and memos in goorm via the API. "
            "Deletion is trash-first: call trash_* to move an item to Trash, then restore_* to undo. "
            "Permanent deletion is two-step: call request_delete_* to get confirm_token, "
            "then call confirm_delete_* with that token (items must already be in Trash)."
        ),
        host=host,
        port=port,
        auth=auth,
        token_verifier=token_verifier,
    )

    @mcp.tool(description="List folders.")
    async def list_folders() -> Any:
        return await _request("GET", "/api/folders")

    @mcp.tool(description="Create a folder.")
    async def create_folder(name: str, color_var: str | None = None, icon: str | None = None) -> Any:
        payload: dict[str, Any] = {"name": name}
        if color_var is not None:
            payload["color_var"] = color_var
        if icon is not None:
            payload["icon"] = icon
        return await _request("POST", "/api/folders", json=payload)

    @mcp.tool(description="Update a folder (partial update).")
    async def update_folder(
        folder_id: int,
        name: str | None = None,
        color_var: str | None = None,
        icon: str | None = None,
    ) -> Any:
        payload: dict[str, Any] = {}
        if name is not None:
            payload["name"] = name
        if color_var is not None:
            payload["color_var"] = color_var
        if icon is not None:
            payload["icon"] = icon
        return await _request("PATCH", f"/api/folders/{folder_id}", json=payload)

    @mcp.tool(description="Delete a folder (items become uncategorized).")
    async def delete_folder(folder_id: int) -> Any:
        return await _request("DELETE", f"/api/folders/{folder_id}")

    @mcp.tool(description="List tags with counts. Tags are created implicitly by assigning them to items.")
    async def list_tags(include_trashed: bool = False, include_archived: bool = False) -> Any:
        params: dict[str, Any] = {}
        if include_trashed:
            params["include_trashed"] = True
        if include_archived:
            params["include_archived"] = True
        return await _request("GET", "/api/tags", params=params)

    @mcp.tool(description="List tag color configs.")
    async def list_tag_configs() -> Any:
        return await _request("GET", "/api/tags/configs")

    @mcp.tool(description="Set a tag color config (creates/updates).")
    async def set_tag_color(tag_name: str, color_var: str) -> Any:
        clean = tag_name.strip().lstrip("#")
        return await _request("POST", "/api/tags/config", json={"tag_name": clean, "color_var": color_var})

    @mcp.tool(description="Delete a tag everywhere (removes from todos/memos + deletes tag config).")
    async def delete_tag(tag_name: str) -> Any:
        clean = tag_name.strip().lstrip("#")
        return await _request("DELETE", f"/api/tags/{clean}")

    @mcp.tool(description="List unified feed items (todos + memos) with filters.")
    async def list_feed(
        types: str | None = None,
        q: str | None = None,
        folder_id: int | None = None,
        tag: str | None = None,
        completed: bool | None = None,
        trashed: bool = False,
        archived: bool = False,
        limit: int = 200,
        offset: int = 0,
    ) -> Any:
        params: dict[str, Any] = {"limit": limit, "offset": offset}
        if types:
            params["types"] = types
        if q:
            params["q"] = q
        if folder_id is not None:
            params["folder_id"] = folder_id
        if tag:
            params["tag"] = tag
        if completed is not None:
            params["completed"] = completed
        if trashed:
            params["trashed"] = True
        if archived:
            params["archived"] = True
        return await _request("GET", "/api/feed", params=params)

    @mcp.tool(description="List todos (optionally filter by completed or search query).")
    async def list_todos(  # noqa: PLR0913
        completed: bool | None = None,
        q: str | None = None,
        folder_id: int | None = None,
        tag: str | None = None,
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
        if folder_id is not None:
            params["folder_id"] = folder_id
        if tag:
            params["tag"] = tag
        if trashed:
            params["trashed"] = True
        if archived:
            params["archived"] = True
        return await _request("GET", "/api/todos", params=params)

    @mcp.tool(description="Get a todo by id.")
    async def get_todo(todo_id: int) -> Any:
        return await _request("GET", f"/api/todos/{todo_id}")

    @mcp.tool(description="Create a todo.")
    async def create_todo(
        title: str,
        description: str | None = None,
        due_at: str | None = None,
        folder_id: int | None = None,
        tags: list[str] | None = None,
    ) -> Any:
        payload: dict[str, Any] = {"title": title}
        if description is not None:
            payload["description"] = description
        if due_at is not None:
            payload["due_at"] = due_at
        if folder_id is not None:
            payload["folder_id"] = folder_id
        if tags is not None:
            payload["tags"] = tags
        return await _request("POST", "/api/todos", json=payload)

    @mcp.tool(description="Update a todo (partial update).")
    async def update_todo(  # noqa: PLR0913
        todo_id: int,
        title: str | None = None,
        description: str | None = None,
        completed: bool | None = None,
        due_at: str | None = None,
        folder_id: int | None = None,
        tags: list[str] | None = None,
        pinned: bool | None = None,
        archived: bool | None = None,
        sort_order: float | None = None,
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
        if folder_id is not None:
            payload["folder_id"] = folder_id
        if tags is not None:
            payload["tags"] = tags
        if pinned is not None:
            payload["pinned"] = pinned
        if archived is not None:
            payload["archived"] = archived
        if sort_order is not None:
            payload["sort_order"] = sort_order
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
        q: str | None = None,
        folder_id: int | None = None,
        tag: str | None = None,
        trashed: bool = False,
        archived: bool = False,
        limit: int = 100,
        offset: int = 0,
    ) -> Any:
        params: dict[str, Any] = {"limit": limit, "offset": offset}
        if q:
            params["q"] = q
        if folder_id is not None:
            params["folder_id"] = folder_id
        if tag:
            params["tag"] = tag
        if trashed:
            params["trashed"] = True
        if archived:
            params["archived"] = True
        return await _request("GET", "/api/memos", params=params)

    @mcp.tool(description="Get a memo by id.")
    async def get_memo(memo_id: int) -> Any:
        return await _request("GET", f"/api/memos/{memo_id}")

    @mcp.tool(description="Create a memo.")
    async def create_memo(
        title: str | None,
        content: str,
        folder_id: int | None = None,
        tags: list[str] | None = None,
    ) -> Any:
        payload: dict[str, Any] = {"content": content, "tags": tags or []}
        if title is not None:
            payload["title"] = title
        if folder_id is not None:
            payload["folder_id"] = folder_id
        return await _request("POST", "/api/memos", json=payload)

    @mcp.tool(description="Update a memo (partial update).")
    async def update_memo(
        memo_id: int,
        title: str | None = None,
        content: str | None = None,
        tags: list[str] | None = None,
        folder_id: int | None = None,
        pinned: bool | None = None,
        archived: bool | None = None,
        sort_order: float | None = None,
    ) -> Any:
        payload: dict[str, Any] = {}
        if title is not None:
            payload["title"] = title
        if content is not None:
            payload["content"] = content
        if tags is not None:
            payload["tags"] = tags
        if folder_id is not None:
            payload["folder_id"] = folder_id
        if pinned is not None:
            payload["pinned"] = pinned
        if archived is not None:
            payload["archived"] = archived
        if sort_order is not None:
            payload["sort_order"] = sort_order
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
        list_folders,
        create_folder,
        update_folder,
        delete_folder,
        list_tags,
        list_tag_configs,
        set_tag_color,
        delete_tag,
        list_feed,
        list_todos,
        get_todo,
        create_todo,
        update_todo,
        trash_todo,
        restore_todo,
        request_delete_todo,
        confirm_delete_todo,
        list_memos,
        get_memo,
        create_memo,
        update_memo,
        trash_memo,
        restore_memo,
        request_delete_memo,
        confirm_delete_memo,
    )
    return mcp


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="goorm MCP server")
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
