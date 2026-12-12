"""Build stock trendline data for the static site (run by GitHub Actions).

Yahoo Finance blocks browser requests, so candles for stocks are fetched here and the
trendline results are written to web/data/trendlines-<market>-<interval>.json.
"""
from __future__ import annotations

import asyncio
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import httpx  # noqa: E402

from app.markets import stocks  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "web" / "data"
TOP = {"th": 400, "us": 600}
INTERVALS = ["1h", "1d", "1w"]
FIELDS = ["support_break", "resistance_break"] + [f"{k}_{f}" for k in ("sup", "res")
                                                  for f in ("touches", "length", "break_pct", "break_vol", "bars_since")]


async def build(market: str, interval: str) -> int:
    async with httpx.AsyncClient() as client:
        rows = await stocks._tv_rows(client, market, "1d")
    rows = [dict(r) for r in rows[:TOP[market]]]  # already sorted by turnover
    stocks.MAX_TRENDLINE_STOCKS = len(rows)
    await stocks.add_trendlines(market, interval, rows)
    data = {r["symbol"]: {f: r.get(f) for f in FIELDS} for r in rows if "support_break" in r}
    OUT.mkdir(parents=True, exist_ok=True)
    out = {"as_of": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()), "count": len(data), "symbols": data}
    (OUT / f"trendlines-{market}-{interval}.json").write_text(json.dumps(out, separators=(",", ":")))
    return len(data)


async def main():
    for market in TOP:
        for iv in INTERVALS:
            t = time.time()
            n = await build(market, iv)
            print(f"{market} {iv}: {n} stocks in {time.time() - t:.0f}s", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
