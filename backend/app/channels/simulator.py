"""Web chat simulator channel (FR-CH-1). Messages are stored in the DB by the bot engine;
the simulator UI reads them back, so `send` has nothing external to do."""
from __future__ import annotations

from app.channels.base import ChannelAdapter, InboundMessage, SendResult


class SimulatorAdapter(ChannelAdapter):
    name = "simulator"
    supports_quick_replies = True

    def send(self, to: str, text: str, quick_replies: list[str] | None = None,
             media_url: str | None = None) -> SendResult:
        # media_url is stored on the Message row by the messaging layer; the simulator UI reads it back.
        return SendResult(ok=True, status="sent")

    def receive(self, payload: dict) -> list[InboundMessage]:
        return [
            InboundMessage(
                channel="simulator",
                sender=payload["phone_or_handle"],
                sender_name=payload.get("name") or "",
                text=payload.get("text") or "",
                media_url=payload.get("media_url"),
            )
        ]
