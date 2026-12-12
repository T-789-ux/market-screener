import asyncio

from app import alerts, store


def test_saved_screens_and_new_match_alerts(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "PATH", tmp_path / "store.json")
    s = store.save_screen({"name": "Test", "market": "crypto", "interval": "1h", "conditions": [], "alert": True})
    assert store.list_screens()[0]["id"] == s["id"]

    results = iter([["BTC", "ETH"], ["BTC", "ETH", "SOL"], ["SOL"]])

    async def fake_run(_):
        return [{"symbol": x} for x in next(results)]

    assert asyncio.run(alerts.check_once(fake_run)) == []          # first run only records
    fired = asyncio.run(alerts.check_once(fake_run))
    assert fired[0]["symbols"] == ["SOL"]                          # SOL is new
    assert asyncio.run(alerts.check_once(fake_run)) == []          # nothing new
    assert store.list_alerts()[0]["symbols"] == ["SOL"]

    assert store.delete_screen(s["id"]) and store.list_screens() == []
