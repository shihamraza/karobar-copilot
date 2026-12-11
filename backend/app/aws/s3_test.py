"""S3 test that KEEPS its files, so you can look at them in the AWS console.

    cd backend
    .venv\\Scripts\\python -m app.aws.s3_test            # upload 3 test files through POST /api/media; keep them
    .venv\\Scripts\\python -m app.aws.s3_test --list     # show what is recorded
    .venv\\Scripts\\python -m app.aws.s3_test --cleanup  # delete them (only when you decide to)

Uploads go through the real app endpoint (same path the frontend uses): a tiny PNG photo, a tiny WAV
voice note (both kept), and a text file that the endpoint must refuse (only images/audio allowed). Their URIs are recorded in backend/media/s3_test_uploads.txt
(gitignored) so --cleanup deletes exactly these files and nothing else in the bucket.
"""
from __future__ import annotations

import io
import os
import struct
import sys
import tempfile
import wave
import zlib
from pathlib import Path

from app.aws.s3 import LOCAL_DIR

RECORD = LOCAL_DIR / "s3_test_uploads.txt"


def _png() -> bytes:
    """A valid 8x8 orange PNG, made in memory."""
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    raw = b"".join(b"\x00" + b"\xff\x8c\x00" * 8 for _ in range(8))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 8, 8, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def _wav() -> bytes:
    """Half a second of silence, 8 kHz mono."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(8000)
        w.writeframes(b"\x00\x00" * 4000)
    return buf.getvalue()


def upload() -> None:
    os.environ.setdefault("DATABASE_URL", "sqlite:///" + (Path(tempfile.mkdtemp()) / "s3test.db").as_posix())
    os.environ["SCHEDULER_ENABLED"] = "false"
    from fastapi.testclient import TestClient

    from app.config import get_settings
    from app.db import init_db
    from app.main import app

    s = get_settings()
    if s.aws_mock or not s.s3_bucket:
        sys.exit("AWS_MOCK=true or S3_BUCKET empty in .env: files would only be stored locally. Aborting.")
    init_db()
    c = TestClient(app)
    token = c.post("/api/auth/login", json={"pin": s.owner_pin}).json()["token"]
    files = [("demo-cake-photo.png", _png(), "image/png"),
             ("demo-voice-note.wav", _wav(), "audio/wav"),
             ("demo-note.txt", b"Karobar Copilot S3 test file (demo data, safe to delete)", "text/plain")]
    uris = []
    for name, data, ct in files:
        r = c.post("/api/media", files={"file": (name, data, ct)}, headers={"Authorization": f"Bearer {token}"})
        if r.status_code == 200:
            uris.append(r.json()["uri"])
            print(f"KEPT   {name:22} -> {r.json()['uri']}")
        else:
            note = "(expected: only images/audio allowed)" if ct == "text/plain" else "(UNEXPECTED)"
            print(f"REFUSED {name:21} -> HTTP {r.status_code} {note}")
    RECORD.parent.mkdir(parents=True, exist_ok=True)
    with RECORD.open("a", encoding="utf-8") as f:
        f.writelines(u + "\n" for u in uris if u.startswith("s3://"))
    print(f"\nLook in the S3 console: bucket {s.s3_bucket} -> folders photos/ and voice/ (region {s.aws_region}).")
    print("Nothing was deleted. Run with --cleanup when you want them gone.")


def recorded() -> list[str]:
    return [u.strip() for u in RECORD.read_text(encoding="utf-8").splitlines() if u.strip()] if RECORD.exists() else []


def cleanup() -> None:
    from app.aws import s3

    uris = recorded()
    if not uris:
        print("Nothing recorded to delete.")
        return
    for u in uris:
        s3.delete(u)
        print("DELETED", u)
    RECORD.unlink()


if __name__ == "__main__":
    arg = sys.argv[1] if len(sys.argv) > 1 else ""
    if arg == "--cleanup":
        cleanup()
    elif arg == "--list":
        print("\n".join(recorded()) or "Nothing recorded.")
    else:
        upload()
