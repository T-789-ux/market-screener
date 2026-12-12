"""Binance spot USDT pairs, using the free public market-data API (no key needed)."""
from __future__ import annotations

import asyncio
import time

import httpx

from ..indicators import ema, macd, rsi, volume_ratio
from ..trendlines import find_break

BASE = "https://data-api.binance.vision/api/v3"
INTERVALS = ["15m", "1h", "4h", "1d", "1w"]
KLINES = 400          # enough history for EMA 200
CONCURRENCY = 16
CACHE_SECONDS = 60
# Skip stablecoins and leveraged tokens: they are not useful to screen.
SKIP_BASES = {"USDC", "FDUSD", "TUSD", "USDP", "DAI", "BUSD", "EUR", "AEUR", "EURI", "USD1", "XUSD", "BFUSD", "PAXG", "USDE", "RLUSD", "U", "XAUT"}

_cache: dict[tuple, tuple[float, object]] = {}


async def _get(client: httpx.AsyncClient, path: str, params: dict | None = None, ttl: int = CACHE_SECONDS):
    key = (path, tuple(sorted((params or {}).items())))
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    r = await client.get(f"{BASE}/{path}", params=params, timeout=20)
    r.raise_for_status()
    data = r.json()
    _cache[key] = (time.time(), data)
    return data


async def _symbols(client) -> dict[str, str]:
    info = await _get(client, "exchangeInfo", {"permissions": "SPOT"}, ttl=3600)
    out = {}
    for s in info["symbols"]:
        base = s["baseAsset"]
        if s["quoteAsset"] != "USDT" or s["status"] != "TRADING" or base in SKIP_BASES or "USD" in base:
            continue
        if base.endswith(("UP", "DOWN", "BULL", "BEAR")) and len(base) > 4:
            continue
        out[s["symbol"]] = base
    return out


def _row_from_klines(base: str, ticker: dict, kl: list) -> dict:
    now_ms = time.time() * 1000
    closed = [k for k in kl if k[6] < now_ms]  # indicators use closed bars only
    highs = [float(k[2]) for k in closed]
    lows = [float(k[3]) for k in closed]
    closes = [float(k[4]) for k in closed]
    vols = [float(k[5]) for k in closed]
    row = _row_from_ticker(base, ticker)
    if len(closes) < 35:
        return row
    m, s, h = macd(closes)
    e50, e200 = ema(closes, 50)[-1], ema(closes, 200)[-1]
    last_close = closes[-1]
    cross = None
    if None not in (m[-1], s[-1], m[-2], s[-2]):
        above, was_above = m[-1] > s[-1], m[-2] > s[-2]
        cross = (2 if not was_above else 1) if above else (-2 if was_above else -1)
    sup = find_break(highs, lows, closes, vols, kind="support")
    res = find_break(highs, lows, closes, vols, kind="resistance")
    row.update({
        "close": last_close,
        "rsi14": rsi(closes)[-1],
        "macd": m[-1],
        "macd_signal": s[-1],
        "macd_hist": h[-1],
        "macd_pct": m[-1] / last_close * 100 if m[-1] is not None else None,
        "macd_cross": cross,
        "ema50": e50,
        "ema200": e200,
        "volume_ratio": volume_ratio(vols),
        "support_break": 1 if sup else 0,
        "resistance_break": 1 if res else 0,
    })
    for name, tl in (("sup", sup), ("res", res)):
        tl = tl or {}
        row.update({
            f"{name}_touches": tl.get("touches"),
            f"{name}_length": tl.get("line_len"),
            f"{name}_break_pct": tl.get("break_pct"),
            f"{name}_break_vol": tl.get("break_vol_ratio"),
            f"{name}_bars_since": tl.get("bars_since_break"),
        })
    return row


def _row_from_ticker(base: str, t: dict) -> dict:
    last, open_ = float(t["lastPrice"]), float(t["openPrice"])
    return {
        "symbol": base,
        "price": last,
        "change_pct": (last - open_) / open_ * 100 if open_ else None,
        "turnover": float(t["quoteVolume"]),
    }


async def screen(interval: str, prefilter) -> list[dict]:
    """Return one row per pair. `prefilter(row)` is tried on the cheap ticker fields first,
    so pairs that already fail (say, on turnover) skip the candle download."""
    if interval not in INTERVALS:
        raise ValueError(f"interval must be one of {INTERVALS}")
    async with httpx.AsyncClient() as client:
        syms = await _symbols(client)
        tickers = await _get(client, "ticker/24hr", {"type": "FULL"}, ttl=15)
        tick = {t["symbol"]: t for t in tickers if t["symbol"] in syms}
        todo = [s for s, t in tick.items() if prefilter(_row_from_ticker(syms[s], t))]
        sem = asyncio.Semaphore(CONCURRENCY)

        async def one(sym):
            async with sem:
                try:
                    kl = await _get(client, "klines", {"symbol": sym, "interval": interval, "limit": KLINES})
                except httpx.HTTPError:
                    return None
            return _row_from_klines(syms[sym], tick[sym], kl)

        rows = await asyncio.gather(*(one(s) for s in todo))
    return [r for r in rows if r]
