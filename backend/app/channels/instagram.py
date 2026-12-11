"""Instagram adapter STUB (FR-CH-5). No live integration.

Limitations / TODO (documented, intentionally not built for the hackathon):
- Instagram DMs need a Meta Business account, an Instagram Professional account linked to a
  Facebook Page, App Review for `instagram_manage_messages`, and a webhook subscription.
- Outbound messages are only allowed inside the 24-hour customer-service window.
- When built, it would mirror app/channels/whatsapp.py (Meta Graph API, X-Hub-Signature-256).
"""
from __future__ import annotations

from app.channels.base import ChannelAdapter, InboundMessage, SendResult


class InstagramAdapter(ChannelAdapter):
    name = "instagram"

    def send(self, to: str, text: str, quick_replies: list[str] | None = None) -> SendResult:
        return SendResult(ok=True, status="logged", error="instagram stub: not sent")

    def receive(self, payload: dict) -> list[InboundMessage]:
        return []
