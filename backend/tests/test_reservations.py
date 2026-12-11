"""FR-SCH-6: reservations use the same capacity mechanism as orders (one slot per booking)."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo


def _when(hour=20, minute=0):
    d = datetime.now(ZoneInfo("Asia/Karachi")) + timedelta(days=1)
    return d.replace(hour=hour, minute=minute, second=0, microsecond=0).replace(tzinfo=None).isoformat()


def _book(client, name="Table Demo", n=4, when=None):
    return client.post("/api/reservations", json={"customer_name": name, "party_size": n, "when": when or _when()})


def test_booking_consumes_capacity_and_is_listed(restaurant, client):
    before = next(d for d in client.get("/api/schedule/capacity?days=3").json() if d["date"] == _when()[:10])["booked"]
    r = _book(client)
    assert r.status_code == 200, r.text
    o = r.json()
    assert o["status"] == "confirmed" and o["fulfilment"] == "dine_in"
    assert o["items_summary"] == "Table reservation for 4"
    after = next(d for d in client.get("/api/schedule/capacity?days=3").json() if d["date"] == _when()[:10])["booked"]
    assert after == before + 1
    day = _when()[:10]
    assert [x["id"] for x in client.get(f"/api/reservations?day={day}").json()] == [o["id"]]


def test_full_slot_refused_with_next_time(restaurant, client):
    # restaurant: 12 per slot
    for i in range(12):
        assert _book(client, f"Guest {i} Demo").status_code == 200
    r = _book(client, "One Too Many Demo")
    assert r.status_code == 409
    assert r.json()["detail"]["next_available"]


def test_outside_opening_hours_refused(restaurant, client):
    assert _book(client, when=_when(hour=4)).status_code == 422


def test_cancelled_reservation_frees_the_slot(restaurant, client):
    ids = [_book(client, f"G{i} Demo").json()["id"] for i in range(12)]
    assert _book(client).status_code == 409
    client.post(f"/api/orders/{ids[0]}/status", json={"to_status": "cancelled"})
    assert _book(client).status_code == 200
