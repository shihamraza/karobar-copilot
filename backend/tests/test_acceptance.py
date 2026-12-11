"""End-to-end acceptance scenarios through the API in mock mode (SRS 7.1). AC-10: everything here
runs with AWS_MOCK and WHATSAPP_MOCK and no network."""
from sqlalchemy import select

from app.models import Customer, Order


def test_ac1_roman_urdu_order_with_language_choice(bakery, client, chat):
    r = chat.say("Assalam o alaikum")
    assert "Urdu" in r and "English" in r
    assert chat.last["replies"][0]["quick_replies"] == ["Urdu", "English"]
    chat.say("Urdu")
    r = chat.say("bhai kal shaam 5 baje tak 1 kg chocolate cake chahiye, upar Happy Birthday Sana likhna")
    assert "pickup" in r.lower()  # asks only for the missing detail
    r = chat.say("pickup")
    assert "Rs 2,800" in r and "5:00 PM" in r and "Happy Birthday Sana" in r and "advance" in r.lower()
    orders = client.get("/api/orders").json()
    assert orders[0]["status"] == "new"  # not confirmed before the customer says yes (NFR-AI-3)
    r = chat.say("ji haan")
    assert "confirm" in r.lower()
    o = client.get("/api/orders").json()[0]
    assert o["status"] == "confirmed" and o["total_paisa"] == 2800_00
    assert o["pack_fields"]["message_on_cake"] == "Happy Birthday Sana"
    assert o["items_summary"] == "1 kg Chocolate Cake"
    assert o["deadline"].startswith("2026-") and (o["deadline"].endswith("Z") or o["deadline"].endswith("+00:00"))


def test_ac1_language_inferred_and_stored(bakery, client, db):
    from tests.conftest import Chat

    en = Chat(client, "+920000009101")
    r = en.say("Hi, I would like to order 2 brownies for tomorrow at 5 pm, I will pick up")
    assert "I'll reply in English" in r and "Rs 600" in r
    ur = Chat(client, "+920000009102")
    r = ur.say("کل شام 5 بجے تک دو کپ کیک چاہیے، میں خود لینے آؤں گا")
    assert "اردو" in r or "آرڈر" in r
    db.expire_all()
    c1 = db.scalar(select(Customer).where(Customer.phone_or_handle == "+920000009101"))
    c2 = db.scalar(select(Customer).where(Customer.phone_or_handle == "+920000009102"))
    assert (c1.language_preference, c2.language_preference, c2.preferred_script) == ("en", "ur", "urdu")


def test_language_switch_mid_conversation(bakery, chat):
    chat.say("Assalam o alaikum")
    chat.say("English")
    r = chat.say("2 cupcakes please")
    assert "Delivery or pickup" in r
    r = chat.say("Urdu mein baat karein")
    assert "Urdu mein baat" in r and "Delivery chahiye ya pickup" in r


def test_ac2_stock_and_low_stock_alert(bakery, client, chat):
    chat.say("I want 1 kg chocolate cake tomorrow 5pm pickup")
    chat.say("yes")
    inv = {i["name"]: i for i in client.get("/api/inventory").json()}
    assert inv["Cocoa powder"]["quantity"] == 0.25 and inv["Cocoa powder"]["is_low"]
    assert any(n["type"] == "low_stock" for n in client.get("/api/notifications").json())
    assert "Cocoa powder" in client.get("/api/inventory/shopping-list").json()["whatsapp_text"]


def test_ac3_photo_request_escalates(bakery, client, chat):
    chat.say("Assalam o alaikum")
    chat.say("Urdu")
    r = chat.say("cake ki pic bhej dein")
    assert "owner" in r.lower()
    esc = client.get("/api/escalations").json()
    assert esc[0]["reason"] == "photo_request"
    assert any(n["type"] == "escalation" and n["owner_pinged"] for n in client.get("/api/notifications").json())
    assert client.get("/api/owner-messages").json()  # owner ping logged in mock mode


def test_ac3_other_escalations(bakery, client, chat):
    chat.say("Assalam o alaikum")
    chat.say("Urdu")
    chat.say("thora discount mil sakta hai?")
    chat.say("pichla order bohat kharab tha")
    chat.say("3 pizza chahiye")
    reasons = {e["reason"] for e in client.get("/api/escalations").json()}
    assert {"discount_request", "complaint", "unknown_item"} <= reasons


