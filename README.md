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
| Crypto | Binance public API, USDT pairs | live | step 2 |
| Thai stocks (SET/mai) | free delayed feed | about 15 min delayed | step 3 |
| US stocks | Alpaca free IEX feed (needs a free API key) | live | step 3 |

## Plan

1. Set up the project (this commit): backend, condition engine, indicators, web page.
2. Crypto screener with live Binance data; rebuild the MACD and trendline screens.
3. Thai and US stocks.
4. Trendline-break detection, saved screens and alerts.

## Layout

- `app/main.py` – API (`/api/meta`, `/api/screen`) and serves the page
- `app/indicators.py` – EMA, MACD, RSI, volume ratio
- `app/conditions.py` – condition fields and matching
- `app/static/` – the web page
