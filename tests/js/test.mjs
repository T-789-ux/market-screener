// Run with: node --test tests/js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { ema, macd, macdAlign, rsi, volumeRatio } from "../../web/js/indicators.js";
import { findBreak, rsiTrendFields } from "../../web/js/trendlines.js";
import { FIELDS, GROUPS, groupOf, matches } from "../../web/js/conditions.js";

test("ema seeds with the simple average", () => {
  assert.deepEqual(ema([1, 2, 3, 4], 3), [null, null, 2, 3]);
});

test("rsi of a rising series is 100", () => {
  assert.equal(rsi(Array.from({ length: 30 }, (_, i) => i + 1)).at(-1), 100);
});

test("macd of a rising series is positive", () => {
  const [line, sig] = macd(Array.from({ length: 60 }, (_, i) => i + 1));
  assert.ok(line.at(-1) > 0 && sig.at(-1) !== null);
});

test("macd lines agree with the zero line", () => {
  assert.equal(macdAlign(-2, -1), 1);   // below zero and below signal
  assert.equal(macdAlign(-1, -2), 0);   // below zero but above signal
  assert.equal(macdAlign(2, 1), 1);     // above zero and above signal
  assert.equal(macdAlign(1, 2), 0);     // above zero but below signal
  assert.equal(macdAlign(null, 1), null);
});

test("volume ratio", () => {
  assert.equal(volumeRatio([...Array(20).fill(10), 30]), 3);
});

test("conditions compare to numbers and fields", () => {
  const row = { macd: 0.5, macd_signal: 0.2, price: 10, ema200: 9 };
  const conds = [{ field: "macd", op: ">", value: 0 }, { field: "macd", op: ">", value: "macd_signal" },
                 { field: "price", op: ">", value: "ema200" }];
  assert.ok(matches(row, conds));
  assert.ok(!matches({ ...row, macd: -1 }, conds));
});

test("JS trendlines match the Python version on real BTC 1h candles", () => {
  const kl = JSON.parse(readFileSync(new URL("./btc_1h.json", import.meta.url)));
  // Try many cut-off points so several breaks are compared.
  const py = JSON.parse(execFileSync("python3", ["-I", "-c", `
import json, sys
sys.path.insert(0, ".")
from app.trendlines import find_break
kl = json.load(open("tests/js/btc_1h.json"))
out = []
for end in range(250, len(kl) + 1, 5):
    k = kl[:end]
    h, l, c, v = ([float(x[i]) for x in k] for i in (2, 3, 4, 5))
    out.append([find_break(h, l, c, v, kind=kind) for kind in ("support", "resistance")])
print(json.dumps(out))`]).toString());
  let i = 0, found = 0;
  for (let end = 250; end <= kl.length; end += 5, i++) {
    const k = kl.slice(0, end);
    const [h, l, c, v] = [2, 3, 4, 5].map(j => k.map(x => +x[j]));
    ["support", "resistance"].forEach((kind, j) => {
      const js = findBreak(h, l, c, v, kind), p = py[i][j];
      assert.equal(!!js, !!p, `end=${end} ${kind}`);
      if (js) { found++; assert.equal(js.touches, p.touches); assert.equal(js.line_len, p.line_len); assert.equal(js.start_idx, p.start_idx);
                assert.ok(Math.abs(js.break_pct - p.break_pct) < 1e-9); }
    });
  }
  assert.ok(found > 0, "expected at least one break to compare");
});

import { matchesMulti, neededTimeframes } from "../../web/js/conditions.js";

test("conditions on several timeframes", () => {
  const conds = [
    { field: "macd", op: "<", value: 0, tf: "1d" },
    { field: "support_break", op: "=", value: 1, tf: "1h" },
    { field: "resistance_break", op: "=", value: 1, tf: "1d|1w" },
  ];
  assert.deepEqual(neededTimeframes(conds, "1d"), ["1d", "1h", "1w"]);
  const byTf = { "1d": { macd: -1, resistance_break: 0 }, "1h": { support_break: 1 }, "1w": { resistance_break: 1 } };
  assert.ok(matchesMulti(byTf, conds, "1d"));
  assert.ok(!matchesMulti({ ...byTf, "1w": { resistance_break: 0 } }, conds, "1d"));
  assert.ok(matchesMulti({ "1d": { macd: -1 } }, conds, "1d", true)); // partial: 1h and 1w not loaded yet
});

import { findActive, chartLines } from "../../web/js/trendlines.js";

