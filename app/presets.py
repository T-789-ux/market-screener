"""Ready-made screens, matching the planning sheet."""

PRESETS = [
    {
        "name": "Crypto: daily MACD below zero",
        "market": "crypto",
        "interval": "1d",
        "sort": "turnover",
        "conditions": [
            {"field": "macd", "op": "<", "value": 0},
            {"field": "turnover", "op": ">=", "value": 1_000_000},
        ],
    },
    {
        "name": "Crypto: 1H uptrend line broken",
        "market": "crypto",
        "interval": "1h",
        "sort": "sup_touches",
        "conditions": [
            {"field": "support_break", "op": "=", "value": 1},
            {"field": "turnover", "op": ">=", "value": 1_000_000},
        ],
    },
    {
        "name": "Crypto: 1D downtrend line broken, above EMA 200",
        "market": "crypto",
        "interval": "1d",
        "sort": "res_break_pct",
        "conditions": [
            {"field": "resistance_break", "op": "=", "value": 1},
            {"field": "price", "op": ">", "value": "ema200"},
            {"field": "turnover", "op": ">=", "value": 1_000_000},
        ],
    },
    {
        "name": "Sample: MACD above zero and signal, above EMA 200",
        "market": "sample",
        "interval": "1d",
        "sort": "turnover",
        "conditions": [
            {"field": "macd", "op": ">", "value": 0},
            {"field": "macd", "op": ">", "value": "macd_signal"},
            {"field": "price", "op": ">", "value": "ema200"},
        ],
    },
]
