from app.conditions import Condition, matches
from app.indicators import ema, macd, rsi, volume_ratio


def test_ema_seed_and_step():
    out = ema([1, 2, 3, 4], 3)
    assert out[:2] == [None, None]
    assert out[2] == 2
    assert out[3] == 3  # 4*0.5 + 2*0.5


def test_rsi_all_up_is_100():
    assert rsi(list(range(1, 30)))[-1] == 100.0


def test_macd_rising_series_is_positive():
    line, sig, hist = macd([float(i) for i in range(1, 60)])
    assert line[-1] > 0 and sig[-1] is not None


def test_volume_ratio():
    assert volume_ratio([10] * 20 + [30]) == 3


def test_conditions_number_and_field():
    row = {"macd": 0.5, "macd_signal": 0.2, "price": 10, "ema200": 9}
    conds = [Condition(field="macd", op=">", value=0),
             Condition(field="macd", op=">", value="macd_signal"),
             Condition(field="price", op=">", value="ema200")]
    assert matches(row, conds)
    assert not matches({**row, "macd": -1}, conds)
