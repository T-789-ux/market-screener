// Binance spot USDT pairs, straight from the browser (public market-data API, no key).
import { ema, macd, rsi, volumeRatio } from "./indicators.js";
import { trendlineFields } from "./trendlines.js";

const BASE = "https://data-api.binance.vision/api/v3";
export const INTERVALS = ["15m", "1h", "4h", "1d", "1w"];
const KLINES = 400, CONCURRENCY = 16, CACHE_MS = 60_000;
const SKIP = new Set(["USDC", "FDUSD", "TUSD", "USDP", "DAI", "BUSD", "EUR", "AEUR", "EURI", "USD1", "XUSD",
  "BFUSD", "PAXG", "USDE", "RLUSD", "U", "XAUT"]);
const cache = new Map();

async function get(path, ttl = CACHE_MS) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.t < ttl) return hit.data;
  const r = await fetch(`${BASE}/${path}`);
  if (!r.ok) throw new Error(`ดึงข้อมูล Binance ไม่สำเร็จ (${r.status})`);
  const data = await r.json();
  cache.set(path, { t: Date.now(), data });
  return data;
}

function tickerRow(base, t) {
  const last = +t.lastPrice, open = +t.openPrice;
  return { symbol: base, price: last, change_pct: open ? (last - open) / open * 100 : null, turnover: +t.quoteVolume };
}

export function closedBars(kl) {
  const now = Date.now();
  return kl.filter(k => k[6] < now).map(k => ({ t: Math.floor(k[0] / 1000), o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }));
}

function klineRow(row, kl) {
  const bars = closedBars(kl); // indicators use closed bars only
  const highs = bars.map(b => b.h), lows = bars.map(b => b.l), closes = bars.map(b => b.c), vols = bars.map(b => b.v);
  if (closes.length < 35) return row;
  const [m, s, h] = macd(closes);
  const n = closes.length - 1, last = closes[n];
  let cross = null;
  if (![m[n], s[n], m[n - 1], s[n - 1]].includes(null)) {
    const above = m[n] > s[n], was = m[n - 1] > s[n - 1];
    cross = above ? (was ? 1 : 2) : (was ? -2 : -1);
  }
  return {
    ...row, close: last, rsi14: rsi(closes)[n], macd: m[n], macd_signal: s[n], macd_hist: h[n],
    macd_pct: m[n] !== null ? m[n] / last * 100 : null, macd_cross: cross,
    ema50: ema(closes, 50)[n], ema200: ema(closes, 200)[n], volume_ratio: volumeRatio(vols),
    ...trendlineFields(highs, lows, closes, vols, bars.map(b => b.t)),
  };
}

// Live 24h ticker rows for every USDT pair that passes `prefilter`.
export async function tickers(prefilter) {
  const all = await get("ticker/24hr", 15_000);
  const now = Date.now();
  const out = [];
  for (const t of all) {
    if (!t.symbol.endsWith("USDT") || +t.count === 0 || now - t.closeTime > 3_600_000) continue;
    const base = t.symbol.slice(0, -4);
    if (SKIP.has(base) || base.includes("USD") || (/(UP|DOWN|BULL|BEAR)$/.test(base) && base.length > 4)) continue;
    const row = { ...tickerRow(base, t), _pair: t.symbol };
    if (prefilter(row)) out.push(row);
  }
  return out;
}

// Indicator rows on one timeframe for the given ticker rows. Returns {symbol: row}.
export async function tfRows(baseRows, interval, onProgress = () => {}) {
  const out = {};
  let i = 0, done = 0;
  async function worker() {
    while (i < baseRows.length) {
      const row = baseRows[i++];
      try {
        out[row.symbol] = klineRow(row, await candles(row._pair, interval));
      } catch { /* skip pairs that fail */ }
      onProgress(++done, baseRows.length);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return out;
}

export const candles = (pair, interval) => get(`klines?symbol=${pair}&interval=${interval}&limit=${KLINES}`);
