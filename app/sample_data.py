"""A few Thai stocks from your sheet (close of 11 Dec 2026), so the page works before live data is wired in.

turnover is in million THB. ema200 is worked out from the sheet's "price above EMA 200 (%)".
"""

_RAW = [
    # symbol, price, change %, turnover, rsi14, macd, signal, % above EMA200
    ("KTB", 42.60, -1.16, 2144.9, 47.6, 0.0802, -0.003096, 9.3),
    ("MINT", 23.35, -0.43, 1025.8, 68.4, 0.4214, 0.2968, 4.2),
    ("CENTEL", 44.60, -5.11, 386.0, 47.2, 0.5423, 0.4230, 12.1),
    ("CBG", 65.50, 0.38, 275.9, 80.7, 2.679, 1.826, 28.1),
    ("BEM", 6.72, -0.59, 266.2, 58.4, 0.1031, 0.09091, 8.1),
    ("OSP", 21.65, 0.93, 256.9, 77.7, 0.8325, 0.6519, 25.1),
    ("TU", 14.30, -0.69, 229.6, 71.9, 0.3196, 0.1858, 14.0),
    ("AWC", 3.20, -1.23, 175.0, 53.8, 0.01972, 0.001821, 14.0),
    ("GLOBAL", 7.22, 2.85, 122.6, 61.4, 0.01881, -0.01275, 4.7),
    ("RBF", 5.20, 0.00, 22.9, 67.1, 0.05223, -0.02257, 12.7),
]

SAMPLE = [
    {
        "symbol": s,
        "price": p,
        "change_pct": ch,
        "turnover": t,
        "rsi14": r,
        "macd": m,
        "macd_signal": sg,
        "ema200": round(p / (1 + above / 100), 4),
        "ema50": None,
        "volume_ratio": None,
    }
    for s, p, ch, t, r, m, sg, above in _RAW
]
