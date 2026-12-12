"""Find a trendline that price has just closed through.

support:    a rising line drawn under swing lows; a break is a close below it.
resistance: a falling line drawn over swing highs; a break is a close above it.

The line must be touched by at least `min_touches` swing points, closes must respect it
from its first point until the break, the break must be within the last `recent` bars,
and the latest close must still be on the far side.
"""
from __future__ import annotations


def _pivots(vals: list[float], lo: int, hi: int, k: int, want_low: bool) -> list[int]:
    out = []
    for i in range(max(lo, k), min(hi, len(vals) - k)):
        win = vals[i - k:i + k + 1]
        if vals[i] == (min(win) if want_low else max(win)):
            out.append(i)
    return out


def find_break(highs, lows, closes, volumes=None, kind="support", lookback=200, pivot=3,
               min_touches=3, recent=3, tol=0.004):
    n = len(closes)
    if n < pivot * 2 + recent + 5:
        return None
    support = kind == "support"
    src = lows if support else highs
    first_recent = n - recent
    pts = _pivots(src, n - lookback, first_recent, pivot, want_low=support)
    best = None
    for ai, a in enumerate(pts):
        for b in pts[ai + 1:]:
            slope = (src[b] - src[a]) / (b - a)
            if (support and slope <= 0) or (not support and slope >= 0):
                continue

            def line(x, a=a, slope=slope):
                return src[a] + slope * (x - a)

            # Break: first recent bar that closes beyond the line, and the last close still beyond.
            def beyond(x):
                return closes[x] < line(x) if support else closes[x] > line(x)

            brk = next((x for x in range(first_recent, n) if beyond(x)), None)
            if brk is None or not beyond(n - 1):
                continue
            # Closes respect the line from its first point up to the break.
            ok = all(
                (closes[x] >= line(x) * (1 - tol)) if support else (closes[x] <= line(x) * (1 + tol))
                for x in range(a, brk)
            )
            if not ok:
                continue
            touches = sum(1 for p in pts if p >= a and abs(src[p] - line(p)) <= tol * line(p))
            if touches < min_touches:
                continue
            score = (touches, n - 1 - a)
            if best is None or score > best[0]:
                now = line(n - 1)
                vol_ratio = None
                if volumes and brk >= 20:
                    avg = sum(volumes[brk - 20:brk]) / 20
                    vol_ratio = volumes[brk] / avg if avg else None
                best = (score, {
                    "touches": touches,
                    "line_len": n - 1 - a,
                    "line_now": now,
                    "break_pct": (closes[-1] - now) / now * 100,
                    "bars_since_break": n - 1 - brk,
                    "break_vol_ratio": vol_ratio,
                    "start_idx": a,
                    "start_val": src[a],
                    "slope": slope,
                    "break_idx": brk,
                })
    return best[1] if best else None
