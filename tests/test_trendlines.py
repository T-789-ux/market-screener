from app.trendlines import find_break


def _support_series(break_at_end=True):
    # Rising zig-zag that bounces off y = 100 + x/2 several times, then closes below it.
    closes, lows, highs = [], [], []
    for x in range(80):
        line = 100 + x / 2
        bump = 0 if x % 10 == 0 else 3 + (x % 10 < 5) * (x % 5) - (x % 10 >= 5) * (x % 5 - 4)
        c = line + bump
        closes.append(c); lows.append(c if x % 10 == 0 else c - 0.5); highs.append(c + 0.5)
    if break_at_end:
        for x in (78, 79):
            line = 100 + x / 2
            closes[x] = lows[x] = line - 2
            highs[x] = line - 1
    return highs, lows, closes


def test_finds_support_break():
    h, l, c = _support_series(True)
    r = find_break(h, l, c, kind="support")
    assert r and r["touches"] >= 3 and r["break_pct"] < 0


def test_no_break_when_price_holds():
    h, l, c = _support_series(False)
    assert find_break(h, l, c, kind="support") is None
