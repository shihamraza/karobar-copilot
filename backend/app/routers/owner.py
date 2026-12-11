"""Escalations, approval queue, notifications (FR-APP-1..9)."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import schemas as S
from app.db import get_db
from app.deps import require_owner
from app.models import Approval, Conversation, Customer, Escalation, Notification, OwnerMessageLog
from app.services import approvals as appr
from app.services import escalations as esc_svc

router = APIRouter(prefix="/api", tags=["owner"], dependencies=[Depends(require_owner)])


# ------------------------------------------------------------------ escalations
@router.get("/escalations", response_model=list[S.EscalationOut])
def list_escalations(status: Optional[str] = "open", db: Session = Depends(get_db)):
    stmt = select(Escalation).order_by(Escalation.created_at.desc()).limit(200)
    if status:
        stmt = stmt.where(Escalation.status == status)
    out = []
    for e in db.scalars(stmt):
        c = db.get(Customer, e.customer_id)
        out.append(S.EscalationOut.model_validate(e).model_copy(update={"customer_name": c.name if c else ""}))
    return out


@router.post("/escalations/{escalation_id}/resolve", response_model=S.EscalationOut)
def resolve_escalation(escalation_id: int, db: Session = Depends(get_db)):
    e = db.get(Escalation, escalation_id)
    if e is None:
        raise HTTPException(404, "Escalation not found")
    esc_svc.resolve(db, e)
    db.commit()
    return e


# ------------------------------------------------------------------ approvals
@router.get("/approvals", response_model=list[S.ApprovalOut])
def list_approvals(status: Optional[str] = "pending", db: Session = Depends(get_db)):
    stmt = select(Approval).order_by(Approval.created_at.desc()).limit(200)
    if status:
        stmt = stmt.where(Approval.status == status)
    return list(db.scalars(stmt))


@router.get("/approvals/{approval_id}", response_model=S.ApprovalOut)
def get_approval(approval_id: int, db: Session = Depends(get_db)):
    a = db.get(Approval, approval_id)
    if a is None:
        raise HTTPException(404, "Approval not found")
    return a


@router.post("/approvals/{approval_id}/approve", response_model=S.ApprovalOut)
def approve(approval_id: int, body: S.ApproveIn, db: Session = Depends(get_db)):
    """Approve, or Edit-then-approve with `edited_text`. Executes only now (FR-APP-5)."""
    a = db.get(Approval, approval_id)
    if a is None:
        raise HTTPException(404, "Approval not found")
    try:
        appr.approve(db, a, body.edited_text, body.note)
    except appr.ApprovalError as e:
        raise HTTPException(409, str(e))
    db.commit()
    return a


@router.post("/approvals/{approval_id}/reject", response_model=S.ApprovalOut)
def reject(approval_id: int, body: S.RejectIn, db: Session = Depends(get_db)):
    a = db.get(Approval, approval_id)
    if a is None:
        raise HTTPException(404, "Approval not found")
    try:
        appr.reject(db, a, body.note)
    except appr.ApprovalError as e:
        raise HTTPException(409, str(e))
    db.commit()
    return a


@router.post("/conversations/{conversation_id}/draft-message", response_model=S.ApprovalOut)
def draft_customer_message(conversation_id: int, body: S.OwnerReplyIn, db: Session = Depends(get_db)):
    """Draft a proactive customer message; it is sent only after approval (FR-APP-3)."""
    c = db.get(Conversation, conversation_id)
    if c is None:
        raise HTTPException(404, "Conversation not found")
    a = appr.create_approval(db, "customer_message", f"Message to {c.customer.name or 'customer'}",
                             {"conversation_id": c.id, "customer_id": c.customer_id, "text": body.text,
                              "channel": c.channel})
    db.commit()
    return a


# ------------------------------------------------------------------ notifications
@router.get("/notifications", response_model=list[S.NotificationOut])
def list_notifications(unread_only: bool = False, limit: int = 100, db: Session = Depends(get_db)):
    stmt = select(Notification).order_by(Notification.created_at.desc()).limit(min(limit, 500))
    if unread_only:
        stmt = stmt.where(Notification.read.is_(False))
    return list(db.scalars(stmt))


@router.post("/notifications/{notification_id}/read", response_model=S.NotificationOut)
def mark_read(notification_id: int, db: Session = Depends(get_db)):
    n = db.get(Notification, notification_id)
    if n is None:
        raise HTTPException(404, "Notification not found")
    n.read = True
    db.commit()
    return n


@router.post("/notifications/read-all")
def mark_all_read(db: Session = Depends(get_db)):
    for n in db.scalars(select(Notification).where(Notification.read.is_(False))):
        n.read = True
    db.commit()
    return {"ok": True}


@router.get("/counts", response_model=S.UnreadCountOut)
def counts(db: Session = Depends(get_db)):
    """Badge counts for the sidebar; poll every ~2 s (NFR-PERF-2)."""
    return S.UnreadCountOut(
        notifications=db.scalar(select(func.count(Notification.id)).where(Notification.read.is_(False))) or 0,
        approvals_pending=db.scalar(select(func.count(Approval.id)).where(Approval.status == "pending")) or 0,
        escalations_open=db.scalar(select(func.count(Escalation.id)).where(Escalation.status == "open")) or 0,
        conversations_unread=db.scalar(select(func.count(Conversation.id)).where(Conversation.unread_count > 0)) or 0,
    )


@router.get("/owner-messages", response_model=list[S.OwnerMessageOut])
def owner_messages(limit: int = 50, db: Session = Depends(get_db)):
    """What was sent through the owner channel (owner pings, rider messages, summaries) - FR-CH-6."""
    return list(db.scalars(select(OwnerMessageLog).order_by(OwnerMessageLog.id.desc()).limit(min(limit, 300))))
