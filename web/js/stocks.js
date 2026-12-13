// Thai and US stocks from TradingView's public screener (about 15 min delayed).
// Trendline fields come from data/ files that a GitHub Action refreshes every 30 minutes.

const TV = "https://scanner.tradingview.com/{region}/scan";
export const MARKETS = {
  th: { region: "thailand", exchanges: ["SET"] },
  us: { region: "america", exchanges: ["NASDAQ", "NYSE", "AMEX"] },
};
export const INTERVALS = ["15m", "1h", "4h", "1d", "1w"];
export const TRENDLINE_INTERVALS = ["1h", "1d", "1w"];
const SUFFIX = { "15m": "|15", "1h": "|60", "4h": "|240", "1d": "", "1w": "|1W" };
const SKIP_INDUSTRIES = new Set(["Real Estate Investment Trusts"]);
const cache = new Map();

async function tvRows(market, interval) {
  const key = market + interval;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < 60_000) return hit.rows;
  const m = MARKETS[market], sfx = SUFFIX[interval];
  const tf = ["close", "volume", "RSI", "MACD.macd", "MACD.signal", "MACD.macd[1]", "MACD.signal[1]", "EMA50", "EMA200"];
  const base = ["name", "description", "close", "change", "Value.Traded", "relative_volume_10d_calc", "sector", "industry", "typespecs",
                "dividends_yield_current", "dps_common_stock_prim_issue_fy", "dividend_payout_ratio_ttm",
                "continuous_dividend_payout", "continuous_dividend_growth", "dps_common_stock_prim_issue_yoy_growth_fy"];
  const cols = base.concat(tf.map(c => c + sfx));
  const body = {
    filter: [{ left: "type", operation: "equal", right: "stock" },
             { left: "exchange", operation: "in_range", right: m.exchanges }],
    columns: cols, range: [0, 10000], sort: { sortBy: "Value.Traded", sortOrder: "desc" },
  };
  // text/plain keeps this a "simple" request, so the browser sends it without a CORS preflight.
  const r = await fetch(TV.replace("{region}", m.region), { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`ดึงข้อมูล TradingView ไม่สำเร็จ (${r.status})`);
  const rows = [];
  for (const item of (await r.json()).data) {
    const d = Object.fromEntries(cols.map((c, i) => [c, item.d[i]]));
    if (!(d.typespecs || []).includes("common") || SKIP_INDUSTRIES.has(d.industry)) continue;
    if (market === "th" && (d.name.endsWith("-PF") || d.name.endsWith("IF"))) continue;
    const g = c => d[c + sfx];
    const [macd, sig, macd1, sig1, close] = [g("MACD.macd"), g("MACD.signal"), g("MACD.macd[1]"), g("MACD.signal[1]"), g("close")];
    let cross = null;
    if (![macd, sig, macd1, sig1].includes(null) && ![macd, sig, macd1, sig1].includes(undefined)) {
      const above = macd > sig, was = macd1 > sig1;
      cross = above ? (was ? 1 : 2) : (was ? -2 : -1);
    }
    rows.push({
      symbol: d.name, name: d.description, sector: d.sector, price: d.close, change_pct: d.change,
      turnover: d["Value.Traded"], close, rsi14: g("RSI"), macd, macd_signal: sig,
      macd_hist: macd != null && sig != null ? macd - sig : null,
      macd_pct: macd != null && close ? macd / close * 100 : null, macd_cross: cross,
      ema50: g("EMA50"), ema200: g("EMA200"),
      volume_ratio: interval === "1d" ? d.relative_volume_10d_calc : null,
      div_yield: d.dividends_yield_current, div_dps: d.dps_common_stock_prim_issue_fy,
      div_payout: d.dividend_payout_ratio_ttm, div_years: d.continuous_dividend_payout,
      div_growth_years: d.continuous_dividend_growth, div_growth_pct: d.dps_common_stock_prim_issue_yoy_growth_fy,
    });
  }
  cache.set(key, { t: Date.now(), rows });
  return rows;
}

async function trendlines(market, interval) {
  if (!TRENDLINE_INTERVALS.includes(interval)) return null;
  const r = await fetch(`data/trendlines-${market}-${interval}.json`, { cache: "no-cache" });
  return r.ok ? r.json() : null;
}

// Rows on one timeframe: {symbol: row}, plus a note about trendline data.
export async function tfRows(market, interval, withTrendlines) {
  const out = {};
  for (const r of await tvRows(market, interval)) out[r.symbol] = { ...r };
  if (market === "th") {
    const dv = await dividends();
    if (dv) for (const [sym, d] of Object.entries(dv.symbols)) if (out[sym]) DIV_FIELDS.forEach(f => { out[sym][f] = d[f]; });
  }
  let note = null;
  if (withTrendlines) {
    const tl = await trendlines(market, interval);
    if (!tl) {
      note = `เทรนไลน์ของหุ้นมีเฉพาะไทม์เฟรม ${TRENDLINE_INTERVALS.join(", ")} และต้องรอระบบคำนวณรอบแรกก่อน`;
    } else {
      for (const [sym, f] of Object.entries(tl.symbols)) if (out[sym]) Object.assign(out[sym], f);
      note = `เทรนไลน์หุ้น ${interval} ณ ${tl.as_of} (${tl.count} ตัวแรกตามมูลค่าซื้อขาย อัปเดตทุก 30 นาทีในวันทำการ)`;
    }
  }
  return { rows: out, note };
}

// Thai dividend history built by the data job: {as_of, symbols: {SYM: {...}}}, cached per page load.
let DIVS = null;
export async function dividends() {
  if (!DIVS) DIVS = fetch("data/dividends-th.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  return DIVS;
}
const DIV_FIELDS = ["div_avg_yield_5y", "div_paid_years_10y", "div_days_since_xd", "div_last_xd", "div_last_amount"];

// Candles and trendlines for a chart, if the data job saved them for this stock.
export async function chartData(market, interval, symbol) {
  const r = await fetch(`data/candles/${market}-${interval}-${encodeURIComponent(symbol)}.json`, { cache: "no-cache" });
  if (!r.ok) return null;
  const d = await r.json();
  return { bars: d.bars.map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v })), sup: d.sup, res: d.res };
}

export const tradingViewSymbol = (market, symbol) => (market === "th" ? "SET:" : "") + symbol;
