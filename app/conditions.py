"""Screen conditions: each is `field op value`, where value can be a number or another field."""
from __future__ import annotations

import operator
from typing import Literal, Union

from pydantic import BaseModel

OPS = {">": operator.gt, ">=": operator.ge, "<": operator.lt, "<=": operator.le, "=": operator.eq}

# Fields every market fills in for each symbol. Labels are shown in the page.
FIELDS = {
    "price": "Price",
    "change_pct": "Change %",
    "turnover": "Turnover (value traded)",
    "volume_ratio": "Volume / 20-bar avg",
    "rsi14": "RSI 14",
    "macd": "MACD (12,26,9)",
    "macd_signal": "MACD signal",
    "ema50": "EMA 50",
    "ema200": "EMA 200",
}


class Condition(BaseModel):
    field: str
    op: Literal[">", ">=", "<", "<=", "="]
    value: Union[float, str]  # a number, or another field name


def matches(row: dict, conditions: list[Condition]) -> bool:
    for c in conditions:
        left = row.get(c.field)
        right = row.get(c.value) if isinstance(c.value, str) else c.value
        if left is None or right is None or not OPS[c.op](left, right):
            return False
    return True
