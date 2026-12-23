// Trendline breaks. Same rules as app/trendlines.py (used by the GitHub Action for stocks).
// support: rising line under swing lows, broken by a close below it.
// resistance: falling line over swing highs, broken by a close above it.

export function pivots(vals, lo, hi, k, wantLow) {
  const out = [];
  for (let i = Math.max(lo, k); i < Math.min(hi, vals.length - k); i++) {
    const win = vals.slice(i - k, i + k + 1);
    if (vals[i] === (wantLow ? Math.min(...win) : Math.max(...win))) out.push(i);
  }
  return out;
}

export function findBreak(highs, lows, closes, volumes, kind = "support",
  { lookback = 200, pivot = 3, minTouches = 3, recent = 3, tol = 0.004 } = {}) {
  const n = closes.length;
  if (n < pivot * 2 + recent + 5) return null;
  const support = kind === "support";
  const src = support ? lows : highs;
  const firstRecent = n - recent;
  const pts = pivots(src, n - lookback, firstRecent, pivot, support);
  let best = null, bestScore = null;
  for (let ai = 0; ai < pts.length; ai++) {
    const a = pts[ai];
    for (let bi = ai + 1; bi < pts.length; bi++) {
      const b = pts[bi];
      const slope = (src[b] - src[a]) / (b - a);
      if ((support && slope <= 0) || (!support && slope >= 0)) continue;
      const line = x => src[a] + slope * (x - a);
      const beyond = x => (support ? closes[x] < line(x) : closes[x] > line(x));
      let brk = null;
      for (let x = firstRecent; x < n; x++) if (beyond(x)) { brk = x; break; }
      if (brk === null || !beyond(n - 1)) continue;
      let ok = true;
      for (let x = a; x < brk && ok; x++) {
        ok = support ? closes[x] >= line(x) * (1 - tol) : closes[x] <= line(x) * (1 + tol);
      }
      if (!ok) continue;
      const touches = pts.filter(p => p >= a && Math.abs(src[p] - line(p)) <= tol * line(p)).length;
      if (touches < minTouches) continue;
      const score = [touches, n - 1 - a];
      if (!bestScore || score[0] > bestScore[0] || (score[0] === bestScore[0] && score[1] > bestScore[1])) {
        const now = line(n - 1);
        let volRatio = null;
        if (volumes && brk >= 20) {
          const avg = volumes.slice(brk - 20, brk).reduce((s, v) => s + v, 0) / 20;
          volRatio = avg ? volumes[brk] / avg : null;
        }
        bestScore = score;
        best = { touches, line_len: n - 1 - a, line_now: now, break_pct: (closes[n - 1] - now) / now * 100,
                 bars_since_break: n - 1 - brk, break_vol_ratio: volRatio,
                 start_idx: a, start_val: src[a], slope, break_idx: brk };
      }
    }
  }
  return best;
}

// times (optional) lets the line be drawn on a chart: row._sup_line / row._res_line.
export function trendlineFields(highs, lows, closes, volumes, times) {
  const row = {};
  for (const [name, kind] of [["sup", "support"], ["res", "resistance"]]) {
    const tl = findBreak(highs, lows, closes, volumes, kind) || {};
    row[name === "sup" ? "support_break" : "resistance_break"] = tl.touches ? 1 : 0;
    row[`${name}_touches`] = tl.touches ?? null;
    row[`${name}_length`] = tl.line_len ?? null;
    row[`${name}_break_pct`] = tl.break_pct ?? null;
    row[`${name}_break_vol`] = tl.break_vol_ratio ?? null;
    row[`${name}_bars_since`] = tl.bars_since_break ?? null;
    row[`_${name}_line`] = tl.touches && times
      ? { t0: times[tl.start_idx], v0: tl.start_val, t1: times[times.length - 1], v1: tl.line_now } : null;
  }
  return row;
}

// The best line price is still respecting (not broken), for drawing on a chart.
// support: rising line under swing lows with every close since its first point above it.
// resistance: falling line over swing highs with every close since its first point below it.
export function findActive(highs, lows, closes, kind = "support", { lookback = 200, pivot = 3, minTouches = 3, tol = 0.004 } = {}) {
  const n = closes.length;
  if (n < pivot * 2 + 5) return null;
  const support = kind === "support";
  const src = support ? lows : highs;
  const pts = pivots(src, n - lookback, n, pivot, support);
  let best = null;
  for (let ai = 0; ai < pts.length; ai++) {
    const a = pts[ai];
    for (let bi = ai + 1; bi < pts.length; bi++) {
      const b = pts[bi];
      const slope = (src[b] - src[a]) / (b - a);
      if ((support && slope <= 0) || (!support && slope >= 0)) continue;
      const line = x => src[a] + slope * (x - a);
      let ok = true;
      for (let x = a; x < n && ok; x++) {
        ok = support ? closes[x] >= line(x) * (1 - tol) : closes[x] <= line(x) * (1 + tol);
      }
      if (!ok) continue;
      const touches = pts.filter(p => p >= a && Math.abs(src[p] - line(p)) <= tol * line(p)).length;
      if (touches < minTouches) continue;
      if (!best || touches > best.touches || (touches === best.touches && n - 1 - a > best.line_len)) {
        best = { touches, line_len: n - 1 - a, line_now: line(n - 1), start_idx: a, start_val: src[a], slope };
      }
    }
  }
  return best;
}

// Lines to draw on a chart of `bars` [{t, h, l, c}]: for each kind, the line price just broke
// if there is one, otherwise the line price is still respecting. {sup, res}, each {t0, v0, t1, v1, broken} or null.
export function chartLines(bars) {
  const h = bars.map(b => b.h), l = bars.map(b => b.l), c = bars.map(b => b.c), t = bars.map(b => b.t);
  const out = {};
  for (const [name, kind] of [["sup", "support"], ["res", "resistance"]]) {
    const brk = findBreak(h, l, c, null, kind);
    const tl = brk || findActive(h, l, c, kind);
    out[name] = tl ? { t0: t[tl.start_idx], v0: tl.start_val, t1: t[t.length - 1], v1: tl.line_now, broken: !!brk } : null;
  }
  return out;
}

// Downtrend line (เส้นกด) on RSI 14: a falling line over at least 3 RSI swing highs, broken when RSI
// closes above it within the last 3 bars. RSI moves in points, not percent, so the touch tolerance is wider.
const RSI_TL = { lookback: 120, minTouches: 3, tol: 0.02 };

// rsiVals: RSI per bar (leading nulls allowed). Returns screen fields plus _rsi_line for the chart:
// the line RSI just broke, otherwise the falling line RSI is still under.
export function rsiTrendFields(rsiVals, times) {
  const first = rsiVals.findIndex(v => v != null);
  const r = first < 0 ? [] : rsiVals.slice(first);
  const brk = findBreak(r, r, r, null, "resistance", RSI_TL);
  const tl = brk || findActive(r, r, r, "resistance", RSI_TL);
  const t = times ? times.slice(first) : null;
  return {
    rsi_res_break: brk ? 1 : 0,
    rsi_res_touches: brk ? brk.touches : null,
    rsi_res_bars_since: brk ? brk.bars_since_break : null,
    _rsi_line: tl && t ? { t0: t[tl.start_idx], v0: tl.start_val, t1: t[t.length - 1], v1: tl.line_now, broken: !!brk } : null,
  };
}
