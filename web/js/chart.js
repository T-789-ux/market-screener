// Price chart (candles, EMA 50/200, trendlines) with MACD and RSI panes underneath.
import { createChart, CrosshairMode, LineStyle } from "../vendor/lightweight-charts.mjs";
import { ema, macd, rsi } from "./indicators.js";
import { rsiTrendFields } from "./trendlines.js";

const THEME = {
  layout: { background: { color: "#181b22" }, textColor: "#c9ceda" },
  grid: { vertLines: { color: "#232834" }, horzLines: { color: "#232834" } },
  crosshair: { mode: CrosshairMode.Normal },
  rightPriceScale: { borderColor: "#2a2f3a", minimumWidth: 90 },
  timeScale: { borderColor: "#2a2f3a", timeVisible: true },
  localization: { locale: "th-TH" },
};

// bars: [{t (unix seconds), o, h, l, c, v}], lines: [{t0, v0, t1, v1, color, title}]
// markers: [{date: "YYYY-MM-DD", text}] are placed under the first bar on or after that date.
// swings: [{t (bar time), above, color, text}] mark swing highs (above the bar) and swing lows (below it).
// showFrom: bar time that must be in view when the chart opens.
// divs: [{osc: "rsi" | "macd", price, ind, color, title}] draw a divergence on the candles and on the indicator's pane.
export function drawChart(container, bars, lines = [], title = "", markers = [], swings = [], divs = [], showFrom = null) {
  container.innerHTML = "";
  const head = document.createElement("div");
  head.className = "chart-title";
  head.textContent = title;
  const top = document.createElement("div"), bottom = document.createElement("div"), third = document.createElement("div");
  container.append(head, top, bottom, third);
  const width = container.clientWidth || 800;
  const price = createChart(top, { ...THEME, width, height: 360 });
  const pane = createChart(bottom, { ...THEME, width, height: 150 });
  const rpane = createChart(third, { ...THEME, width, height: 140 });

  const candles = price.addCandlestickSeries({ upColor: "#22c55e", downColor: "#ef4444", borderVisible: false,
                                               wickUpColor: "#22c55e", wickDownColor: "#ef4444" });
  candles.setData(bars.map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c })));

  const ms = [];
  for (const m of markers) {
    const t = Date.parse(m.date + "T00:00:00+07:00") / 1000;
    let i = bars.findIndex(b => b.t >= t);
    if (i < 0) continue;
    if (i > 0 && bars[i].t > t && bars[i - 1].t <= t) i -= 1; // weekly/monthly bar that contains the date
    if (bars[i].t > t + 7 * 86400) continue; // date is before the first bar
    ms.push({ time: bars[i].t, position: "belowBar", color: "#facc15", shape: "arrowUp", text: m.text });
  }
  ms.sort((a, b) => a.time - b.time);
  const all = ms.concat(swings.map(w => ({ time: w.t, position: w.above ? "aboveBar" : "belowBar", color: w.color,
                                           shape: w.above ? "arrowDown" : "arrowUp", text: w.text })));
  all.sort((a, b) => a.time - b.time);
  if (all.length) candles.setMarkers(all);

  const closes = bars.map(b => b.c);
  const line = (vals, color, w = 1) => {
    const s = price.addLineSeries({ color, lineWidth: w, priceLineVisible: false, lastValueVisible: false });
    s.setData(bars.map((b, i) => ({ time: b.t, value: vals[i] })).map(p => (p.value == null ? { time: p.time } : p)));
  };
  line(ema(closes, 50), "#f59e0b");
  line(ema(closes, 200), "#a78bfa");

  for (const l of lines) {
    if (!l) continue;
    const s = price.addLineSeries({ color: l.color, lineWidth: 2, lineStyle: LineStyle.Solid,
                                    priceLineVisible: false, lastValueVisible: false, title: l.title });
    s.setData([{ time: l.t0, value: l.v0 }, { time: l.t1, value: l.v1 }]);
  }

  const [m, sg, h] = macd(closes);
  const hist = pane.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
  hist.setData(bars.map((b, i) => ({ time: b.t, value: h[i], color: h[i] >= 0 ? "#22c55e88" : "#ef444488" })).map(p => (p.value == null ? { time: p.time } : p)));
  const ml = pane.addLineSeries({ color: "#3b82f6", lineWidth: 1, priceLineVisible: false, title: "MACD" });
  ml.setData(bars.map((b, i) => ({ time: b.t, value: m[i] })).map(p => (p.value == null ? { time: p.time } : p)));
  const sl = pane.addLineSeries({ color: "#f97316", lineWidth: 1, priceLineVisible: false, title: "Signal" });
  sl.setData(bars.map((b, i) => ({ time: b.t, value: sg[i] })).map(p => (p.value == null ? { time: p.time } : p)));
  ml.createPriceLine({ price: 0, color: "#8a90a0", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false });

  // RSI 14 with 70/30 guides and its downtrend line (เส้นกด): solid once RSI has broken above it.
  const rv = rsi(closes);
  const rl = rpane.addLineSeries({ color: "#e879f9", lineWidth: 1, priceLineVisible: false, title: "RSI 14" });
  rl.setData(bars.map((b, i) => ({ time: b.t, value: rv[i] })).map(p => (p.value == null ? { time: p.time } : p)));
  for (const lv of [70, 30]) rl.createPriceLine({ price: lv, color: "#8a90a0", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false });
  const rt = rsiTrendFields(rv, bars.map(b => b.t))._rsi_line;
  if (rt) {
    const s = rpane.addLineSeries({ color: "#22c55e", lineWidth: 2, lineStyle: rt.broken ? LineStyle.Solid : LineStyle.Dashed,
                                    priceLineVisible: false, lastValueVisible: false, title: rt.broken ? "RSI ทะลุเส้นกด" : "RSI เส้นกด" });
    s.setData([{ time: rt.t0, value: rt.v0 }, { time: rt.t1, value: rt.v1 }]);
  }

  // Divergences: one line on the candles and one on the RSI or MACD pane. RSI and MACD can share the candle line.
  const segment = (chart, l, color) => {
    const s = chart.addLineSeries({ color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    s.setData([{ time: l.t0, value: l.v0 }, { time: l.t1, value: l.v1 }]);
  };
  const drawn = new Set();
  for (const d of divs) {
    const key = `${d.price.t0}-${d.price.t1}-${d.color}`;
    if (!drawn.has(key)) segment(price, d.price, d.color);
    drawn.add(key);
    segment(d.osc === "rsi" ? rpane : pane, d.ind, d.color);
  }
  // Number the two waves (ชุด) that were compared, on the indicator itself.
  for (const [osc, series] of [["macd", ml], ["rsi", rl]]) {
    const waves = divs.filter(d => d.osc === osc).flatMap(d => [["1", d.ind.t0], ["2", d.ind.t1]].map(([no, time]) => ({
      time, position: d.side === "bull" ? "belowBar" : "aboveBar", color: d.color, shape: "circle", size: 0.5, text: "ชุด " + no })));
    if (waves.length) series.setMarkers(waves.sort((a, b) => a.time - b.time));
  }

  // Keep all panes scrolled together.
  const n = bars.length;
  // Divergences are short and recent: zoom in, and leave room so the labels on the right don't cover them.
  // Otherwise show the last ~150 bars, or back to the latest XD marker or the oldest marked swing if that is earlier.
  let from = n - (divs.length ? 90 : 150);
  if (ms.length && !divs.length) from = Math.min(from, bars.findIndex(b => b.t === ms[ms.length - 1].time) - 10);
  for (const w of swings) from = Math.min(from, bars.findIndex(b => b.t === w.t) - 10);
  for (const d of divs) from = Math.min(from, bars.findIndex(b => b.t === d.price.t0) - 10);
  if (showFrom !== null) from = Math.min(from, bars.findIndex(b => b.t === showFrom) - 10);
  let syncing = false;
  const charts = [price, pane, rpane];
  for (const c of charts) {
    c.timeScale().subscribeVisibleLogicalRangeChange(r => {
      if (!r || syncing) return;
      syncing = true;
      for (const o of charts) if (o !== c) o.timeScale().setVisibleLogicalRange(r);
      syncing = false;
    });
  }
  price.timeScale().setVisibleLogicalRange({ from: Math.max(0, from), to: n + (divs.length ? 14 : 3) });
}

// Fallback when we have no candles for a stock: TradingView's free embedded chart, with MACD.
export function tradingViewWidget(container, tvSymbol, interval) {
  const iv = { "15m": "15", "1h": "60", "4h": "240", "1d": "D", "1w": "W" }[interval] || "D";
  const params = new URLSearchParams({ symbol: tvSymbol, interval: iv, theme: "dark", locale: "th_TH",
                                       studies: "MACD@tv-basicstudies\u001fRSI@tv-basicstudies", hide_side_toolbar: "1" });
  container.innerHTML = `<p class="muted">ยังไม่มีข้อมูลแท่งเทียนของตัวนี้ในไทม์เฟรมนี้ จึงแสดงกราฟจาก TradingView แทน (ไม่มีเส้นเทรนไลน์)</p>`;
  const f = document.createElement("iframe");
  f.src = `https://s.tradingview.com/widgetembed/?${params}`;
  f.style.cssText = "width:100%;height:520px;border:0";
  container.append(f);
}
