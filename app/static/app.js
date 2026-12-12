let META = {};
const OPS = [">", ">=", "<", "<=", "="];
const BASE_COLS = ["symbol", "price", "change_pct", "turnover"];
let timer = null;
let SAVED = [];
let lastAlertTime = null;
const $ = id => document.getElementById(id);

function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  Object.assign(e, attrs);
  children.forEach(c => e.append(c));
  return e;
}

function fieldSelect(value) {
  const s = el("select");
  for (const [k, label] of Object.entries(META.fields)) s.append(el("option", { value: k, textContent: label }));
  if (value) s.value = value;
  return s;
}

function addCondition(c = { field: "macd", op: ">", value: 0 }) {
  const field = fieldSelect(c.field);
  const op = el("select");
  OPS.forEach(o => op.append(el("option", { value: o, textContent: o })));
  op.value = c.op;
  const kind = el("select");
  kind.append(el("option", { value: "num", textContent: "number" }), el("option", { value: "field", textContent: "field" }));
  const num = el("input", { type: "number", step: "any", value: typeof c.value === "number" ? c.value : 0 });
  const other = fieldSelect(typeof c.value === "string" ? c.value : "macd_signal");
  kind.value = typeof c.value === "string" ? "field" : "num";
  const sync = () => { num.hidden = kind.value !== "num"; other.hidden = kind.value !== "field"; };
  kind.onchange = sync; sync();
  const remove = el("button", { textContent: "✕", title: "Remove", onclick: () => row.remove() });
  const row = el("div", { className: "row cond" }, [field, op, kind, num, other, remove]);
  row.read = () => ({ field: field.value, op: op.value, value: kind.value === "num" ? Number(num.value) : other.value });
  $("conditions").append(row);
}

function setIntervals() {
  const iv = $("interval"), cur = iv.value;
  iv.innerHTML = "";
  META.markets[$("market").value].intervals.forEach(i => iv.append(el("option", { value: i, textContent: i })));
  if ([...iv.options].some(o => o.value === cur)) iv.value = cur;
}

function loadPreset(p) {
  $("name").value = p.id ? p.name : "";
  $("alert").checked = !!p.alert;
  $("delete").hidden = !p.id;
  $("market").value = p.market; setIntervals();
  $("interval").value = p.interval;
  $("sort").value = p.sort || "turnover";
  $("conditions").innerHTML = "";
  p.conditions.forEach(addCondition);
}

function fmt(v, col) {
  if (v == null) return "–";
  if (typeof v !== "number") return v;
  if (col === "turnover") return v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : v.toFixed(0);
  if (col.endsWith("_pct") || col === "rsi14" || col.endsWith("_vol") || col === "volume_ratio") return v.toFixed(2);
  const a = Math.abs(v);
  return a >= 1000 ? v.toFixed(0) : a >= 1 ? v.toFixed(2) : v.toPrecision(4);
}

async function run() {
  const conditions = [...document.querySelectorAll(".cond")].map(r => r.read());
  $("status").textContent = "Scanning…";
  $("run").disabled = true;
  try {
    const res = await fetch("/api/screen", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ market: $("market").value, interval: $("interval").value, sort: $("sort").value, conditions }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || res.statusText);
    $("count").textContent = `(${data.count} of ${data.scanned})`;
    $("status").textContent = `Updated ${data.as_of} · ${data.seconds}s` + (data.note ? ` · ${data.note}` : "");
    const used = new Set(BASE_COLS);
    conditions.forEach(c => { used.add(c.field); if (typeof c.value === "string") used.add(c.value); });
    used.add($("sort").value);
    const cols = [...used].filter(c => c === "symbol" || c in META.fields);
    const table = $("results");
    table.innerHTML = "";
    table.append(el("tr", {}, cols.map(c => el("th", { textContent: c === "symbol" ? "Symbol" : META.fields[c] }))));
    for (const r of data.rows) {
      table.append(el("tr", {}, cols.map(c => {
        const v = r[c];
        const cls = c === "change_pct" && v != null ? (v >= 0 ? "pos" : "neg") : "";
        return el("td", { textContent: fmt(v, c), className: cls });
      })));
    }
  } catch (e) {
    $("status").textContent = "Error: " + e.message;
  } finally {
    $("run").disabled = false;
  }
}

