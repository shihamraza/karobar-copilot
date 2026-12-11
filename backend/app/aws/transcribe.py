"""Amazon Transcribe for voice notes (SI-3, FR-BOT-16 [C]).

Batch job on an s3:// URI over TRANSCRIBE_LANGUAGE_CODES: one code -> LanguageCode, several ->
automatic language identification. Amazon Transcribe has no Urdu, so voice notes are English-only
(default en-US); Urdu/Roman Urdu stays text-only via the rule parser. Returns None on any failure
so the bot asks the customer to type instead (never silence).
Mock mode: a sidecar text file next to the audio (e.g. note.ogg.txt) is used as the transcript,
so demos can be scripted offline.
"""
from __future__ import annotations

import json
import logging
import time
import uuid
from pathlib import Path

import httpx

from app.config import get_settings

log = logging.getLogger("karobar.transcribe")


def transcribe(media_uri: str, timeout_s: float = 60) -> tuple[str, str] | None:
    """-> (transcript, language_code) or None."""
    s = get_settings()
    if s.aws_mock or not media_uri.startswith("s3://"):
        side = Path(media_uri + ".txt")
        if side.exists():
            return side.read_text(encoding="utf-8").strip(), "mock"
        return None
    try:
        import boto3

        client = boto3.client("transcribe", region_name=s.aws_region)
        job = f"karobar-{uuid.uuid4().hex[:12]}"
        codes = [c.strip() for c in s.transcribe_language_codes.split(",") if c.strip()] or ["en-US"]
        args = {"TranscriptionJobName": job, "Media": {"MediaFileUri": media_uri}}
        if len(codes) == 1:
            args["LanguageCode"] = codes[0]  # e.g. en-US (Transcribe has no Urdu)
        else:
            args["IdentifyLanguage"] = True
            args["LanguageOptions"] = codes
        client.start_transcription_job(**args)
        t0 = time.time()
        while time.time() - t0 < timeout_s:
            st = client.get_transcription_job(TranscriptionJobName=job)["TranscriptionJob"]
            if st["TranscriptionJobStatus"] == "COMPLETED":
                data = httpx.get(st["Transcript"]["TranscriptFileUri"], timeout=10).json()
                text = data["results"]["transcripts"][0]["transcript"]
                return text, st.get("LanguageCode", "")
            if st["TranscriptionJobStatus"] == "FAILED":
                log.warning("transcribe failed: %s", st.get("FailureReason"))
                return None
            time.sleep(2)
    except Exception:
        log.exception("transcribe error")
    return None


def debug_dump(obj) -> str:  # pragma: no cover
    return json.dumps(obj, default=str)[:500]
