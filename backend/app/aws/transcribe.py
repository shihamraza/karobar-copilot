"""Voice-note transcription (SI-3, FR-BOT-16 [C], AC-8).

Live engine is selected by STT_PROVIDER (default `local`):
- **local** — on-box Whisper via faster-whisper (no API key, offline after a one-time model
  download). Multilingual (**Urdu and English**). Runs on the backend host; size the instance
  for it. Needs `pip install -r requirements-local-stt.txt`.
- **groq**  — Groq-hosted OpenAI Whisper (large-v3). Multilingual; cheap; auto-detects the
  language unless GROQ_WHISPER_LANGUAGE is set. POSTs the audio bytes to Groq.
- **aws**   — Amazon Transcribe batch job on an s3:// URI, English-only (legacy path).

All engines download the audio bytes the same way (S3, local file, http, or a WhatsApp media id).

Mock mode (AWS_MOCK=true = offline): a sidecar text file next to the audio (e.g. note.ogg.txt)
is used as the transcript, so demos can be scripted offline. Returns None on any failure so the
bot asks the customer to type instead (never silence; FR-BOT-17, NFR-REL-2).
"""
from __future__ import annotations

import json
import logging
import time
import uuid
from functools import lru_cache
from pathlib import Path

import httpx

from app.config import get_settings

log = logging.getLogger("karobar.transcribe")

GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions"


def transcribe(media_uri: str, timeout_s: float = 60) -> tuple[str, str] | None:
    """-> (transcript, language_code) or None."""
    s = get_settings()
    # Offline demo: scripted sidecar transcript.
    if s.aws_mock:
        side = Path(media_uri + ".txt")
        if side.exists():
            return side.read_text(encoding="utf-8").strip(), "mock"
        return None
    # Live.
    if s.stt_provider == "local":
        data = _load_audio(media_uri)
        if not data:
            return None
        return _local_transcribe(data, s)
    if s.stt_provider == "groq":
        if not s.groq_api_key:
            log.warning("groq transcribe skipped: no GROQ_API_KEY set")
            return None
        data = _load_audio(media_uri)
        if not data:
            return None
        return _groq_transcribe(data, media_uri, s, timeout_s)
    if media_uri.startswith("s3://"):
        return _aws_transcribe(media_uri, s, timeout_s)
    return None


def warm_up() -> None:
    """Load the local Whisper model in the background at startup, so the first voice note isn't
    slowed by a model load (~10 s on a laptop CPU). Safe to call when Whisper isn't installed."""
    s = get_settings()
    if s.aws_mock or s.stt_provider != "local":
        return
    try:
        t0 = time.time()
        _local_model(s.whisper_local_model, s.whisper_local_device, s.whisper_local_compute_type)
        log.info("whisper model %s ready in %.1fs", s.whisper_local_model, time.time() - t0)
    except Exception as e:  # not installed / no model: voice notes fall back to "please type"
        log.warning("whisper warm-up skipped: %s", e)


@lru_cache(maxsize=2)
def _local_model(model: str, device: str, compute_type: str):
    """Load and cache a faster-whisper model (heavy; loaded once per config)."""
    from faster_whisper import WhisperModel

    return WhisperModel(model, device=device, compute_type=compute_type)


def _local_transcribe(data: bytes, s) -> tuple[str, str] | None:
    try:
        model = _local_model(s.whisper_local_model, s.whisper_local_device, s.whisper_local_compute_type)
    except Exception:
        log.exception("could not load local Whisper model (did you `pip install -r requirements-local-stt.txt`?)")
        return None
    import io

    lang = (s.whisper_local_language or "").strip() or None
    try:
        segments, info = model.transcribe(io.BytesIO(data), language=lang, beam_size=1)
        text = "".join(seg.text for seg in segments).strip()  # faster-whisper segments carry their own spacing
        detected = getattr(info, "language", None)
        # Pakistani Urdu is acoustically Hindustani, so Whisper tends to label it "hi" and emit
        # Devanagari. Our parser reads Urdu (Arabic) script or Roman, not Devanagari — so when the
        # caller hasn't pinned a language and Whisper guessed Hindi, decode once more as Urdu.
        if not lang and detected == "hi":
            segments, info = model.transcribe(io.BytesIO(data), language="ur", beam_size=1)
            text = "".join(seg.text for seg in segments).strip()
            detected = "ur"
    except Exception:
        log.exception("local whisper transcribe error")
        return None
    if not text:
        return None
    return text, detected or lang or "auto"


def _load_audio(media_uri: str) -> bytes | None:
    """Fetch the raw audio bytes from wherever the voice note lives."""
    try:
        if media_uri.startswith("meta-media:") or "twilio.com" in media_uri:
            from app.channels import get_adapter

            return get_adapter("whatsapp").fetch_media(media_uri)
        if media_uri.startswith(("http://", "https://")):
            return httpx.get(media_uri, timeout=20, follow_redirects=True).content
        from app.aws import s3

        return s3.get_bytes(media_uri)  # s3:// URI or a local file path
    except Exception:
        log.exception("could not load audio %s", media_uri[:48])
        return None


def _groq_transcribe(data: bytes, media_uri: str, s, timeout_s: float) -> tuple[str, str] | None:
    name = media_uri.rsplit("/", 1)[-1]
    if "." not in name or media_uri.startswith("meta-media:"):
        name = "audio.ogg"  # WhatsApp voice notes are ogg/opus
    form = {"model": s.groq_whisper_model, "response_format": "json", "temperature": "0"}
    lang = (s.groq_whisper_language or "").strip()
    if lang:
        form["language"] = lang  # else Whisper auto-detects (Urdu or English)
    try:
        r = httpx.post(
            GROQ_URL,
            headers={"Authorization": f"Bearer {s.groq_api_key}"},
            data=form,
            files={"file": (name, data, "application/octet-stream")},
            timeout=timeout_s,
        )
    except Exception:
        log.exception("groq transcribe error")
        return None
    if r.status_code >= 300:
        log.warning("groq transcribe failed (%s): %s", r.status_code, r.text[:200])
        return None
    body = r.json()
    text = (body.get("text") or "").strip()
    if not text:
        return None
    return text, body.get("language") or lang or "auto"


def _aws_transcribe(media_uri: str, s, timeout_s: float) -> tuple[str, str] | None:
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
                tdata = httpx.get(st["Transcript"]["TranscriptFileUri"], timeout=10).json()
                text = tdata["results"]["transcripts"][0]["transcript"]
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