def test_ac4_ac5_status_flow_drafts_update_for_approval(bakery, client, chat):
    chat.say("I want 2 cupcakes tomorrow 5pm pickup")
    chat.say("yes")
    o = client.get("/api/orders").json()[0]
    client.post(f"/api/orders/{o['id']}/status", json={"to_status": "in_production"})
    client.post(f"/api/orders/{o['id']}/status", json={"to_status": "ready"})
    pend = client.get("/api/approvals").json()
    assert {a["type"] for a in pend} == {"status_update"} and len(pend) == 2
    conv = client.get(f"/api/conversations/{o['conversation_id']}").json()
    assert not [m for m in conv["messages"] if m["sender"] == "owner"]
    client.post(f"/api/approvals/{pend[0]['id']}/approve", json={})
    conv = client.get(f"/api/conversations/{o['conversation_id']}").json()
    assert [m for m in conv["messages"] if m["sender"] == "owner"]
    events = client.get(f"/api/orders/{o['id']}").json()["events"]
    assert [e["to_status"] for e in events] == ["new", "confirmed", "in_production", "ready"]


def test_ac7_capacity_full_offers_next_slot(bakery, client, chat, db):
    client.patch("/api/settings", json={"capacity_per_day": 1})
    from tests.conftest import Chat

    first = Chat(client, "+920000009201")
    first.say("I want 2 cupcakes tomorrow 5pm pickup")
    first.say("yes")
    chat.say("I want 3 cupcakes tomorrow 6pm pickup")
    r = chat.say("yes")
    assert "fully booked" in r and "Is that okay" in r
    r = chat.say("yes")
    assert "confirmed" in r
    db.expire_all()
    a, b = db.scalars(select(Order).where(Order.status == "confirmed").order_by(Order.id)).all()
    assert b.deadline.date() > a.deadline.date()
    assert any(n["type"] == "capacity" for n in client.get("/api/notifications").json())


def test_status_question_and_owner_takeover(bakery, client, chat):
    chat.say("I want 2 cupcakes tomorrow 5pm pickup")
    chat.say("yes")
    r = chat.say("where is my order?")
    assert "confirmed" in r and "Cupcake" in r
    cid = chat.last["conversation_id"]
    client.post(f"/api/conversations/{cid}/pause", json={"paused": True})
    chat.say("hello?")
    assert chat.last["replies"] == []
    client.post(f"/api/conversations/{cid}/reply", json={"text": "Owner here, ready at 5!"})
    msgs = client.get(f"/api/conversations/{cid}").json()["messages"]
    assert msgs[-1]["sender"] == "owner"
    assert any(m["intent"] == "order_status" and m["confidence"] for m in msgs)  # FR-BOT-15


def test_cancel_before_and_after_production(restaurant, client, chat):
    chat.say("Assalam o alaikum")
    chat.say("English")
    chat.say("2 chicken biryani, pickup, tomorrow 9 pm")
    chat.say("yes")
    r = chat.say("cancel my order")
    assert "cancel order" in r
    r = chat.say("yes")
    assert "has been cancelled" in r
    chat.say("1 chicken biryani pickup tomorrow 10 pm")
    chat.say("yes")
    o = next(x for x in client.get("/api/orders").json() if x["status"] == "confirmed")
    client.post(f"/api/orders/{o['id']}/status", json={"to_status": "in_production"})
    r = chat.say("cancel my order")
    assert "owner" in r.lower()
    assert any(e["reason"] == "order_change" for e in client.get("/api/escalations").json())


def test_ac10_health_reports_mock(client, bakery):
    h = client.get("/api/health").json()
    assert h["aws_mock"] and not h["bedrock_available"] and h["status"] == "ok"


def test_past_time_is_explained(bakery, chat):
    chat.say("I want 2 cupcakes pickup")
    r = chat.say("yesterday")  # not a time -> re-ask
    from datetime import datetime, timedelta
    from zoneinfo import ZoneInfo
    past = (datetime.now(ZoneInfo("Asia/Karachi")) - timedelta(hours=1))
    if past.date() == (past + timedelta(hours=1)).date():  # skip right after midnight
        r = chat.say(f"today {past.strftime('%I:%M %p').lstrip('0').lower().replace(' ', '')}")
        assert "already passed" in r
