"""ChannelAdapter interface (FR-CH-2). Channels are interchangeable: the bot never talks to a
provider directly, only to an adapter."""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class InboundMessage:
    channel: str
    sender: str  # phone number or handle
    text: str = ""
    sender_name: str = ""
    media_url: Optional[str] = None
    media_type: Optional[str] = None
    provider_message_id: Optional[str] = None
    raw: dict = field(default_factory=dict)


@dataclass
class SendResult:
    ok: bool
    status: str  # sent | logged | failed
    provider_message_id: Optional[str] = None
    error: Optional[str] = None


class ChannelAdapter(ABC):
    name: str = "base"
    supports_quick_replies: bool = False

    @abstractmethod
    def send(self, to: str, text: str, quick_replies: list[str] | None = None,
             media_url: str | None = None) -> SendResult:
        """Send a reply. If media_url is given, the text is the image caption (FR-BOT-11 hybrid)."""
        ...

    def receive(self, payload: dict) -> list[InboundMessage]:
        """Parse a provider payload into inbound messages."""
        raise NotImplementedError

    def fetch_media(self, media_url: str) -> bytes | None:
        return None
