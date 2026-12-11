"""Amazon S3 storage for voice notes, photos and menu images (SI-2, DR-6). Mock: local folder."""
from __future__ import annotations

import logging
import uuid
from pathlib import Path

from app.config import ROOT, get_settings

log = logging.getLogger("karobar.s3")
LOCAL_DIR = ROOT / "backend" / "media"


def put_bytes(data: bytes, key_prefix: str, ext: str, content_type: str = "application/octet-stream") -> str:
    """Store bytes; returns a URI (s3://bucket/key or file path in mock mode)."""
    s = get_settings()
    key = f"{key_prefix}/{uuid.uuid4().hex}.{ext.lstrip('.')}"
    if not s.aws_mock and s.s3_bucket:
        try:
            import boto3

            boto3.client("s3", region_name=s.aws_region).put_object(
                Bucket=s.s3_bucket, Key=key, Body=data, ContentType=content_type
            )
            return f"s3://{s.s3_bucket}/{key}"
        except Exception:
            log.exception("s3 put failed; storing locally")
    path = LOCAL_DIR / key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return path.as_posix()


def get_bytes(uri: str) -> bytes | None:
    """Read back stored bytes from an s3:// URI or a local file path (mock). Returns None for an
    http(s) URL (the caller can send that by link) or on any error."""
    s = get_settings()
    try:
        if uri.startswith("s3://"):
            import boto3

            bucket, key = uri[5:].split("/", 1)
            obj = boto3.client("s3", region_name=s.aws_region).get_object(Bucket=bucket, Key=key)
            return obj["Body"].read()
        if uri.startswith(("http://", "https://")):
            return None
        p = Path(uri)
        return p.read_bytes() if p.exists() else None
    except Exception:
        log.exception("s3 get failed")
        return None


def delete(uri: str) -> None:
    s = get_settings()
    try:
        if uri.startswith("s3://"):
            import boto3

            bucket, key = uri[5:].split("/", 1)
            boto3.client("s3", region_name=s.aws_region).delete_object(Bucket=bucket, Key=key)
        else:
            Path(uri).unlink(missing_ok=True)
    except Exception:
        log.exception("delete failed")
