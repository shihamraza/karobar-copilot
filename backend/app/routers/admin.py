"""Auth, health, business settings, demo reset and the bot debug view."""
from __future__ import annotations

import hmac

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import schemas as S
from app.aws.bedrock import get_bedrock
from app.config import get_settings
from app.db import get_db
from app.deps import make_token, require_owner
from app.models import AuditLog, Message
from app.services.common import get_business

router = APIRouter(prefix="/api", tags=["admin"])
VERSION = "0.1.0"


@router.post("/auth/login", response_model=S.TokenOut)
def login(body: S.LoginIn):
    s = get_settings()
    expected = s.owner_pin if body.role == "owner" else s.staff_pin
    ok = hmac.compare_digest(body.pin, expected) or (body.role == "staff" and hmac.compare_digest(body.pin, s.owner_pin))
    if not ok:
        raise HTTPException(401, "Wrong PIN")
    return S.TokenOut(token=make_token(body.role), role=body.role)


@router.get("/health", response_model=S.HealthOut)
def health(db: Session = Depends(get_db)):
    s = get_settings()
    biz = get_business(db)
    return S.HealthOut(status="ok", aws_mock=s.aws_mock, whatsapp_enabled=s.whatsapp_enabled,
                       whatsapp_mock=s.whatsapp_mock, bedrock_available=get_bedrock().available,
                       business_type=biz.type, version=VERSION)


@router.get("/settings", response_model=S.BusinessOut, dependencies=[Depends(require_owner)])
def get_settings_(db: Session = Depends(get_db)):
    return get_business(db)


@router.patch("/settings", response_model=S.BusinessOut, dependencies=[Depends(require_owner)])
def update_settings(body: S.BusinessUpdate, db: Session = Depends(get_db)):
    biz = get_business(db)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(biz, k, v)
    db.commit()
    return biz


@router.post("/demo/reset", dependencies=[Depends(require_owner)])
def demo_reset(body: S.DemoResetIn):
    """Wipe and re-seed demo data (FR-DEMO-4)."""
    from app.seed.seed import reset_demo

    return reset_demo(body.preset, body.days)


@router.get("/debug/decisions", dependencies=[Depends(require_owner)])
def debug_decisions(limit: int = 50, db: Session = Depends(get_db)):
    """Bot decision log for the demo (NFR-OBS-2): per inbound message, the language, intent,
    parser, confidence, extracted fields and the decision path; plus the audit log."""
    msgs = db.scalars(select(Message).where(Message.direction == "in").order_by(Message.id.desc()).limit(min(limit, 200)))
    audits = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(min(limit, 200)))
    return {
        "messages": [
            {"id": m.id, "conversation_id": m.conversation_id, "at": m.at.isoformat() + "Z", "text": m.text,
             "detected_language": m.detected_language, "intent": m.intent, "parser": m.parser,
             "confidence": m.confidence, "extracted": m.extracted}
            for m in msgs
        ],
        "audit": [{"id": a.id, "at": a.at.isoformat() + "Z", "actor": a.actor, "action": a.action, "detail": a.detail}
                  for a in audits],
    }
