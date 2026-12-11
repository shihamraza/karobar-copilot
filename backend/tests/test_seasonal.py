"""FR-BI-7: seasonal demand where the data supports it."""
from app.seed.seed import reset_demo


def test_not_enough_data_without_history(bakery, client):
    r = client.get("/api/dashboard/seasonal").json()
    assert r["enough_data"] is False and r["note"]


def test_seasonal_with_60_days_finds_weekday_pattern_and_eid_spike(client):
    reset_demo("home_bakery", 60)
    r = client.get("/api/dashboard/seasonal").json()
    assert r["enough_data"] is True and r["days_of_data"] >= 28
    assert len(r["weekday_pattern"]) == 7 and len(r["weekly"]) >= 8
    assert r["spike_days"], "the seeded Eid rush should show up as a spike"
    assert sum(w["orders"] for w in r["weekly"]) == client.get(
        f"/api/dashboard?start={r['weekly'][0]['start']}").json()["total_orders"]
