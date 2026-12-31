export const FIELDS = {
  price: "ราคา",
  change_pct: "เปลี่ยนแปลง % (คริปโต 24 ชม. / หุ้นรายวัน)",
  turnover: "มูลค่าซื้อขาย",
  close: "ราคาปิดแท่งล่าสุด",
  volume_ratio: "วอลุ่มเทียบค่าเฉลี่ย (เท่า)",
  rsi14: "RSI 14",
  rsi_res_break: "RSI ทะลุเส้นกด (1 = ใช่) [คริปโต/หุ้นไทย]",
  rsi_res_touches: "RSI เส้นกด: จำนวนจุดแตะ",
  rsi_res_bars_since: "RSI เส้นกด: ทะลุมาแล้วกี่แท่ง",
  macd: "MACD (12,26,9)",
  macd_signal: "MACD Signal",
  macd_hist: "MACD Histogram",
  macd_pct: "MACD เทียบราคา (%)",
  macd_cross: "MACD เทียบ Signal (2 เพิ่งตัดขึ้น, 1 เหนือ, -1 ใต้, -2 เพิ่งตัดลง)",
  macd_align: "MACD ตามทิศ Signal (1 = ใต้ศูนย์และใต้ Signal หรือเหนือศูนย์และเหนือ Signal)",
  ema50: "EMA 50",
  ema200: "EMA 200",
  support_break: "หลุดเทรนไลน์ขาขึ้น (1 = ใช่)",
  resistance_break: "ทะลุเส้นกด (1 = ใช่)",
  swing_high_pct: "สวิงไฮล่าสุดเทียบก่อนหน้า (%) [คริปโต/หุ้นไทย]",
  swing_low_pct: "สวิงโลล่าสุดเทียบก่อนหน้า (%) [คริปโต/หุ้นไทย]",
  cons_bars: "คอนโซลิเดชัน: จำนวนแท่ง [คริปโต/หุ้นไทย]",
  cons_width_pct: "คอนโซลิเดชัน: ความกว้างกรอบ (%) [คริปโต/หุ้นไทย]",
  osc_bull_div: "ไดเวอร์เจนซ์ขาขึ้น RSI หรือ MACD (1 = ใช่) [คริปโต/หุ้นไทย]",
  osc_bear_div: "ไดเวอร์เจนซ์ขาลง RSI หรือ MACD (1 = ใช่) [คริปโต/หุ้นไทย]",
  rsi_bull_div: "ไดเวอร์เจนซ์ขาขึ้น RSI (1 = ใช่) [คริปโต/หุ้นไทย]",
  rsi_bear_div: "ไดเวอร์เจนซ์ขาลง RSI (1 = ใช่) [คริปโต/หุ้นไทย]",
  macd_bull_div: "ไดเวอร์เจนซ์ขาขึ้น MACD (1 = ใช่) [คริปโต/หุ้นไทย]",
  macd_bear_div: "ไดเวอร์เจนซ์ขาลง MACD (1 = ใช่) [คริปโต/หุ้นไทย]",
  div_yield: "ปันผล: อัตราผลตอบแทนปัจจุบัน (%)",
  div_avg_yield_5y: "ปันผล: อัตราผลตอบแทนเฉลี่ย 5 ปี (%) [หุ้นไทย]",
  div_dps: "ปันผล: ต่อหุ้น ปีงบล่าสุด",
  div_payout: "ปันผล: อัตราการจ่ายจากกำไร (%)",
  div_years: "ปันผล: จ่ายต่อเนื่อง (ปี)",
  div_paid_years_10y: "ปันผล: จำนวนปีที่จ่ายใน 10 ปี [หุ้นไทย]",
  div_growth_years: "ปันผล: เพิ่มขึ้นต่อเนื่อง (ปี)",
  div_growth_pct: "ปันผล: โตจากปีก่อน (%)",
  div_days_since_xd: "ปันผล: ขึ้น XD ล่าสุดมาแล้ว (วัน) [หุ้นไทย]",
};
for (const [k, l] of [["sup", "เทรนไลน์ขาขึ้น"], ["res", "เส้นกด"]]) {
  FIELDS[`${k}_touches`] = `${l}: จำนวนจุดแตะ`;
  FIELDS[`${k}_length`] = `${l}: ความยาว (แท่ง)`;
  FIELDS[`${k}_break_pct`] = `${l}: ห่างจากเส้น (%)`;
  FIELDS[`${k}_break_vol`] = `${l}: วอลุ่มแท่งที่ทะลุ (เท่าของเฉลี่ย 20 แท่ง)`;
  FIELDS[`${k}_bars_since`] = `${l}: ทะลุมาแล้วกี่แท่ง`;
}

