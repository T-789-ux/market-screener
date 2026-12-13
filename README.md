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
| Thai stocks (SET/mai) | TradingView public screener, called from the browser | about 15 min delayed |
| US stocks (NYSE, Nasdaq, AMEX) | same | about 15 min delayed |
| Stock trendlines (1h, 1d, 1w) | Yahoo Finance candles, processed by GitHub Actions | refreshed every 30 min on weekdays |

Yahoo Finance blocks browser requests, so `scripts/build_trendlines.py` runs in GitHub Actions
(`.github/workflows/pages.yml`), writes `web/data/*.json`, and deploys the site together with that data.
It covers the top 400 Thai and top 600 US stocks by turnover.

TradingView and Yahoo endpoints are unofficial: fine for personal use, but they may change without notice.

## Conditions on several timeframes

Each condition has its own timeframe box: the screen's main timeframe, one timeframe (for example `1h`),
or "1d หรือ 1w", which passes if the condition holds on either one. For example, the first preset is
"MACD < 0 on 1d" and "broke an uptrend line on 1h".

## Charts

Click a result to see its chart: candles, EMA 50 (orange), EMA 200 (purple), the trendline that broke
(red for an uptrend line, green for a downtrend line) and MACD underneath. Switch timeframes with the buttons.
Crypto charts load from Binance. Stock charts use candles saved by the data job for every stock that broke
a line; for other stocks or timeframes the page shows TradingView's free embedded chart instead.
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
  - `js/indicators.js`, `js/trendlines.js`, `js/conditions.js` – calculations
  - `js/presets.js`, `js/store.js`, `js/app.js` – presets, saved screens, page logic
- `scripts/build_trendlines.py`, `app/` – the trendline job for stocks (Python)
- `tests/` – Python tests (`pytest`) and JS tests (`node --test tests/js/test.mjs`)

## Run locally

```bash
python3 scripts/build_trendlines.py   # optional, needs: pip install -r requirements.txt
python3 -m http.server -d web 8000
```

Then open http://localhost:8000.
