"""Application settings, read from environment variables / .env (NFR-SEC-1, SI-7)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(ROOT / ".env", ROOT / "backend" / ".env"), extra="ignore"
    )

    # Core
    database_url: str = f"sqlite:///{(ROOT / 'backend' / 'karobar.db').as_posix()}"
    owner_pin: str = "1234"
    staff_pin: str = "0000"
    secret_key: str = "dev-only-change-me"
    auth_disabled: bool = False  # local dev convenience; never in a shared deployment
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    log_level: str = "INFO"
    scheduler_enabled: bool = True

    # Mock switches (SI-7). AWS_MOCK=true means no AWS calls at all.
    aws_mock: bool = True
    aws_region: str = "us-east-1"
    bedrock_model_id: str = "anthropic.claude-3-5-haiku-20241022-v1:0"
    bedrock_timeout_s: float = 12.0
    s3_bucket: str = ""
    transcribe_language_codes: str = "en-US"  # Transcribe has no Urdu; voice notes are English-only
    rekognition_min_interval_s: float = 2.0

    # Speech-to-text for voice notes (FR-BOT-16, AC-8). Live engine runs only when aws_mock=false;
    # mock mode uses a sidecar .txt next to the audio so offline demos stay scriptable.
    stt_provider: str = "local"  # local (on-box Whisper, no key) | groq (hosted Whisper) | aws (Transcribe, English-only)
    groq_api_key: str = ""  # from https://console.groq.com/keys — kept out of the repo, like AWS creds
    groq_whisper_model: str = "whisper-large-v3"  # multilingual incl. Urdu; -turbo is cheaper/faster
    groq_whisper_language: str = ""  # ISO-639-1 hint (e.g. "ur", "en"); empty = Whisper auto-detects
    # Local Whisper via faster-whisper (no key, offline after a one-time model download). Runs on the
    # backend host, so size the instance for it. See backend/requirements-local-stt.txt.
    whisper_local_model: str = "small"  # multilingual (Urdu+English+code-switch); "medium" = better Urdu, slower
    whisper_local_device: str = "cpu"  # cpu | cuda
    whisper_local_compute_type: str = "int8"  # int8 (CPU) | float16 (GPU)
    whisper_local_language: str = ""  # ISO-639-1 hint; empty = auto-detect

    # Messaging
    whatsapp_enabled: bool = False
    whatsapp_mock: bool = True
    whatsapp_provider: str = "twilio"  # twilio | meta
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_whatsapp_from: str = ""  # e.g. whatsapp:+14155238886
    meta_access_token: str = ""
    meta_phone_number_id: str = ""
    meta_app_secret: str = ""
    meta_verify_token: str = "karobar-verify"
    public_base_url: str = "http://localhost:8000"  # used for Twilio signature URL

    # Bot
    low_confidence_threshold: float = 0.6

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
