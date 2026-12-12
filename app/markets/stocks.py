"""Thai (SET/mai) and US stocks.

Indicators come from TradingView's public screener endpoint in one request per market
(about 15 minutes delayed without a TradingView login). Candle history for trendlines
comes from Yahoo Finance, fetched only for stocks that pass the other conditions.
If ALPACA_KEY_ID and ALPACA_SECRET_KEY are set, US prices in the results are replaced
with live prices from Alpaca's free IEX feed.

Both TradingView and Yahoo endpoints are unofficial: fine for personal use, but they can
change without notice.
"""
from __future__ import annotations

import asyncio
import os
import time

import httpx

from ..trendlines import find_break

TV_URL = "https://scanner.tradingview.com/{region}/scan"
YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
ALPACA_URL = "https://data.alpaca.markets/v2/stocks/snapshots"
UA = {"User-Agent": "Mozilla/5.0"}

MARKETS = {
    "th": {"region": "thailand", "exchanges": ["SET"], "yahoo_suffix": ".BK"},
    "us": {"region": "america", "exchanges": ["NASDAQ", "NYSE", "AMEX"], "yahoo_suffix": ""},
}
INTERVALS = ["15m", "1h", "4h", "1d", "1w"]
TV_SUFFIX = {"15m": "|15", "1h": "|60", "4h": "|240", "1d": "", "1w": "|1W"}
YAHOO = {"15m": ("15m", "60d"), "1h": ("60m", "730d"), "4h": ("60m", "730d"), "1d": ("1d", "2y"), "1w": ("1wk", "10y")}
CACHE_SECONDS = 60
MAX_TRENDLINE_STOCKS = 400
SKIP_INDUSTRIES = {"Real Estate Investment Trusts"}

_cache: dict[tuple, tuple[float, object]] = {}


def _cached(key, ttl=CACHE_SECONDS):
    hit = _cache.get(key)
    return hit[1] if hit and time.time() - hit[0] < ttl else None


async def _tv_rows(client: httpx.AsyncClient, market: str, interval: str) -> list[dict]:
    key = ("tv", market, interval)
    if (rows := _cached(key)) is not None:
        return rows
    m, sfx = MARKETS[market], TV_SUFFIX[interval]
    tf = ["close", "change", "volume", "RSI", "MACD.macd", "MACD.signal", "MACD.macd[1]", "MACD.signal[1]", "EMA50", "EMA200"]
    base = ["name", "description", "close", "change", "Value.Traded", "relative_volume_10d_calc",
            "sector", "industry", "typespecs", "exchange", "update_mode"]
    cols = base + [c + sfx for c in tf]
    body = {
        "filter": [
            {"left": "type", "operation": "equal", "right": "stock"},
            {"left": "exchange", "operation": "in_range", "right": m["exchanges"]},
        ],
        "columns": cols,
        "range": [0, 10000],
        "sort": {"sortBy": "Value.Traded", "sortOrder": "desc"},
    }
    r = await client.post(TV_URL.format(region=m["region"]), json=body, headers=UA, timeout=30)
    r.raise_for_status()
    rows = []
    for item in r.json()["data"]:
        d = dict(zip(cols, item["d"]))
        if "common" not in (d["typespecs"] or []) or d["industry"] in SKIP_INDUSTRIES:
            continue
        name = d["name"]
        if market == "th" and (name.endswith("-PF") or name.endswith("IF")):
            continue  # property and infrastructure funds
        g = lambda c: d.get(c + sfx)  # noqa: E731
        close, macd, sig, macd1, sig1 = g("close"), g("MACD.macd"), g("MACD.signal"), g("MACD.macd[1]"), g("MACD.signal[1]")
        cross = None
        if None not in (macd, sig, macd1, sig1):
            above, was = macd > sig, macd1 > sig1
            cross = (2 if not was else 1) if above else (-2 if was else -1)
        rows.append({
            "symbol": name,
            "name": d["description"],
            "sector": d["sector"],
            "price": d["close"],
            "change_pct": d["change"],
            "turnover": d["Value.Traded"],
            "close": close,
            "rsi14": g("RSI"),
            "macd": macd,
            "macd_signal": sig,
            "macd_hist": macd - sig if None not in (macd, sig) else None,
            "macd_pct": macd / close * 100 if macd is not None and close else None,
            "macd_cross": cross,
            "ema50": g("EMA50"),
            "ema200": g("EMA200"),
            "volume_ratio": d["relative_volume_10d_calc"] if interval == "1d" else None,
            "delayed": d["update_mode"] != "streaming",
        })
    _cache[key] = (time.time(), rows)
    return rows


