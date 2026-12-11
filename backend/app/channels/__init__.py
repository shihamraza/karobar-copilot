from __future__ import annotations

from app.channels.base import ChannelAdapter, InboundMessage, SendResult  # noqa: F401
from app.channels.instagram import InstagramAdapter
from app.channels.simulator import SimulatorAdapter
from app.channels.whatsapp import WhatsAppAdapter

_ADAPTERS: dict[str, ChannelAdapter] = {}


def get_adapter(channel: str) -> ChannelAdapter:
    if channel not in _ADAPTERS:
        cls = {"whatsapp": WhatsAppAdapter, "instagram": InstagramAdapter}.get(channel, SimulatorAdapter)
        _ADAPTERS[channel] = cls()
    return _ADAPTERS[channel]


def reset_adapters() -> None:
    _ADAPTERS.clear()
