from __future__ import annotations

import logging
import os
import signal
import threading
import time

from ticktick import load_config, sync_once


def _parse_int(value: str, default: int) -> int:
    try:
        return int(value.strip())
    except ValueError:
        return default


def main() -> None:
    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(message)s",
    )
    log = logging.getLogger("worker")

    base_url = os.getenv("APP_BASE_URL", "http://app:8000").rstrip("/")
    api_key = os.getenv("APP_API_KEY") or None
    interval = max(30, _parse_int(os.getenv("SYNC_INTERVAL_SECONDS", "300"), 300))

    stop_event = threading.Event()

    def _stop(*_: object) -> None:
        stop_event.set()

    signal.signal(signal.SIGINT, _stop)
    signal.signal(signal.SIGTERM, _stop)

    log.info("Worker started (base_url=%s, interval=%ss)", base_url, interval)

    while not stop_event.is_set():
        try:
            config = load_config()
            result = sync_once(base_url=base_url, api_key=api_key, config=config)
            log.info("TickTick sync: %s - %s", result.status, result.message)
        except Exception:
            log.exception("TickTick sync failed")

        stop_event.wait(interval)

    log.info("Worker stopped")


if __name__ == "__main__":
    main()

