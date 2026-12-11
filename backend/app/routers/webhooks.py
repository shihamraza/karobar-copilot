"""Channel webhooks (FR-CH-3, FR-CH-5, NFR-SEC-2, NFR-REL-3). Public routes, authenticated by
provider signature. Disabled unless WHATSAPP_ENABLED=true. Idempotent by provider message id."""
from __future__ import annotations

import json
import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy.orm import Session

from app.bot.engine import handle_inbound
from app.channels import get_adapter
from app.channels.whatsapp import verify_meta_signature, verify_twilio_signature
from app.config import get_settings
from app.db import get_db

log = logging.getLogger("karobar.webhooks")
router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])


def _enabled() -> None:
    if not get_settings().whatsapp_enabled:
        raise HTTPException(404, "WhatsApp channel disabled")


@router.post("/whatsapp/twilio")
async def twilio_webhook(request: Request, db: Session = Depends(get_db)):
    _enabled()
    s = get_settings()
    form = {k: str(v) for k, v in (await request.form()).items()}
    url = s.public_base_url.rstrip("/") + request.url.path
    if not s.whatsapp_mock and not verify_twilio_signature(s.twilio_auth_token, url, form,
                                                            request.headers.get("X-Twilio-Signature", "")):
        raise HTTPException(403, "Bad signature")
    for inbound in get_adapter("whatsapp")._parse_twilio(form):
        res = handle_inbound(db, inbound)
        db.commit()
        log.info("twilio inbound conv=%s dup=%s", res.conversation.id, res.duplicate)
    # Replies are sent via the REST API, so return an empty TwiML response.
    return Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', media_type="application/xml")


@router.get("/whatsapp/meta")
def meta_verify(mode: str = Query(alias="hub.mode", default=""), token: str = Query(alias="hub.verify_token", default=""),
                challenge: str = Query(alias="hub.challenge", default="")):
    _enabled()
    if mode == "subscribe" and token == get_settings().meta_verify_token:
        return Response(challenge, media_type="text/plain")
    raise HTTPException(403, "Verification failed")


@router.post("/whatsapp/meta")
async def meta_webhook(request: Request, db: Session = Depends(get_db)):
    _enabled()
    s = get_settings()
    raw = await request.body()
    if not s.whatsapp_mock and not verify_meta_signature(s.meta_app_secret, raw,
                                                         request.headers.get("X-Hub-Signature-256", "")):
        raise HTTPException(403, "Bad signature")
    try:
        body = json.loads(raw or b"{}")
    except json.JSONDecodeError:
        raise HTTPException(400, "Invalid JSON")
    # one-line summary of what Meta sent (types, statuses, error codes; never message text)
    for entry in body.get("entry", []):
        for ch in entry.get("changes", []):
            v = ch.get("value", {})
            log.info("meta event field=%s messages=%s statuses=%s errors=%s", ch.get("field"),
                     [m.get("type") for m in v.get("messages", [])],
                     [(st.get("status"), [e.get("code") for e in st.get("errors", [])]) for st in v.get("statuses", [])],
                     [(e.get("code"), e.get("title")) for e in v.get("errors", [])])
    for inbound in get_adapter("whatsapp")._parse_meta(body):
        res = handle_inbound(db, inbound)
        db.commit()
        log.info("meta inbound conv=%s dup=%s", res.conversation.id, res.duplicate)
    return {"ok": True}


@router.post("/instagram")
def instagram_webhook():
    """FR-CH-5: stub only. See app/channels/instagram.py for the documented limitations."""
    raise HTTPException(501, "Instagram integration is a documented stub")
