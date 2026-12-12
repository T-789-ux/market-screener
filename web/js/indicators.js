// Technical indicators on arrays of closes (oldest first).

export function ema(values, period) {
  const out = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function macd(values, fast = 12, slow = 26, signal = 9) {
  const ef = ema(values, fast), es = ema(values, slow);
  const line = ef.map((f, i) => (f !== null && es[i] !== null ? f - es[i] : null));
  let start = line.findIndex(v => v !== null);
  if (start < 0) start = line.length;
  const sig = new Array(start).fill(null).concat(ema(line.slice(start), signal));
  const hist = line.map((m, i) => (m !== null && sig[i] !== null ? m - sig[i] : null));
  return [line, sig, hist];
}

export function rsi(values, period = 14) {
  const out = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    g += Math.max(d, 0); l += Math.max(-d, 0);
  }
  let ag = g / period, al = l / period;
  const calc = (a, b) => (b === 0 ? 100 : 100 - 100 / (1 + a / b));
  out[period] = calc(ag, al);
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    ag = (ag * (period - 1) + Math.max(d, 0)) / period;
    al = (al * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = calc(ag, al);
  }
  return out;
}

export function volumeRatio(volumes, period = 20) {
  if (volumes.length <= period) return null;
  const avg = volumes.slice(-period - 1, -1).reduce((a, b) => a + b, 0) / period;
  return avg ? volumes[volumes.length - 1] / avg : null;
}
