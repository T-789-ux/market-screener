"""Background loop that re-runs every saved screen with alerts on, and reports new matches.

New matches are added to the page's alert list, and also sent to Telegram if
TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set.
"""
from __future__ import annotations

import asyncio
import logging
import os
import time

import httpx

from . import store

log = logging.getLogger("alerts")
CHECK_EVERY = int(os.getenv("ALERT_CHECK_SECONDS", "300"))


async def send_telegram(text: str) -> bool:
    token, chat = os.getenv("TELEGRAM_BOT_TOKEN"), os.getenv("TELEGRAM_CHAT_ID")
    if not (token and chat):
        return False
    async with httpx.AsyncClient() as client:
        r = await client.post(f"https://api.telegram.org/bot{token}/sendMessage",
                              json={"chat_id": chat, "text": text}, timeout=15)
        return r.status_code == 200


async def check_once(run_screen) -> list[dict]:
    """`run_screen(screen_dict)` returns the screen's result rows."""
    fired = []
    for s in store.list_screens():
        if not s.get("alert"):
            continue
        try:
            rows = await run_screen(s)
        except Exception as e:  # one broken screen should not stop the others
            log.warning("alert screen %s failed: %s", s.get("name"), e)
            continue
        new = store.record_hits(s["id"], [r["symbol"] for r in rows])
        if new:
            alert = store.add_alert(s, new)
            fired.append(alert)
            try:
                await send_telegram(f"{s['name']} ({s['market']}, {s['interval']})\nNew: {', '.join(new)}")
            except httpx.HTTPError as e:
                log.warning("telegram failed: %s", e)
    return fired


async def loop(run_screen):
    while True:
        started = time.time()
        await check_once(run_screen)
        await asyncio.sleep(max(10, CHECK_EVERY - (time.time() - started)))
