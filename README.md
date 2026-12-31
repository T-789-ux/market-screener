# Market Screener

A personal screener for Thai stocks, US stocks and crypto that runs entirely on GitHub Pages.
Pick a market and timeframe, add conditions (for example `MACD > 0`, `MACD > MACD signal`,
`Price > EMA 200`, `Broke downtrend line = 1`), and run the screen.

**Site:** https://t-789-ux.github.io/market-screener/

## How it works

Everything runs in your browser; there is no server.

| Market | Data | Freshness |
| --- | --- | --- |
| Crypto (Binance USDT spot) | Binance public market-data API, called from the browser | live price; indicators and trendlines on closed bars |
| Thai stocks (SET/mai) | price, turnover, dividends: TradingView public screener; indicators and trendlines: worked out in the browser from Yahoo Finance candles, like crypto | price about 15 min delayed; candles refreshed every 30 min on weekdays, closed bars only |
| US stocks (NYSE, Nasdaq, AMEX) | TradingView public screener, called from the browser | about 15 min delayed |
| US stock trendlines (1h, 1d, 1w) | Yahoo Finance candles, processed by GitHub Actions | refreshed every 30 min on weekdays |

Thai stocks are screened the same way as crypto: the page takes the stocks that pass the price and turnover
conditions, loads 400 closed candles for each one on each timeframe the screen needs, and works out MACD, RSI,
EMA, volume and trendlines with the same code as crypto (`web/js/bars.js`). That covers every Thai stock
(about 840) on every timeframe (15m, 1h, 4h, 1d, 1w), and every Thai chart is drawn from those candles.

Yahoo Finance blocks browser requests, so `scripts/build_candles.py` (Thai candles) and `scripts/build_trendlines.py`
(top 600 US stocks) run in GitHub Actions (`.github/workflows/pages.yml`), write `web/data/`, and deploy the site
together with that data. Yahoo has no 4h bars, so Thai 4h bars are joined from hourly bars at 10:00 and 14:00.

TradingView and Yahoo endpoints are unofficial: fine for personal use, but they may change without notice.

## Condition categories

Conditions are grouped into categories, each with its own colour: MACD, RSI, divergence, swing high / low, consolidation,
trendlines and risk/reward, plus price / volume / EMA and dividends in the condition list. The quick choices are one collapsible
section per category; its header shows what is chosen, and the categories a screen uses open when it is loaded.
`GROUPS` and `groupOf` in `web/js/conditions.js` decide a field's category, and `[data-group]` in `web/style.css` its colour.

## Conditions on several timeframes

Each condition has its own timeframe box: the screen's main timeframe, one timeframe (for example `1h`),
or "1d หรือ 1w", which passes if the condition holds on either one. For example, the first preset is
"MACD < 0 on 1d" and "broke an uptrend line on 1h".

"เทียบ Signal" under MACD (`macd_align = 1`) passes when the MACD line sits on the same side of its signal line as
it does of zero: below zero it must also be below the signal line, above zero it must also be above it.
Tick it per timeframe in the quick choices; the "MACD 4H และ 1D ใต้ศูนย์" presets use it on 4h and 1d.

"ทะลุเส้นกด" under RSI (`rsi_res_break = 1`) draws a downtrend line over RSI 14 swing highs (at least 3 touches,
last 120 bars) and passes when RSI closes above it within the last 3 bars. It is worked out from candles, so it
covers crypto and Thai stocks. Every chart now has an RSI pane with that line (solid once broken, dashed before).

The "ระดับ RSI 14" quick row sets an RSI level per timeframe: "ต่ำกว่า" (default 30) or "สูงกว่า" (default 70), and the
number can be changed. It writes an ordinary `rsi14 < 30` condition with that timeframe into the list.

"สวิงไฮล่าสุด" and "สวิงโลล่าสุด" compare the latest swing with the previous one of the same kind, per timeframe
(1h, 4h, 1d in the quick choices, any timeframe in the condition list). They write `swing_high_pct > 0` (higher) or
`< 0` (lower); the number is the difference in percent, so it can also be used as a minimum move. A swing is the
highest high or lowest low of 3 bars on each side, so it counts once 3 more bars have closed, and highs and lows
always alternate (`web/js/swings.js`). The chart marks and joins the two swings. Crypto and Thai stocks only.

