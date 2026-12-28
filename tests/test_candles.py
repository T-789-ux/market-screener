import asyncio
import importlib.util
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

spec = importlib.util.spec_from_file_location("build_candles", Path(__file__).parent.parent / "scripts" / "build_candles.py")
bc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bc)

BKK = timezone(timedelta(hours=7))


def ts(*a):
    return int(datetime(*a, tzinfo=BKK).timestamp())


def test_4h_bars_start_at_10_and_14_and_the_lunch_bar_joins_14():
    hourly = [[ts(2026, 12, 18, h), 1, 2 + h, 1, h, 10] for h in (10, 11, 12, 13, 14, 15, 16)]
    out = bc.merge(hourly, "4h")
    assert [b[0] for b in out] == [ts(2026, 12, 18, 10), ts(2026, 12, 18, 14)]
    assert out[0][2:] == [14, 1, 12, 30] and out[1][2:] == [18, 1, 16, 40]


def test_stray_latest_quote_bar_is_merged_not_counted():
    weekly = [[ts(2026, 12, 14), 37.3, 37.7, 37.3, 37.5, 200], [ts(2026, 12, 18, 16, 38), 37.6, 37.8, 37.6, 37.6, 50]]
    assert bc.merge(weekly, "1w") == [[ts(2026, 12, 14), 37.3, 37.8, 37.3, 37.6, 200]]
    hourly = [[ts(2026, 12, 18, 16), 1, 2, 1, 1.5, 10], [ts(2026, 12, 18, 16, 30), 1.6, 1.6, 1.6, 1.6, 0]]
    assert len(bc.merge(hourly, "1h")) == 1


def test_close_time():
    assert bc.close_time(ts(2026, 12, 18, 16), "1h") == ts(2026, 12, 18, 16, 40)
    assert bc.close_time(ts(2026, 12, 18, 10), "4h") == ts(2026, 12, 18, 14)
    assert bc.close_time(ts(2026, 12, 18, 10), "1d") == ts(2026, 12, 18, 16, 40)
    assert bc.close_time(ts(2026, 12, 14), "1w") == ts(2026, 12, 18, 16, 40)  # Monday's bar closes on Friday


def test_open_bar_is_dropped():
    raw = {"60m": [[ts(2026, 12, 17, 10) + i * 3600, 1, 2, 1, 1.5, 10] for i in range(7)] +
           [[ts(2026, 12, 18, 10), 1, 2, 1, 1.5, 10], [ts(2026, 12, 18, 11), 1, 2, 1, 1.5, 10]]}
    now = ts(2026, 12, 18, 11, 30)
    assert bc.series(raw, "1h", now)[-1][0] == ts(2026, 12, 18, 10)
    assert bc.series(raw, "4h", now)[-1][0] == ts(2026, 12, 17, 14)


def test_hourly_volume_comes_from_15m_bars():
    raw = {"60m": [[ts(2026, 12, 18, 10), 1, 2, 1, 1.5, 0], [ts(2026, 12, 18, 11), 1.4, 1.6, 1.4, 1.5, 7]],
           "15m": [[ts(2026, 12, 18, 10, m), 1, 2, 1, 1.5, 5] for m in (0, 15, 30, 45)]}
    out = bc.series(raw, "1h", ts(2026, 12, 19))
    assert [b[5] for b in out] == [20, 7]


def test_a_stock_without_trades_is_skipped_not_an_error():
    def reply(_):
        return httpx.Response(200, json={"chart": {"result": [{"meta": {}, "indicators": {"quote": [{}]}}]}})

    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(reply)) as client:
            return await bc.fetch(client, "MVP.BK", "15m")

    assert asyncio.run(go()) is None
