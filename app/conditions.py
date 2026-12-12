"""Screen conditions: each is `field op value`, where value can be a number or another field."""
from __future__ import annotations

import operator
from typing import Literal, Union

from pydantic import BaseModel

OPS = {">": operator.gt, ">=": operator.ge, "<": operator.lt, "<=": operator.le, "=": operator.eq}

# Fields a market can fill in for each symbol. Labels are shown in the page.
FIELDS = {
    "price": "Price (live)",
    "change_pct": "Change 24h %",
    "turnover": "Turnover 24h",
    "close": "Last closed bar",
    "volume_ratio": "Volume / recent average",
    "rsi14": "RSI 14",
    "macd": "MACD (12,26,9)",
    "macd_signal": "MACD signal",
    "macd_hist": "MACD histogram",
    "macd_pct": "MACD as % of price",
    "macd_cross": "MACD vs signal (2 just crossed up, 1 above, -1 below, -2 just crossed down)",
    "ema50": "EMA 50",
    "ema200": "EMA 200",
    "support_break": "Broke uptrend line (1 = yes)",
    "resistance_break": "Broke downtrend line (1 = yes)",
    "sup_touches": "Uptrend line: touches",
    "sup_length": "Uptrend line: length (bars)",
    "sup_break_pct": "Uptrend line: distance past line %",
    "sup_break_vol": "Uptrend line: break bar volume / 20-bar avg",
    "sup_bars_since": "Uptrend line: bars since break",
    "res_touches": "Downtrend line: touches",
    "res_length": "Downtrend line: length (bars)",
    "res_break_pct": "Downtrend line: distance past line %",
    "res_break_vol": "Downtrend line: break bar volume / 20-bar avg",
    "res_bars_since": "Downtrend line: bars since break",
}

# Fields known before downloading candles, so they can filter early.
QUICK_FIELDS = {"price", "change_pct", "turnover"}


class Condition(BaseModel):
    field: str
    op: Literal[">", ">=", "<", "<=", "="]
    value: Union[float, str]  # a number, or another field name


def _check(row: dict, c: Condition) -> bool:
    left = row.get(c.field)
    right = row.get(c.value) if isinstance(c.value, str) else c.value
    return left is not None and right is not None and OPS[c.op](left, right)


def matches(row: dict, conditions: list[Condition]) -> bool:
    return all(_check(row, c) for c in conditions)


def matches_quick(row: dict, conditions: list[Condition]) -> bool:
    """Only the conditions that use quick fields on both sides."""
    quick = [c for c in conditions
             if c.field in QUICK_FIELDS and (not isinstance(c.value, str) or c.value in QUICK_FIELDS)]
    return matches(row, quick)


TRENDLINE_FIELDS = {"support_break", "resistance_break"} | {f for f in FIELDS if f.startswith(("sup_", "res_"))}


def uses(conditions: list[Condition], sort: str | None, fields: set[str]) -> bool:
    names = {c.field for c in conditions} | {c.value for c in conditions if isinstance(c.value, str)} | {sort}
    return bool(names & fields)
