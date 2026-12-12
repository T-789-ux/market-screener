export const FIELDS = {
  price: "Price",
  change_pct: "Change % (24h crypto, day stocks)",
  turnover: "Turnover (value traded)",
  close: "Last closed bar",
  volume_ratio: "Volume / recent average",
  rsi14: "RSI 14",
  macd: "MACD (12,26,9)",
  macd_signal: "MACD signal",
  macd_hist: "MACD histogram",
  macd_pct: "MACD as % of price",
  macd_cross: "MACD vs signal (2 just crossed up, 1 above, -1 below, -2 just crossed down)",
  ema50: "EMA 50",
  ema200: "EMA 200",
  support_break: "Broke uptrend line (1 = yes)",
  resistance_break: "Broke downtrend line (1 = yes)",
};
for (const [k, l] of [["sup", "Uptrend line"], ["res", "Downtrend line"]]) {
  FIELDS[`${k}_touches`] = `${l}: touches`;
  FIELDS[`${k}_length`] = `${l}: length (bars)`;
  FIELDS[`${k}_break_pct`] = `${l}: distance past line %`;
  FIELDS[`${k}_break_vol`] = `${l}: break bar volume / 20-bar avg`;
  FIELDS[`${k}_bars_since`] = `${l}: bars since break`;
}

export const TRENDLINE_FIELDS = new Set(Object.keys(FIELDS).filter(f => /^(sup_|res_|support_break|resistance_break)/.test(f)));
export const QUICK_FIELDS = new Set(["price", "change_pct", "turnover"]);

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
