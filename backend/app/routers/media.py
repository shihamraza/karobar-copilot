"""GET /api/media/view: stream a stored voice note / photo for the dashboard via a signed link
(services/media_links.py). No login header (browsers can't add one to <img>/<audio>); the HMAC
signature and expiry are the access check."""
from __future__ import annotations

import mimetypes

from fastapi import APIRouter, HTTPException, Response

from app.aws import s3
from app.services.media_links import verify

router = APIRouter(prefix="/api/media", tags=["media"])
_TYPES = {".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg", ".amr": "audio/amr", ".m4a": "audio/mp4",
          ".webp": "image/webp"}


@router.get("/view")
def view(uri: str, exp: int, sig: str):
    if not verify(uri, exp, sig):
        raise HTTPException(403, "link expired or invalid")
    data = s3.get_bytes(uri)
    if data is None:
        raise HTTPException(404, "media not found")
    name = uri.rsplit("/", 1)[-1].lower()
    ext = "." + name.rsplit(".", 1)[-1] if "." in name else ""
    ct = _TYPES.get(ext) or mimetypes.guess_type(name)[0]
    if not ct:  # extensionless S3 keys (voice/<id>): sniff the bytes
        ct = ("audio/ogg" if data[:4] == b"OggS" else "image/png" if data[:4] == b"\x89PNG"
              else "image/jpeg" if data[:2] == b"\xff\xd8" else "audio/wav" if data[:4] == b"RIFF"
              else "application/octet-stream")
    return Response(data, media_type=ct, headers={"Cache-Control": "private, max-age=3600"})
