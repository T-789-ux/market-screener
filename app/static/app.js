let FIELDS = {};
const OPS = [">", ">=", "<", "<=", "="];

function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  Object.assign(e, attrs);
  children.forEach(c => e.append(c));
  return e;
}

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
  kind.append(el("option", { value: "num", textContent: "number" }), el("option", { value: "field", textContent: "field" }));
  const num = el("input", { type: "number", step: "any", value: typeof c.value === "number" ? c.value : 0 });
  const other = fieldSelect(typeof c.value === "string" ? c.value : "macd_signal");
  kind.value = typeof c.value === "string" ? "field" : "num";
  const sync = () => { num.hidden = kind.value !== "num"; other.hidden = kind.value !== "field"; };
  kind.onchange = sync; sync();
  const remove = el("button", { textContent: "✕", onclick: () => row.remove() });
  const row = el("div", { className: "row cond" }, [field, op, kind, num, other, remove]);
  row.read = () => ({ field: field.value, op: op.value, value: kind.value === "num" ? Number(num.value) : other.value });
  document.getElementById("conditions").append(row);
}

async function run() {
  const conditions = [...document.querySelectorAll(".cond")].map(r => r.read());
  const res = await fetch("/api/screen", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ market: document.getElementById("market").value, conditions }),
  });
  const data = await res.json();
  document.getElementById("count").textContent = `(${data.count})`;
  const table = document.getElementById("results");
  table.innerHTML = "";
  if (!data.rows.length) return;
  const cols = ["symbol", ...Object.keys(FIELDS)];
  table.append(el("tr", {}, cols.map(c => el("th", { textContent: FIELDS[c] || "Symbol" }))));
  for (const r of data.rows) {
    table.append(el("tr", {}, cols.map(c => {
      const v = r[c];
      return el("td", { textContent: v == null ? "–" : typeof v === "number" ? +v.toFixed(4) : v });
    })));
  }
}

(async () => {
  const meta = await (await fetch("/api/meta")).json();
  FIELDS = meta.fields;
  const m = document.getElementById("market");
  for (const [k, label] of Object.entries(meta.markets)) m.append(el("option", { value: k, textContent: label }));
  // Default screen: "MACD above zero and above signal, price above EMA 200"
  addCondition({ field: "macd", op: ">", value: 0 });
  addCondition({ field: "macd", op: ">", value: "macd_signal" });
  addCondition({ field: "price", op: ">", value: "ema200" });
  document.getElementById("add").onclick = () => addCondition();
  document.getElementById("run").onclick = run;
  run();
})();
