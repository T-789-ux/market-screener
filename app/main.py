from __future__ import annotations

import asyncio
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .conditions import FIELDS, TRENDLINE_FIELDS, Condition, matches, matches_quick, uses
from .markets import crypto, stocks
from . import alerts, store
from .presets import PRESETS


@asynccontextmanager
async def lifespan(app):
    task = None
    if os.getenv("ALERTS_OFF") != "1":
        task = asyncio.create_task(alerts.loop(lambda s: run_screen(ScreenRequest(**s))))
    yield
    if task:
        task.cancel()


app = FastAPI(title="Market Screener", lifespan=lifespan)

MARKETS = {
    "crypto": {"label": "Crypto - Binance USDT (live)", "intervals": crypto.INTERVALS},
    "th": {"label": "Thai stocks - SET/mai (15 min delayed)", "intervals": stocks.INTERVALS},
    "us": {"label": "US stocks - NYSE/Nasdaq (15 min delayed, live with Alpaca key)", "intervals": stocks.INTERVALS},
}


class ScreenRequest(BaseModel):
    market: str
    interval: str = "1d"
    conditions: list[Condition] = []
    sort: str | None = "turnover"


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/meta")
def meta():
    return {"markets": MARKETS, "fields": FIELDS, "presets": PRESETS}


class SavedScreen(ScreenRequest):
    id: str | None = None
    name: str
    alert: bool = False


@app.get("/api/screens")
def get_screens():
    return store.list_screens()


@app.post("/api/screens")
def post_screen(s: SavedScreen):
    if s.market not in MARKETS:
        raise HTTPException(404, f"Unknown market {s.market}")
    return store.save_screen(s.model_dump(mode="json"))


@app.delete("/api/screens/{screen_id}")
def remove_screen(screen_id: str):
    if not store.delete_screen(screen_id):
        raise HTTPException(404, "No such screen")
    return {"ok": True}


@app.get("/api/alerts")
def get_alerts(limit: int = 50):
    return {"alerts": store.list_alerts(limit), "check_every_seconds": alerts.CHECK_EVERY,
            "telegram": bool(os.getenv("TELEGRAM_BOT_TOKEN") and os.getenv("TELEGRAM_CHAT_ID"))}


@app.post("/api/alerts/check")
async def check_alerts_now():
    return {"fired": await alerts.check_once(lambda s: run_screen(ScreenRequest(**s)))}


async def run_screen(req: ScreenRequest) -> list[dict]:
    return (await screen(req))["rows"]


@app.post("/api/screen")
async def screen(req: ScreenRequest):
    started = time.time()
    note = None
    try:
        if req.market == "crypto":
            rows = await crypto.screen(req.interval, lambda r: matches_quick(r, req.conditions))
        elif req.market in stocks.MARKETS:
            rows = await stocks.screen(req.market, req.interval)
            scanned = len(rows)
            needs_tl = uses(req.conditions, req.sort, TRENDLINE_FIELDS)
            if needs_tl:
                # Candle downloads are slow, so only do them for stocks that pass everything else.
                other = [c for c in req.conditions if not uses([c], None, TRENDLINE_FIELDS)]
                rows = [r for r in rows if matches(r, other)]
                if len(rows) > stocks.MAX_TRENDLINE_STOCKS:
                    note = (f"Trendlines checked for the top {stocks.MAX_TRENDLINE_STOCKS} of {len(rows)} stocks by turnover. "
                            "Raise or add a turnover condition to check the rest.")
                rows = await stocks.add_trendlines(req.market, req.interval, rows)
        else:
            raise HTTPException(404, f"Unknown market {req.market}")
    except ValueError as e:
        raise HTTPException(400, str(e))
    hits = [r for r in rows if matches(r, req.conditions)]
    if req.sort:
        hits.sort(key=lambda r: (r.get(req.sort) is None, -(r.get(req.sort) or 0)))
    if req.market == "us":
        await stocks.live_us_prices(hits)
    return {"market": req.market, "interval": req.interval,
            "scanned": scanned if req.market in stocks.MARKETS else len(rows),
            "count": len(hits), "rows": hits, "note": note,
            "seconds": round(time.time() - started, 1), "as_of": time.strftime("%Y-%m-%d %H:%M:%S")}


app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True), name="static")
