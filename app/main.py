from __future__ import annotations

import time
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .conditions import FIELDS, TRENDLINE_FIELDS, Condition, matches, matches_quick, uses
from .markets import crypto, stocks
from .presets import PRESETS

app = FastAPI(title="Market Screener")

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
