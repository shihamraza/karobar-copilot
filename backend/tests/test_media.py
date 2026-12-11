"""POST /api/media: upload a photo (or audio), store it in S3 (mock = local folder), get a URI,
then attach that URI to a conversation as media_url (SI-2, DR-6). Owner: workstream C."""
from __future__ import annotations

from pathlib import Path

from app.aws import s3

PNG = b"\x89PNG\r\n\x1a\n" + b"demo-image-bytes" * 32


def test_upload_photo_stores_bytes_in_mock(client):
    r = client.post("/api/media", files={"file": ("cake.png", PNG, "image/png")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["content_type"] == "image/png"
    uri = body["uri"]
    p = Path(uri)
    assert uri.endswith(".png") and "/photos/" in uri
    assert p.exists() and p.read_bytes() == PNG  # mock mode writes to a local folder
    s3.delete(uri)
    assert not p.exists()  # DR-6: deletable


def test_upload_rejects_non_media():
    from app.main import app
    from fastapi.testclient import TestClient

    with TestClient(app) as c:
        r = c.post("/api/media", files={"file": ("note.txt", b"hello", "text/plain")})
        assert r.status_code == 415
        r = c.post("/api/media", files={"file": ("empty.png", b"", "image/png")})
        assert r.status_code == 422


def test_uploaded_photo_links_onto_conversation(client, bakery):
    uri = client.post("/api/media", files={"file": ("ref.jpg", PNG, "image/jpeg")}).json()["uri"]
    assert uri.endswith(".jpg")  # image/jpeg -> jpg
    r = client.post("/api/simulator/send",
                    json={"phone_or_handle": "+920000009501", "name": "Photo Demo", "text": "", "media_url": uri})
    cid = r.json()["conversation_id"]
    conv = client.get(f"/api/conversations/{cid}").json()
    inbound = [m for m in conv["messages"] if m["direction"] == "in"][-1]
    assert inbound["media_url"] == uri
    # a customer image escalates to the owner (store, don't AI-read)
    assert any("image" in (e.get("summary") or "").lower() for e in client.get("/api/escalations").json())
    s3.delete(uri)
