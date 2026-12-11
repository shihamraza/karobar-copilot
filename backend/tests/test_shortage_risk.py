"""FR-INV-8 stock shortages for confirmed orders; FR-SCH-7 orders that can't be met given capacity."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from tests.test_orders import _make_order


def _tomorrow(hour=17):
    d = datetime.now(ZoneInfo("Asia/Karachi")) + timedelta(days=1)
    return d.replace(hour=hour, minute=0, second=0, microsecond=0).isoformat()


def test_no_shortage_when_stock_covers(bakery, client):
    _make_order(client, "Cupcake", 2, deadline=_tomorrow())
    assert client.get("/api/inventory/shortages").json() == []


def test_shortage_when_confirmed_orders_need_more_than_on_hand(bakery, client):
    # seeded cocoa is 0.35 kg and each cake uses 0.1 kg: four cakes need more than that
    for h in (11, 13, 15, 17):
        _make_order(client, "Chocolate Cake", 1, deadline=_tomorrow(h))
    rows = client.get("/api/inventory/shortages").json()
    cocoa = next(r for r in rows if "ocoa" in r["name"])
    assert cocoa["required"] > cocoa["available"]
    assert any("Not enough" in n["title"] for n in client.get("/api/notifications").json())


def test_cancel_clears_shortage(bakery, client):
    ids = [_make_order(client, "Chocolate Cake", 1, deadline=_tomorrow(h))["id"] for h in (11, 13, 15, 17)]
    for i in ids:
        client.post(f"/api/orders/{i}/status", json={"to_status": "cancelled"})
    assert client.get("/api/inventory/shortages").json() == []


def test_overbooked_day_flags_last_orders(bakery, client):
    # bakery capacity is 8/day; manual orders can exceed it
    ids = [_make_order(client, "Cupcake", 1, deadline=_tomorrow(10 + i % 10))["id"] for i in range(10)]
    risk = client.get("/api/schedule/at-risk").json()
    assert [r["order_id"] for r in risk] and {r["order_id"] for r in risk} == set(ids[8:])
    assert "over capacity" in risk[0]["reason"]
    assert any("Overbooked" in n["title"] for n in client.get("/api/notifications").json())


def test_ready_orders_are_not_at_risk(bakery, client):
    ids = [_make_order(client, "Cupcake", 1, deadline=_tomorrow(10 + i % 10))["id"] for i in range(9)]
    for st in ("in_production", "ready"):
        client.post(f"/api/orders/{ids[8]}/status", json={"to_status": st})
    assert client.get("/api/schedule/at-risk").json() == []


def test_within_capacity_nothing_at_risk(bakery, client):
    for i in range(3):
        _make_order(client, "Cupcake", 1, deadline=_tomorrow(12 + i))
    assert client.get("/api/schedule/at-risk").json() == []
