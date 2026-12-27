// Regular divergence (ไดเวอร์เจนซ์) between price and RSI 14 or MACD, compared wave by wave (เป็นชุด).
// The indicator is cut into waves that alternate down, up, down… and the latest finished wave is compared with the
// previous wave on the same side:
// bull: price makes a lower low in the second down wave while the indicator's low is higher.
// bear: price makes a higher high in the second up wave while the indicator's high is lower.
// Wave length is never fixed: a wave lasts until the indicator itself turns.

// A wave is {side: "down" | "up", from, to, end}: its bars, and the bar whose close showed that it was over
// (end is null for the wave still running). Waves only depend on bars up to `end`, so they don't change later.

// MACD: one wave is one group of histogram bars on the same side of zero (MACD under Signal = down, over = up).
// A flip counts once the histogram on the new side reaches FLIP of its recent average size, so that a bar or two
// barely across zero doesn't split a wave.
const FLIP = 0.3, FLIP_BARS = 100;
export function macdWaves(hist) {
  const first = hist.findIndex(v => v != null);
  if (first < 0) return [];
  const sideOf = v => (v < 0 ? "down" : "up");
  const waves = [{ side: sideOf(hist[first]), from: first, to: null, end: null }];
  let cross = null; // first bar of the current run on the other side
  for (let i = first + 1; i < hist.length; i++) {
    const cur = waves[waves.length - 1];
    if (sideOf(hist[i]) === cur.side) { cross = null; continue; }
    cross ??= i;
    const past = hist.slice(Math.max(first, i - FLIP_BARS), i);
    const size = past.reduce((s, v) => s + Math.abs(v), 0) / past.length;
    if (Math.abs(hist[i]) < FLIP * size) continue;
    cur.to = cross - 1; cur.end = i;
    waves.push({ side: sideOf(hist[i]), from: cross, to: null, end: null });
    cross = null;
  }
  waves[waves.length - 1].to = hist.length - 1;
  return waves;
}

// RSI: one wave is one move down or up; it is over once RSI has turned back RSI_TURN points from its extreme.
// A down wave covers the bars from the RSI high before it to the bar that ended it, so it holds the whole dip.
const RSI_TURN = 10;
export function rsiWaves(r) {
  const first = r.findIndex(v => v != null);
  if (first < 0) return [];
  const waves = [];
  let lo = first, hi = first, side = null, from = first;
  for (let i = first + 1; i < r.length; i++) {
    if (r[i] < r[lo]) lo = i;
    if (r[i] > r[hi]) hi = i;
    if (side !== "up" && r[i] - r[lo] >= RSI_TURN) {
      if (side) waves.push({ side: "down", from, to: i, end: i });
      side = "up"; from = lo; hi = i;
    } else if (side !== "down" && r[hi] - r[i] >= RSI_TURN) {
      if (side) waves.push({ side: "up", from, to: i, end: i });
      side = "down"; from = hi; lo = i;
    }
  }
  if (side) waves.push({ side, from, to: r.length - 1, end: null });
  return waves;
}

// A signal shows for this many bars after the second wave is over.
const FRESH = 10;

// Compare the last two finished waves on one side. Returns {i0, i1, o0, o1} or null: bar indexes of the price
// extremes (i) and of the indicator extremes (o) of the two waves. `minMove(a, b)` is the smallest indicator
// difference that counts.
export function findDivergence(highs, lows, osc, waves, side, minMove = () => 0) {
  const bull = side === "bull", n = osc.length;
  // Work on lows; for the bear side flip the sign so that highs become lows.
  const sign = bull ? 1 : -1;
  const price = (bull ? lows : highs).map(v => v * sign);
  const ind = osc.map(v => (v == null ? null : v * sign));
  const done = waves.filter(w => w.side === (bull ? "down" : "up") && w.end !== null);
  if (done.length < 2) return null;
  const [w0, w1] = done.slice(-2);
  if (n - 1 - w1.end >= FRESH) return null;
  const lowest = (vals, from, to) => {
    let best = from;
    for (let x = from + 1; x <= to; x++) if (vals[x] < vals[best]) best = x;
    return best;
  };
  const i0 = lowest(price, w0.from, w0.to), i1 = lowest(price, w1.from, w1.to);
  const o0 = lowest(ind, w0.from, w0.to), o1 = lowest(ind, w1.from, w1.to);
  // The second wave's low must be a new low since the first wave began, and still hold now.
  if (lowest(price, w0.from, n - 1) !== i1) return null;
  const move = ind[o1] - ind[o0];
  return move > 0 && move >= minMove(ind[o0], ind[o1]) ? { i0, i1, o0, o1 } : null;
}

// Differences too small to see on a chart don't count: 1 RSI point, or 5% of the MACD value.
const MIN_MOVE = { rsi: () => 1, macd: (a, b) => 0.05 * Math.max(Math.abs(a), Math.abs(b)) };

// rsi_bull_div, rsi_bear_div, macd_bull_div, macd_bear_div, and osc_*_div (either indicator): 1 or 0.
// _divs: the lines for the chart, [{osc, side, price: {t0, v0, t1, v1}, ind: {t0, v0, t1, v1}}].
export function divergenceFields(highs, lows, rsiVals, macdLine, macdHist, times) {
  const row = { _divs: [] };
  const sources = [["rsi", rsiVals, rsiWaves(rsiVals)], ["macd", macdLine, macdWaves(macdHist)]];
  for (const side of ["bull", "bear"]) {
    const src = side === "bull" ? lows : highs;
    for (const [osc, vals, waves] of sources) {
      const d = findDivergence(highs, lows, vals, waves, side, MIN_MOVE[osc]);
      row[`${osc}_${side}_div`] = d ? 1 : 0;
      if (!d) continue;
      row._divs.push({ osc, side, price: { t0: times[d.i0], v0: src[d.i0], t1: times[d.i1], v1: src[d.i1] },
                       ind: { t0: times[d.o0], v0: vals[d.o0], t1: times[d.o1], v1: vals[d.o1] } });
    }
    row[`osc_${side}_div`] = row[`rsi_${side}_div`] || row[`macd_${side}_div`];
  }
  return row;
}
