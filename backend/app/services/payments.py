"""Payment screenshot check (FR-PAY-1, added 12 Dec).

We cannot prove a payment went through: that needs a JazzCash/Easypaisa merchant API or bank access,
and payment gateways are out of scope (SRS §1). What we do: read the customer's screenshot with Nova
vision, flag the common scams (short amount, wrong recipient, reused transaction id, old/future date,
unreadable or not a receipt) and put it in front of the owner as an approval. The order is marked paid
only when the owner approves (non-negotiable #1)."""
from __future__ import annotations

import re
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.aws.bedrock import get_bedrock
from app.models import Approval, Conversation, Order
from app.services.common import get_business, rupees
from app.db import utcnow

FMT = {".png": "png", ".webp": "webp", ".jpg": "jpeg", ".jpeg": "jpeg"}


def _digits(s: str) -> str:
    return re.sub(r"\D", "", s or "")


def _local_number(s: str) -> str:
    """Last 10 digits, so 0300-1234567, +92 300 1234567 and 923001234567 compare equal."""
    return _digits(s)[-10:]


def advance_due(order: Order) -> int:
    pf = order.pack_fields or {}
    return int(pf.get("advance_due_paisa") or (order.total_paisa - (order.amount_paid_paisa or 0)))


def business_numbers(payment_instructions: str) -> set[str]:
    return {_local_number(m) for m in re.findall(r"\+?\d[\d\s\-]{8,}\d", payment_instructions or "")
            if len(_digits(m)) >= 10}


_PRINTED = ("%d %b %Y %I:%M %p", "%d %B %Y %I:%M %p", "%d/%m/%Y %I:%M %p", "%d-%m-%Y %I:%M %p",
            "%d %b %Y %H:%M", "%d/%m/%Y %H:%M", "%b %d, %Y %I:%M %p", "%d-%b-%Y %I:%M %p")


def _parse_when(iso: str, printed: str) -> datetime | None:
    try:
        return datetime.fromisoformat(iso)
    except ValueError:
        pass
    p = re.sub(r"\s+", " ", printed.replace(",", ", ").replace("  ", " ")).strip().replace(" ,", ",")
    for f in _PRINTED:
        try:
            return datetime.strptime(p, f)
        except ValueError:
            continue
    return None


def check(db: Session, order: Order, extracted: dict | None, now_local: datetime) -> list[dict]:
    """-> list of {check, ok, detail}. ok None = could not tell."""
    if not extracted:
        return [{"check": "readable", "ok": False, "detail": "Could not read the screenshot; check it yourself."}]
    out: list[dict] = []
    if not extracted.get("is_payment_receipt"):
        out.append({"check": "receipt", "ok": False, "detail": "This does not look like a payment receipt."})
    due = advance_due(order)
    amt = extracted.get("amount_rupees")
    if amt is None:
        out.append({"check": "amount", "ok": None, "detail": "Amount not readable."})
    else:
        paid = int(round(float(amt) * 100))
        out.append({"check": "amount", "ok": paid >= due,
                    "detail": f"Shows {rupees(paid)}; due {rupees(due)}."})
    ours = business_numbers(get_business(db).payment_instructions)
    rec = _local_number(extracted.get("recipient_number", ""))
    if not rec or not ours:
        out.append({"check": "recipient", "ok": None, "detail": "Recipient number not readable."})
    else:
        out.append({"check": "recipient", "ok": rec in ours,
                    "detail": "Sent to your number." if rec in ours else f"Sent to {extracted['recipient_number']}, not your number."})
    tid = (extracted.get("transaction_id") or "").strip()
    if not tid:
        out.append({"check": "transaction_id", "ok": None, "detail": "No transaction ID visible."})
    else:
        reused = [a.order_id for a in db.scalars(select(Approval).where(Approval.type == "payment_verification"))
                  if (a.context or {}).get("transaction_id") == tid and a.order_id != order.id]
        out.append({"check": "transaction_id", "ok": not reused,
                    "detail": f"Transaction ID {tid} already used on order #{reused[0]}." if reused else f"Transaction ID {tid} not seen before."})
    when = _parse_when(extracted.get("paid_at_iso") or "", extracted.get("paid_at") or "")
    if when is None:
        out.append({"check": "date", "ok": None, "detail": "Payment time not readable."})
    else:
        now = now_local.replace(tzinfo=None)
        ok = now - timedelta(days=2) <= when <= now + timedelta(minutes=10)
        out.append({"check": "date", "ok": ok, "detail": f"Paid {when:%d %b %H:%M}" + ("." if ok else ", which is not recent.")})
    return out


def submit(db: Session, conv: Conversation, order: Order, media_uri: str, now_local: datetime) -> Approval:
    """Read the screenshot, run the checks, create the owner approval."""
    from app.aws.transcribe import _load_audio  # generic media loader (s3 / local / WhatsApp)
    from app.services.approvals import create_approval

    extracted = None
    data = _load_audio(media_uri)
    br = get_bedrock()
    ext = "." + media_uri.rsplit(".", 1)[-1].lower() if "." in media_uri.rsplit("/", 1)[-1] else ".jpg"
    if data and br.available:
        r = br.read_payment(data, FMT.get(ext, "jpeg"))
        extracted = r.model_dump() if r else None
    checks = check(db, order, extracted, now_local)
    flags = [c for c in checks if c["ok"] is False]
    unknown = [c for c in checks if c["ok"] is None]
    verdict = "red_flags" if flags else ("incomplete" if unknown else "looks_ok")
    due = advance_due(order)
    amount = int(round(float(extracted["amount_rupees"]) * 100)) if extracted and extracted.get("amount_rupees") else due
    title = f"Verify payment for order #{order.id}: " + {"red_flags": "⚠️ red flags", "incomplete": "check details",
                                                          "looks_ok": "checks passed"}[verdict]
    lang_ur = (conv.customer.language_preference == "ur") if conv.customer else False
    text = (f"Shukriya! Order #{order.id} ki payment confirm ho gayi hai. ✅" if lang_ur
            else f"Thank you! Your payment for order #{order.id} is confirmed. ✅")
    return create_approval(
        db, "payment_verification", title,
        payload={"conversation_id": conv.id, "customer_id": order.customer_id, "text": text, "amount_paid_paisa": min(amount, order.total_paisa),
                 "payment_status": "paid" if amount >= order.total_paisa else "advance_paid"},
        context={"screenshot": media_uri, "extracted": extracted, "checks": checks, "verdict": verdict,
                 "transaction_id": (extracted or {}).get("transaction_id") or "", "advance_due_paisa": due,
                 "note": "Screenshots can be faked: confirm in your JazzCash/Easypaisa/bank app before approving."},
        order_id=order.id, ping=True)


def awaiting_payment(db: Session, customer_id: int, last_order_id: int | None) -> Order | None:
    """The customer's most recent confirmed order that still owes its advance/payment."""
    o = db.get(Order, last_order_id) if last_order_id else None
    if o is None:
        o = db.scalars(select(Order).where(Order.customer_id == customer_id).order_by(Order.id.desc())).first()
    if o and o.customer_id == customer_id and o.status in ("confirmed", "in_production", "ready") \
            and o.payment_status in ("unpaid", "cod") and o.created_at >= utcnow() - timedelta(days=7):
        pending = db.scalars(select(Approval).where(Approval.type == "payment_verification",
                                                    Approval.order_id == o.id, Approval.status == "pending")).first()
        return None if pending else o
    return None
