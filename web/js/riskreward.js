// Risk/reward (RR): how far price is from its target compared with how far it is from its stop, for an entry now.
import { findSwings } from "./swings.js";

const ATR_BARS = 14;

// Average true range of the last ATR_BARS bars: the usual size of one bar's move.
function atr(highs, lows, closes) {
  const n = closes.length;
  if (n <= ATR_BARS) return null;
  let sum = 0;
  for (let i = n - ATR_BARS; i < n; i++) sum += Math.max(highs[i], closes[i - 1]) - Math.min(lows[i], closes[i - 1]);
  return sum / ATR_BARS;
}

// Buy setup at `entry`, or null.
// Stop: the latest swing low, which price must not have gone below since. A stop closer than one ATR would be hit by
//   ordinary movement (and make RR look huge), so it is moved out to one ATR.
// Target: the latest swing high above entry. Going back from the newest skips the highs price has already passed;
//   with none left (price at a new high) there is no target, so no RR.
export function longSetup(highs, lows, closes, entry, swings = findSwings(highs, lows)) {
  const range = atr(highs, lows, closes);
  const low = swings.filter(s => s.kind === "low").pop();
  const high = swings.filter(s => s.kind === "high" && s.v > entry).pop();
  if (!range || !low || !high || entry <= low.v) return null;
  for (let i = low.i + 1; i < lows.length; i++) if (lows[i] < low.v) return null;
  const stop = Math.min(low.v, entry - range);
  return { entry, stop, target: high.v, rr: (high.v - entry) / (entry - stop), stop_i: low.i, target_i: high.i };
}

// Sell (short) setup: the same thing upside down. Stop at the latest swing high, target at the latest swing low below entry.
export function shortSetup(highs, lows, closes, entry, swings = findSwings(highs, lows)) {
  const neg = a => a.map(v => -v);
  const s = longSetup(neg(lows), neg(highs), neg(closes), -entry,
    swings.map(w => ({ kind: w.kind === "high" ? "low" : "high", i: w.i, v: -w.v })));
  return s && { ...s, entry, stop: -s.stop, target: -s.target };
}

// rr_long / rr_short with their stop and target prices and the distance to the stop in percent; all null without a setup.
// An entry of null gives none.
// _rr_long / _rr_short: the setup for the chart.
export function riskRewardFields(highs, lows, closes, entry, times) {
  const row = {}, swings = findSwings(highs, lows);
  for (const [side, find] of [["long", longSetup], ["short", shortSetup]]) {
    let s = entry === null ? null : find(highs, lows, closes, entry, swings);
    if (s && (s.stop <= 0 || s.target <= 0)) s = null;
    row[`rr_${side}`] = s ? s.rr : null;
    row[`rr_${side}_stop`] = s ? s.stop : null;
    row[`rr_${side}_target`] = s ? s.target : null;
    row[`rr_${side}_risk_pct`] = s ? Math.abs(entry - s.stop) / entry * 100 : null;
    row[`_rr_${side}`] = s ? { entry, stop: s.stop, target: s.target, rr: s.rr,
                               t_stop: times[s.stop_i], t_target: times[s.target_i], t1: times[times.length - 1] } : null;
  }
  return row;
}
