from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Literal


def _parse_bool(value: str) -> bool:
    return value.strip().lower() in {"1", "true", "t", "yes", "y", "on"}


@dataclass(frozen=True)
class TickTickConfig:
    enabled: bool
    direction: Literal["pull", "push", "both"]
    caldav_url: str
    username: str
    password: str


@dataclass(frozen=True)
class SyncResult:
    status: Literal["disabled", "skipped", "not_implemented", "ok"]
    message: str
    pulled: int = 0
    pushed: int = 0


def load_config() -> TickTickConfig:
    enabled = _parse_bool(os.getenv("TICKTICK_ENABLED", "false"))
    direction_raw = os.getenv("TICKTICK_SYNC_DIRECTION", "pull").strip().lower()
    direction: Literal["pull", "push", "both"] = "pull"
    if direction_raw in {"pull", "push", "both"}:
        direction = direction_raw  # type: ignore[assignment]

    return TickTickConfig(
        enabled=enabled,
        direction=direction,
        caldav_url=os.getenv("TICKTICK_CALDAV_URL", "").strip(),
        username=os.getenv("TICKTICK_USERNAME", "").strip(),
        password=os.getenv("TICKTICK_PASSWORD", "").strip(),
    )


def sync_once(*, base_url: str, api_key: str | None, config: TickTickConfig) -> SyncResult:
    if not config.enabled:
        return SyncResult(status="disabled", message="TickTick sync disabled (TICKTICK_ENABLED=false)")

    missing = []
    if not config.caldav_url:
        missing.append("TICKTICK_CALDAV_URL")
    if not config.username:
        missing.append("TICKTICK_USERNAME")
    if not config.password:
        missing.append("TICKTICK_PASSWORD")
    if missing:
        return SyncResult(status="skipped", message=f"TickTick sync skipped (missing: {', '.join(missing)})")

    # TickTick의 CalDAV(VTODO) 동작/엔드포인트/권한은 계정/플랜/설정에 따라 달라질 수 있어,
    # 여기서는 동기화 루프/구조만 제공하고 실제 매핑은 추후 보강합니다.
    _ = (base_url, api_key, config)
    return SyncResult(status="not_implemented", message="TickTick CalDAV sync scaffold only (not implemented yet)")

