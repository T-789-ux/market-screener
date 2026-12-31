import { ANY_TF, CONSOLIDATION_FIELDS, DIVERGENCE_FIELDS, FIELDS, FROM_1H_TFS, GROUPS, HIGH_TFS, RR_FIELDS, SWING_FIELDS, TRENDLINE_FIELDS, groupOf, matchesMulti, matchesQuick, neededTimeframes, tfsOf, uses } from "./conditions.js";
import * as crypto from "./crypto.js";
import * as stocks from "./stocks.js";
import { PRESETS } from "./presets.js";
import * as store from "./store.js";
import { MAX_BARS, MIN_BARS } from "./consolidation.js";
import { drawChart, tradingViewWidget } from "./chart.js";
import { chartLines } from "./trendlines.js";

const MARKETS = {
  crypto: { label: "คริปโต - Binance คู่ USDT (เรียลไทม์)", intervals: crypto.INTERVALS },
  th: { label: "หุ้นไทย - SET/mai (ราคาดีเลย์ 15 นาที)", intervals: stocks.INTERVALS },
  us: { label: "หุ้นอเมริกา - NYSE/Nasdaq (ดีเลย์ 15 นาที)", intervals: stocks.INTERVALS },
};
const TF_CHOICES = [["", "ไทม์เฟรมหลัก"], ["15m", "15m"], ["1h", "1h"], ["4h", "4h"], ["1d", "1d"], ["1w", "1w"],
                    ["1d|1w", "1d หรือ 1w"], ["1h|1d", "1h หรือ 1d"], [HIGH_TFS, "4h, 1d หรือ 1w"], [FROM_1H_TFS, "1h, 4h, 1d หรือ 1w"], [ANY_TF, "ไทม์เฟรมใดก็ได้"]];
const OPS = [">", ">=", "<", "<=", "="];
const QUICK = ["price", "change_pct", "turnover"];
const NO_TF = f => QUICK.includes(f) || f.startsWith("div_");
const ALERT_EVERY_MS = 5 * 60_000;
const $ = id => document.getElementById(id);
let timer = null, SAVED = [], LAST = null;

function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  Object.assign(e, attrs);
  children.forEach(c => e.append(c));
  return e;
}

// ---------- screening ----------
// Returns {scanned, hits: [{symbol, byTf: {tf: row}}], notes, screen}
export async function runScreen(s, onProgress = () => {}) {
  const main = s.interval, conds = s.conditions;
  const tfs = neededTimeframes(conds, main);
  const data = {}, notes = [];
  let symbols;
  const src = s.market === "crypto" ? crypto : s.market === "th" ? stocks.th : null;
  if (src) {
    // Crypto and Thai stocks: indicators and trendlines from candles, worked out in the browser.
    let cands = await src.tickers(r => matchesQuick(r, conds));
    symbols = cands.map(r => r.symbol);
    for (const tf of tfs) {
      // Only load the next timeframe for symbols that still pass everything checked so far.
      data[tf] = await src.tfRows(cands, tf, (d, n) => onProgress(`${tf} ${d}/${n}`));
      cands = cands.filter(r => matchesMulti(byTfOf(data, r.symbol), conds, main, true));
    }
    if (src.note) notes.push(await src.note());
  } else {
    for (const tf of tfs) {
      const needTl = uses(conds.filter(c => tfsOf(c, main).includes(tf)), tf === main ? s.sort : null, TRENDLINE_FIELDS);
      const { rows, note } = await stocks.tfRows(s.market, tf, needTl);
      data[tf] = rows;
      if (note) notes.push(note);
    }
    symbols = Object.keys(data[main]);
    if (uses(conds, s.sort, SWING_FIELDS)) notes.push("เงื่อนไขสวิงไฮ/สวิงโลใช้ได้เฉพาะคริปโตและหุ้นไทย หุ้นอเมริกายังไม่มีข้อมูลนี้");
    if (uses(conds, s.sort, CONSOLIDATION_FIELDS)) notes.push("เงื่อนไขคอนโซลิเดชันใช้ได้เฉพาะคริปโตและหุ้นไทย หุ้นอเมริกายังไม่มีข้อมูลนี้");
    if (uses(conds, s.sort, RR_FIELDS)) notes.push("เงื่อนไข RR ใช้ได้เฉพาะคริปโตและหุ้นไทย หุ้นอเมริกายังไม่มีข้อมูลนี้");
    if (uses(conds, s.sort, DIVERGENCE_FIELDS)) notes.push("เงื่อนไขไดเวอร์เจนซ์ใช้ได้เฉพาะคริปโตและหุ้นไทย หุ้นอเมริกายังไม่มีข้อมูลนี้");
  }
  const hits = symbols.map(sym => ({ symbol: sym, byTf: byTfOf(data, sym) }))
    .filter(h => h.byTf[main] && matchesMulti(h.byTf, conds, main));
  const key = h => h.byTf[main][s.sort];
  if (s.sort) hits.sort((a, b) => (key(a) == null) - (key(b) == null) || (key(b) ?? 0) - (key(a) ?? 0));
  return { scanned: symbols.length, hits, notes, screen: s };
}

function byTfOf(data, sym) {
  const out = {};
  for (const [tf, rows] of Object.entries(data)) if (rows[sym]) out[tf] = rows[sym];
  return out;
}

// ---------- conditions UI ----------
function select(options, value) {
  const s = el("select");
  for (const [k, label] of options) s.append(el("option", { value: k, textContent: label }));
  if (value !== undefined) s.value = value;
  return s;
}
// Every field, listed under its category.
function addFieldOptions(s) {
  for (const [g, label] of Object.entries(GROUPS)) {
    s.append(el("optgroup", { label }, Object.entries(FIELDS).filter(([k]) => groupOf(k) === g)
      .map(([k, text]) => el("option", { value: k, textContent: text }))));
  }
  return s;
}
function fieldSelect(v) {
  const s = addFieldOptions(el("select", { className: "field" }));
  s.value = v;
  return s;
}