async def _candles(client, symbol: str, interval: str):
    key = ("yahoo", symbol, interval)
    if (c := _cached(key, ttl=300)) is not None:
        return c
    yi, rng = YAHOO[interval]
    r = await client.get(YAHOO_URL.format(symbol=symbol), params={"interval": yi, "range": rng}, headers=UA, timeout=20)
    if r.status_code != 200:
        return None
    res = (r.json().get("chart") or {}).get("result") or []
    if not res:
        return None
    q = res[0]["indicators"]["quote"][0]
    bars = [(h, lo, c, v) for h, lo, c, v in zip(q["high"], q["low"], q["close"], q["volume"]) if None not in (h, lo, c)]
    if interval == "4h":  # Yahoo has no 4h bars: join each 4 hourly bars
        bars = [(max(b[0] for b in g), min(b[1] for b in g), g[-1][2], sum(b[3] or 0 for b in g))
                for g in (bars[i:i + 4] for i in range(len(bars) % 4, len(bars), 4))]
    _cache[key] = (time.time(), bars)
    return bars


async def add_trendlines(market: str, interval: str, rows: list[dict]) -> list[dict]:
    """Fill sup_* / res_* fields from Yahoo candles for up to MAX_TRENDLINE_STOCKS rows."""
    sfx = MARKETS[market]["yahoo_suffix"]
    sem = asyncio.Semaphore(8)
    async with httpx.AsyncClient() as client:
        async def one(row):
            sym = row["symbol"].replace(".", "-") + sfx
            async with sem:
                try:
                    bars = await _candles(client, sym, interval)
                except httpx.HTTPError:
                    bars = None
            if not bars:
                return
            h, lo, c, v = (list(x) for x in zip(*bars))
            for name, kind in (("sup", "support"), ("res", "resistance")):
                tl = find_break(h, lo, c, v, kind=kind) or {}
                row["support_break" if name == "sup" else "resistance_break"] = 1 if tl else 0
                row[f"{name}_touches"] = tl.get("touches")
                row[f"{name}_length"] = tl.get("line_len")
                row[f"{name}_break_pct"] = tl.get("break_pct")
                row[f"{name}_break_vol"] = tl.get("break_vol_ratio")
                row[f"{name}_bars_since"] = tl.get("bars_since_break")
        await asyncio.gather(*(one(r) for r in rows[:MAX_TRENDLINE_STOCKS]))
    return rows


async def live_us_prices(rows: list[dict]) -> None:
    """Overwrite price and change with Alpaca IEX live data, if keys are set."""
    key, secret = os.getenv("ALPACA_KEY_ID"), os.getenv("ALPACA_SECRET_KEY")
    if not (key and secret and rows):
        return
    headers = {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret}
    async with httpx.AsyncClient() as client:
        for i in range(0, len(rows), 200):
            chunk = rows[i:i + 200]
            r = await client.get(ALPACA_URL, headers=headers, timeout=20,
                                 params={"symbols": ",".join(x["symbol"] for x in chunk), "feed": "iex"})
            if r.status_code != 200:
                return
            snaps = r.json()
            for row in chunk:
                s = snaps.get(row["symbol"]) or {}
                price = (s.get("latestTrade") or {}).get("p")
                prev = (s.get("prevDailyBar") or {}).get("c")
                if price:
                    row["price"] = price
                    row["delayed"] = False
                    if prev:
                        row["change_pct"] = (price - prev) / prev * 100


async def screen(market: str, interval: str) -> list[dict]:
    if interval not in INTERVALS:
        raise ValueError(f"interval must be one of {INTERVALS}")
    async with httpx.AsyncClient() as client:
        rows = await _tv_rows(client, market, interval)
    return [dict(r) for r in rows]
