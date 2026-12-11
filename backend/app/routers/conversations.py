"""Inbox, thread view, owner takeover (FR-BOT-14, FR-BOT-15, FR-APP-9) and the chat simulator (FR-CH-1)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import schemas as S
from app.bot.engine import handle_inbound
from app.channels import get_adapter
from app.db import get_db
from app.deps import require_owner
from app.models import Conversation, Customer
from app.serializers import conversation_out
from app.services.common import audit
from app.services.messaging import send_to_customer

router = APIRouter(prefix="/api/conversations", tags=["conversations"], dependencies=[Depends(require_owner)])
sim = APIRouter(prefix="/api/simulator", tags=["simulator"], dependencies=[Depends(require_owner)])


def _conv(db: Session, cid: int) -> Conversation:
    c = db.get(Conversation, cid)
    if c is None:
        raise HTTPException(404, "Conversation not found")
    return c


@router.get("", response_model=list[S.ConversationOut])
def list_conversations(db: Session = Depends(get_db)):
    convs = db.scalars(select(Conversation).order_by(Conversation.last_message_at.desc()).limit(200))
    return [conversation_out(c, db) for c in convs]


@router.get("/{conversation_id}", response_model=S.ConversationDetail)
def get_conversation(conversation_id: int, mark_read: bool = True, db: Session = Depends(get_db)):
    c = _conv(db, conversation_id)
    if mark_read and c.unread_count:
        c.unread_count = 0
        db.commit()
    return conversation_out(c, db, detail=True)


@router.post("/{conversation_id}/reply", response_model=S.MessageOut)
def owner_reply(conversation_id: int, body: S.OwnerReplyIn, db: Session = Depends(get_db)):
    """The owner's own reply from the dashboard thread (not a bot action)."""
    c = _conv(db, conversation_id)
    m = send_to_customer(db, c, body.text, sender="owner")
    c.unread_count = 0
    audit(db, "owner", "owner_reply", {"conversation_id": c.id, "message_id": m.id})
    db.commit()
    return m


@router.post("/{conversation_id}/pause", response_model=S.ConversationOut)
def pause_bot(conversation_id: int, body: S.PauseIn, db: Session = Depends(get_db)):
    c = _conv(db, conversation_id)
    c.bot_paused = body.paused
    audit(db, "owner", "bot_paused" if body.paused else "bot_resumed", {"conversation_id": c.id})
    db.commit()
    return conversation_out(c, db)


@router.post("/{conversation_id}/reset-state", response_model=S.ConversationOut)
def reset_state(conversation_id: int, db: Session = Depends(get_db)):
    """Clear the bot's dialogue state (demo helper)."""
    c = _conv(db, conversation_id)
    c.state = {}
    db.commit()
    return conversation_out(c, db)


# ------------------------------------------------------------------ simulator
@sim.get("/customers", response_model=list[S.SimulatorCustomer])
def simulator_customers(db: Session = Depends(get_db)):
    out = []
    for c in db.scalars(select(Customer).where(Customer.channel == "simulator").order_by(Customer.id)):
        conv = db.scalar(select(Conversation.id).where(Conversation.customer_id == c.id))
        out.append(S.SimulatorCustomer(id=c.id, name=c.name, phone_or_handle=c.phone_or_handle,
                                       language_preference=c.language_preference, conversation_id=conv))
    return out


@sim.post("/send", response_model=S.SimulatorSendOut)
def simulator_send(body: S.SimulatorSendIn, db: Session = Depends(get_db)):
    """Send a message as a customer; the bot's replies come back in the response (FR-CH-1)."""
    if body.customer_id:
        c = db.get(Customer, body.customer_id)
        if c is None:
            raise HTTPException(404, "Customer not found")
        handle, name = c.phone_or_handle, c.name
    elif body.phone_or_handle:
        handle, name = body.phone_or_handle, body.name or ""
    else:
        raise HTTPException(422, "customer_id or phone_or_handle required")
    if not body.text.strip() and not body.media_url:
        raise HTTPException(422, "text or media_url required")
    inbound = get_adapter("simulator").receive({"phone_or_handle": handle, "name": name, "text": body.text,
                                                "media_url": body.media_url})[0]
    res = handle_inbound(db, inbound)
    db.commit()
    return S.SimulatorSendOut(conversation_id=res.conversation.id, customer_id=res.customer.id,
                              inbound=S.MessageOut.model_validate(res.inbound),
                              replies=[S.MessageOut.model_validate(m) for m in res.replies])


@sim.post("/voice", response_model=S.SimulatorSendOut)
async def simulator_voice(customer_id: int, transcript_hint: str = "", db: Session = Depends(get_db)):
    """Voice-note stand-in for the demo: stores a placeholder audio file whose sidecar transcript is
    `transcript_hint` (mock Transcribe). With real AWS, upload audio via /api/media instead."""
    from app.aws import s3

    c = db.get(Customer, customer_id)
    if c is None:
        raise HTTPException(404, "Customer not found")
    uri = s3.put_bytes(b"", "voice", "ogg", "audio/ogg")
    if transcript_hint:
        with open(uri + ".txt", "w", encoding="utf-8") as f:
            f.write(transcript_hint)
    inbound = get_adapter("simulator").receive({"phone_or_handle": c.phone_or_handle, "name": c.name, "text": "",
                                                "media_url": uri})[0]
    inbound.media_type = "audio/ogg"
    res = handle_inbound(db, inbound)
    db.commit()
    return S.SimulatorSendOut(conversation_id=res.conversation.id, customer_id=res.customer.id,
                              inbound=S.MessageOut.model_validate(res.inbound),
                              replies=[S.MessageOut.model_validate(m) for m in res.replies])
