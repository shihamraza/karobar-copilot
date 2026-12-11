"""Owner notifications (FR-APP-1, FR-APP-7) and the owner channel (FR-CH-6).

`notify()` writes an in-app Notification and, when `ping=True`, sends a short message to the
owner through the owner channel: WhatsApp when configured, otherwise an OwnerMessageLog row
(mock). Use `dedupe_key` for recurring checks (low stock, due soon) so the owner is pinged once.
"""
from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.channels import get_adapter
from app.config import get_settings
from app.models import Notification, OwnerMessageLog
from app.services.common import get_business

log = logging.getLogger("karobar.notify")


def send_to_owner_channel(db: Session, to: str, text: str, kind: str = "ping") -> OwnerMessageLog:
    s = get_settings()
    use_wa = s.whatsapp_enabled and not s.whatsapp_mock and bool(to)
    status, channel = "logged", "mock"
    if use_wa:
        res = get_adapter("whatsapp").send(to, text)
        status, channel = ("sent" if res.ok else "failed"), "whatsapp"
    entry = OwnerMessageLog(to=to or "owner", kind=kind, text=text, channel=channel, status=status)
    db.add(entry)
    log.info("owner-channel[%s/%s] %s", kind, status, text[:80].replace("\n", " "))
    return entry


def notify(
    db: Session,
    type: str,
    title: str,
    body: str = "",
    link: str = "",
    ping: bool = True,
    dedupe_key: str | None = None,
) -> Notification | None:
    if dedupe_key:
        exists = db.scalar(select(Notification.id).where(Notification.dedupe_key == dedupe_key))
        if exists:
            return None
    biz = get_business(db)
    n = Notification(
        type=type, title=title, body=body, link=link, dedupe_key=dedupe_key, business_id=biz.id
    )
    db.add(n)
    if ping:
        send_to_owner_channel(db, biz.owner_contact, f"🔔 {title}\n{body}".strip())
        n.owner_pinged = True
    db.flush()
    return n
