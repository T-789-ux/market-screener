// Indicator and trendline fields from closed candles. Crypto and Thai stocks both screen through this.
import { consolidationFields } from "./consolidation.js";
import { divergenceFields } from "./divergence.js";
import { ema, macd, macdAlign, rsi, volumeRatio } from "./indicators.js";
import { riskRewardFields } from "./riskreward.js";
import { swingFields } from "./swings.js";
import { rsiTrendFields, trendlineFields } from "./trendlines.js";

// Candles that stopped updating: Yahoo sometimes has none for a stock for months. A live price can't be compared with
// their swings. Ten days leaves room for long holidays.
function isStale(times, now) {
  const n = times.length - 1, step = Math.min(times[n] - times[n - 1], times[n - 1] - times[n - 2]);
  return now / 1000 - times[n] > 2 * step + 10 * 86400;
}

// bars: [{t, o, h, l, c, v}], oldest first, closed bars only.
export function barRow(row, bars, now = Date.now()) {
  const highs = bars.map(b => b.h), lows = bars.map(b => b.l), closes = bars.map(b => b.c), vols = bars.map(b => b.v);
  if (closes.length < 35) return row;
  const [m, s, h] = macd(closes);
  const n = closes.length - 1, last = closes[n];
  let cross = null;
  if (![m[n], s[n], m[n - 1], s[n - 1]].includes(null)) {
    const above = m[n] > s[n], was = m[n - 1] > s[n - 1];
    cross = above ? (was ? 1 : 2) : (was ? -2 : -1);
  }
  const r = rsi(closes), times = bars.map(b => b.t);
  return {
    ...row, close: last, rsi14: r[n], macd: m[n], macd_signal: s[n], macd_hist: h[n],
    macd_pct: m[n] !== null ? m[n] / last * 100 : null, macd_cross: cross, macd_align: macdAlign(m[n], s[n]),
    ema50: ema(closes, 50)[n], ema200: ema(closes, 200)[n], volume_ratio: volumeRatio(vols),
    ...trendlineFields(highs, lows, closes, vols, times),
    ...rsiTrendFields(r, times),
    ...swingFields(highs, lows, times),
    ...divergenceFields(highs, lows, r, m, h, times),
    ...consolidationFields(highs, lows, closes, times),
    ...riskRewardFields(highs, lows, closes, isStale(times, now) ? null : row.price ?? last, times), // entry at the latest price
  };
}

// Load candles for each row with a few requests at a time and compute its fields. Returns {symbol: row}.
export async function rowsFromCandles(baseRows, load, concurrency, onProgress = () => {}) {
  const out = {};
  let i = 0, done = 0;
  async function worker() {
    while (i < baseRows.length) {
      const row = baseRows[i++];
      try {
        const bars = await load(row);
        if (bars) out[row.symbol] = barRow(row, bars);
      } catch { /* skip symbols that fail */ }
      onProgress(++done, baseRows.length);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return out;
}
