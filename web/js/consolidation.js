// Consolidation (คอนโซลิเดชัน / พักตัวในกรอบ): price has been moving sideways inside a box up to the latest closed bar.

// Shortest and longest box looked for. Screens set their own minimum with "cons_bars >= N".
export const MIN_BARS = 10, MAX_BARS = 200;
// Choppiness Index at or above this is the usual reading for a sideways market. It compares how far the bars travelled
// in total with the height of the box, so it fits any coin or stock and any box length.
const MIN_CHOP = 61.8;
// Price must go from one edge of the box to the other and back: at least this many visits, taking turns, to the
// top and bottom quarter of the box. A slow trend or a single dip doesn't.
const MIN_VISITS = 4, EDGE = 0.25;

function edgeVisits(highs, lows, from, top, bottom) {
  const edge = (top - bottom) * EDGE;
  let visits = 0, side = null;
  for (let i = from; i < highs.length; i++) {
    const up = highs[i] >= top - edge, down = lows[i] <= bottom + edge;
    if (up === down) continue; // in the middle, or one bar across the whole box
    const now = up ? "top" : "bottom";
    if (now !== side) { visits++; side = now; }
  }
  return visits;
}

// The longest box of MIN_BARS to MAX_BARS bars ending at the last bar, or null: {from, top, bottom, chop}.
export function findConsolidation(highs, lows, closes) {
  const n = closes.length;
  let top = -Infinity, bottom = Infinity, travelled = 0, best = null;
  // Box of the bars before the last one: a last close outside it is a breakout, not a consolidation.
  let prevTop = -Infinity, prevBottom = Infinity;
  for (let from = n - 1; from >= 1 && n - from <= MAX_BARS; from--) {
    top = Math.max(top, highs[from]); bottom = Math.min(bottom, lows[from]);
    if (from < n - 1) { prevTop = Math.max(prevTop, highs[from]); prevBottom = Math.min(prevBottom, lows[from]); }
    travelled += Math.max(highs[from], closes[from - 1]) - Math.min(lows[from], closes[from - 1]); // true range
    const bars = n - from;
    if (bars < MIN_BARS || top <= bottom) continue;
    const chop = 100 * Math.log10(travelled / (top - bottom)) / Math.log10(bars);
    if (chop < MIN_CHOP || closes[n - 1] > prevTop || closes[n - 1] < prevBottom) continue;
    if (edgeVisits(highs, lows, from, top, bottom) >= MIN_VISITS) best = { from, top, bottom, chop };
  }
  return best;
}

// cons_bars: length of the box in bars. cons_width_pct: its height in percent of the bottom. Both null without a box.
// _cons: the box for the chart.
export function consolidationFields(highs, lows, closes, times) {
  const b = findConsolidation(highs, lows, closes), n = closes.length;
  if (!b) return { cons_bars: null, cons_width_pct: null, _cons: null };
  return { cons_bars: n - b.from, cons_width_pct: (b.top - b.bottom) / b.bottom * 100,
           _cons: { t0: times[b.from], t1: times[n - 1], top: b.top, bottom: b.bottom } };
}
