"""Escalations (FR-BOT-11, FR-BOT-12, FR-APP-2, FR-APP-8)."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import utcnow
from app.models import Conversation, Customer, Escalation
from app.services.common import audit
from app.services.notifications import notify

REASON_TITLES = {
    "photo_request": "Customer wants a photo",
    "discount_request": "Discount / custom price request",
    "complaint": "Complaint",
    "refund_request": "Refund request",
    "unknown_item": "Item not in catalog",
    "low_confidence": "Bot unsure about a message",
    "unanswerable": "Question the bot cannot answer",
    "order_change": "Change to an order in production",
    "voice_failed": "Voice note could not be transcribed",
    "other": "Needs your attention",
}


def escalate(
    db: Session,
    conv: Conversation,
    reason: str,
    summary: str,
    message_id: int | None = None,
    order_id: int | None = None,
) -> Escalation:
    # One open escalation per conversation+reason: add to it instead of spamming the owner.
    existing = db.scalar(
        select(Escalation).where(
            Escalation.conversation_id == conv.id, Escalation.reason == reason, Escalation.status == "open"
        )
    )
    if existing:
        existing.summary = (existing.summary + "\n" + summary)[-2000:]
        return existing
    customer = db.get(Customer, conv.customer_id)
    esc = Escalation(
        conversation_id=conv.id, customer_id=conv.customer_id, order_id=order_id, message_id=message_id,
        reason=reason, summary=summary, business_id=conv.business_id, is_demo=conv.is_demo,
    )
    db.add(esc)
    db.flush()
    who = customer.name or customer.phone_or_handle if customer else "customer"
    notify(db, "escalation", f"{REASON_TITLES.get(reason, 'Escalation')}: {who}", summary[:300],
           link=f"/inbox/{conv.id}")
    audit(db, "bot", "escalate", {"conversation_id": conv.id, "reason": reason, "escalation_id": esc.id})
    return esc


def resolve(db: Session, esc: Escalation) -> Escalation:
    esc.status = "resolved"
    esc.resolved_at = utcnow()
    audit(db, "owner", "resolve_escalation", {"escalation_id": esc.id})
    return esc