"ไดเวอร์เจนซ์" finds regular divergence between the candles and RSI 14, the MACD line, or either one, on every
timeframe (15m, 1h, 4h, 1d, 1w) or on any of them. Bullish (`rsi_bull_div`, `macd_bull_div`, `osc_bull_div` = 1): price
makes a lower low while the indicator makes a higher low. Bearish (`*_bear_div`): price makes a higher high
while the indicator makes a lower high. It compares whole waves (ชุด) of the indicator, not a fixed number of bars: the
latest finished wave against the previous one on the same side. A MACD wave is one group of histogram bars on the same
side of zero and ends when MACD crosses its signal line; an RSI wave is one move down or up and ends when RSI turns back
10 points. The signal shows for 10 bars after the second wave ends, as long as price does not pass that wave's low (or
high) (`web/js/divergence.js`). The chart draws the line on the candles and on the indicator and numbers the two waves.
Crypto and Thai stocks only.

"คอนโซลิเดชัน" (`cons_bars >= 20`) finds price moving sideways in a box up to the latest closed bar. The quick choices
cover 1h, 4h, 1d, 1w (ticking several means all of them) or any one of the four, each with its own minimum number of bars (10 to 200, default 20); the condition list takes any timeframe. The box
is the longest one of 10 to 200 bars whose Choppiness Index is at least 61.8, where price has gone between the top and
bottom quarter at least four times taking turns, and the last close is still inside the box of the bars before it
(`web/js/consolidation.js`). `cons_bars` is its length, so `cons_bars <= 50` sets a maximum, and `cons_width_pct`
is its height in percent, for example `cons_width_pct < 10`. The chart draws the top and bottom edge. Crypto and Thai stocks only.

"RR ความคุ้มค่า" (`rr_long >= 2`, `rr_short >= 2`) finds trades whose target is at least that many times further away than
their stop; the minimum is typed in per timeframe (default 2). Entry is the latest price. For a buy, the stop is the latest
swing low, which must still hold, moved out to one ATR 14 if it is closer than that; the target is the latest swing high
above price. Without one (price at a new high), or when the candles stopped updating, there is no RR. A sell is the same upside down (`web/js/riskreward.js`).
`rr_long_stop`, `rr_long_target` and `rr_long_risk_pct` (distance to the stop in percent, for example `<= 5`) can be used too.
The chart draws entry, stop and target. RR says nothing about the odds of winning and leaves out fees. Crypto and Thai stocks only.

## Charts

Click a result to see its chart: candles, EMA 50 (orange), EMA 200 (purple), the trendline that broke
(red for an uptrend line, green for a downtrend line) and MACD underneath. Switch timeframes with the buttons.
Crypto charts load from Binance and Thai stock charts from the saved Thai candles. US stock charts use candles
saved by the data job for every stock that broke a line; for other US stocks or timeframes the page shows
TradingView's free embedded chart instead.
Charts use TradingView's Lightweight Charts library (Apache 2.0, `web/vendor/`).

## Thai dividend statistics

Thai stocks have dividend fields for screening (current yield, 5-year average yield, payout ratio, years paid in a row,
years paid out of the last 10, days since the last XD date). Clicking a Thai stock shows its dividend history under the chart:
yearly totals and yields for the last 10 years and recent XD dates. History comes from Yahoo Finance via
`scripts/build_dividends.py` in the same GitHub Action; current yield, payout and streaks come from TradingView.

## Saved screens and alerts

Name a screen and press **Save screen**; it appears under "My screens". Saved screens are stored in your
browser (localStorage), so they stay on the device and browser where you saved them.

Tick **Alert me on new matches** and the page re-checks that screen every 5 minutes while it is open.
The first check records what matches now; each later check reports symbols that are new since then,
in the Alerts list and as a browser notification if you allow it.

## Deploying

Every push to `main` runs the tests, builds the trendline data and deploys `web/` to GitHub Pages.
The same workflow also runs on a schedule and can be started by hand from the Actions tab.

## Layout

- `web/` – the site: `index.html`, `style.css`, `js/`
  - `js/crypto.js`, `js/stocks.js` – data
  - `js/bars.js`, `js/indicators.js`, `js/trendlines.js`, `js/swings.js`, `js/divergence.js`, `js/consolidation.js`, `js/riskreward.js`, `js/conditions.js` – calculations
  - `js/presets.js`, `js/store.js`, `js/app.js` – presets, saved screens, page logic
- `scripts/build_candles.py` – the Thai candle job; `scripts/build_trendlines.py`, `app/` – the US trendline job (Python)
- `tests/` – Python tests (`pytest`) and JS tests (`node --test tests/js/test.mjs`)

## Run locally

```bash
python3 scripts/build_candles.py      # Thai candles, needs: pip install -r requirements.txt
python3 scripts/build_trendlines.py   # optional, US trendlines
python3 -m http.server -d web 8000
```

Then open http://localhost:8000.
