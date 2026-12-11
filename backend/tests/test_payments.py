"""FR-PAY-1: payment screenshot -> red-flag checks -> owner approval; paid only after approval."""
import pytest

from app.aws import bedrock as br_mod
from app.aws.bedrock import BRPayment


class FakeBR:
    available = True

    def __init__(self, **kw):
        self.kw = kw

    def read_payment(self, image, fmt):
        return BRPayment(**self.kw)


@pytest.fixture
def screenshot(tmp_path):
    p = tmp_path / "pay.png"
    p.write_bytes(b"\x89PNG fake")
    return p.as_posix()


def _order_and_pay(chat, client, screenshot, monkeypatch, **fields):
    monkeypatch.setattr(br_mod, "get_bedrock", lambda: FakeBR(**fields))
    monkeypatch.setattr("app.services.payments.get_bedrock", lambda: FakeBR(**fields))
    chat.say("salam"); chat.say("English")
    chat.say("1 kg chocolate cake tomorrow 5pm pickup")
    chat.say("yes")
    order = client.get("/api/orders").json()[0]
    r = chat.c.post("/api/simulator/send", json={"phone_or_handle": chat.handle, "name": chat.name,
                                                 "text": "", "media_url": screenshot})
    reply = "\n".join(m["text"] for m in r.json()["replies"])
    appr = [a for a in client.get("/api/approvals").json() if a["type"] == "payment_verification"]
    return order, reply, appr


def _biz_number(client):
    s = client.get("/api/settings").json()
    import re
    return re.search(r"\d{4}-?\d{7}", s["payment_instructions"]).group(0)


def test_good_screenshot_needs_owner_then_marks_advance_paid(bakery, chat, client, screenshot, monkeypatch):
    from datetime import datetime
    num = _biz_number(client)
    order, reply, appr = _order_and_pay(chat, client, screenshot, monkeypatch, is_payment_receipt=True,
                                        amount_rupees=1400, transaction_id="TID123", recipient_number=num,
                                        paid_at_iso=datetime.now().strftime("%Y-%m-%dT%H:%M"))
    assert "payment screenshot" in reply
    assert len(appr) == 1 and appr[0]["context"]["verdict"] == "looks_ok"
    assert client.get(f"/api/orders/{order['id']}").json()["payment_status"] == "unpaid"  # not before approval
    assert client.post(f"/api/approvals/{appr[0]['id']}/approve", json={}).status_code == 200
    o = client.get(f"/api/orders/{order['id']}").json()
    assert o["payment_status"] == "advance_paid" and o["amount_paid_paisa"] == 140000


def test_short_amount_and_wrong_recipient_are_flagged(bakery, chat, client, screenshot, monkeypatch):
    _, _, appr = _order_and_pay(chat, client, screenshot, monkeypatch, is_payment_receipt=True,
                                amount_rupees=500, transaction_id="TID9", recipient_number="0345-1112223")
    c = {x["check"]: x["ok"] for x in appr[0]["context"]["checks"]}
    assert appr[0]["context"]["verdict"] == "red_flags" and c["amount"] is False and c["recipient"] is False


def test_unreadable_screenshot_still_goes_to_owner(bakery, chat, client, screenshot, monkeypatch):
    _, reply, appr = _order_and_pay(chat, client, screenshot, monkeypatch)  # not a receipt
    assert "payment screenshot" in reply and appr[0]["context"]["verdict"] == "red_flags"


def test_reused_transaction_id_is_flagged(bakery, chat, client, screenshot, monkeypatch):
    fields = dict(is_payment_receipt=True, amount_rupees=1400, transaction_id="DUP1")
    _order_and_pay(chat, client, screenshot, monkeypatch, **fields)
    chat.say("2 cupcakes tomorrow 6pm pickup")
    chat.say("yes")
    r = chat.c.post("/api/simulator/send", json={"phone_or_handle": chat.handle, "name": chat.name,
                                                 "text": "", "media_url": screenshot})
    assert "payment screenshot" in "\n".join(m["text"] for m in r.json()["replies"])
    appr = [a for a in client.get("/api/approvals").json() if a["type"] == "payment_verification"]
    newest = max(appr, key=lambda a: a["id"])
    assert {c["check"]: c["ok"] for c in newest["context"]["checks"]}["transaction_id"] is False