test("active trendline is respected by every close since its start", () => {
  const kl = JSON.parse(readFileSync(new URL("./btc_1h.json", import.meta.url)));
  let found = 0;
  for (let end = 250; end <= kl.length; end += 10) {
    const k = kl.slice(0, end);
    const [h, l, c] = [2, 3, 4].map(j => k.map(x => +x[j]));
    for (const kind of ["support", "resistance"]) {
      const tl = findActive(h, l, c, kind);
      if (!tl) continue;
      found++;
      assert.ok(tl.touches >= 3 && (kind === "support" ? tl.slope > 0 : tl.slope < 0));
      for (let x = tl.start_idx; x < c.length; x++) {
        const v = tl.start_val + tl.slope * (x - tl.start_idx);
        assert.ok(kind === "support" ? c[x] >= v * 0.996 : c[x] <= v * 1.004, `end=${end} ${kind} x=${x}`);
      }
    }
  }
  assert.ok(found > 0);
  const bars = kl.map(x => ({ t: x[0] / 1000, h: +x[2], l: +x[3], c: +x[4] }));
  const cl = chartLines(bars);
  assert.ok("sup" in cl && "res" in cl);
});

import { barRow } from "../../web/js/bars.js";

test("barRow works out indicators and trendlines from candles", () => {
  const kl = JSON.parse(readFileSync(new URL("./btc_1h.json", import.meta.url)));
  const bars = kl.map(k => ({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }));
  const r = barRow({ symbol: "BTC" }, bars);
  assert.equal(r.close, bars.at(-1).c);
  for (const f of ["rsi14", "macd", "macd_signal", "ema50", "ema200", "volume_ratio"]) assert.equal(typeof r[f], "number", f);
  assert.ok([0, 1].includes(r.support_break) && [0, 1].includes(r.resistance_break));
  assert.deepEqual(barRow({ symbol: "X" }, bars.slice(0, 10)), { symbol: "X" }); // too few bars
});

test("RSI downtrend line break", () => {
  // Three falling RSI peaks on one line (70, 65, 60), dips to 40 in between, then RSI jumps above the line.
  const r = [null, null];
  for (let i = 0; i < 60; i++) {
    const peak = i % 15 === 7 && i < 50;
    r.push(peak ? 70 - (i - 7) / 3 : 40 + (i % 15 === 6 || i % 15 === 8 ? 5 : 0));
  }
  r.push(45, 50, 70);
  const f = rsiTrendFields(r, r.map((_, i) => i));
  assert.equal(f.rsi_res_break, 1);
  assert.ok(f.rsi_res_touches >= 3);
  assert.equal(f._rsi_line.broken, true);
  const flat = rsiTrendFields(r.slice(0, -3), r.slice(0, -3).map((_, i) => i));
  assert.equal(flat.rsi_res_break, 0);
});

import { findSwings, swingFields } from "../../web/js/swings.js";

// Straight price legs through the given turning points, 5 bars per leg.
function legs(points) {
  const out = [points[0]];
  for (let p = 1; p < points.length; p++) for (let i = 1; i <= 5; i++) out.push(points[p - 1] + (points[p] - points[p - 1]) * i / 5);
  return { highs: out.map(v => v + 1), lows: out.map(v => v - 1), times: out.map((_, i) => i) };
}

test("latest swing against the previous one", () => {
  const up = legs([100, 120, 110, 130, 115, 125]);   // higher high, higher low
  const f = swingFields(up.highs, up.lows, up.times);
  assert.ok(Math.abs(f.swing_high_pct - (131 - 121) / 121 * 100) < 1e-9);
  assert.ok(Math.abs(f.swing_low_pct - (114 - 109) / 109 * 100) < 1e-9);
  assert.deepEqual(f._swing_high, { t0: 5, v0: 121, t1: 15, v1: 131 });
  const down = legs([130, 110, 120, 100, 115, 105]); // lower high, lower low
  const g = swingFields(down.highs, down.lows, down.times);
  assert.ok(g.swing_high_pct < 0 && g.swing_low_pct < 0);
  const one = legs([100, 120, 110]);                 // only one swing high, the last low is not confirmed
  assert.equal(swingFields(one.highs, one.lows, one.times).swing_high_pct, null);
  assert.equal(swingFields(one.highs, one.lows, one.times).swing_low_pct, null);
});

test("a swing counts only after 3 more bars have closed", () => {
  const { highs, lows } = legs([100, 120, 110]);
  const highsAt = n => findSwings(highs.slice(0, n), lows.slice(0, n)).filter(s => s.kind === "high").length;
  assert.equal(highsAt(8), 0); // the high is bar 5, two bars after it
  assert.equal(highsAt(9), 1);
});

