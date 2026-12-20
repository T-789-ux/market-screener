// Binance spot USDT pairs, straight from the browser (public market-data API, no key).
import { rowsFromCandles } from "./bars.js";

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
export const tfRows = (baseRows, interval, onProgress) =>
  rowsFromCandles(baseRows, async row => closedBars(await candles(row._pair, interval)), CONCURRENCY, onProgress);

export const candles = (pair, interval) => get(`klines?symbol=${pair}&interval=${interval}&limit=${KLINES}`);
