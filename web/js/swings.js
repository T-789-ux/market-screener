// Swing highs and lows (สวิงไฮ/สวิงโล) and how the latest one compares with the one before it.
import { pivots } from "./trendlines.js";

// A swing high is a bar whose high is the highest among the PIVOT bars on each side (a swing low: the lowest low),
// so a swing is confirmed once PIVOT more bars have closed after it.
const PIVOT = 3;

// Swings in time order: [{kind: "high" | "low", i, v}]. Highs and lows always alternate: of several highs with no
// swing low between them only the highest counts, and of several lows only the lowest.
export function findSwings(highs, lows, pivot = PIVOT) {
  const isHigh = new Set(pivots(highs, 0, highs.length, pivot, false));
  const isLow = new Set(pivots(lows, 0, lows.length, pivot, true));
  const out = [];
  const add = (kind, i, v) => {
    const last = out[out.length - 1];
    if (!last || last.kind !== kind) out.push({ kind, i, v });
    else if (kind === "high" ? v > last.v : v < last.v) out[out.length - 1] = { kind, i, v };
  };
  for (let i = 0; i < highs.length; i++) {
    // A bar can be both; take the side opposite to the previous swing first so they keep alternating.
    const order = out.length && out[out.length - 1].kind === "high" ? ["low", "high"] : ["high", "low"];
    for (const kind of order) {
      if (kind === "high" && isHigh.has(i)) add("high", i, highs[i]);
      if (kind === "low" && isLow.has(i)) add("low", i, lows[i]);
    }
  }
  return out;
}

// swing_high_pct / swing_low_pct: latest swing against the previous one of the same kind, in percent
// (above 0 = higher, below 0 = lower, null with fewer than two swings).
// _swing_high / _swing_low: the two swings, for the chart.
export function swingFields(highs, lows, times) {
  const swings = findSwings(highs, lows);
  const row = {};
  for (const kind of ["high", "low"]) {
    const [prev, last] = swings.filter(s => s.kind === kind).slice(-2);
    row[`swing_${kind}_pct`] = last ? (last.v - prev.v) / prev.v * 100 : null;
    row[`_swing_${kind}`] = last ? { t0: times[prev.i], v0: prev.v, t1: times[last.i], v1: last.v } : null;
  }
  return row;
}
