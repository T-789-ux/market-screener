import { FIELDS, TRENDLINE_FIELDS, matches, matchesQuick, uses } from "./conditions.js";
import * as crypto from "./crypto.js";
import * as stocks from "./stocks.js";
import { PRESETS } from "./presets.js";
import * as store from "./store.js";

const MARKETS = {
  crypto: { label: "คริปโต - Binance คู่ USDT (เรียลไทม์)", intervals: crypto.INTERVALS },
  th: { label: "หุ้นไทย - SET/mai (ดีเลย์ 15 นาที)", intervals: stocks.INTERVALS },
  us: { label: "หุ้นอเมริกา - NYSE/Nasdaq (ดีเลย์ 15 นาที)", intervals: stocks.INTERVALS },
};
const OPS = [">", ">=", "<", "<=", "="];
const BASE_COLS = ["symbol", "price", "change_pct", "turnover"];
const ALERT_EVERY_MS = 5 * 60_000;
const $ = id => document.getElementById(id);
let timer = null, SAVED = [];

function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  Object.assign(e, attrs);
  children.forEach(c => e.append(c));
  return e;
}

// ---------- screening ----------
export async function runScreen(s, onProgress) {
  let rows, note = null;
  if (s.market === "crypto") {
    rows = await crypto.screen(s.interval, r => matchesQuick(r, s.conditions), onProgress);
  } else {
    ({ rows, note } = await stocks.screen(s.market, s.interval, uses(s.conditions, s.sort, TRENDLINE_FIELDS)));
  }
  const hits = rows.filter(r => matches(r, s.conditions));
  if (s.sort) hits.sort((a, b) => (a[s.sort] == null) - (b[s.sort] == null) || (b[s.sort] ?? 0) - (a[s.sort] ?? 0));
  return { scanned: rows.length, hits, note };
}

// ---------- conditions UI ----------
function fieldSelect(value) {
  const s = el("select");
  for (const [k, label] of Object.entries(FIELDS)) s.append(el("option", { value: k, textContent: label }));
  if (value) s.value = value;
  return s;
}

function addCondition(c = { field: "macd", op: ">", value: 0 }) {
  const field = fieldSelect(c.field);
  const op = el("select");
  OPS.forEach(o => op.append(el("option", { value: o, textContent: o })));
  op.value = c.op;
  const kind = el("select");
  kind.append(el("option", { value: "num", textContent: "ตัวเลข" }), el("option", { value: "field", textContent: "ค่าอื่น" }));
  const num = el("input", { type: "number", step: "any", value: typeof c.value === "number" ? c.value : 0 });
  const other = fieldSelect(typeof c.value === "string" ? c.value : "macd_signal");
  kind.value = typeof c.value === "string" ? "field" : "num";
  const sync = () => { num.hidden = kind.value !== "num"; other.hidden = kind.value !== "field"; };
  kind.onchange = sync; sync();
  const row = el("div", { className: "row cond" });
  row.append(field, op, kind, num, other, el("button", { textContent: "✕", title: "ลบ", onclick: () => row.remove() }));
  row.read = () => ({ field: field.value, op: op.value, value: kind.value === "num" ? Number(num.value) : other.value });
  $("conditions").append(row);
}

function setIntervals() {
  const iv = $("interval"), cur = iv.value;
  iv.innerHTML = "";
  MARKETS[$("market").value].intervals.forEach(i => iv.append(el("option", { value: i, textContent: i })));
  if ([...iv.options].some(o => o.value === cur)) iv.value = cur;
}

function currentScreen() {
  return { market: $("market").value, interval: $("interval").value, sort: $("sort").value,
           conditions: [...document.querySelectorAll(".cond")].map(r => r.read()) };
}

function loadScreen(p) {
  $("market").value = p.market; setIntervals();
  $("interval").value = p.interval;
  $("sort").value = p.sort || "turnover";
  $("conditions").innerHTML = "";
  p.conditions.forEach(addCondition);
  $("name").value = p.id ? p.name : "";
  $("alert").checked = !!p.alert;
  $("delete").hidden = !p.id;
}

function fmt(v, col) {
  if (v == null) return "–";
  if (typeof v !== "number") return v;
  if (Number.isInteger(v) && Math.abs(v) < 1000) return String(v);
  if (col === "turnover") return v >= 1e6 ? (v / 1e6).toFixed(2) + " ล้าน" : v.toFixed(0);
  if (col.endsWith("_pct") || col === "rsi14" || col.endsWith("_vol") || col === "volume_ratio") return v.toFixed(2);
  const a = Math.abs(v);
  return a >= 1000 ? v.toFixed(0) : a >= 1 ? v.toFixed(2) : v.toPrecision(4);
}

async function run() {
  const s = currentScreen();
  const t0 = performance.now();
  $("status").textContent = "กำลังสแกน…";
  $("run").disabled = true;
  try {
    const { scanned, hits, note } = await runScreen(s, (d, n) => { $("status").textContent = `กำลังสแกน… ${d}/${n}`; });
    $("count").textContent = `(${hits.length} จาก ${scanned} ตัว)`;
    $("status").textContent = `อัปเดต ${new Date().toLocaleTimeString("th-TH")} · ${((performance.now() - t0) / 1000).toFixed(1)} วินาที`;
    $("note").textContent = note || "";
    const used = new Set(BASE_COLS);
    s.conditions.forEach(c => { used.add(c.field); if (typeof c.value === "string") used.add(c.value); });
    used.add(s.sort);
    const cols = [...used].filter(c => c === "symbol" || c in FIELDS);
    const table = $("results");
    table.innerHTML = "";
    table.append(el("tr", {}, cols.map(c => el("th", { textContent: c === "symbol" ? "ชื่อ" : FIELDS[c] }))));
    for (const r of hits) {
      table.append(el("tr", {}, cols.map(c => {
        const v = r[c];
        return el("td", { textContent: fmt(v, c), className: c === "change_pct" && v != null ? (v >= 0 ? "pos" : "neg") : "" });
      })));
    }
  } catch (e) {
    $("status").textContent = "เกิดข้อผิดพลาด: " + e.message;
  } finally {
    $("run").disabled = false;
  }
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
      const fresh = store.recordHits(s.id, hits.map(r => r.symbol));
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
for (const [k, label] of Object.entries(FIELDS)) $("sort").append(el("option", { value: k, textContent: label }));
// A link like #p3 (preset) or #s<id> (saved screen) opens that screen.
const start = pick(location.hash.slice(1)) ? location.hash.slice(1) : "p0";
loadSaved(start);
loadScreen(pick(start));
$("market").onchange = setIntervals;
$("preset").onchange = () => {
  const v = $("preset").value, p = pick(v);
  history.replaceState(null, "", v ? "#" + v : location.pathname);
  if (p) { loadScreen(p); run(); } else $("delete").hidden = true;
};
$("add").onclick = () => addCondition();
$("run").onclick = run;
$("save").onclick = saveScreen;
$("delete").onclick = deleteScreen;
$("check").onclick = async () => { $("check").disabled = true; await checkAlerts(); $("check").disabled = false; };
$("clear").onclick = () => { store.clearAlerts(); showAlerts(); };
$("auto").onchange = () => { clearInterval(timer); if ($("auto").checked) timer = setInterval(run, 60_000); };
showAlerts();
run().then(checkAlerts);
setInterval(checkAlerts, ALERT_EVERY_MS);