function addCondition(c = { field: "macd", op: ">", value: 0 }) {
  const field = fieldSelect(c.field);
  const op = select(OPS.map(o => [o, o]), c.op);
  const kind = select([["num", "ตัวเลข"], ["field", "ค่าอื่น"]], typeof c.value === "string" ? "field" : "num");
  const num = el("input", { type: "number", step: "any", value: typeof c.value === "number" ? c.value : 0 });
  const other = fieldSelect(typeof c.value === "string" ? c.value : "macd_signal");
  const tf = select(TF_CHOICES, c.tf || "");
  tf.title = "ไทม์เฟรมของเงื่อนไขนี้";
  const row = el("div", { className: "row cond" }), tag = el("span", { className: "tag" });
  tf.classList.add("tf"); op.classList.add("op"); kind.classList.add("kind"); num.classList.add("val"); other.classList.add("val");
  const sync = () => {
    row.dataset.group = groupOf(field.value);
    tag.textContent = GROUPS[row.dataset.group];
    num.hidden = kind.value !== "num"; other.hidden = kind.value !== "field";
    tf.hidden = NO_TF(field.value); // price, change, turnover and dividends don't depend on the timeframe
  };
  kind.onchange = sync; field.onchange = sync; sync();
  row.append(tag, tf, field, op, kind, num, other, el("button", { className: "del", textContent: "✕", title: "ลบ", onclick: () => { row.remove(); syncQuick(); } }));
  row.read = () => {
    const out = { field: field.value, op: op.value, value: kind.value === "num" ? Number(num.value) : other.value };
    if (tf.value && !NO_TF(field.value)) out.tf = tf.value;
    return out;
  };
  // Keep conditions of one category together.
  const same = condRows().filter(r => r.dataset.group === row.dataset.group).pop();
  if (same) same.after(row); else $("conditions").append(row);
}

// ---------- quick choices: MACD vs zero per timeframe, trendline timeframe and kind ----------
// They write ordinary conditions into the list, and read back from it when the list changes.
const QUICK_TFS = ["15m", "1h", "4h", "1d", "1w"];
const TL_KINDS = [["draw", "ขีดเส้นอย่างเดียว (ไม่กรอง)"], ["sup", "หลุดเทรนไลน์ขาขึ้น"], ["res", "ทะลุเส้นกด"]];
const condRows = () => [...document.querySelectorAll(".cond")];
const isMacdZero = (c, tf) => c.field === "macd" && c.value === 0 && (c.op === "<" || c.op === ">") && (c.tf || $("interval").value) === tf;
const isAlign = (c, tf) => c.field === "macd_align" && c.op === "=" && c.value === 1 && (c.tf || $("interval").value) === tf;
// RSI level per timeframe: "rsi14 < 30" or "rsi14 > 70", the number can be changed.
const isRsiLevel = (c, tf) => c.field === "rsi14" && typeof c.value === "number" && (c.op === "<" || c.op === ">") && (c.tf || $("interval").value) === tf;
const RSI_DEFAULT = { "<": 30, ">": 70 };
const isRsiBreak = (c, tf) => c.field === "rsi_res_break" && c.op === "=" && c.value === 1 && (c.tf || $("interval").value) === tf;
// Latest swing against the previous one: "swing_high_pct > 0" (higher) or "< 0" (lower).
const SWING_TFS = ["1h", "4h", "1d"], SWING_KINDS = ["high", "low"];
const isSwing = (c, kind, tf) => c.field === `swing_${kind}_pct` && c.value === 0 && (c.op === "<" || c.op === ">") && (c.tf || $("interval").value) === tf;
// Divergence between price and RSI, MACD or either ("osc"): "rsi_bull_div = 1" or "rsi_bear_div = 1".
const DIV_OSCS = ["osc", "rsi", "macd"], DIV_TFS = [...QUICK_TFS, ANY_TF];
const isDiv = (c, osc, tf) => (c.field === `${osc}_bull_div` || c.field === `${osc}_bear_div`) && c.op === "=" && c.value === 1 && (c.tf || $("interval").value) === tf;
// Consolidation of at least N bars: "cons_bars >= N" on one timeframe, or on any of 1h, 4h, 1d and 1w.
const CONS_DEFAULT = 20;
const CONS_TFS = [["1h", "1h"], ["4h", "4h"], ["1d", "1d"], ["1w", "1w"], [FROM_1H_TFS, "อันใดอันหนึ่ง"]];
const isCons = (c, tf) => c.field === "cons_bars" && c.op === ">=" && typeof c.value === "number" && (c.tf || $("interval").value) === tf;
// Risk/reward of at least N: "rr_long >= N" (buy) or "rr_short >= N" (sell), the number can be changed.
const RR_DEFAULT = 2, RR_TFS = [...QUICK_TFS, ANY_TF];
const isRr = (c, tf) => (c.field === "rr_long" || c.field === "rr_short") && c.op === ">=" && typeof c.value === "number" && (c.tf || $("interval").value) === tf;
const isBreak = c => (c.field === "support_break" || c.field === "resistance_break") && c.op === "=" && c.value === 1 && !(c.tf || "").includes("|");

// One timeframe's control in a quick row. On wide screens data-tf keeps each timeframe in its own column.
function addCell(rowId, tf, children) {
  const cell = el("label", { className: "cell" }, children);
  cell.dataset.tf = tf.includes("|") ? "any" : tf;
  $(rowId).querySelector(".cells").append(cell);
}