for (const [k, l] of [["long", "ซื้อ (Long)"], ["short", "ขาย (Short)"]]) {
  FIELDS[`rr_${k}`] = `RR ฝั่ง${l} (เท่า) [คริปโต/หุ้นไทย]`;
  FIELDS[`rr_${k}_stop`] = `RR ฝั่ง${l}: จุดตัดขาดทุน`;
  FIELDS[`rr_${k}_target`] = `RR ฝั่ง${l}: เป้าหมาย`;
  FIELDS[`rr_${k}_risk_pct`] = `RR ฝั่ง${l}: ระยะตัดขาดทุน (%)`;
}

export const TRENDLINE_FIELDS = new Set(Object.keys(FIELDS).filter(f => /^(sup_|res_|support_break|resistance_break)/.test(f)));
export const SWING_FIELDS = new Set(["swing_high_pct", "swing_low_pct"]);
export const CONSOLIDATION_FIELDS = new Set(["cons_bars", "cons_width_pct"]);
export const RR_FIELDS = new Set(Object.keys(FIELDS).filter(f => f.startsWith("rr_")));
// Divergence between price and RSI/MACD. (Fields that start with "div_" are dividends.)
export const DIVERGENCE_FIELDS = new Set(Object.keys(FIELDS).filter(f => /^(osc|rsi|macd)_(bull|bear)_div$/.test(f)));
export const QUICK_FIELDS = new Set(["price", "change_pct", "turnover"]);

// Categories shown in the page; each one has its own colour in style.css ([data-group]).
export const GROUPS = {
  price: "ราคา วอลุ่ม EMA", macd: "MACD", rsi: "RSI", diverge: "ไดเวอร์เจนซ์", swing: "สวิงไฮ / สวิงโล",
  cons: "คอนโซลิเดชัน", trend: "เทรนไลน์", rr: "RR ความคุ้มค่า", dividend: "ปันผล",
};
export function groupOf(field) {
  if (DIVERGENCE_FIELDS.has(field)) return "diverge";
  if (TRENDLINE_FIELDS.has(field)) return "trend";
  if (SWING_FIELDS.has(field)) return "swing";
  if (CONSOLIDATION_FIELDS.has(field)) return "cons";
  if (RR_FIELDS.has(field)) return "rr";
  if (field.startsWith("div_")) return "dividend";
  if (field.startsWith("macd")) return "macd";
  if (field.startsWith("rsi")) return "rsi";
  return "price";
}

const OPS = { ">": (a, b) => a > b, ">=": (a, b) => a >= b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, "=": (a, b) => a === b };

function check(row, c) {
  const left = row[c.field];
  const right = typeof c.value === "string" ? row[c.value] : c.value;
  return left != null && right != null && OPS[c.op](left, right);
}

export const matches = (row, conds) => conds.every(c => check(row, c));

export const matchesQuick = (row, conds) =>
  matches(row, conds.filter(c => QUICK_FIELDS.has(c.field) && (typeof c.value !== "string" || QUICK_FIELDS.has(c.value))));

export function uses(conds, sort, fields) {
  const names = new Set([sort, ...conds.map(c => c.field), ...conds.filter(c => typeof c.value === "string").map(c => c.value)]);
  return [...names].some(n => fields.has(n));
}

// ---- conditions on several timeframes ----
// A condition may carry `tf`: "" (the screen's timeframe), one timeframe ("1h"),
// or several joined by "|" ("1d|1w"), which passes if it holds on any of them.
export const ANY_TF = "15m|1h|4h|1d|1w";
export const HIGH_TFS = "4h|1d|1w"; // kept for screens saved before 1h was added to consolidation
export const FROM_1H_TFS = "1h|4h|1d|1w";
export const tfsOf = (c, main) => (c.tf || main).split("|");

export function neededTimeframes(conds, main) {
  return [...new Set([main, ...conds.flatMap(c => tfsOf(c, main))])];
}

// byTf: {timeframe: row}. Only conditions whose timeframes are all in byTf are checked when `partial`.
export function matchesMulti(byTf, conds, main, partial = false) {
  return conds.every(c => {
    const tfs = tfsOf(c, main);
    if (partial && !tfs.every(tf => tf in byTf)) return true;
    return tfs.some(tf => byTf[tf] && check(byTf[tf], c));
  });
}