test("swing highs and lows alternate on real BTC 1h candles", () => {
  const kl = JSON.parse(readFileSync(new URL("./btc_1h.json", import.meta.url)));
  const sw = findSwings(kl.map(k => +k[2]), kl.map(k => +k[3]));
  assert.ok(sw.length > 10);
  for (let i = 1; i < sw.length; i++) assert.ok(sw[i].kind !== sw[i - 1].kind && sw[i].i >= sw[i - 1].i);
});

import { divergenceFields, findDivergence, macdWaves, rsiWaves } from "../../web/js/divergence.js";

test("MACD waves are histogram groups and ignore a tiny flip", () => {
  const hist = [null, -2, -4, -2, 0.1, -3, -1, 2, 4, 2, -2, -3];
  assert.deepEqual(macdWaves(hist), [
    { side: "down", from: 1, to: 6, end: 7 }, { side: "up", from: 7, to: 9, end: 10 }, { side: "down", from: 10, to: 11, end: null }]);
});

test("RSI waves end when RSI turns back 10 points", () => {
  const w = rsiWaves([null, 60, 40, 25, 30, 28, 36, 50, 45, 52, 41, 30]);
  assert.deepEqual(w.map(x => [x.side, x.from, x.to, x.end]), [["down", 1, 6, 6], ["up", 3, 10, 10], ["down", 9, 11, null]]);
});

test("waves that have ended don't change when more bars arrive", () => {
  const kl = JSON.parse(readFileSync(new URL("./btc_1h.json", import.meta.url)));
  const closes = kl.map(k => +k[4]);
  for (const f of [c => macdWaves(macd(c)[2]), c => rsiWaves(rsi(c))]) {
    const full = f(closes);
    assert.ok(full.length > 5);
    for (let i = 1; i < full.length; i++) assert.notEqual(full[i].side, full[i - 1].side);
    for (let n = 100; n < closes.length; n += 7) {
      const part = f(closes.slice(0, n)).filter(w => w.end !== null);
      assert.deepEqual(part, full.slice(0, part.length));
    }
  }
});

test("divergence compares the last two waves, whatever their length", () => {
  const flip = a => a.map(v => 200 - v);
  const { highs, lows, times } = legs([130, 100, 115, 95, 105]);   // lows at bars 5 (99) and 15 (94)
  const osc = legs([60, 25, 50, 35, 55]).lows;                     // indicator lows 24, then 34: higher
  const waves = rsiWaves(osc), found = { i0: 5, i1: 15, o0: 5, o1: 15 };
  assert.deepEqual(findDivergence(highs, lows, osc, waves, "bull"), found);
  assert.equal(findDivergence(highs, lows, osc, waves, "bear"), null);
  assert.deepEqual(findDivergence(flip(lows), flip(highs), flip(osc), rsiWaves(flip(osc)), "bear"), found);
  const deeper = legs([60, 35, 50, 25, 55]).lows;                  // indicator also makes a lower low
  assert.equal(findDivergence(highs, lows, deeper, rsiWaves(deeper), "bull"), null);
  assert.equal(findDivergence(highs, lows, osc, waves, "bull", () => 11), null); // difference too small
  assert.equal(findDivergence([...highs, 95], [...lows, 90], [...osc, 50], rsiWaves([...osc, 50]), "bull"), null); // price fell through
  const later = k => [...osc, ...Array(k).fill(54)], hold = (a, k) => [...a, ...Array(k).fill(110)];
  assert.ok(findDivergence(hold(highs, 6), hold(lows, 6), later(6), rsiWaves(later(6)), "bull"));
  assert.equal(findDivergence(hold(highs, 12), hold(lows, 12), later(12), rsiWaves(later(12)), "bull"), null); // too old

  const zero = osc.map(() => 0);
  const f = divergenceFields(highs, lows, osc, zero, zero, times);
  assert.deepEqual([f.rsi_bull_div, f.macd_bull_div, f.osc_bull_div, f.osc_bear_div], [1, 0, 1, 0]);
  assert.deepEqual(f._divs, [{ osc: "rsi", side: "bull", price: { t0: 5, v0: 99, t1: 15, v1: 94 }, ind: { t0: 5, v0: 24, t1: 15, v1: 34 } }]);
});

import { consolidationFields, findConsolidation } from "../../web/js/consolidation.js";

