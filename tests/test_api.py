from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_screen_sample():
    body = {"market": "sample", "conditions": [{"field": "rsi14", "op": ">", "value": 70}]}
    data = client.post("/api/screen", json=body).json()
    assert {r["symbol"] for r in data["rows"]} == {"CBG", "OSP", "TU"}


def test_meta_has_presets():
    meta = client.get("/api/meta").json()
    assert "crypto" in meta["markets"] and meta["presets"]


def test_page_served():
    assert "Market Screener" in client.get("/").text
