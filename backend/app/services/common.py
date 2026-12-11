"""Small shared helpers: current business, timezone conversion, money formatting, audit log."""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AuditLog, Business

log = logging.getLogger("karobar")

DEFAULT_BUSINESS_ID = 1


def get_business(db: Session, business_id: int = DEFAULT_BUSINESS_ID) -> Business:
    biz = db.get(Business, business_id)
    if biz is None:
        biz = db.scalar(select(Business).order_by(Business.id))
    if biz is None:  # first run without seed: create a minimal general business
        biz = Business(id=DEFAULT_BUSINESS_ID, name="My Business", type="general")
        db.add(biz)
        db.flush()
    return biz


def tz(biz: Business) -> ZoneInfo:
    try:
        return ZoneInfo(biz.timezone)
    except Exception:  # pragma: no cover
        return ZoneInfo("Asia/Karachi")


def to_local(dt: datetime, biz: Business) -> datetime:
    """Naive UTC -> aware local time."""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(tz(biz))


def to_utc_naive(dt: datetime, biz: Business | None = None) -> datetime:
    """Aware (or naive local) -> naive UTC for storage."""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=tz(biz) if biz else timezone.utc)
    return dt.astimezone(timezone.utc).replace(tzinfo=None)


def local_now(biz: Business) -> datetime:
    return datetime.now(tz(biz))


def rupees(paisa: int) -> str:
    """12345600 -> 'Rs 123,456'."""
    r = paisa / 100
    if abs(r - round(r)) < 1e-9:
        return f"Rs {int(round(r)):,}"
    return f"Rs {r:,.2f}"


def fmt_qty(q: float) -> str:
    return str(int(q)) if float(q).is_integer() else f"{q:g}"


def audit(db: Session, actor: str, action: str, detail: dict | None = None, business_id: int = DEFAULT_BUSINESS_ID) -> None:
    db.add(AuditLog(actor=actor, action=action, detail=detail or {}, business_id=business_id))


def mask_phone(p: str) -> str:
    """Logs never carry full phone numbers (NFR-SEC-6)."""
    return p[:4] + "***" + p[-2:] if len(p) > 6 else "***"
