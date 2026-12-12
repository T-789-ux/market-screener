from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .conditions import FIELDS, Condition, matches
from .sample_data import SAMPLE

app = FastAPI(title="Market Screener")

MARKETS = {
    "sample": "Sample data (Thai stocks, 11 Dec 2026 close)",
    # Added in later steps:
    # "crypto": "Crypto - Binance USDT (live)",
    # "th": "Thai stocks - SET/mai (delayed)",
    # "us": "US stocks - Alpaca IEX (live)",
}


class ScreenRequest(BaseModel):
    market: str
    conditions: list[Condition] = []


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/meta")
def meta():
    return {"markets": MARKETS, "fields": FIELDS}


@app.post("/api/screen")
def screen(req: ScreenRequest):
    if req.market not in MARKETS:
        raise HTTPException(404, f"Unknown market {req.market}")
    rows = SAMPLE
    hits = [r for r in rows if matches(r, req.conditions)]
    return {"market": req.market, "count": len(hits), "rows": hits}


app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True), name="static")
