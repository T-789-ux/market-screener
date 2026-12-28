"""Build Thai stock candles for the static site (run by GitHub Actions).

Thai stocks are screened the same way as crypto: the browser loads candles for each stock and
works out MACD, RSI, EMA, volume and trendlines itself, on every timeframe. Binance serves
candles to the browser directly; Yahoo Finance blocks browser requests, so this job fetches
them and writes:
  web/data/candles-th.json                     {as_of, intervals, symbols: [...]}
  web/data/candles/th-<interval>-<symbol>.json {bars: [[t, o, h, l, c, v], ...]}  closed bars only
Every Thai common stock on TradingView's list is included, not only the most traded ones.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import httpx  # noqa: E402

from app.markets import stocks  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "web" / "data"
BARS = 400  # same as the crypto screener
BKK = timezone(timedelta(hours=7))
DAY_END = (16, 40)  # SET closes at 16:30 after the closing auction
# Yahoo interval and range for each request, and which of our timeframes it feeds.
REQUESTS = {"15m": ("15m", "60d"), "60m": ("60m", "1y"), "1d": ("1d", "2y"), "1wk": ("1wk", "10y")}
FROM = {"15m": "15m", "1h": "60m", "4h": "60m", "1d": "1d", "1w": "1wk"}
INTERVALS = list(FROM)
STEP = {"15m": 900, "1h": 3600, "4h": 4 * 3600}


def _day_end(t: int) -> int:
    d = datetime.fromtimestamp(t, BKK)
    return int(d.replace(hour=DAY_END[0], minute=DAY_END[1], second=0, microsecond=0).timestamp())


def close_time(t: int, interval: str) -> int:
    """When the bar that opens at t is finished."""
    if interval == "1d":
        return _day_end(t)
    if interval == "1w":  # Friday's close of that week
        d = datetime.fromtimestamp(t, BKK)
        return _day_end(t) + (4 - d.weekday()) * 86400
    return min(t + STEP[interval], _day_end(t))


def bucket(t: int, interval: str):
    """Bars with the same bucket belong to one bar of this timeframe. Intraday buckets count from 10:00,
    so 4-hour bars are 10:00 and 14:00 like on SET. Yahoo sometimes adds a stray bar for the latest quote
    (16:30 on hourly, a second bar this week on weekly); it falls into an existing bucket and is merged."""
    d = datetime.fromtimestamp(t, BKK)
    if interval == "1d":
        return d.date()
    if interval == "1w":
        return d.isocalendar()[:2]
    open_ = int(d.replace(hour=10, minute=0, second=0, microsecond=0).timestamp())
    if interval == "4h" and (12, 30) <= (d.hour, d.minute) < (14, 0):
        t = open_ + 4 * 3600  # trades just before the afternoon session count in the 14:00 bar, like TradingView
    return (d.date(), (t - open_) // STEP[interval])


def merge(bars: list, interval: str) -> list:
    out, key = [], None
    for b in bars:
        k = bucket(b[0], interval)
        if k != key:
            out.append(list(b))
            key = k
            if interval in STEP:  # start time of the bucket
                out[-1][0] = int(datetime.fromtimestamp(b[0], BKK).replace(hour=10, minute=0, second=0, microsecond=0)
                                 .timestamp()) + k[1] * STEP[interval]
        else:
            o = out[-1]
            # 4h joins real hourly bars; elsewhere the extra bar is a repeat of the latest quote.
            o[2], o[3], o[4], o[5] = max(o[2], b[2]), min(o[3], b[3]), b[4], o[5] + b[5] if interval == "4h" else max(o[5], b[5])
    return out


def _r(x: float) -> float:
    return float(f"{x:.6g}")


async def fetch(client: httpx.AsyncClient, symbol: str, request: str) -> list | None:
    yi, rng = REQUESTS[request]
    for attempt in range(3):
        try:
            r = await client.get(stocks.YAHOO_URL.format(symbol=symbol), params={"interval": yi, "range": rng},
                                 headers=stocks.UA, timeout=20)
        except httpx.HTTPError:
            r = None
        if r is not None and r.status_code == 200:
            break
        if r is not None and r.status_code == 404:
            return None
        await asyncio.sleep(2 * (attempt + 1))
    else:
        return None
    res = (r.json().get("chart") or {}).get("result") or []
    if not res:
        return None
    q = res[0]["indicators"]["quote"][0]
    ts = res[0].get("timestamp") or []
    if not q.get("open"):  # Yahoo sends an empty quote for a stock with no trades in the range
        return None
    return [[t, o, h, lo, c, v or 0] for t, o, h, lo, c, v in zip(ts, q["open"], q["high"], q["low"], q["close"], q["volume"])
            if None not in (o, h, lo, c)]


def series(raw: dict, interval: str, now: float) -> list:
    bars = merge(raw.get(FROM[interval]) or [], interval)
    if interval in ("1h", "4h") and raw.get("15m"):
        # Yahoo's hourly 10:00 bar has no volume; take volume from 15-minute bars where they reach.
        vol, first = {}, raw["15m"][0][0]
        for b in raw["15m"]:
            k = bucket(b[0], interval)
            vol[k] = vol.get(k, 0) + b[5]
        for b in bars:
            if b[0] >= first and bucket(b[0], interval) in vol:
                b[5] = vol[bucket(b[0], interval)]
    if interval == "15m":  # a flat, empty bar after the close is Yahoo's latest quote, not trading
        bars = [b for b in bars if b[5] or datetime.fromtimestamp(b[0], BKK).hour * 60 + datetime.fromtimestamp(b[0], BKK).minute < 16 * 60 + 30]
    bars = [b for b in bars if close_time(b[0], interval) <= now]  # closed bars only, like crypto
    return [[b[0]] + [_r(x) for x in b[1:5]] + [int(b[5])] for b in bars[-BARS:]]


async def main(limit: int | None):
    t0 = time.time()
    async with httpx.AsyncClient() as client:
        rows = await stocks._tv_rows(client, "th", "1d")
    symbols = [r["symbol"] for r in rows][:limit]
    (OUT / "candles").mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(8)
    done = []

    async with httpx.AsyncClient() as client:
        async def one(sym: str):
            ysym = sym.replace(".", "-") + ".BK"
            async with sem:
                raw = {req: await fetch(client, ysym, req) for req in REQUESTS}
            now = time.time()
            wrote = False
            for iv in INTERVALS:
                bars = series(raw, iv, now)
                if len(bars) < 35:
                    continue
                (OUT / "candles" / f"th-{iv}-{sym}.json").write_text(json.dumps({"bars": bars}, separators=(",", ":")))
                wrote = True
            if wrote:
                done.append(sym)

        await asyncio.gather(*(one(s) for s in symbols))

    order = {s: i for i, s in enumerate(symbols)}
    done.sort(key=order.get)
    meta = {"as_of": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()), "intervals": INTERVALS, "symbols": done}
    (OUT / "candles-th.json").write_text(json.dumps(meta, separators=(",", ":")))
    print(f"th candles: {len(done)} of {len(symbols)} stocks in {time.time() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, help="only the first N stocks by turnover (for testing)")
    asyncio.run(main(ap.parse_args().limit))
