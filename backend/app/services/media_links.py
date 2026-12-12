"""Signed, expiring links so the dashboard can show stored media (s3:// or mock-local URIs) in
<img>/<audio> tags, which cannot send the login header. HMAC over uri+expiry with SECRET_KEY."""
from __future__ import annotations

import hashlib
import hmac
import time
from urllib.parse import quote

from app.config import get_settings

AUDIO = (".ogg", ".oga", ".opus", ".mp3", ".m4a", ".wav", ".amr", ".aac", ".webm")
IMAGE = (".jpg", ".jpeg", ".png", ".webp", ".gif")
TTL_S = 6 * 3600


def kind_of(uri: str, transcript: str | None = None) -> str:
    u = uri.lower().split("?")[0]
    if transcript or u.endswith(AUDIO) or "/voice/" in u:
        return "audio"
    if u.endswith(IMAGE) or "/photos/" in u or "/menus/" in u or "/catalog" in u:
        return "image"
    return "file"


def _sig(uri: str, exp: int) -> str:
    key = get_settings().secret_key.encode()
    return hmac.new(key, f"{uri}|{exp}".encode(), hashlib.sha256).hexdigest()[:32]


def view_url(uri: str) -> str | None:
    if uri.startswith(("http://", "https://", "/static/")):
        return uri
    if uri.startswith("meta-media:"):
        return None  # not stored yet
    exp = (int(time.time()) // 3600 + 1) * 3600 + TTL_S  # stable within the hour -> browser cache hits
    return f"/api/media/view?uri={quote(uri, safe='')}&exp={exp}&sig={_sig(uri, exp)}"


def verify(uri: str, exp: int, sig: str) -> bool:
    return exp >= time.time() and hmac.compare_digest(_sig(uri, exp), sig)
