from __future__ import annotations

import json
from datetime import datetime
from typing import Annotated, Any, Literal, Union

from pydantic import BaseModel, Field


class TodoCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    due_at: datetime | None = None
    ticktick_id: str | None = None
    source: str | None = None
    folder_id: int | None = None
    tags: list[str] = Field(default_factory=list, max_length=50)

class FolderCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    color_var: str | None = Field(default=None, max_length=32)
    icon: str | None = Field(default=None, max_length=16)

class FolderUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    color_var: str | None = Field(default=None, max_length=32)
    icon: str | None = Field(default=None, max_length=16)

class Folder(BaseModel):
    id: int
    name: str
    color_var: str | None = None
    icon: str | None = None
    created_at: datetime

class TagConfig(BaseModel):
    tag_name: str
    color_var: str


class TagSummary(BaseModel):
    tag_name: str
    color_var: str | None = None
    total_count: int = 0
    todo_count: int = 0
    memo_count: int = 0

class TodoUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    completed: bool | None = None
    due_at: datetime | None = None
    ticktick_id: str | None = None
    source: str | None = None
    folder_id: int | None = None
    tags: list[str] | None = None
    pinned: bool | None = None
    sort_order: float | None = None
    archived: bool | None = None


class Todo(BaseModel):
    id: int
    title: str
    description: str | None
    completed: bool
    due_at: datetime | None
    ticktick_id: str | None
    source: str
    folder_id: int | None
    tags: list[str]
    pinned: bool = False
    sort_order: float | None = None
    archived_at: datetime | None = None
    deleted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class MemoCreate(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    content: str = Field(min_length=1)
    tags: list[str] = Field(default_factory=list, max_length=50)
    folder_id: int | None = None


class MemoUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    content: str | None = None
    tags: list[str] | None = None
    folder_id: int | None = None
    pinned: bool | None = None
    sort_order: float | None = None
    archived: bool | None = None


class Memo(BaseModel):
    id: int
    title: str | None
    content: str
    tags: list[str]
    folder_id: int | None
    pinned: bool = False
    sort_order: float | None = None
    archived_at: datetime | None = None
    deleted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class FeedTodo(Todo):
    type: Literal["todo"] = "todo"


class FeedMemo(Memo):
    type: Literal["memo"] = "memo"


FeedItem = Annotated[Union[FeedTodo, FeedMemo], Field(discriminator="type")]


def tags_to_json(tags: list[str]) -> str:
    return json.dumps(tags, ensure_ascii=False)


def tags_from_json(value: str | None) -> list[str]:
    if not value:
        return []
    try:
        parsed: Any = json.loads(value)
    except json.JSONDecodeError:
        return []
    if isinstance(parsed, list):
        return [str(x) for x in parsed]
    return []


class ConfirmationRequired(BaseModel):
    confirmation_required: bool = True
    entity_type: str
    entity_id: int
    confirm_token: str
    expires_at: datetime


class DeleteResult(BaseModel):
    deleted: bool


class TrashResult(BaseModel):
    trashed: bool


class RestoreResult(BaseModel):
    restored: bool
