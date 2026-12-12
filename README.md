# Market Screener

A personal screener for Thai stocks, US stocks and crypto. Pick a market, add conditions
(for example `MACD > 0`, `MACD > MACD signal`, `Price > EMA 200`), and run the screen.

## Run it on your computer

Needs Python 3.11 or newer.

```bash
git clone https://github.com/T-789-ux/market-screener
cd market-screener
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Then open http://localhost:8000.

Run the tests with `pytest`.

## Data sources (all free)

| Market | Source | Freshness | Status |
| --- | --- | --- | --- |
| Sample | Thai stocks from the planning sheet, close of 11 Dec 2026 | fixed | done |
| Crypto | Binance public market-data API (`data-api.binance.vision`), USDT spot pairs | live price; indicators on closed bars, refreshed each minute | done |
| Thai stocks (SET/mai) | free delayed feed | about 15 min delayed | step 3 |
| US stocks | Alpaca free IEX feed (needs a free API key) | live | step 3 |

## Plan

1. Set up the project: backend, condition engine, indicators, web page. (done)
2. Crypto screener with live Binance data; MACD and trendline presets. (done)
3. Thai and US stocks.
4. Trendline-break detection, saved screens and alerts.

## Layout

- `app/main.py` – API (`/api/meta`, `/api/screen`) and serves the page
- `app/markets/crypto.py` – Binance data and per-pair fields
- `app/trendlines.py` – trendline-break detection (support and resistance)
- `app/presets.py` – ready-made screens
- `app/indicators.py` – EMA, MACD, RSI, volume ratio
- `app/conditions.py` – condition fields and matching
- `app/static/` – the web page

## Presets

- Crypto: daily MACD below zero (24h turnover at least 1M USDT)
- Crypto: 1H uptrend line broken (line touched 3+ times, close below it within the last 3 bars, still below)
- Crypto: 1D downtrend line broken, above EMA 200

Pick a preset, then change any condition or the timeframe. Tick "Refresh every 60 s" to keep it live.
