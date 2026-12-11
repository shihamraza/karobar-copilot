"""Voice-note transcription (FR-BOT-16, AC-8). Mock mode reads a scripted sidecar .txt (offline);
live mode calls Groq-hosted Whisper (Urdu + English). No network in these tests.
"""
from __future__ import annotations

from app.aws import transcribe as tr
from app.config import get_settings


class _Resp:
    def __init__(self, status_code=200, data=None, text=""):
        self.status_code = status_code
        self._data = data or {}
        self.text = text or str(self._data)

    def json(self):
        return self._data


def _live_groq(monkeypatch, key="gsk_test"):
    s = get_settings()
    monkeypatch.setattr(s, "aws_mock", False)
    monkeypatch.setattr(s, "stt_provider", "groq")
    monkeypatch.setattr(s, "groq_api_key", key)
    monkeypatch.setattr(s, "groq_whisper_model", "whisper-large-v3")
    monkeypatch.setattr(s, "groq_whisper_language", "")
    return s


def test_mock_sidecar_is_used_offline(tmp_path):
    audio = tmp_path / "note.ogg"
    audio.write_bytes(b"fake-opus")
    (tmp_path / "note.ogg.txt").write_text("do chai aur ek samosa", encoding="utf-8")

    assert get_settings().aws_mock is True  # conftest runs offline
    assert tr.transcribe(audio.as_posix()) == ("do chai aur ek samosa", "mock")


def test_mock_without_sidecar_returns_none(tmp_path):
    audio = tmp_path / "silent.ogg"
    audio.write_bytes(b"fake-opus")
    assert tr.transcribe(audio.as_posix()) is None


def test_groq_transcribes_urdu_voice_note(monkeypatch):
    _live_groq(monkeypatch)
    monkeypatch.setattr(tr, "_load_audio", lambda uri: b"audio-bytes")

    calls = []

    def fake_post(url, **kw):
        calls.append((url, kw))
        return _Resp(200, {"text": "kal 2 kilo chocolate cake chahiye", "language": "ur"})

    monkeypatch.setattr(tr.httpx, "post", fake_post)

    out = tr.transcribe("s3://bucket/voice/n.ogg")
    assert out == ("kal 2 kilo chocolate cake chahiye", "ur")

    url, kw = calls[0]
    assert url == tr.GROQ_URL
    assert kw["headers"]["Authorization"] == "Bearer gsk_test"
    assert kw["data"]["model"] == "whisper-large-v3"
    assert "language" not in kw["data"]  # blank -> auto-detect
    assert "file" in kw["files"]


def test_groq_language_hint_is_passed(monkeypatch):
    s = _live_groq(monkeypatch)
    monkeypatch.setattr(s, "groq_whisper_language", "ur")
    monkeypatch.setattr(tr, "_load_audio", lambda uri: b"audio-bytes")

    seen = {}

    def fake_post(url, **kw):
        seen.update(kw["data"])
        return _Resp(200, {"text": "theek hai"})

    monkeypatch.setattr(tr.httpx, "post", fake_post)
    out = tr.transcribe("s3://b/v.ogg")
    assert out == ("theek hai", "ur")
    assert seen["language"] == "ur"


def test_groq_without_key_returns_none(monkeypatch):
    _live_groq(monkeypatch, key="")
    # should not even try to load audio or call the API
    monkeypatch.setattr(tr, "_load_audio", lambda uri: (_ for _ in ()).throw(AssertionError("called")))
    assert tr.transcribe("s3://b/v.ogg") is None


def test_groq_http_error_returns_none(monkeypatch):
    _live_groq(monkeypatch)
    monkeypatch.setattr(tr, "_load_audio", lambda uri: b"x")
    monkeypatch.setattr(tr.httpx, "post", lambda url, **kw: _Resp(401, text="invalid api key"))
    assert tr.transcribe("s3://b/v.ogg") is None


