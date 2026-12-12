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
| Crypto | Binance public market-data API (`data-api.binance.vision`), USDT spot pairs | live price; indicators on closed bars, refreshed each minute | done |
| Thai stocks (SET/mai) | TradingView screener; Yahoo Finance candles for trendlines | about 15 min delayed | done |
| US stocks (NYSE, Nasdaq, AMEX) | TradingView screener; Yahoo Finance candles; optional Alpaca IEX for live prices | 15 min delayed, live prices with an Alpaca key | done |

## Plan

1. Set up the project: backend, condition engine, indicators, web page. (done)
2. Crypto screener with live Binance data; MACD and trendline presets. (done)
3. Thai and US stocks. (done)
4. Saved screens and alerts. (done)

## Layout

- `app/main.py` – API (`/api/meta`, `/api/screen`) and serves the page
- `app/markets/crypto.py` – Binance data and per-pair fields
- `app/markets/stocks.py` – Thai and US stocks
- `app/trendlines.py` – trendline-break detection (support and resistance)
- `app/presets.py` – ready-made screens
- `app/indicators.py` – EMA, MACD, RSI, volume ratio
- `app/conditions.py` – condition fields and matching
- `app/static/` – the web page

## Live US prices (optional)

Sign up for a free account at https://alpaca.markets, create paper-trading API keys, then start the app with:

```bash
export ALPACA_KEY_ID=your_key_id
export ALPACA_SECRET_KEY=your_secret
uvicorn app.main:app --reload
```

US results will then show live IEX prices. Conditions still use the 15-minute-delayed indicators.

TradingView and Yahoo endpoints are unofficial: fine for personal use, but they may change without notice.

## Presets

- Crypto: daily MACD below zero (24h turnover at least 1M USDT)
- Crypto: 1H uptrend line broken (line touched 3+ times, close below it within the last 3 bars, still below)
- Thai: MACD above zero and signal, above EMA 200, turnover at least 20M THB
- Thai: downtrend line broken in an uptrend (price and EMA 50 above EMA 200)
- US: the same two screens, turnover at least 50M USD

Pick a preset, then change any condition or the timeframe. Tick "Refresh every 60 s" to keep it live.

## Saved screens and alerts

Set up a screen, type a name, and press **Save screen**. Saved screens appear under "My screens".
Tick **Alert me on new matches** to have the app re-run that screen every 5 minutes while it is running.
The first check records what matches now; each later check reports symbols that are new since the last one.
Alerts show in the page (and as a browser notification if you allow it).
Saved screens are kept in `data/store.json`.

Change how often alerts are checked with `ALERT_CHECK_SECONDS` (default 300).

### Telegram alerts (optional)

1. In Telegram, message @BotFather, send `/newbot`, and copy the token.
2. Send any message to your new bot, then open `https://api.telegram.org/bot<token>/getUpdates` and copy `chat.id`.
3. Start the app with:

```bash
export TELEGRAM_BOT_TOKEN=your_token
export TELEGRAM_CHAT_ID=your_chat_id
uvicorn app.main:app
```

Alerts only run while the app is running on your computer.
