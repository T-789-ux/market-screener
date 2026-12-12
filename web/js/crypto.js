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

function klineRow(row, kl) {
  const now = Date.now();
  const closed = kl.filter(k => k[6] < now); // indicators use closed bars only
  const highs = closed.map(k => +k[2]), lows = closed.map(k => +k[3]);
  const closes = closed.map(k => +k[4]), vols = closed.map(k => +k[5]);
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
    ...trendlineFields(highs, lows, closes, vols),
  };
}

export async function screen(interval, prefilter, onProgress = () => {}) {
  const tickers = await get("ticker/24hr", 15_000);
  const now = Date.now();
  const todo = [];
  for (const t of tickers) {
    if (!t.symbol.endsWith("USDT") || +t.count === 0 || now - t.closeTime > 3_600_000) continue;
    const base = t.symbol.slice(0, -4);
    if (SKIP.has(base) || base.includes("USD") || (/(UP|DOWN|BULL|BEAR)$/.test(base) && base.length > 4)) continue;
    const row = tickerRow(base, t);
    if (prefilter(row)) todo.push([t.symbol, row]);
  }
  const out = [];
  let i = 0, done = 0;
  async function worker() {
    while (i < todo.length) {
      const [sym, row] = todo[i++];
      try {
        out.push(klineRow(row, await get(`klines?symbol=${sym}&interval=${interval}&limit=${KLINES}`)));
      } catch { /* skip pairs that fail */ }
      onProgress(++done, todo.length);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return out;
}