(async () => {
  META = await (await fetch("/api/meta")).json();
  for (const [k, m] of Object.entries(META.markets)) $("market").append(el("option", { value: k, textContent: m.label }));
  for (const [k, label] of Object.entries(META.fields)) $("sort").append(el("option", { value: k, textContent: label }));
  await loadSaved();
  $("market").onchange = setIntervals;
  $("preset").onchange = () => {
    const p = pick($("preset").value);
    if (p) { loadPreset(p); run(); } else { $("delete").hidden = true; }
  };
  $("save").onclick = saveScreen;
  $("delete").onclick = deleteScreen;
  $("check").onclick = async () => { $("check").disabled = true; await fetch("/api/alerts/check", { method: "POST" }); await loadAlerts(); $("check").disabled = false; };
  $("alert").onchange = () => { if ($("alert").checked && "Notification" in window) Notification.requestPermission(); };
  loadAlerts();
  setInterval(loadAlerts, 30000);
  $("add").onclick = () => addCondition();
  $("run").onclick = run;
  $("auto").onchange = () => { clearInterval(timer); if ($("auto").checked) timer = setInterval(run, 60000); };
  $("preset").value = "p0";
  loadPreset(META.presets[0]);
  run();
})();

function pick(v) {
  if (!v) return null;
  return v[0] === "p" ? META.presets[+v.slice(1)] : SAVED.find(s => s.id === v.slice(1));
}

async function loadSaved(selectId) {
  SAVED = await (await fetch("/api/screens")).json();
  const sel = $("preset");
  sel.innerHTML = "";
  sel.append(el("option", { value: "", textContent: "Custom" }));
  if (SAVED.length) {
    const g = el("optgroup", { label: "My screens" });
    SAVED.forEach(s => g.append(el("option", { value: "s" + s.id, textContent: s.name + (s.alert ? " 🔔" : "") })));
    sel.append(g);
  }
  const g = el("optgroup", { label: "Presets" });
  META.presets.forEach((p, i) => g.append(el("option", { value: "p" + i, textContent: p.name })));
  sel.append(g);
  if (selectId) sel.value = "s" + selectId;
}

function currentScreen() {
  return {
    market: $("market").value, interval: $("interval").value, sort: $("sort").value,
    conditions: [...document.querySelectorAll(".cond")].map(r => r.read()),
  };
}

async function saveScreen() {
  const name = $("name").value.trim();
  if (!name) { $("status").textContent = "Give the screen a name first."; return; }
  const existing = pick($("preset").value);
  const body = { ...currentScreen(), name, alert: $("alert").checked };
  if (existing && existing.id && existing.name === name) body.id = existing.id;
  const res = await fetch("/api/screens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const saved = await res.json();
  if (!res.ok) { $("status").textContent = "Error: " + (saved.detail || res.statusText); return; }
  await loadSaved(saved.id);
  $("delete").hidden = false;
  $("status").textContent = `Saved "${saved.name}"` + (saved.alert ? " with alerts on." : ".");
}

async function deleteScreen() {
  const s = pick($("preset").value);
  if (!s || !s.id) return;
  await fetch("/api/screens/" + s.id, { method: "DELETE" });
  await loadSaved();
  $("preset").value = "";
  $("delete").hidden = true;
  $("status").textContent = `Deleted "${s.name}".`;
}

async function loadAlerts() {
  const data = await (await fetch("/api/alerts")).json();
  $("alert-info").textContent = `(checked every ${Math.round(data.check_every_seconds / 60)} min` + (data.telegram ? ", also sent to Telegram)" : ")");
  const ul = $("alerts");
  ul.innerHTML = "";
  if (!data.alerts.length) ul.append(el("li", { className: "muted", textContent: "No alerts yet. Save a screen with alerts on; the first check records current matches, later checks report new ones." }));
  data.alerts.forEach(a => ul.append(el("li", {}, [
    el("span", { className: "time", textContent: a.time }),
    `${a.screen}: new ${a.symbols.join(", ")}`,
  ])));
  const newest = data.alerts[0];
  if (newest && lastAlertTime && newest.time > lastAlertTime && "Notification" in window && Notification.permission === "granted") {
    new Notification(newest.screen, { body: "New: " + newest.symbols.join(", ") });
  }
  if (newest) lastAlertTime = newest.time;
  else lastAlertTime = lastAlertTime || "0";
}
