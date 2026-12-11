"""Outbound customer messages: stored as Message rows and sent through the channel adapter."""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.channels import get_adapter
from app.db import utcnow
from app.models import Conversation, Customer, Message


def send_to_customer(
    db: Session,
    conv: Conversation,
    text: str,
    sender: str = "bot",
    quick_replies: list[str] | None = None,
    meta: dict | None = None,
    media_url: str | None = None,
) -> Message:
    customer = db.get(Customer, conv.customer_id)
    adapter = get_adapter(conv.channel)
    res = adapter.send(customer.phone_or_handle if customer else "", text, quick_replies, media_url=media_url)
    msg = Message(
        conversation_id=conv.id, direction="out", sender=sender, text=text,
        media_url=media_url,
        quick_replies=quick_replies if adapter.supports_quick_replies else None,
        delivery_status=res.status, provider_message_id=res.provider_message_id,
        business_id=conv.business_id, is_demo=conv.is_demo,
        extracted=meta or None,
    )
    db.add(msg)
    conv.last_message_at = utcnow()
    db.flush()
    return msg
