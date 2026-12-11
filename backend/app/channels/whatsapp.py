"""WhatsApp adapter: Twilio sandbox or Meta Cloud API, selected by WHATSAPP_PROVIDER (FR-CH-3).

Thin httpx clients written for this project (no WhatsApp-Web automation). Signature checks
follow the providers' documented algorithms (NFR-SEC-2):
- Twilio: base64(HMAC-SHA1(auth_token, full_url + concat(sorted(key+value)))) in X-Twilio-Signature
- Meta:   "sha256=" + hex(HMAC-SHA256(app_secret, raw_body)) in X-Hub-Signature-256
With WHATSAPP_MOCK=true nothing leaves the machine; sends are logged.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import logging

import httpx

from app.channels.base import ChannelAdapter, InboundMessage, SendResult
from app.config import get_settings

log = logging.getLogger("karobar.whatsapp")

_IMAGE_CT = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}


def _content_type_for(ref: str) -> str:
    ext = ref.rsplit(".", 1)[-1].lower() if "." in ref else ""
    return _IMAGE_CT.get(ext, "image/jpeg")


def verify_twilio_signature(auth_token: str, url: str, params: dict[str, str], signature: str) -> bool:
    data = url + "".join(k + params[k] for k in sorted(params))
    digest = hmac.new(auth_token.encode(), data.encode("utf-8"), hashlib.sha1).digest()
    expected = base64.b64encode(digest).decode()
    return hmac.compare_digest(expected, signature or "")


def verify_meta_signature(app_secret: str, raw_body: bytes, signature_header: str) -> bool:
    expected = "sha256=" + hmac.new(app_secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_header or "")


class WhatsAppAdapter(ChannelAdapter):
    name = "whatsapp"
    supports_quick_replies = False  # sandbox: plain text; options are written into the text

    def __init__(self) -> None:
        self.s = get_settings()

    # ------------------------------------------------------------------ inbound
    def receive(self, payload: dict) -> list[InboundMessage]:
        if self.s.whatsapp_provider == "meta":
            return self._parse_meta(payload)
        return self._parse_twilio(payload)

    @staticmethod
    def _parse_twilio(form: dict) -> list[InboundMessage]:
        sender = (form.get("From") or "").replace("whatsapp:", "")
        if not sender:
            return []
        media_url = form.get("MediaUrl0") if int(form.get("NumMedia") or 0) > 0 else None
        return [
            InboundMessage(
                channel="whatsapp",
                sender=sender,
                sender_name=form.get("ProfileName") or "",
                text=form.get("Body") or "",
                media_url=media_url,
                media_type=form.get("MediaContentType0"),
                provider_message_id=form.get("MessageSid"),
                raw={},
            )
        ]

    @staticmethod
    def _parse_meta(body: dict) -> list[InboundMessage]:
        out: list[InboundMessage] = []
        for entry in body.get("entry", []):
            for change in entry.get("changes", []):
                value = change.get("value", {})
                names = {c.get("wa_id"): c.get("profile", {}).get("name", "") for c in value.get("contacts", [])}
                for m in value.get("messages", []):
                    kind = m.get("type")
                    text = ""
                    media = None
                    if kind == "text":
                        text = m.get("text", {}).get("body", "")
                    elif kind == "interactive":
                        inter = m.get("interactive", {})
                        text = (inter.get("button_reply") or inter.get("list_reply") or {}).get("title", "")
                    elif kind == "button":
                        text = m.get("button", {}).get("text", "")
                    elif kind in ("audio", "image", "voice"):
                        media = (m.get(kind) or {}).get("id")
                        text = (m.get(kind) or {}).get("caption", "") or ""  # photo captions carry text
                    out.append(
                        InboundMessage(
                            channel="whatsapp",
                            sender=m.get("from", ""),
                            sender_name=names.get(m.get("from"), ""),
                            text=text,
                            media_url=f"meta-media:{media}" if media else None,
                            media_type=kind if media else None,
                            provider_message_id=m.get("id"),
                        )
                    )
        return out

    # ------------------------------------------------------------------ outbound
    def send(self, to: str, text: str, quick_replies: list[str] | None = None,
             media_url: str | None = None) -> SendResult:
        if quick_replies:
            text = text + "\n" + " / ".join(f"[{q}]" for q in quick_replies)
        if self.s.whatsapp_mock or not self.s.whatsapp_enabled:
            log.info("whatsapp(mock) -> %s***: %s%s", to[:5], ("[image] " if media_url else ""), text[:60])
            return SendResult(ok=True, status="logged")
        try:
            if self.s.whatsapp_provider == "meta":
                return self._send_meta(to, text, media_url)
            return self._send_twilio(to, text, media_url)
        except Exception as e:  # NFR-REL-2: never crash on provider failure
            log.exception("whatsapp send failed")
            return SendResult(ok=False, status="failed", error=str(e)[:200])

    def _send_twilio(self, to: str, text: str, media_url: str | None = None) -> SendResult:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{self.s.twilio_account_sid}/Messages.json"
        to_addr = to if to.startswith("whatsapp:") else f"whatsapp:{to}"
        data = {"From": self.s.twilio_whatsapp_from, "To": to_addr, "Body": text}
        if media_url:  # Twilio takes a publicly reachable URL; non-http URIs cannot be sent
            data["MediaUrl"] = media_url
        r = httpx.post(
            url, data=data, auth=(self.s.twilio_account_sid, self.s.twilio_auth_token), timeout=10,
        )
        if r.status_code >= 300:
            return SendResult(ok=False, status="failed", error=r.text[:200])
        return SendResult(ok=True, status="sent", provider_message_id=r.json().get("sid"))

    def _send_meta(self, to: str, text: str, media_url: str | None = None) -> SendResult:
        url = f"https://graph.facebook.com/v21.0/{self.s.meta_phone_number_id}/messages"
        if media_url:
            # Upload the photo's bytes to Meta and send it by media id (no public URL needed).
            # If the bytes can't be read (e.g. photo_uri is already a public link), send by link.
            image: dict = {}
            media_id = self._upload_meta_media(media_url)
            if media_id:
                image["id"] = media_id
            else:
                image["link"] = media_url
            if text:
                image["caption"] = text
            payload = {"messaging_product": "whatsapp", "to": to.lstrip("+"), "type": "image", "image": image}
        else:
            payload = {"messaging_product": "whatsapp", "to": to.lstrip("+"), "type": "text", "text": {"body": text}}
        r = httpx.post(
            url,
            headers={"Authorization": f"Bearer {self.s.meta_access_token}"},
            json=payload,
            timeout=10,
        )
        if r.status_code >= 300:
            return SendResult(ok=False, status="failed", error=r.text[:200])
        mid = (r.json().get("messages") or [{}])[0].get("id")
        return SendResult(ok=True, status="sent", provider_message_id=mid)

    def _upload_meta_media(self, ref: str) -> str | None:
        """Upload image bytes (from S3/local, resolved by photo_uri) to Meta's /media endpoint and
        return the media id. Returns None if the bytes can't be read or the upload fails, so the
        caller can fall back to sending by link."""
        from app.aws import s3

        data = s3.get_bytes(ref)
        if not data:
            return None
        ct = _content_type_for(ref)
        try:
            r = httpx.post(
                f"https://graph.facebook.com/v21.0/{self.s.meta_phone_number_id}/media",
                headers={"Authorization": f"Bearer {self.s.meta_access_token}"},
                data={"messaging_product": "whatsapp", "type": ct},
                files={"file": (ref.rsplit("/", 1)[-1] or "photo", data, ct)},
                timeout=30,
            )
        except Exception:
            log.exception("meta media upload error")
            return None
        if r.status_code >= 300:
            log.warning("meta media upload failed: %s", r.text[:200])
            return None
        return r.json().get("id")

    def fetch_media(self, media_url: str) -> bytes | None:
        if self.s.whatsapp_mock:
            return None
        try:
            if media_url.startswith("meta-media:"):
                mid = media_url.split(":", 1)[1]
                h = {"Authorization": f"Bearer {self.s.meta_access_token}"}
                meta = httpx.get(f"https://graph.facebook.com/v21.0/{mid}", headers=h, timeout=10).json()
                return httpx.get(meta["url"], headers=h, timeout=20).content
            return httpx.get(
                media_url, auth=(self.s.twilio_account_sid, self.s.twilio_auth_token), timeout=20, follow_redirects=True
            ).content
        except Exception:
            log.exception("media fetch failed")
            return None
