let META = {};
const OPS = [">", ">=", "<", "<=", "="];
const BASE_COLS = ["symbol", "price", "change_pct", "turnover"];
let timer = null;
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
  META.presets.forEach((p, i) => $("preset").append(el("option", { value: i, textContent: p.name })));
  $("market").onchange = setIntervals;
  $("preset").onchange = () => { if ($("preset").value !== "") { loadPreset(META.presets[$("preset").value]); run(); } };
  $("add").onclick = () => addCondition();
  $("run").onclick = run;
  $("auto").onchange = () => { clearInterval(timer); if ($("auto").checked) timer = setInterval(run, 60000); };
  $("preset").value = 0;
  loadPreset(META.presets[0]);
  run();
})();
