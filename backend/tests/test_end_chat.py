"""Customer ends the chat ("nothing", "bas", "bye", "cancel" with nothing to cancel): polite goodbye,
session reset, no escalation; unconfirmed drafts are dropped, confirmed orders kept."""
import pytest

from app.nlp.intent import detect_intent


@pytest.mark.parametrize("text", ["nothing", "Nothing.", "no thanks", "nothing else, thanks", "kuch nahi",
                                  "kuch nahi bhai", "bas", "bas shukriya", "bye", "Allah Hafiz", "khuda hafiz ji",
                                  "that's all", "never mind", "rehne do", "کچھ نہیں", "بس شکریہ", "اللہ حافظ"])
def test_end_chat_phrases(text):
    assert detect_intent(text) == "end_chat"


@pytest.mark.parametrize("text,intent", [("nahi", "confirm_no"), ("no", "confirm_no"), ("thanks", "thanks"),
                                         ("2 cupcakes, nothing else", "new_order"),
                                         ("cake nahi chahiye ab, cancel", "cancel_order"),
                                         ("cancel my order", "cancel_order")])
def test_not_end_chat(text, intent):
    assert detect_intent(text, has_items="cupcake" in text) == intent


def _escalations(client):
    return client.get("/api/escalations").json()


def test_nothing_when_idle_says_goodbye_no_escalation(bakery, chat, client):
    chat.say("salam")
    chat.say("English")
    r = chat.say("nothing")
    assert "Allah Hafiz" in r and "owner" not in r
    assert _escalations(client) == []


def test_end_chat_mid_order_drops_draft(bakery, chat, client):
    chat.say("salam")
    chat.say("English")
    chat.say("I want 2 cupcakes")
    r = chat.say("never mind")
    assert "cleared this order" in r
    r = chat.say("when do you open?")  # next message starts fresh, no leftover question
    assert "Delivery or pickup" not in r and "When do you need it" not in r
    assert _escalations(client) == []


def test_end_chat_at_readback_cancels_unconfirmed_order(bakery, chat, client):
    chat.say("salam")
    chat.say("English")
    chat.say("2 cupcakes pickup tomorrow 5pm")  # read-back -> order row in status new
    r = chat.say("bas")
    assert "cleared this order" in r
    statuses = [o["status"] for o in client.get("/api/orders").json()]
    assert "new" not in statuses


def test_cancel_with_nothing_to_cancel_closes_session(bakery, chat, client):
    chat.say("salam")
    chat.say("English")
    r = chat.say("cancel the order")
    assert "Allah Hafiz" in r and "Would you like to place one" not in r


def test_bye_keeps_confirmed_order(bakery, chat, client):
    chat.say("salam")
    chat.say("English")
    chat.say("2 cupcakes pickup tomorrow 5pm")
    chat.say("yes")
    r = chat.say("bye")
    assert "Allah Hafiz" in r
    assert [o["status"] for o in client.get("/api/orders").json()] == ["confirmed"]


def test_goodbye_in_roman_urdu(bakery, chat):
    chat.say("salam")
    chat.say("Urdu")
    r = chat.say("kuch nahi")
    assert "Allah Hafiz" in r and "Koi baat nahi" in r
