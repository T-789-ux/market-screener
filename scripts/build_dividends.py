"""Build Thai stock dividend history for the static site (run by GitHub Actions).

Yahoo Finance gives each ex-dividend (XD) date and amount, plus monthly closes for yields.
Writes web/data/dividends-th.json: per stock, yearly totals and yields, recent XD dates,
and summary fields used by the screener.
"""
from __future__ import annotations

import asyncio
import json
import sys
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import httpx  # noqa: E402

from app.markets import stocks  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "web" / "data" / "dividends-th.json"
URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}.BK"
UA = {"User-Agent": "Mozilla/5.0"}
YEARS = 10


def _year(ts: int) -> int:
    return datetime.fromtimestamp(ts, timezone(timedelta(hours=7))).year


def summarize(chart: dict, this_year: int) -> dict | None:
    divs = sorted((chart.get("events") or {}).get("dividends", {}).values(), key=lambda d: d["date"])
    if not divs:
        return None
    ts = chart.get("timestamp") or []
    closes = chart["indicators"]["quote"][0]["close"]
    avg_close = defaultdict(list)
    for t, c in zip(ts, closes):
        if c:
            avg_close[_year(t)].append(c)
    by_year = defaultdict(lambda: {"dps": 0.0, "times": 0, "xd": []})
    for d in divs:
        y = by_year[_year(d["date"])]
        y["dps"] += d["amount"]
        y["times"] += 1
        y["xd"].append({"date": time.strftime("%Y-%m-%d", time.gmtime(d["date"] + 7 * 3600)), "amount": round(d["amount"], 4)})
    years = []
    for y in range(this_year - YEARS, this_year + 1):  # 10 full years + this year
        v = by_year.get(y)
        px = avg_close.get(y)
        avg = sum(px) / len(px) if px else None
        dps = round(v["dps"], 4) if v else 0
        years.append({"year": y, "dps": dps, "times": v["times"] if v else 0, "xd": v["xd"] if v else [],
                      "yield": round(dps / avg * 100, 2) if avg and dps else 0})
    full = [y for y in years if y["year"] < this_year]  # finished years only
    last5 = full[-5:]
    last_xd = divs[-1]
    days = (time.time() - last_xd["date"]) / 86400
    return {
        "years": years,
        "recent": [{"date": time.strftime("%Y-%m-%d", time.gmtime(d["date"] + 7 * 3600)), "amount": round(d["amount"], 4)}
                   for d in divs[-12:]][::-1],
        "div_avg_yield_5y": round(sum(y["yield"] for y in last5) / len(last5), 2) if last5 else None,
        "div_paid_years_10y": sum(1 for y in full if y["dps"] > 0),
        "div_days_since_xd": round(days),
        "div_last_xd": time.strftime("%Y-%m-%d", time.gmtime(last_xd["date"] + 7 * 3600)),
        "div_last_amount": round(last_xd["amount"], 4),
    }


async def main():
    async with httpx.AsyncClient() as client:
        rows = await stocks._tv_rows(client, "th", "1d")
        # Stocks that paid anything in the last year, plus the most traded ones.
        syms = [r["symbol"] for r in rows if (r.get("div_yield") or 0) > 0 or rows.index(r) < 200]
        this_year = _year(int(time.time()))
        sem = asyncio.Semaphore(8)
        out = {}

        async def one(sym):
            async with sem:
                try:
                    r = await client.get(URL.format(symbol=sym.replace(".", "-")), headers=UA, timeout=20,
                                         params={"range": f"{YEARS + 2}y", "interval": "1mo", "events": "div"})
                except httpx.HTTPError:
                    return
            if r.status_code != 200:
                return
            res = (r.json().get("chart") or {}).get("result") or []
            if res and (s := summarize(res[0], this_year)):
                out[sym] = s

        await asyncio.gather(*(one(s) for s in syms))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"as_of": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()), "count": len(out),
                               "symbols": out}, ensure_ascii=False, separators=(",", ":")))
    print(f"dividends: {len(out)} of {len(syms)} Thai stocks", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
