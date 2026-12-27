// Regular divergence (ไดเวอร์เจนซ์) between price swings and RSI 14 or the MACD line.
// bull: price makes a lower swing low while the indicator makes a higher low.
// bear: price makes a higher swing high while the indicator makes a lower high.
import { findSwings } from "./swings.js";

// near: the indicator's own turn may sit this many bars either side of the price swing.
// minGap/maxGap: bars between the two swings. recent: the second swing is at most this many bars old
// (it needs 3 closed bars after it to be confirmed, so a signal shows for about 8 bars).
const RULES = { near: 3, minGap: 5, maxGap: 60, recent: 10 };

// The latest divergence on one side, or null: {i0, i1, o0, o1}, bar indexes of the two price swings (i)
// and of the indicator's turns next to them (o). `minMove(a, b)` is the smallest indicator difference that counts.
export function findDivergence(highs, lows, osc, side, minMove = () => 0, swings = findSwings(highs, lows)) {
  const { near, minGap, maxGap, recent } = RULES;
  const bull = side === "bull", n = highs.length;
  // Work on lows; for the bear side flip the sign so that highs become lows.
  const sign = bull ? 1 : -1;
  const price = (bull ? lows : highs).map(v => v * sign);
  const ind = osc.map(v => (v == null ? null : v * sign));
  const pts = swings.filter(s => s.kind === (bull ? "low" : "high")).map(s => s.i);
  const b = pts[pts.length - 1];
  if (b === undefined || n - 1 - b > recent) return null;
  for (let x = b + 1; x < n; x++) if (price[x] < price[b]) return null; // price has already gone past the swing

  const turn = i => {
    let best = null;
    for (let x = Math.max(0, i - near); x <= Math.min(n - 1, i + near); x++) {
      if (ind[x] == null) return null;
      if (best === null || ind[x] < ind[best]) best = x;
    }
    return best;
  };
  // Nothing between the two points may go below the straight line that joins them.
  const clear = (vals, x0, x1) => {
    const slope = (vals[x1] - vals[x0]) / (x1 - x0);
    for (let x = x0 + 1; x < x1; x++) if (vals[x] < vals[x0] + slope * (x - x0)) return false;
    return true;
  };
  const o1 = turn(b);
  if (o1 === null) return null;
  for (let k = pts.length - 2; k >= 0 && b - pts[k] <= maxGap; k--) {
    const a = pts[k];
    if (b - a < minGap || price[b] >= price[a]) continue;
    const o0 = turn(a);
    if (o0 === null || o0 >= o1) continue;
    const move = ind[o1] - ind[o0];
    if (move <= 0 || move < minMove(ind[o0], ind[o1])) continue;
    if (clear(price, a, b) && clear(ind, o0, o1)) return { i0: a, i1: b, o0, o1 };
  }
  return null;
}

// Differences too small to see on a chart don't count: 1 RSI point, or 5% of the MACD value.
const MIN_MOVE = { rsi: () => 1, macd: (a, b) => 0.05 * Math.max(Math.abs(a), Math.abs(b)) };

// rsi_bull_div, rsi_bear_div, macd_bull_div, macd_bear_div, and osc_*_div (either indicator): 1 or 0.
// _divs: the lines for the chart, [{osc, side, price: {t0, v0, t1, v1}, ind: {t0, v0, t1, v1}}].
export function divergenceFields(highs, lows, rsiVals, macdLine, times) {
  const row = { _divs: [] };
  const swings = findSwings(highs, lows);
  for (const side of ["bull", "bear"]) {
    const src = side === "bull" ? lows : highs;
    for (const [osc, vals] of [["rsi", rsiVals], ["macd", macdLine]]) {
      const d = findDivergence(highs, lows, vals, side, MIN_MOVE[osc], swings);
      row[`${osc}_${side}_div`] = d ? 1 : 0;
      if (!d) continue;
      row._divs.push({ osc, side, price: { t0: times[d.i0], v0: src[d.i0], t1: times[d.i1], v1: src[d.i1] },
                       ind: { t0: times[d.o0], v0: vals[d.o0], t1: times[d.o1], v1: vals[d.o1] } });
    }
    row[`osc_${side}_div`] = row[`rsi_${side}_div`] || row[`macd_${side}_div`];
  }
  return row;
}