function buildQuick() {
  for (const tf of QUICK_TFS) {
    const s = select([["", "ไม่สนใจ"], ["<", "ใต้ศูนย์"], [">", "เหนือศูนย์"]]);
    s.id = "q-macd-" + tf;
    s.onchange = () => {
      condRows().filter(r => isMacdZero(r.read(), tf)).forEach(r => r.remove());
      if (s.value) addCondition({ field: "macd", op: s.value, value: 0, tf });
    };
    addCell("quick-macd", tf, [tf, s]);
  }
  for (const tf of QUICK_TFS) {
    const b = el("input", { type: "checkbox", id: "q-align-" + tf });
    b.onchange = () => {
      condRows().filter(r => isAlign(r.read(), tf)).forEach(r => r.remove());
      if (b.checked) addCondition({ field: "macd_align", op: "=", value: 1, tf });
    };
    addCell("quick-align", tf, [el("span", { className: "tick" }, [b, tf])]);
  }
  for (const tf of QUICK_TFS) {
    const op = select([["", "ไม่สนใจ"], ["<", "ต่ำกว่า"], [">", "สูงกว่า"]]);
    op.id = "q-rsil-op-" + tf;
    const num = el("input", { type: "number", id: "q-rsil-v-" + tf, min: 0, max: 100, step: "any", hidden: true });
    const apply = () => {
      condRows().filter(r => isRsiLevel(r.read(), tf)).forEach(r => r.remove());
      num.hidden = !op.value;
      if (op.value) addCondition({ field: "rsi14", op: op.value, value: Number(num.value), tf });
    };
    op.onchange = () => { if (op.value) num.value = RSI_DEFAULT[op.value]; apply(); };
    num.onchange = apply;
    addCell("quick-rsi-level", tf, [tf, el("span", { className: "pair" }, [op, num])]);
  }
  for (const tf of QUICK_TFS) {
    const b = el("input", { type: "checkbox", id: "q-rsi-" + tf });
    b.onchange = () => {
      condRows().filter(r => isRsiBreak(r.read(), tf)).forEach(r => r.remove());
      if (b.checked) addCondition({ field: "rsi_res_break", op: "=", value: 1, tf });
    };
    addCell("quick-rsi", tf, [el("span", { className: "tick" }, [b, tf])]);
  }
  for (const kind of SWING_KINDS) {
    for (const tf of SWING_TFS) {
      const s = select([["", "ไม่สนใจ"], [">", "สูงขึ้น"], ["<", "ต่ำลง"]]);
      s.id = `q-swing-${kind}-${tf}`;
      s.onchange = () => {
        condRows().filter(r => isSwing(r.read(), kind, tf)).forEach(r => r.remove());
        if (s.value) addCondition({ field: `swing_${kind}_pct`, op: s.value, value: 0, tf });
      };
      addCell("quick-swing-" + kind, tf, [tf, s]);
    }
  }
  for (const [tf, label] of CONS_TFS) {
    const b = el("input", { type: "checkbox", id: "q-cons-" + tf });
    const num = el("input", { type: "number", id: "q-cons-n-" + tf, min: MIN_BARS, max: MAX_BARS, step: 1, value: CONS_DEFAULT });
    const bars = el("span", { className: "bars", hidden: true }, ["≥ ", num, " แท่ง"]);
    const apply = () => {
      condRows().filter(r => isCons(r.read(), tf)).forEach(r => r.remove());
      num.value = Math.min(MAX_BARS, Math.max(MIN_BARS, Math.round(Number(num.value)) || CONS_DEFAULT));
      bars.hidden = !b.checked;
      if (b.checked) addCondition({ field: "cons_bars", op: ">=", value: Number(num.value), tf });
    };
    b.onchange = apply; num.onchange = apply;
    addCell("quick-cons", tf, [el("span", { className: "tick" }, [b, label]), bars]);
  }
  for (const tf of RR_TFS) {
    const side = select([["", "ไม่สนใจ"], ["rr_long", "ซื้อ"], ["rr_short", "ขาย"]]);
    side.id = "q-rr-" + tf;
    const num = el("input", { type: "number", id: "q-rr-v-" + tf, min: 0.1, step: "any", value: RR_DEFAULT, hidden: true, title: "RR ขั้นต่ำ" });
    const apply = () => {
      condRows().filter(r => isRr(r.read(), tf)).forEach(r => r.remove());
      if (!(Number(num.value) > 0)) num.value = RR_DEFAULT;
      num.hidden = !side.value;
      if (side.value) addCondition({ field: side.value, op: ">=", value: Number(num.value), tf });
    };
    side.onchange = apply; num.onchange = apply;
    addCell("quick-rr", tf, [tf === ANY_TF ? "ไทม์เฟรมใดก็ได้" : tf, el("span", { className: "pair" }, [side, num])]);
  }
  for (const osc of DIV_OSCS) {
    for (const tf of DIV_TFS) {
      const s = select([["", "ไม่สนใจ"], ["bull", "ขาขึ้น"], ["bear", "ขาลง"]]);
      s.id = `q-div-${osc}-${tf}`;
      s.onchange = () => {
        condRows().filter(r => isDiv(r.read(), osc, tf)).forEach(r => r.remove());
        if (s.value) addCondition({ field: `${osc}_${s.value}_div`, op: "=", value: 1, tf });
      };
      addCell("quick-div-" + osc, tf, [tf === ANY_TF ? "ไทม์เฟรมใดก็ได้" : tf, s]);
    }
  }
  for (const [k, label] of [["", "ไม่ขีด"], ...QUICK_TFS.map(tf => [tf, tf])]) $("tl-tf").append(el("option", { value: k, textContent: label }));
  for (const [k, label] of TL_KINDS) $("tl-kind").append(el("option", { value: k, textContent: label }));
  const applyTl = () => {
    condRows().filter(r => isBreak(r.read())).forEach(r => r.remove());
    const tf = $("tl-tf").value, kind = $("tl-kind").value;
    if (tf && kind !== "draw") addCondition({ field: kind === "sup" ? "support_break" : "resistance_break", op: "=", value: 1, tf });
    $("tl-kind").disabled = !tf;
  };
  $("tl-tf").onchange = applyTl;
  $("tl-kind").onchange = applyTl;
  $("conditions").addEventListener("change", syncQuick);
  $("quick").addEventListener("change", syncQuick); // runs after the control's own handler
  $("toggle-groups").onclick = () => {
    const open = groupEls().some(g => !g.open);
    groupEls().forEach(g => { g.open = open; });
  };
  groupEls().forEach(g => g.addEventListener("toggle", syncToggle));
}

