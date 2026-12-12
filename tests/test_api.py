import os
os.environ["ALERTS_OFF"] = "1"

from fastapi.testclient import TestClient

from app.conditions import TRENDLINE_FIELDS, Condition, uses
from app.main import app

client = TestClient(app)


def test_meta_has_markets_and_presets():
    meta = client.get("/api/meta").json()
    assert {"crypto", "th", "us"} <= set(meta["markets"])
    assert all(p["market"] in meta["markets"] for p in meta["presets"])


def test_unknown_market():
    assert client.post("/api/screen", json={"market": "xx"}).status_code == 404


def test_uses_trendline_fields():
    assert uses([Condition(field="resistance_break", op="=", value=1)], None, TRENDLINE_FIELDS)
    assert not uses([Condition(field="macd", op=">", value="macd_signal")], "turnover", TRENDLINE_FIELDS)


def test_page_served():
    assert "Market Screener" in client.get("/").text


def test_save_and_delete_screen(tmp_path, monkeypatch):
    from app import store
    monkeypatch.setattr(store, "PATH", tmp_path / "s.json")
    body = {"name": "Mine", "market": "th", "interval": "1d", "alert": True,
            "conditions": [{"field": "rsi14", "op": "<", "value": 30}]}
    saved = client.post("/api/screens", json=body).json()
    assert saved["id"] and client.get("/api/screens").json()[0]["name"] == "Mine"
    assert client.delete(f"/api/screens/{saved['id']}").status_code == 200
    assert client.get("/api/alerts").json()["alerts"] == []