def test_groq_unreadable_audio_returns_none(monkeypatch):
    _live_groq(monkeypatch)
    monkeypatch.setattr(tr, "_load_audio", lambda uri: None)
    # no post should happen; if it does, this raises
    monkeypatch.setattr(tr.httpx, "post", lambda url, **kw: (_ for _ in ()).throw(AssertionError("posted")))
    assert tr.transcribe("meta-media:123") is None


# --------------------------------------------------------------------------- local Whisper
class _Seg:
    def __init__(self, text):
        self.text = text


class _Info:
    def __init__(self, language):
        self.language = language


class _FakeModel:
    def __init__(self, segs, lang):
        self._segs, self._lang = segs, lang
        self.calls = []

    def transcribe(self, audio, language=None, beam_size=1):
        self.calls.append(language)
        return iter(self._segs), _Info(self._lang)


def _live_local(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "aws_mock", False)
    monkeypatch.setattr(s, "stt_provider", "local")
    monkeypatch.setattr(s, "whisper_local_language", "")
    return s


def test_local_transcribes_voice_note(monkeypatch):
    _live_local(monkeypatch)
    monkeypatch.setattr(tr, "_load_audio", lambda uri: b"opus-bytes")
    fake = _FakeModel([_Seg("kal "), _Seg("do chocolate cake")], "ur")
    monkeypatch.setattr(tr, "_local_model", lambda *a: fake)

    out = tr.transcribe("s3://b/voice/n.ogg")
    assert out == ("kal do chocolate cake", "ur")
    assert fake.calls == [None]  # blank language -> auto-detect


def test_local_language_hint_passed(monkeypatch):
    s = _live_local(monkeypatch)
    monkeypatch.setattr(s, "whisper_local_language", "ur")
    monkeypatch.setattr(tr, "_load_audio", lambda uri: b"x")
    fake = _FakeModel([_Seg("theek")], "ur")
    monkeypatch.setattr(tr, "_local_model", lambda *a: fake)

    assert tr.transcribe("s3://b/v.ogg") == ("theek", "ur")
    assert fake.calls == ["ur"]


def test_local_model_load_failure_returns_none(monkeypatch):
    _live_local(monkeypatch)
    monkeypatch.setattr(tr, "_load_audio", lambda uri: b"x")

    def boom(*a):
        raise ImportError("No module named 'faster_whisper'")

    monkeypatch.setattr(tr, "_local_model", boom)
    assert tr.transcribe("s3://b/v.ogg") is None


def test_local_unreadable_audio_returns_none(monkeypatch):
    _live_local(monkeypatch)
    monkeypatch.setattr(tr, "_load_audio", lambda uri: None)
    monkeypatch.setattr(tr, "_local_model", lambda *a: (_ for _ in ()).throw(AssertionError("loaded")))
    assert tr.transcribe("meta-media:1") is None


class _HiUrModel:
    """Mimics Whisper hearing Pakistani Urdu as Hindi on auto-detect, Urdu when forced."""

    def __init__(self):
        self.langs = []

    def transcribe(self, audio, language=None, beam_size=1):
        self.langs.append(language)
        if language == "ur":
            return iter([_Seg("مجھے کل دو کیک چاہییں")]), _Info("ur")
        return iter([_Seg("मुझे कल दो केक चाहिये")]), _Info("hi")  # Devanagari on auto-detect


def test_local_remaps_hindi_to_urdu_script(monkeypatch):
    _live_local(monkeypatch)  # no forced language -> auto-detect
    monkeypatch.setattr(tr, "_load_audio", lambda uri: b"x")
    fake = _HiUrModel()
    monkeypatch.setattr(tr, "_local_model", lambda *a: fake)

    text, lang = tr.transcribe("s3://b/v.ogg")
    assert lang == "ur"
    assert text == "مجھے کل دو کیک چاہییں"  # Arabic script, not Devanagari
    assert fake.langs == [None, "ur"]  # auto-detect, then re-decode as Urdu
