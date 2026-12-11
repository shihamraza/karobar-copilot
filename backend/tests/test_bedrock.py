"""Bedrock wrapper and the rules-first / Bedrock-when-unsure flow, with a fake client (no AWS)."""
import json

from app.aws import bedrock as bmod
from app.aws.bedrock import BRParse


class FakeClient:
    def __init__(self, replies):
        self.replies, self.calls = list(replies), 0

    def converse(self, **kw):
        self.calls += 1
        r = self.replies.pop(0)
        if isinstance(r, Exception):
            raise r
        return {"output": {"message": {"content": [{"text": r}]}}}


def _br(monkeypatch, replies):
    b = bmod.Bedrock()
    monkeypatch.setattr(b.s, "aws_mock", False)
    monkeypatch.setattr(b.s, "bedrock_model_id", "us.amazon.nova-lite-v1:0")
    b._client = FakeClient(replies)
    return b


GOOD = {"intent": "new_order", "language": "ur_roman", "items": [{"product_id": 1, "qty": 2}], "confidence": 0.9}


def test_fenced_json_is_parsed(monkeypatch):
    b = _br(monkeypatch, ["Here you go:\n```json\n" + json.dumps(GOOD) + "\n```"])
    out = b.converse_json("sys", "user", BRParse)
    assert out.items[0].qty == 2


def test_invalid_then_valid_retries_once(monkeypatch):
    b = _br(monkeypatch, ['{"intent": "nonsense"}', json.dumps(GOOD)])
    assert b.converse_json("sys", "user", BRParse) is not None and b._client.calls == 2


def test_invalid_twice_falls_back(monkeypatch):
    b = _br(monkeypatch, ["not json", "still not json"])
    assert b.converse_json("sys", "user", BRParse) is None


def test_network_error_falls_back(monkeypatch):
    b = _br(monkeypatch, [RuntimeError("AccessDeniedException")])
    assert b.converse_json("sys", "user", BRParse) is None and "AccessDenied" in b.last_error


def test_empty_model_id_means_unavailable(monkeypatch):
    b = bmod.Bedrock()
    monkeypatch.setattr(b.s, "aws_mock", False)
    monkeypatch.setattr(b.s, "bedrock_model_id", "")
    assert not b.available


def test_bot_calls_bedrock_only_when_rules_unsure(monkeypatch, bakery, chat, client):
    calls = []

    class Fake:
        available = True
        last_error = None

        def parse_message(self, text, catalog, now, context=""):
            calls.append(text)
            cup = next(c for c in catalog if c["name"] == "Cupcake")
            return BRParse(intent="new_order", language="en", items=[{"product_id": cup["id"], "qty": 4}],
                           fulfilment="pickup", confidence=0.9)

    monkeypatch.setattr("app.bot.engine.get_bedrock", lambda: Fake())
    chat.say("I want 2 cupcakes tomorrow 5pm pickup")  # rules are sure -> no Bedrock call
    assert calls == []
    chat.say("no")
    chat.say("make it four of those little cakes please")  # rules find nothing -> Bedrock
    assert calls and chat.last["inbound"]["parser"] == "bedrock"
    assert "4× Cupcake" in "\n".join(m["text"] for m in chat.last["replies"])
