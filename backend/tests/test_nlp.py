"""Unit tests: numbers, times, language detection/switching, intents (NFR-MAIN-2)."""
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from app.nlp.intent import detect_intent
from app.nlp.language import detect, detect_switch, parse_choice
from app.nlp.numbers import parse_number
from app.nlp.timeparse import parse_time

KHI = ZoneInfo("Asia/Karachi")
NOW = datetime(2026, 12, 11, 15, 0, tzinfo=KHI)  # Friday 3 PM


@pytest.mark.parametrize("text,value", [
    ("ek", 1), ("aik", 1), ("do", 2), ("teen", 3), ("char", 4), ("paanch", 5), ("barah", 12),
    ("aadha", 0.5), ("derh", 1.5), ("dhai", 2.5), ("1.5", 1.5), ("1/2", 0.5), ("darjan", 12), ("dozen", 12),
    ("ایک", 1), ("دو", 2), ("ڈیڑھ", 1.5), ("۱۲", 12), ("sawa do", 2.25), ("saadhe teen", 3.5),
    ("two", 2), ("half", 0.5), ("500 gram", 0.5),
])
def test_numbers(text, value):
    assert parse_number(text) == pytest.approx(value)


@pytest.mark.parametrize("text,expected", [
    ("kal shaam 5 baje", datetime(2026, 12, 12, 17, 0)),
    ("aaj raat 8 tak", datetime(2026, 12, 11, 20, 0)),
    ("parson subah 10 baje", datetime(2026, 12, 13, 10, 0)),
    ("tomorrow 4pm", datetime(2026, 12, 12, 16, 0)),
    ("kal dopahar 2 baje", datetime(2026, 12, 12, 14, 0)),
    ("aaj 7:30 pm", datetime(2026, 12, 11, 19, 30)),
    ("kal saadhe 5 baje", datetime(2026, 12, 12, 17, 30)),
    ("کل شام 5 بجے", datetime(2026, 12, 12, 17, 0)),
    ("آج رات 9 بجے", datetime(2026, 12, 11, 21, 0)),
    ("kal", datetime(2026, 12, 12, 18, 0)),  # date only -> 6 PM default
    ("aaj raat", datetime(2026, 12, 11, 21, 0)),
    ("sunday ko 3 baje", datetime(2026, 12, 13, 15, 0)),
    ("8 baje", datetime(2026, 12, 11, 20, 0)),  # bare hour -> next in opening hours
])
def test_relative_times(text, expected):
    r = parse_time(text, NOW, 10, 23)
    assert r.when is not None, text
    assert r.when.replace(tzinfo=None) == expected


def test_relative_duration():
    r = parse_time("2 ghante mein", NOW)
    assert r.when.replace(tzinfo=None) == datetime(2026, 12, 11, 17, 0)


def test_no_time():
    assert parse_time("2 chicken karahi half", NOW).when is None


@pytest.mark.parametrize("text,code", [
    ("bhai kal shaam 5 baje tak 1 kg chocolate cake chahiye", "ur_roman"),
    ("I want to order a chocolate cake for tomorrow", "en"),
    ("کل شام پانچ بجے تک ایک کیک چاہیے", "ur_script"),
])
def test_language_detection(text, code):
    r = detect(text)
    assert r.code == code and r.clear


def test_greeting_is_not_clear():
    assert not detect("Assalam o alaikum").clear
    assert not detect("hi").clear


@pytest.mark.parametrize("text,choice", [("Urdu", "ur"), ("english", "en"), ("اردو", "ur"), ("English please", "en"),
                                         ("roman urdu", "ur")])
def test_language_choice(text, choice):
    assert parse_choice(text) == choice


@pytest.mark.parametrize("text,switch", [("English please", "en"), ("Urdu mein baat karein", "ur"), ("اردو میں", "ur"),
                                         ("can you speak english", "en"), ("2 chai", None)])
def test_language_switch(text, switch):
    assert detect_switch(text) == switch


@pytest.mark.parametrize("text,intent", [
    ("mera order kahan hai?", "order_status"),
    ("cake ki pic bhej dein", "request_photo_or_media"),
    ("thora discount mil sakta hai?", "discount_request"),
    ("khana thanda tha, bohat bura", "complaint"),
    ("order cancel kar dein", "cancel_order"),
    ("mujhe paise wapas chahiye", "refund_request"),
    ("chocolate cake kitne ka hai?", "product_question"),
    ("menu bhej dein", "product_question"),
    ("ha", "confirm_yes"), ("ji theek hai", "confirm_yes"), ("جی", "confirm_yes"), ("nahi", "confirm_no"),
    ("assalam o alaikum", "greeting"), ("shukriya", "thanks"),
])
def test_intents(text, intent):
    assert detect_intent(text) == intent


@pytest.mark.parametrize("text,intent", [
    # generic "show me what you have" -> bot sends catalog photos (show_catalog)
    ("menu dikhao", "show_catalog"),
    ("apni saari cakes ki pictures bhej do", "show_catalog"),
    ("apne products ki photos dikhayen", "show_catalog"),
    ("menu ki tasveer bhejo", "show_catalog"),
    ("what do you have? send pics", "show_catalog"),
    ("saara menu dikha dein", "show_catalog"),
    # specific or custom photo request -> escalate (FR-BOT-11 / AC-3 preserved)
    ("cake ki pic bhej dein", "request_photo_or_media"),
    ("chocolate cake ki pic bhejo", "request_photo_or_media"),
    ("is design ki photo bhej dein", "request_photo_or_media"),
    ("custom cake design dikhao", "request_photo_or_media"),
    # plain menu/price question with no visual verb stays a text product_question
    ("menu bhej dein", "product_question"),
    ("menu", "product_question"),
])
def test_photo_intent_split(text, intent):
    assert detect_intent(text) == intent


def test_order_intent_with_items():
    assert detect_intent("2 chai chahiye", has_items=True) == "new_order"


def test_address_without_keyword_after_delivery_word():
    from tests.test_accuracy import _catalog, NOW
    from app.nlp.extract import parse_order

    r = parse_order("delivery, House 12 Street 4 F-7 Islamabad", _catalog(), NOW, expecting="fulfilment")
    assert r.fulfilment == "delivery" and r.address == "House 12 Street 4 F-7 Islamabad" and not r.unknown_items
    r = parse_order("2 cupcakes delivery house 7 street 3 kal 5 baje", _catalog(), NOW)
    assert r.address == "house 7 street 3" and r.deadline and r.items[0].qty == 2
    assert parse_order("ghar pe bhej dein, مکان 4 گلی 9 لاہور", _catalog(), NOW).address == "مکان 4 گلی 9 لاہور"


def test_photo_request_with_bhej_is_not_delivery():
    from tests.test_accuracy import _catalog, NOW
    from app.nlp.extract import parse_order

    assert parse_order("cake ki pic bhej dein", _catalog(), NOW).fulfilment is None
    assert parse_order("cake ghar bhej dein", _catalog(), NOW).fulfilment == "delivery"
