"""Approval queue (FR-APP-3..6, FR-ORD-10, FR-ORD-11, NFR-PRIV-3).

Risky actions are *drafted* here and execute only inside `approve()`. Nothing else in the
codebase may send proactive customer messages, contact the rider, refund, discount, cancel on a
customer's behalf, or spend money. Every decision is written to the audit log with time and note.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.db import utcnow
from app.models import Approval, Business, Conversation, Order
from app.services import orders as order_svc
from app.services.common import audit, get_business
from app.services.messaging import send_to_customer
from app.services.notifications import notify, send_to_owner_channel

RISKY_TYPES = {"customer_message", "status_update", "rider_assignment", "discount", "refund", "cancellation", "spend", "payment_verification", "delivery_booking"}


class ApprovalError(ValueError):
    pass


def create_approval(
    db: Session,
    type: str,
    title: str,
    payload: dict,
    context: dict | None = None,
    order_id: int | None = None,
    ping: bool = False,
) -> Approval:
    if type not in RISKY_TYPES:
        raise ApprovalError(f"unknown approval type {type}")
    a = Approval(type=type, title=title, drafted_payload=payload, context=context or {}, order_id=order_id,
                 business_id=get_business(db).id)
    db.add(a)
    db.flush()
    notify(db, "approval", f"Approval needed: {title}", payload.get("text", "")[:200], link=f"/approvals/{a.id}",
           ping=ping)
    audit(db, "system", "approval_drafted", {"approval_id": a.id, "type": type})
    return a


def _execute(db: Session, a: Approval) -> dict:
    p = a.drafted_payload
    if a.type in ("customer_message", "status_update", "discount", "refund", "cancellation"):
        if a.type == "cancellation" and a.order_id:
            order = db.get(Order, a.order_id)
            if order and order.status != "cancelled":
                order_svc.change_status(db, order, "cancelled", "owner", "approved cancellation")
        conv = db.get(Conversation, p.get("conversation_id")) if p.get("conversation_id") else None
        if conv is None:
            return {"ok": False, "error": "no conversation to send to"}
        msg = send_to_customer(db, conv, p["text"], sender="owner")
        return {"ok": msg.delivery_status != "failed", "message_id": msg.id, "delivery_status": msg.delivery_status}
    if a.type == "rider_assignment":
        biz: Business = get_business(db)
        to = p.get("to") or biz.rider_contact
        entry = send_to_owner_channel(db, to, p["text"], kind="rider")
        return {"ok": entry.status != "failed", "owner_message_id": entry.id, "delivery_status": entry.status}
    if a.type == "payment_verification" and a.order_id:
        # Owner checked their wallet/bank app and approved: record the payment, thank the customer.
        order = db.get(Order, a.order_id)
        if order is None:
            return {"ok": False, "error": "order not found"}
        order_svc.apply_payment(db, order, p.get("payment_status", "advance_paid"), p.get("amount_paid_paisa"))
        order_svc.recompute_customer_balance(db, order.customer_id)
        conv = db.get(Conversation, p.get("conversation_id")) if p.get("conversation_id") else None
        if conv is None:
            return {"ok": True, "note": "payment recorded; no conversation to thank"}
        msg = send_to_customer(db, conv, p["text"], sender="owner")
        return {"ok": msg.delivery_status != "failed", "message_id": msg.id, "delivery_status": msg.delivery_status}
    if a.type == "delivery_booking":
        # Booking a courier spends money: it happens here, only after the owner approves.
        from app.models.ops import Delivery
        from app.services import deliveries

        d = db.get(Delivery, p.get("delivery_id")) if p.get("delivery_id") else None
        if d is None:
            return {"ok": False, "error": "delivery not found"}
        return deliveries.book(db, d)
    if a.type == "spend":
        # FR-INV-7: the system never purchases. Approval only records the owner's decision.
        return {"ok": True, "note": "recorded; no automatic purchase"}
    return {"ok": False, "error": "no executor"}


ROUTINE_STATUSES = {"in_production", "ready", "out_for_delivery", "delivered"}


def draft_status_update(db: Session, order: Order) -> Approval | None:
    """FR-ORD-10: status update in the customer's language. Routine updates are sent directly only
    when the owner enabled auto-send; everything else waits in the approval queue."""
    from app.models import Customer
    from app.nlp.language import reply_lang
    from app.nlp.templates import status_text, t

    if not order.conversation_id:
        conv = db.query(Conversation).filter(Conversation.customer_id == order.customer_id).first()
    else:
        conv = db.get(Conversation, order.conversation_id)
    if conv is None:
        return None
    cust = db.get(Customer, order.customer_id)
    lang = reply_lang(cust.language_preference, cust.preferred_script, "ur_roman")
    text = t("status_update", lang, id=order.id, status=status_text(order.status, lang))
    biz = get_business(db)
    if biz.auto_send_status_updates and order.status in ROUTINE_STATUSES:
        send_to_customer(db, conv, text, sender="bot")
        audit(db, "system", "status_update_auto_sent", {"order_id": order.id, "status": order.status})
        return None
    return create_approval(
        db, "status_update", f"Tell {cust.name or 'customer'}: order #{order.id} is {order.status.replace('_', ' ')}",
        {"conversation_id": conv.id, "customer_id": cust.id, "text": text, "channel": conv.channel},
        {"order_id": order.id, "status": order.status, "language": lang}, order_id=order.id,
    )


def draft_rider_assignment(db: Session, order: Order) -> Approval:
    """FR-ORD-11: WhatsApp to the configured rider, sent only after approval."""
    from app.models import Customer
    from app.services.common import rupees, to_local

    biz = get_business(db)
    cust = db.get(Customer, order.customer_id)
    due = to_local(order.deadline, biz).strftime("%a %d %b %I:%M %p") if order.deadline else "ASAP"
    cod = order.total_paisa - order.amount_paid_paisa
    text = (f"Delivery for order #{order.id}\nCustomer: {cust.name or '-'} ({cust.phone_or_handle})\n"
            f"Address: {order.address or '-'}\nItems: {order_svc.items_summary(order)}\nDue: {due}\n"
            f"Collect: {rupees(max(cod, 0))}")
    return create_approval(db, "rider_assignment", f"Send order #{order.id} to rider",
                           {"to": biz.rider_contact, "text": text, "channel": "whatsapp"},
                           {"order_id": order.id}, order_id=order.id)


def approve(db: Session, a: Approval, edited_text: str | None = None, note: str = "", actor: str = "owner") -> Approval:
    if a.status != "pending":
        raise ApprovalError(f"approval #{a.id} is already {a.status}")
    if edited_text:
        a.drafted_payload = {**a.drafted_payload, "text": edited_text, "edited": True}
    result = _execute(db, a)
    a.status = "approved" if result.get("ok") else "failed"
    a.execution_result = result
    a.decided_at = utcnow()
    a.decided_by = actor
    a.note = note
    audit(db, actor, "approval_approved", {"approval_id": a.id, "edited": bool(edited_text), "note": note,
                                           "result": result})
    return a


def reject(db: Session, a: Approval, note: str = "", actor: str = "owner") -> Approval:
    if a.status != "pending":
        raise ApprovalError(f"approval #{a.id} is already {a.status}")
    a.status = "rejected"
    if a.type == "delivery_booking":
        from app.models.ops import Delivery

        d = db.get(Delivery, (a.drafted_payload or {}).get("delivery_id"))
        if d is not None and d.status == "awaiting_approval":
            d.status, d.cancelled_at, d.note = "cancelled", utcnow(), "booking rejected"
    a.decided_at = utcnow()
    a.decided_by = actor
    a.note = note
    audit(db, actor, "approval_rejected", {"approval_id": a.id, "note": note})
    return a
