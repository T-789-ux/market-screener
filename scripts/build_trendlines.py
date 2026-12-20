"""Build US stock trendline data for the static site (run by GitHub Actions).

Yahoo Finance blocks browser requests, so candles for stocks are fetched here and written to:
  web/data/trendlines-<market>-<interval>.json   trendline fields for each stock
  web/data/candles/<market>-<interval>-<symbol>.json   candles and trendlines for the charts,
      for every stock that broke a line on any timeframe, and for every stock on 1h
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
TOP = {"us": 600}  # Thai stocks use scripts/build_candles.py and are screened in the browser
INTERVALS = ["1h", "1d", "1w"]
CHART_BARS = 300
ALL_CHARTS_INTERVAL = "1h"
FIELDS = ["support_break", "resistance_break"] + [f"{k}_{f}" for k in ("sup", "res")
                                                  for f in ("touches", "length", "break_pct", "break_vol", "bars_since")]


def _r(x):
    return round(x, 6) if isinstance(x, float) else x


async def build_market(market: str):
    async with httpx.AsyncClient() as client:
        base = await stocks._tv_rows(client, market, "1d")
    base = base[:TOP[market]]  # already sorted by turnover
    stocks.MAX_TRENDLINE_STOCKS = len(base)
    by_iv = {}
    for iv in INTERVALS:
        t = time.time()
        rows = [dict(r) for r in base]
        await stocks.add_trendlines(market, iv, rows)
        by_iv[iv] = {r["symbol"]: r for r in rows if "support_break" in r}
        data = {s: {f: _r(r.get(f)) for f in FIELDS} for s, r in by_iv[iv].items()}
        out = {"as_of": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()), "count": len(data), "symbols": data}
        (OUT / f"trendlines-{market}-{iv}.json").write_text(json.dumps(out, separators=(",", ":")))
        print(f"{market} {iv}: {len(data)} stocks in {time.time() - t:.0f}s", flush=True)

    # Candles for charts: every stock with a break on any timeframe, all timeframes,
    # plus every stock on ALL_CHARTS_INTERVAL (screens can ask for trendlines drawn there).
    broke = {s for rows in by_iv.values() for s, r in rows.items() if r["support_break"] or r["resistance_break"]}
    (OUT / "candles").mkdir(exist_ok=True)
    for iv, rows in by_iv.items():
        for s in (set(rows) if iv == ALL_CHARTS_INTERVAL else broke):
            r = rows.get(s)
            if not r:
                continue
            chart = {"bars": [[b[0]] + [_r(x) for x in b[1:]] for b in r["_bars"][-CHART_BARS:]],
                     "sup": r.get("_sup_line"), "res": r.get("_res_line")}
            (OUT / "candles" / f"{market}-{iv}-{s}.json").write_text(json.dumps(chart, separators=(",", ":")))
    print(f"{market}: chart files for {len(broke)} stocks", flush=True)


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for market in TOP:
        await build_market(market)


if __name__ == "__main__":
    asyncio.run(main())