test("consolidation is a sideways box that price has not left", () => {
  // Price swings between 100 and 110 every 5 bars after a steady climb.
  const wave = [0, 3, 6, 8, 10, 10, 7, 4, 2, 0];
  const climb = Array.from({ length: 40 }, (_, i) => 20 + i * 2);
  const range = Array.from({ length: 40 }, (_, i) => 100 + wave[i % 10]);
  const fields = closes => consolidationFields(closes.map(c => c + 1), closes.map(c => c - 1), closes, closes.map((_, i) => i));
  const side = fields([...climb, ...range]);
  assert.ok(side.cons_bars >= 40 && side.cons_bars <= 45);
  assert.ok(side._cons.top === 111 && side._cons.t1 === 79);
  assert.equal(fields(climb).cons_bars, null);                               // a trend
  assert.equal(fields([...climb, ...range, 118]).cons_bars, null);           // closed above the box
  assert.equal(fields([...climb, ...range, 92]).cons_bars, null);            // closed below the box
  assert.equal(fields([...climb, ...range.slice(0, 10)]).cons_bars, null);   // too short
  assert.equal(fields([...climb, ...Array(60).fill(100)]).cons_bars, null);  // flat but only two edge visits
  assert.equal(findConsolidation(Array(60).fill(5), Array(60).fill(5), Array(60).fill(5)), null); // no trading at all
});

import { longSetup, riskRewardFields, shortSetup } from "../../web/js/riskreward.js";

test("risk/reward from the latest swing low to the latest swing high above price", () => {
  const closesOf = ({ highs }) => highs.map(h => h - 1);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  // Swing highs 141 and 131, swing low 104; price is now 110.
  const a = legs([120, 140, 115, 130, 105, 110]), c = closesOf(a);
  const s = longSetup(a.highs, a.lows, c, 113);
  assert.deepEqual([s.stop, s.target, s.stop_i, s.target_i], [104, 131, 20, 15]);
  near(s.rr, 18 / 9);
  assert.equal(longSetup(a.highs, a.lows, c, 135).target, 141);   // already past 131: the high before it
  assert.equal(longSetup(a.highs, a.lows, c, 150), null);         // above every swing high
  assert.equal(longSetup(a.highs, a.lows, c, 103), null);         // already below the stop
  const tight = longSetup(a.highs, a.lows, c, 105);               // 1 from the swing low, less than one bar's usual move
  assert.ok(tight.stop < 104 && tight.rr < 26);
  assert.equal(longSetup([...a.highs, 108], [...a.lows, 103], [...c, 107], 107), null); // swing low broken since
  // Upside down gives the same setup for a sell.
  const flip = v => 300 - v, m = shortSetup(a.lows.map(flip), a.highs.map(flip), c.map(flip), flip(113));
  assert.deepEqual([m.entry, m.stop, m.target], [187, 196, 169]);
  near(m.rr, 2);
  const f = riskRewardFields(a.highs, a.lows, c, 113, a.times);
  near(f.rr_long, 2); near(f.rr_long_risk_pct, 9 / 113 * 100);
  assert.deepEqual([f.rr_long_stop, f.rr_long_target, f._rr_long.t_stop], [104, 131, 20]);
  assert.equal(riskRewardFields(Array(60).fill(5), Array(60).fill(5), Array(60).fill(5), 5, Array(60).fill(0)).rr_long, null); // no trading
});

test("risk/reward is worked out at the latest price, not the last close", () => {
  const kl = JSON.parse(readFileSync(new URL("./btc_1h.json", import.meta.url)));
  const bars = kl.map(k => ({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }));
  const last = bars.at(-1).c;
  const now = (bars.at(-1).t + 5400) * 1000;
  let found = 0;
  for (const price of [last, last * 1.001, last * 0.999]) {
    const r = barRow({ symbol: "BTC", price }, bars, now);
    const old = barRow({ symbol: "BTC", price }, bars, now + 30 * 86400_000); // candles stopped a month ago
    assert.deepEqual([old.rr_long, old.rr_short], [null, null]);
    for (const [side, dir] of [["long", 1], ["short", -1]]) {
      if (r[`rr_${side}`] === null) continue;
      found++;
      assert.equal(r[`_rr_${side}`].entry, price);
      assert.ok((r[`rr_${side}_target`] - price) * dir > 0 && (price - r[`rr_${side}_stop`]) * dir > 0);
    }
  }
  assert.ok(found > 0);
});

test("every field belongs to a category, and no category is empty", () => {
  assert.deepEqual(new Set(Object.keys(FIELDS).map(groupOf)), new Set(Object.keys(GROUPS)));
  assert.equal(groupOf("macd_bull_div"), "diverge"); // not MACD
  assert.equal(groupOf("rsi_res_break"), "rsi");     // not a price trendline
  assert.equal(groupOf("res_touches"), "trend");
  assert.equal(groupOf("div_yield"), "dividend");    // not divergence
  assert.equal(groupOf("ema200"), "price");
});
