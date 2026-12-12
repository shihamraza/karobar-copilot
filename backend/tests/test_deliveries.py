"""Deliveries: approval-gated booking, mock courier timeline, failure + retry/cancel, seed, schedule items."""
from datetime import timedelta

from app.db import SessionLocal, utcnow
from app.models import Approval, Order
from app.models.ops import Delivery
from app.seed.seed import reset_demo
from app.services import deliveries as svc


def _delivery_order(client):
    p = next(x for x in client.get("/api/products").json() if x["name"] == "Chocolate Cake")
    body = {"customer_name": "D Demo", "customer_phone": "+920000007101", "source_channel": "simulator",
            "fulfilment": "delivery", "address": "House 12, DHA Phase 5", "items": [{"product_id": p["id"], "qty": 1}], "confirm": True}
    r = client.post("/api/orders", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _age(delivery_id: int, seconds: int) -> None:
    """Pretend the courier was booked `seconds` ago."""
    with SessionLocal() as s:
        d = s.get(Delivery, delivery_id)
        d.booked_at = utcnow() - timedelta(seconds=seconds)
        s.commit()


def test_send_for_delivery_waits_for_approval_then_runs_to_delivered(bakery, client):
    o = _delivery_order(client)
    d = client.post(f"/api/orders/{o['id']}/delivery", json={}).json()
    assert d["status"] == "awaiting_approval" and d["approval_id"] and d["fee_paisa"] > 0
    assert d["customer_name"] == "D Demo" and "Chocolate Cake" in d["items"]
    # A second request for the same order is refused while the first is active.
    assert client.post(f"/api/orders/{o['id']}/delivery", json={}).status_code == 409
    # Nothing is booked until the approval is approved.
    pending = [a for a in client.get("/api/approvals").json() if a["type"] == "delivery_booking"]
    assert [a["id"] for a in pending] == [d["approval_id"]]
    r = client.post(f"/api/approvals/{d['approval_id']}/approve", json={})
    assert r.status_code == 200, r.text
    d = client.get(f"/api/deliveries/{d['id']}").json()
    assert d["status"] == "booked" and d["rider_name"]
    _age(d["id"], svc.T_PICKED_UP + 1)
    d = client.get(f"/api/deliveries/{d['id']}").json()
    assert d["status"] == "on_the_way"
    assert client.get(f"/api/orders/{o['id']}").json()["status"] == "out_for_delivery"
    _age(d["id"], svc.T_DELIVERED + 1)
    listed = {x["id"]: x for x in client.get("/api/deliveries").json()}
    assert listed[d["id"]]["status"] == "delivered"
    assert client.get(f"/api/orders/{o['id']}").json()["status"] == "delivered"


def test_reject_cancels_the_booking(bakery, client):
    o = _delivery_order(client)
    d = client.post(f"/api/orders/{o['id']}/delivery", json={}).json()
    assert client.post(f"/api/approvals/{d['approval_id']}/reject", json={}).status_code == 200
    assert client.get(f"/api/deliveries/{d['id']}").json()["status"] == "cancelled"


def test_no_rider_found_then_retry_or_cancel(bakery, client):
    o = _delivery_order(client)
    d = client.post(f"/api/orders/{o['id']}/delivery", json={"simulate_failure": True}).json()
    client.post(f"/api/approvals/{d['approval_id']}/approve", json={})
    _age(d["id"], svc.T_FAIL + 1)
    d = client.get(f"/api/deliveries/{d['id']}").json()
    assert d["status"] == "failed"
    # Retry makes a fresh request that again waits for approval.
    r = client.post(f"/api/deliveries/{d['id']}/retry").json()
    assert r["status"] == "awaiting_approval" and r["id"] != d["id"] and r["approval_id"]
    assert client.get(f"/api/deliveries/{d['id']}").json()["status"] == "cancelled"
    # Cancelling the new one also rejects its pending approval.
    c = client.post(f"/api/deliveries/{r['id']}/cancel").json()
    assert c["status"] == "cancelled"
    a = next(x for x in client.get("/api/approvals?status=rejected").json() if x["id"] == r["approval_id"])
    assert a["status"] == "rejected"


def test_mark_delivered_by_hand_and_pickup_orders_refused(bakery, client):
    o = _delivery_order(client)
    d = client.post(f"/api/orders/{o['id']}/delivery", json={}).json()
    client.post(f"/api/approvals/{d['approval_id']}/approve", json={})
    assert client.post(f"/api/deliveries/{d['id']}/mark-delivered").json()["status"] == "delivered"
    assert client.get(f"/api/orders/{o['id']}").json()["status"] == "delivered"
    p = next(x for x in client.get("/api/products").json() if x["name"] == "Chocolate Cake")
    pick = client.post("/api/orders", json={"customer_name": "P Demo", "customer_phone": "+920000007102", "fulfilment": "pickup",
                                            "items": [{"product_id": p["id"], "qty": 1}], "confirm": True}).json()
    assert client.post(f"/api/orders/{pick['id']}/delivery", json={}).status_code == 409


def test_seed_covers_every_status_on_delivery_orders(client):
    out = reset_demo("home_bakery", 3)
    assert out["deliveries"] >= 6
    ds = client.get("/api/deliveries").json()
    assert {"awaiting_approval", "booked", "rider_assigned", "on_the_way", "delivered", "failed"} <= {d["status"] for d in ds}
    with SessionLocal() as s:
        for d in ds:
            o = s.get(Order, d["order_id"])
            assert o.fulfilment == "delivery" and o.address and d["customer_name"] and d["fee_paisa"] > 0
        waiting = next(d for d in ds if d["status"] == "awaiting_approval")
        a = s.get(Approval, waiting["approval_id"])
        assert a.type == "delivery_booking" and a.status == "pending"
    # Seeded bookings stay put (they don't auto-advance).
    assert {d["status"] for d in client.get("/api/deliveries").json()} == {d["status"] for d in ds}


def test_schedule_items_crud(bakery, client):
    p = next(x for x in client.get("/api/products").json() if x["name"] == "Chocolate Cake")
    it = client.post("/api/schedule/items", json={"product_id": p["id"], "qty": 2, "due_at": "2026-12-13T16:00:00+05:00",
                                                  "slot": "4:00–6:00 PM", "notes": "for the shop counter"}).json()
    assert it["name"] == "Chocolate Cake" and it["manual"] is True and it["slot"] == "4:00–6:00 PM"
    assert client.post("/api/schedule/items", json={"qty": 1}).status_code == 422
    up = client.patch(f"/api/schedule/items/{it['id']}", json={"qty": 3, "slot": "6:00–8:00 PM"}).json()
    assert up["qty"] == 3 and up["slot"] == "6:00–8:00 PM"
    assert [x["id"] for x in client.get("/api/schedule/items").json()] == [it["id"]]
    client.delete(f"/api/schedule/items/{it['id']}")
    assert client.get("/api/schedule/items").json() == []
