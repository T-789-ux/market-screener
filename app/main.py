from __future__ import annotations

import time
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .conditions import FIELDS, Condition, matches, matches_quick
from .markets import crypto
from .presets import PRESETS
from .sample_data import SAMPLE

app = FastAPI(title="Market Screener")

MARKETS = {
    "crypto": {"label": "Crypto - Binance USDT (live)", "intervals": crypto.INTERVALS},
    "sample": {"label": "Sample - Thai stocks, 11 Dec 2026 close", "intervals": ["1d"]},
    # Step 3: "th" (SET/mai, delayed) and "us" (Alpaca IEX, live)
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


@app.post("/api/screen")
async def screen(req: ScreenRequest):
    started = time.time()
    if req.market == "sample":
        rows = SAMPLE
    elif req.market == "crypto":
        try:
            rows = await crypto.screen(req.interval, lambda r: matches_quick(r, req.conditions))
        except ValueError as e:
            raise HTTPException(400, str(e))
    else:
        raise HTTPException(404, f"Unknown market {req.market}")
    hits = [r for r in rows if matches(r, req.conditions)]
    if req.sort:
        hits.sort(key=lambda r: (r.get(req.sort) is None, -(r.get(req.sort) or 0)))
    return {"market": req.market, "interval": req.interval, "scanned": len(rows),
            "count": len(hits), "rows": hits, "seconds": round(time.time() - started, 1),
            "as_of": time.strftime("%Y-%m-%d %H:%M:%S")}


app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True), name="static")