// ---------- category headers ----------
const groupEls = () => [...document.querySelectorAll(".group")];
const syncToggle = () => { $("toggle-groups").textContent = groupEls().some(g => !g.open) ? "เปิดทุกหมวด" : "ปิดทุกหมวด"; };

// A condition in a few words, for the header of its category: "4h ใต้ศูนย์".
function describe(c) {
  const tf = c.tf || $("interval").value;
  const at = text => `${(TF_CHOICES.find(([k]) => k === tf) || [, tf])[1]} ${text}`;
  const yes = c.op === "=" && c.value === 1;
  const up = c.op === ">", updown = c.value === 0 && (up || c.op === "<");
  if (c.field === "macd" && updown) return at(up ? "เหนือศูนย์" : "ใต้ศูนย์");
  if (c.field === "macd_align" && yes) return at("ตาม Signal");
  if (c.field === "rsi_res_break" && yes) return at("ทะลุเส้นกด");
  if (c.field === "support_break" && yes) return at("หลุดเทรนไลน์ขาขึ้น");
  if (c.field === "resistance_break" && yes) return at("ทะลุเส้นกด");
  if (SWING_FIELDS.has(c.field) && updown) return at((c.field === "swing_high_pct" ? "ไฮ" : "โล") + (up ? "สูงขึ้น" : "ต่ำลง"));
  if (c.field === "cons_bars" && typeof c.value === "number") return at(`${c.op.replace(">=", "≥").replace("<=", "≤")} ${c.value} แท่ง`);
  if ((c.field === "rr_long" || c.field === "rr_short") && typeof c.value === "number")
    return at(`${c.field === "rr_long" ? "ซื้อ" : "ขาย"} RR ${c.op.replace(">=", "≥").replace("<=", "≤")} ${c.value}`);
  if (DIVERGENCE_FIELDS.has(c.field) && yes) {
    const [osc, side] = c.field.split("_");
    return at(`${side === "bull" ? "ขาขึ้น" : "ขาลง"} ${osc === "osc" ? "RSI หรือ MACD" : osc.toUpperCase()}`);
  }
  const short = f => FIELDS[f].replace(/ *[([].*$/, "");
  return at(`${short(c.field)} ${c.op} ${typeof c.value === "string" ? short(c.value) : c.value}`);
}

// Show what is chosen in each category header, and mark the controls in use.
function syncGroups(conds) {
  for (const g of groupEls()) {
    const texts = conds.filter(c => groupOf(c.field) === g.dataset.group).map(describe);
    if (g.dataset.group === "trend" && $("tl-tf").value && !conds.some(isBreak)) texts.push(`${$("tl-tf").value} ขีดเส้น`);
    g.classList.toggle("used", texts.length > 0);
    g.querySelector(".chips").replaceChildren(...texts.map(t => el("span", { className: "chip", textContent: t })));
  }
  for (const cell of document.querySelectorAll("#quick .cell")) {
    const control = cell.querySelector("select, input[type=checkbox]");
    cell.classList.toggle("on", !control.disabled && (control.type === "checkbox" ? control.checked : control.value !== ""));
  }
}

function syncQuick() {
  const conds = condRows().map(r => r.read());
  for (const tf of QUICK_TFS) {
    const c = conds.find(x => isMacdZero(x, tf));
    $("q-macd-" + tf).value = c ? c.op : "";
    $("q-align-" + tf).checked = conds.some(x => isAlign(x, tf));
    $("q-rsi-" + tf).checked = conds.some(x => isRsiBreak(x, tf));
    const rl = conds.find(x => isRsiLevel(x, tf));
    $("q-rsil-op-" + tf).value = rl ? rl.op : "";
    $("q-rsil-v-" + tf).hidden = !rl;
    if (rl) $("q-rsil-v-" + tf).value = rl.value;
  }
  for (const kind of SWING_KINDS) {
    for (const tf of SWING_TFS) {
      const c = conds.find(x => isSwing(x, kind, tf));
      $(`q-swing-${kind}-${tf}`).value = c ? c.op : "";
    }
  }
  for (const [tf] of CONS_TFS) {
    const c = conds.find(x => isCons(x, tf)), num = $("q-cons-n-" + tf);
    $("q-cons-" + tf).checked = !!c;
    num.parentElement.hidden = !c;
    if (c) num.value = c.value;
  }
  for (const osc of DIV_OSCS) {
    for (const tf of DIV_TFS) {
      const c = conds.find(x => isDiv(x, osc, tf));
      $(`q-div-${osc}-${tf}`).value = c ? c.field.split("_")[1] : "";
    }
  }
  for (const tf of RR_TFS) {
    const c = conds.find(x => isRr(x, tf)), num = $("q-rr-v-" + tf);
    $("q-rr-" + tf).value = c ? c.field : "";
    num.hidden = !c;
    if (c) num.value = c.value;
  }
  const b = conds.find(isBreak);
  if (b) {
    $("tl-tf").value = b.tf || $("interval").value;
    $("tl-kind").value = b.field === "support_break" ? "sup" : "res";
  } else {
    $("tl-kind").value = "draw";
  }
  $("tl-kind").disabled = !$("tl-tf").value;
  syncGroups(conds);
}

function setIntervals() {
  const iv = $("interval"), cur = iv.value;
  iv.innerHTML = "";
  MARKETS[$("market").value].intervals.forEach(i => iv.append(el("option", { value: i, textContent: i })));
  if ([...iv.options].some(o => o.value === cur)) iv.value = cur;
}

function currentScreen() {
  const out = { market: $("market").value, interval: $("interval").value, sort: $("sort").value,
           conditions: [...document.querySelectorAll(".cond")].map(r => r.read()) };
  if ($("tl-tf").value) out.draw_tf = $("tl-tf").value;
  return out;
}

function loadScreen(p) {
  $("market").value = p.market; setIntervals();
  $("interval").value = p.interval;
  $("sort").value = p.sort || "turnover";
  $("conditions").innerHTML = "";
  p.conditions.forEach(addCondition);
  $("tl-tf").value = p.draw_tf || "";
  syncQuick();
  groupEls().forEach(g => { g.open = g.classList.contains("used"); });
  $("name").value = p.id ? p.name : "";
  $("alert").checked = !!p.alert;
  $("delete").hidden = !p.id;
}

function fmt(v, col) {
  if (v == null) return "–";
  if (DIVERGENCE_FIELDS.has(col)) return v ? "✓" : "–";
  if (typeof v !== "number") return v;
  if (col === "rr_long" || col === "rr_short") return v.toFixed(2);
  if (Number.isInteger(v) && Math.abs(v) < 1000) return String(v);
  if (col === "turnover") return v >= 1e6 ? (v / 1e6).toFixed(2) + " ล้าน" : v.toFixed(0);
  if (col.endsWith("_pct") || col === "rsi14" || col.endsWith("_vol") || col === "volume_ratio") return v.toFixed(2);
  const a = Math.abs(v);
  return a >= 1000 ? v.toFixed(0) : a >= 1 ? v.toFixed(2) : v.toPrecision(4);
}

// ---------- results ----------
function columns(s) {
  const main = s.interval;
  const cols = [["price", main], ["change_pct", main], ["turnover", main]];
  if (s.market === "th") cols.push(["xd", main]);
  const add = (f, tf) => { if (f in FIELDS && !cols.some(([a, b]) => a === f && (b === tf || QUICK.includes(f)))) cols.push([f, tf]); };
  for (const c of s.conditions) {
    for (const tf of tfsOf(c, main)) {
      add(c.field, tf);
      if (c.field === "cons_bars") add("cons_width_pct", tf);
      // Stop, target and risk; with several timeframes in one condition the chart shows them instead.
      if ((c.field === "rr_long" || c.field === "rr_short") && tfsOf(c, main).length === 1) for (const k of ["stop", "target", "risk_pct"]) add(`${c.field}_${k}`, tf);
      if (typeof c.value === "string") add(c.value, tf);
    }
  }
  add(s.sort, main);
  return cols;
}

// "12 มี.ค. 69 · 0.26 บาท", highlighted when the XD date was within the last 30 days.
function xdCell(r) {
  if (!r || !r.div_last_xd) return el("td", { textContent: "–" });
  const recent = r.div_days_since_xd != null && r.div_days_since_xd <= 30;
  return el("td", { className: recent ? "xd recent" : "xd",
                    textContent: `${thDate(r.div_last_xd)} · ${r.div_last_amount} บาท`,
                    title: `ขึ้น XD มาแล้ว ${r.div_days_since_xd} วัน` });
}

function renderResults(res) {
  const s = res.screen;
  const multi = neededTimeframes(s.conditions, s.interval).length > 1;
  const cols = columns(s);
  const table = $("results");
  table.innerHTML = "";
  table.append(el("tr", {}, [el("th", { textContent: "ชื่อ" }),
    ...cols.map(([f, tf]) => el("th", { textContent: f === "xd" ? "XD ล่าสุด" : FIELDS[f] + (multi && !NO_TF(f) ? ` [${tf}]` : "") })),
    el("th", { textContent: "กราฟ" })]));
  for (const h of res.hits) {
    const tr = el("tr", { className: "hit" }, [el("td", { textContent: h.symbol }),
      ...cols.map(([f, tf]) => {
        if (f === "xd") return xdCell(h.byTf[s.interval]);
        const v = (h.byTf[tf] || h.byTf[s.interval] || {})[f];
        return el("td", { textContent: fmt(v, f), className: f === "change_pct" && v != null ? (v >= 0 ? "pos" : "neg") : "" });
      }),
      el("td", {}, [el("button", { textContent: "ดูกราฟ", onclick: e => { e.stopPropagation(); showChart(h, s); } })])]);
    tr.onclick = () => showChart(h, s);
    table.append(tr);
  }
}

async function run() {
  const s = currentScreen();
  const t0 = performance.now();
  $("status").textContent = "กำลังสแกน…";
  $("run").disabled = true;
  try {
    const res = await runScreen(s, p => { $("status").textContent = `กำลังสแกน… ${p}`; });
    LAST = res;
    $("count").textContent = `(${res.hits.length} จาก ${res.scanned} ตัว)`;
    $("status").textContent = `อัปเดต ${new Date().toLocaleTimeString("th-TH")} · ${((performance.now() - t0) / 1000).toFixed(1)} วินาที`;
    $("note").textContent = [...new Set(res.notes)].join(" · ");
    renderResults(res);
    if (res.hits.length) showChart(res.hits[0], s, false);
    else $("chart-panel").hidden = true;
  } catch (e) {
    $("status").textContent = "เกิดข้อผิดพลาด: " + e.message;
  } finally {
    $("run").disabled = false;
  }
}

// ---------- charts ----------
const LINE_STYLE = { sup: { color: "#ef4444", title: "เทรนไลน์ขาขึ้น", broke: "หลุด" },
                     res: { color: "#22c55e", title: "เส้นกด", broke: "ทะลุ" } };

// Which trendlines ("sup", "res") the screen's conditions use on timeframe tf.
function lineKindsFor(s, tf) {
  const kinds = new Set();
  for (const c of s.conditions) {
    if (!tfsOf(c, s.interval).includes(tf)) continue;
    for (const f of [c.field, typeof c.value === "string" ? c.value : null]) {
      if (f === "support_break" || f?.startsWith("sup_")) kinds.add("sup");
      if (f === "resistance_break" || f?.startsWith("res_")) kinds.add("res");
    }
  }
  return kinds;
}

// The two swings compared by the screen's swing conditions on timeframe tf: lines joining them and chart markers.
const SWING_STYLE = { high: { color: "#38bdf8", name: "สวิงไฮ" }, low: { color: "#fb923c", name: "สวิงโล" } };
function swingMarks(s, tf, row) {
  const lines = [], marks = [];
  for (const kind of SWING_KINDS) {
    const w = row[`_swing_${kind}`], { color, name } = SWING_STYLE[kind];
    const used = s.conditions.some(c => tfsOf(c, s.interval).includes(tf) && (c.field === `swing_${kind}_pct` || c.value === `swing_${kind}_pct`));
    if (!w || !used) continue;
    const dir = w.v1 > w.v0 ? "สูงขึ้น" : w.v1 < w.v0 ? "ต่ำลง" : "เท่าเดิม";
    lines.push({ ...w, color, title: name + dir });
    marks.push({ t: w.t0, above: kind === "high", color, text: "ก่อนหน้า" }, { t: w.t1, above: kind === "high", color, text: "ล่าสุด" });
  }
  return { lines, marks };
}

// Divergences the screen's conditions ask for on timeframe tf, from the row's _divs.
const DIV_STYLE = { bull: { color: "#2dd4bf", name: "ไดเวอร์เจนซ์ขาขึ้น" }, bear: { color: "#fb7185", name: "ไดเวอร์เจนซ์ขาลง" } };
function wantedDivs(s, tf, row) {
  const fields = new Set(s.conditions.filter(c => tfsOf(c, s.interval).includes(tf)).flatMap(c => [c.field, c.value]));
  return (row._divs || []).filter(d => fields.has(`${d.osc}_${d.side}_div`) || fields.has(`osc_${d.side}_div`))
    .map(d => ({ ...d, color: DIV_STYLE[d.side].color, title: `${DIV_STYLE[d.side].name} ${d.osc.toUpperCase()}` }));
}

// The consolidation box on timeframe tf, if the screen has a condition on it: its top and bottom edge.
const CONS_COLOR = "#facc15";
function consBox(s, tf, row) {
  const used = s.conditions.some(c => tfsOf(c, s.interval).includes(tf) && (CONSOLIDATION_FIELDS.has(c.field) || CONSOLIDATION_FIELDS.has(c.value)));
  const b = used && row._cons;
  if (!b) return { lines: [], label: "" };
  return { lines: [b.top, b.bottom].map((v, i) => ({ t0: b.t0, v0: v, t1: b.t1, v1: v, color: CONS_COLOR, title: i ? "ขอบล่าง" : "ขอบบน" })),
           label: ` · กรอบคอนโซลิเดชัน ${row.cons_bars} แท่ง กว้าง ${row.cons_width_pct.toFixed(1)}%` };
}

// Entry, stop and target of the screen's risk/reward conditions on timeframe tf. With a buy and a sell condition, both are drawn.
function rrLines(s, tf, row) {
  const fields = s.conditions.filter(c => tfsOf(c, s.interval).includes(tf)).flatMap(c => [c.field, c.value]).filter(f => typeof f === "string");
  const out = { lines: [], label: "", from: null };
  for (const [side, name] of [["long", "ซื้อ"], ["short", "ขาย"]]) {
    const r = row[`_rr_${side}`];
    if (!r || !fields.some(f => f.startsWith(`rr_${side}`))) continue;
    const flat = (t0, v, color, title) => ({ t0, v0: v, t1: r.t1, v1: v, color, title });
    out.lines.push(flat(r.t_target, r.target, "#22c55e", "เป้าหมาย"), flat(r.t_stop, r.entry, "#e6e8ee", "จุดเข้า" + name), flat(r.t_stop, r.stop, "#ef4444", "ตัดขาดทุน"));
    out.label += ` · RR ฝั่ง${name} ${r.rr.toFixed(2)} (เข้า ${fmt(r.entry, "price")} ตัดขาดทุน ${fmt(r.stop, "price")} เป้าหมาย ${fmt(r.target, "price")})`;
    out.from ??= r.t_stop;
  }
  return out;
}

async function showChart(hit, s, scroll = true) {
  const panel = $("chart-panel");
  panel.hidden = false;
  $("chart-symbol").textContent = hit.symbol;
  const tabs = $("chart-tabs");
  tabs.innerHTML = "";
  // Timeframes used by the screen; start on the one with a trendline condition, if any.
  const tfs = neededTimeframes(s.conditions, s.interval);
  const tlTf = s.conditions.filter(c => TRENDLINE_FIELDS.has(c.field)).flatMap(c => tfsOf(c, s.interval))
    .find(tf => { const r = hit.byTf[tf]; return r && (r.support_break || r.resistance_break); });
  const rsiTf = s.conditions.filter(c => c.field === "rsi_res_break").flatMap(c => tfsOf(c, s.interval))
    .find(tf => hit.byTf[tf] && hit.byTf[tf].rsi_res_break);
  const swingTf = s.conditions.filter(c => SWING_FIELDS.has(c.field)).flatMap(c => tfsOf(c, s.interval))[0];
  const divTf = tfs.find(tf => hit.byTf[tf] && wantedDivs(s, tf, hit.byTf[tf]).length);
  const consTf = tfs.find(tf => hit.byTf[tf] && consBox(s, tf, hit.byTf[tf]).lines.length);
  const rrTf = s.conditions.filter(c => RR_FIELDS.has(c.field))
    .flatMap(c => tfsOf(c, s.interval).filter(tf => hit.byTf[tf] && matchesMulti(hit.byTf, [{ ...c, tf }], tf)))[0];
  let current = s.draw_tf || rrTf || tlTf || rsiTf || divTf || consTf || swingTf || tfs[0];
  const draw = async tf => {
    current = tf;
    [...tabs.children].forEach(b => b.classList.toggle("active", b.dataset.tf === tf));
    const box = $("chart");
    box.innerHTML = `<p class="muted">กำลังโหลดกราฟ ${hit.symbol} ${tf}…</p>`;
    try {
      let bars, sup = null, res = null, swings = { lines: [], marks: [] }, divs = [], cons = { lines: [], label: "" }, rr = { lines: [], label: "", from: null };
      if (s.market === "crypto" || s.market === "th") {
        bars = s.market === "crypto" ? crypto.closedBars(await crypto.candles(hit.byTf[s.interval]._pair, tf))
                                     : await stocks.th.bars(hit.symbol, tf);
        if (!bars) { tradingViewWidget(box, stocks.tradingViewSymbol(s.market, hit.symbol), tf); return; }
        const r = hit.byTf[tf] || {};
        sup = r._sup_line; res = r._res_line;
        swings = swingMarks(s, tf, r);
        divs = wantedDivs(s, tf, r);
        cons = consBox(s, tf, r);
        rr = rrLines(s, tf, r);
        if (!(tf in hit.byTf)) { // timeframe not loaded during the scan: work the lines out now
          const { trendlineFields } = await import("./trendlines.js");
          const f = trendlineFields(bars.map(b => b.h), bars.map(b => b.l), bars.map(b => b.c), bars.map(b => b.v), bars.map(b => b.t));
          sup = f._sup_line; res = f._res_line;
        }
      } else {
        const d = await stocks.chartData(s.market, tf, hit.symbol);
        if (!d) { tradingViewWidget(box, stocks.tradingViewSymbol(s.market, hit.symbol), tf); return; }
        ({ bars, sup, res } = d);
      }
      const lines = [];
      if (tf === s.draw_tf) {
        // The screen asks for trendlines on this timeframe: draw both kinds, broken or not.
        const cl = chartLines(bars);
        for (const k of ["sup", "res"]) {
          if (!cl[k]) continue;
          const st = LINE_STYLE[k];
          lines.push({ ...cl[k], color: st.color, title: cl[k].broken ? st.broke + st.title : st.title });
        }
      } else {
        // Otherwise draw a line only if the screen has a condition on that kind of line on this timeframe.
        const want = lineKindsFor(s, tf);
        if (sup && want.has("sup")) lines.push({ ...sup, ...LINE_STYLE.sup, title: LINE_STYLE.sup.broke + LINE_STYLE.sup.title });
        if (res && want.has("res")) lines.push({ ...res, ...LINE_STYLE.res, title: LINE_STYLE.res.broke + LINE_STYLE.res.title });
      }
      const label = (lines.length ? " · " + lines.map(l => l.title).join(", ") : (tf === s.draw_tf ? " · ยังไม่พบเทรนไลน์ที่ชัดเจน" : ""))
        + swings.lines.map(l => " · " + l.title).join("") + divs.map(d => " · " + d.title).join("") + cons.label + rr.label;
      let markers = [], xdNote = "";
      if (s.market === "th") {
        const dv = await stocks.dividends();
        const d = dv && dv.symbols[hit.symbol];
        if (d) { markers = d.recent.map(x => ({ date: x.date, text: `XD ${x.amount}` })); xdNote = " · ลูกศรเหลือง = วันขึ้น XD"; }
      }
      drawChart(box, bars, [...lines, ...swings.lines, ...cons.lines, ...rr.lines], `${hit.symbol} ${tf} · เส้นส้ม EMA 50 · เส้นม่วง EMA 200${label}${xdNote}`, markers, swings.marks, divs, cons.lines[0]?.t0 ?? rr.from);
    } catch (e) {
      box.innerHTML = `<p class="muted">โหลดกราฟไม่สำเร็จ: ${e.message}</p>`;
    }
  };
  const all = [...new Set([...tfs, ...MARKETS[s.market].intervals])];
  for (const tf of all) {
    const b = el("button", { textContent: tf, onclick: () => draw(tf) });
    b.dataset.tf = tf;
    tabs.append(b);
  }
  await draw(current);
  showDividends(hit, s);
  if (scroll) panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- dividends (Thai stocks) ----------
const thDayMonth = iso => new Date(iso + "T00:00:00+07:00").toLocaleDateString("th-TH", { day: "numeric", month: "short" });
const thDate = iso => new Date(iso + "T00:00:00+07:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });

async function showDividends(hit, s) {
  const box = $("dividends");
  box.innerHTML = "";
  if (s.market !== "th") return;
  const dv = await stocks.dividends();
  const d = dv && dv.symbols[hit.symbol];
  const r = hit.byTf[s.interval] || {};
  box.append(el("h2", { textContent: `สถิติปันผล ${hit.symbol}` }));
  if (!d) { box.append(el("p", { className: "muted", textContent: "ไม่พบประวัติการจ่ายปันผลของหุ้นตัวนี้" })); return; }
  const f = (v, suffix = "") => (v == null ? "–" : (typeof v === "number" ? +v.toFixed(2) : v) + suffix);
  const stats = [
    ["ผลตอบแทนปัจจุบัน", f(r.div_yield, "%")], ["เฉลี่ย 5 ปี", f(d.div_avg_yield_5y, "%")],
    ["อัตราการจ่ายจากกำไร", r.div_payout ? f(r.div_payout, "%") : "–"], ["จ่ายต่อเนื่อง", f(r.div_years, " ปี")],
    ["เพิ่มขึ้นต่อเนื่อง", f(r.div_growth_years, " ปี")], ["จ่ายใน 10 ปีล่าสุด", `${d.div_paid_years_10y}/10 ปี`],
    ["XD ล่าสุด", `${thDate(d.div_last_xd)} (${d.div_last_amount} บาท)`],
  ];
  box.append(el("div", { className: "stats" }, stats.map(([k, v]) => el("div", {}, [el("span", { className: "muted", textContent: k }), el("b", { textContent: v })]))));
  const max = Math.max(...d.years.map(y => y.dps), 0.0001);
  const table = el("table", { className: "div-table" });
  table.append(el("tr", {}, ["ปี", "ปันผลรวม (บาท/หุ้น)", "", "ผลตอบแทน (%)", "วันขึ้น XD (บาท/หุ้น)"].map(t => el("th", { textContent: t }))));
  const thisYear = d.years[d.years.length - 1].year;
  for (const y of [...d.years].reverse()) {
    const bar = el("div", { className: "bar" });
    bar.style.width = `${(y.dps / max) * 100}%`;
    table.append(el("tr", {}, [
      el("td", { textContent: `${y.year + 543}${y.year === thisYear ? " (ปีนี้)" : ""}` }),
      el("td", { textContent: y.dps ? y.dps.toFixed(2) : "–" }),
      el("td", { className: "bar-cell" }, [bar]),
      el("td", { textContent: y.yield ? y.yield.toFixed(2) : "–" }),
      el("td", { className: "xd-days" }, (y.xd || []).length
        ? y.xd.map(x => el("span", { className: "xd-tag", textContent: `${thDayMonth(x.date)} · ${x.amount}` }))
        : [el("span", { className: "muted", textContent: "ไม่จ่าย" })]),
    ]));
  }
  box.append(table);
  box.append(el("h3", { textContent: "วันขึ้น XD ล่าสุด" }));
  const xd = el("div", { className: "xd-list" });
  d.recent.forEach((x, i) => {
    const days = Math.round((Date.now() - Date.parse(x.date + "T00:00:00+07:00")) / 86400000);
    xd.append(el("div", { className: "xd-chip" + (i === 0 ? " latest" : "") }, [
      el("b", { textContent: thDate(x.date) }),
      el("span", { textContent: `${x.amount} บาท/หุ้น` }),
      el("span", { className: "muted", textContent: i === 0 ? `ล่าสุด · ${days} วันก่อน` : `${days} วันก่อน` }),
    ]));
  });
  box.append(xd);
  box.append(el("p", { className: "muted", textContent:
    `ผลตอบแทนรายปี = ปันผลรวมของปี ÷ ราคาปิดเฉลี่ยรายเดือนของปีนั้น · ข้อมูลจาก Yahoo Finance และ TradingView ณ ${dv.as_of}` }));
}

// ---------- saved screens ----------
function pick(v) {
  if (!v) return null;
  return v[0] === "p" ? PRESETS[+v.slice(1)] : SAVED.find(s => s.id === v.slice(1));
}

function loadSaved(selectValue) {
  SAVED = store.listScreens();
  const sel = $("preset");
  sel.innerHTML = "";
  sel.append(el("option", { value: "", textContent: "กำหนดเอง" }));
  if (SAVED.length) {
    const g = el("optgroup", { label: "ชุดของฉัน" });
    SAVED.forEach(s => g.append(el("option", { value: "s" + s.id, textContent: s.name + (s.alert ? " 🔔" : "") })));
    sel.append(g);
  }
  const g = el("optgroup", { label: "ชุดสำเร็จรูป" });
  PRESETS.forEach((p, i) => g.append(el("option", { value: "p" + i, textContent: p.name })));
  sel.append(g);
  if (selectValue) sel.value = selectValue;
}

function saveScreen() {
  const name = $("name").value.trim();
  if (!name) { $("status").textContent = "ตั้งชื่อชุดเงื่อนไขก่อน"; return; }
  const existing = pick($("preset").value);
  const s = { ...currentScreen(), name, alert: $("alert").checked };
  if (existing && existing.id && existing.name === name) s.id = existing.id;
  const saved = store.saveScreen(s);
  loadSaved("s" + saved.id);
  $("delete").hidden = false;
  $("status").textContent = `บันทึก "${saved.name}" แล้ว` + (saved.alert ? " (เปิดแจ้งเตือน)" : "");
  if (saved.alert && "Notification" in window) Notification.requestPermission();
}

function deleteScreen() {
  const s = pick($("preset").value);
  if (!s || !s.id) return;
  store.deleteScreen(s.id);
  loadSaved("");
  $("delete").hidden = true;
  $("status").textContent = `ลบ "${s.name}" แล้ว`;
}

// ---------- alerts (run while this page is open) ----------
async function checkAlerts() {
  for (const s of store.listScreens().filter(x => x.alert)) {
    try {
      const { hits } = await runScreen(s);
      const fresh = store.recordHits(s.id, hits.map(h => h.symbol));
      if (fresh && fresh.length) {
        store.addAlert(s, fresh);
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification(s.name, { body: "เข้าใหม่: " + fresh.join(", ") });
        }
      }
    } catch (e) { console.warn("alert check failed", s.name, e); }
  }
  showAlerts();
}

function showAlerts() {
  $("alert-info").textContent = "(ตรวจทุก 5 นาทีขณะเปิดหน้านี้ไว้)";
  const ul = $("alerts");
  ul.innerHTML = "";
  const list = store.listAlerts();
  if (!list.length) ul.append(el("li", { className: "muted", textContent: "ยังไม่มีการแจ้งเตือน บันทึกชุดเงื่อนไขโดยติ๊กแจ้งเตือนไว้ รอบแรกจะจำตัวที่เข้าเงื่อนไขตอนนี้ รอบต่อไปจะแจ้งเฉพาะตัวที่เข้ามาใหม่" }));
  list.forEach(a => ul.append(el("li", {}, [el("span", { className: "time", textContent: a.time }), `${a.screen}: เข้าใหม่ ${a.symbols.join(", ")}`])));
}

// ---------- start ----------
for (const [k, m] of Object.entries(MARKETS)) $("market").append(el("option", { value: k, textContent: m.label }));
buildQuick();
addFieldOptions($("sort"));
// A link like #p3 (preset) or #s<id> (saved screen) opens that screen.
const start = pick(location.hash.slice(1)) ? location.hash.slice(1) : "p0";
loadSaved(start);
loadScreen(pick(start));
$("market").onchange = () => { setIntervals(); syncQuick(); };
$("interval").onchange = syncQuick;
$("preset").onchange = () => {
  const v = $("preset").value, p = pick(v);
  history.replaceState(null, "", v ? "#" + v : location.pathname);
  if (p) { loadScreen(p); run(); } else $("delete").hidden = true;
};
$("add").onclick = () => { addCondition(); syncQuick(); };
$("run").onclick = run;
$("save").onclick = saveScreen;
$("delete").onclick = deleteScreen;
$("check").onclick = async () => { $("check").disabled = true; await checkAlerts(); $("check").disabled = false; };
$("clear").onclick = () => { store.clearAlerts(); showAlerts(); };
$("auto").onchange = () => { clearInterval(timer); if ($("auto").checked) timer = setInterval(run, 60_000); };
$("chart-close").onclick = () => { $("chart-panel").hidden = true; };
showAlerts();
run().then(checkAlerts);
setInterval(checkAlerts, ALERT_EVERY_MS);
