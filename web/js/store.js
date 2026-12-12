// Saved screens and alerts live in this browser's localStorage.
const KEY = "market-screener";
const load = () => JSON.parse(localStorage.getItem(KEY) || '{"screens":[],"alerts":[],"lastHits":{}}');
const save = d => localStorage.setItem(KEY, JSON.stringify(d));

export const listScreens = () => load().screens;

export function saveScreen(s) {
  const d = load();
  s = { ...s, id: s.id || Math.random().toString(36).slice(2, 10) };
  d.screens = d.screens.filter(x => x.id !== s.id).concat([s]);
  save(d);
  return s;
}

export function deleteScreen(id) {
  const d = load();
  d.screens = d.screens.filter(x => x.id !== id);
  delete d.lastHits[id];
  save(d);
}

// Returns symbols new since the last check, or null on the first check.
export function recordHits(id, symbols) {
  const d = load();
  const prev = d.lastHits[id];
  d.lastHits[id] = symbols;
  save(d);
  if (!prev) return null;
  const old = new Set(prev);
  return symbols.filter(s => !old.has(s));
}

export function addAlert(screen, symbols) {
  const d = load();
  const a = { time: new Date().toLocaleString("th-TH"), screen: screen.name, market: screen.market, symbols };
  d.alerts = [a].concat(d.alerts).slice(0, 200);
  save(d);
  return a;
}

export const listAlerts = () => load().alerts;
export function clearAlerts() { const d = load(); d.alerts = []; save(d); }
