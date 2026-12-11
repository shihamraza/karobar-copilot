"""Meta WhatsApp sends a catalog photo by uploading its bytes and sending the media id (no public
URL needed); it falls back to a link only when the bytes can't be read. Workstream A path, used by
the outbound-catalog feature (feature/outbound-catalog). Nothing leaves the machine in these tests.
"""
from __future__ import annotations

from app.aws import s3
from app.channels import whatsapp as wa
from app.channels.whatsapp import WhatsAppAdapter


class _Resp:
    def __init__(self, status_code=200, data=None):
        self.status_code = status_code
        self._data = data or {}
        self.text = str(self._data)

    def json(self):
        return self._data


def _meta_adapter(monkeypatch):
    a = WhatsAppAdapter()
    monkeypatch.setattr(a.s, "whatsapp_mock", False)
    monkeypatch.setattr(a.s, "whatsapp_enabled", True)
    monkeypatch.setattr(a.s, "whatsapp_provider", "meta")
    monkeypatch.setattr(a.s, "meta_access_token", "tok")
    monkeypatch.setattr(a.s, "meta_phone_number_id", "100")
    return a


def test_s3_get_bytes_roundtrips_local(tmp_path):
    uri = s3.put_bytes(b"hello-bytes", "photos", "png", "image/png")  # mock = local file
    try:
        assert s3.get_bytes(uri) == b"hello-bytes"
    finally:
        s3.delete(uri)
    assert s3.get_bytes(uri) is None  # gone after delete
    assert s3.get_bytes("https://example.com/x.png") is None  # http -> caller sends by link


def test_meta_sends_photo_by_media_id(monkeypatch):
    a = _meta_adapter(monkeypatch)
    monkeypatch.setattr(s3, "get_bytes", lambda ref: b"img-bytes")

    calls = []

    def fake_post(url, **kw):
        calls.append((url, kw))
        if url.endswith("/media"):
            return _Resp(200, {"id": "MEDIA123"})
        return _Resp(200, {"messages": [{"id": "wamid.1"}]})

    monkeypatch.setattr(wa.httpx, "post", fake_post)

    res = a.send("+920000009001", "Chocolate Cake — Rs 2,800", media_url="s3://bucket/photos/choc.jpg")

    assert res.ok and res.status == "sent" and res.provider_message_id == "wamid.1"
    assert len(calls) == 2  # upload, then send
    assert calls[0][0].endswith("/media") and "files" in calls[0][1]
    send_payload = calls[1][1]["json"]
    assert send_payload["type"] == "image"
    assert send_payload["image"]["id"] == "MEDIA123"  # sent by id, not link
    assert send_payload["image"]["caption"] == "Chocolate Cake — Rs 2,800"
    assert "link" not in send_payload["image"]


def test_meta_falls_back_to_link_when_bytes_unreadable(monkeypatch):
    a = _meta_adapter(monkeypatch)
    monkeypatch.setattr(s3, "get_bytes", lambda ref: None)  # can't read bytes

    calls = []

    def fake_post(url, **kw):
        calls.append((url, kw))
        return _Resp(200, {"messages": [{"id": "wamid.2"}]})

    monkeypatch.setattr(wa.httpx, "post", fake_post)

    res = a.send("+920000009001", "cap", media_url="https://cdn.example.com/choc.jpg")

    assert res.ok
    assert len(calls) == 1  # no upload call, straight to send
    img = calls[0][1]["json"]["image"]
    assert img["link"] == "https://cdn.example.com/choc.jpg" and "id" not in img
