"""Saved screens and alert history, kept in a JSON file next to the app (data/store.json)."""
from __future__ import annotations

import json
import os
import threading
import time
import uuid
from pathlib import Path

PATH = Path(os.getenv("SCREENER_DATA", Path(__file__).resolve().parent.parent / "data" / "store.json"))
_lock = threading.Lock()
MAX_ALERTS = 500


def _load() -> dict:
    if PATH.exists():
        return json.loads(PATH.read_text(encoding="utf-8"))
    return {"screens": [], "alerts": [], "last_hits": {}}


def _save(data: dict) -> None:
    PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(PATH)


def list_screens() -> list[dict]:
    with _lock:
        return _load()["screens"]


def save_screen(screen: dict) -> dict:
    with _lock:
        data = _load()
        screen = {**screen, "id": screen.get("id") or uuid.uuid4().hex[:8]}
        data["screens"] = [s for s in data["screens"] if s["id"] != screen["id"]] + [screen]
        _save(data)
        return screen


def delete_screen(screen_id: str) -> bool:
    with _lock:
        data = _load()
        before = len(data["screens"])
        data["screens"] = [s for s in data["screens"] if s["id"] != screen_id]
        data["last_hits"].pop(screen_id, None)
        _save(data)
        return len(data["screens"]) < before


def record_hits(screen_id: str, symbols: list[str]) -> list[str] | None:
    """Store this run's matches. Return the symbols that are new since the last run,
    or None on the first run (so turning on an alert doesn't fire for everything at once)."""
    with _lock:
        data = _load()
        prev = data["last_hits"].get(screen_id)
        data["last_hits"][screen_id] = symbols
        _save(data)
    if prev is None:
        return None
    return [s for s in symbols if s not in set(prev)]


def add_alert(screen: dict, symbols: list[str]) -> dict:
    alert = {"time": time.strftime("%Y-%m-%d %H:%M:%S"), "screen_id": screen["id"],
             "screen": screen["name"], "market": screen["market"], "symbols": symbols}
    with _lock:
        data = _load()
        data["alerts"] = ([alert] + data["alerts"])[:MAX_ALERTS]
        _save(data)
    return alert


def list_alerts(limit: int = 50) -> list[dict]:
    with _lock:
        return _load()["alerts"][:limit]
