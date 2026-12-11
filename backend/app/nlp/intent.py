"""Rule-based intent detection (FR-BOT-2). Used in mock mode and as the Bedrock fallback.

Spec intents: new_order, add_to_order, change_order, cancel_order, order_status,
product_question, complaint, request_photo_or_media, language_switch, other.
Internal extras (logged in DECISIONS.md): discount_request, refund_request, greeting,
thanks, confirm_yes, confirm_no, show_catalog, plus end_chat ("nothing", "bas", "bye":
the customer is done).

Photo requests are split (hybrid reconciliation of FR-BOT-11 / AC-3, DECISIONS):
a generic "show me the menu / your products" request with a visual verb becomes
`show_catalog` (the bot sends catalog photos it has); a specific or custom photo
request ("cake ki pic bhej dein") stays `request_photo_or_media` and escalates.
"""
from __future__ import annotations

import re

from app.nlp.language import detect_switch
from app.nlp.normalize import normalize


def _rx(*parts: str) -> re.Pattern:
    return re.compile("|".join(parts))


PHOTO = _rx(r"\b(pic|pics|picture|pictures|photo|photos|foto|tasveer|tasweer|tasvir|image|images|video|videos|dikha|dikhao|dikhaen|dikhayen|dikhaein|snap)\b",
            r"تصویر|تصاویر|فوٹو|پک\b|ویڈیو|دکھا")
# A generic "the whole menu / your products / everything" scope — turns a photo request into
# catalog browsing (show_catalog) rather than a specific/custom photo request (escalate).
CATALOG_SCOPE = _rx(
    r"\b(menu|catalog|catalogue|list|saara|saari|sara|sari|saaray|saare|sab|sabhi|poora|pura|variety|range|collection|items|products|cheezein|cheezen|cheezan|designs|flavou?rs?|options|kya kya|kia kia|kya available|kia available|kya kuch|what do you have|what all|whats available|everything)\b",
    r"مینو|کیٹلاگ|سب|ساری|سارا|سارے|ڈیزائنز|اقسام|قسمیں|پوری")
# Clear custom/bespoke or demonstrative markers ("this design", "a chocolate cake") keep a photo
# request on the escalation path even if a scope word is present (AC-3).
CUSTOM = _rx(r"\b(custom|customi[sz]e|customi[sz]ed|bespoke|apni design|meri design|apna design|khud ka|khud ki|special order|reference pic|reference photo|is tarah ka|aisa wala)\b",
             r"\b(is|yeh|ye|yh|this|wo|woh|us)\s+design\b",
             r"کسٹم|اپنی ڈیزائن|میری ڈیزائن|اس ڈیزائن|یہ ڈیزائن")
DISCOUNT = _rx(r"\b(discount|disc|discunt|concession|riayat|sasta|sasti|rate kam|kam kar|kam karo|kam kardo|kam kr|kuch kam|less price|cheaper|bargain|deal)\b",
               r"رعایت|ڈسکاؤنٹ|کم کر|سستا")
REFUND = _rx(r"\b(refund|paise wapas|paisay wapas|paise wapis|paisay wapis|money back|wapas karo|return karo|return)\b", r"ریفنڈ|پیسے واپس")
COMPLAINT = _rx(r"\b(complaint|complain|shikayat|kharab|bura|bekar|bakwas|worst|terrible|disappointed|ganda|thanda|cold food|galat|wrong|late tha|late aya|late hua|nahi aya|nahi aaya|missing|stale|baasi|basi|jal gaya|burnt|not happy|bad)\b",
                r"شکایت|خراب|غلط|بیکار|ٹھنڈا|باسی")
CANCEL = _rx(r"\b(cancel|cancle|cancell|kansal|mansookh|nahi chahiye ab|ab nahi chahiye|order khatam|cancel kar)\b", r"منسوخ|کینسل")
STATUS = _rx(r"\b(order kahan|kahan hai|kahan he|kahan pohncha|kab aye ?ga|kab ayega|kab aaye ?ga|kab aayega|kab tak aye|kab milega|kab mile ?ga|status|where is my|track|kitni dair|kitna time|kitni der|order ka kya|ready hua|ready hai kya|pohanch|reached|arrive|arriving|eta)\b",
           r"کہاں ہے|کب آئے|کب ملے|اسٹیٹس")
CHANGE = _rx(r"\b(change|badal|badlo|badalna|tabdeel|instead|ki jagah|ke bajaye|replace|update order|modify|edit)\b", r"تبدیل|بدل")
ADD = _rx(r"\b(add|add karo|add kar|aur bhi|bhi add|saath mein|saath main|plus|mazeed|ek aur|aur ek|also add|one more)\b", r"اور بھی|مزید|شامل")
QUESTION = _rx(r"\b(price|prices|rate|rates|kitne ka|kitne ki|kitne ke|kitna ka|kitne mein|kitne main|how much|cost|menu|available|milega|milegi|milta|milti|hota hai|banate|bnate|kya hai|kya hain|flavou?rs?|options|kaun kaun|kon kon|timing|timings|khule|open|delivery charges|delivery fee)\b",
             r"قیمت|کتنے کا|کتنے کی|مینو|ملے گا|ملتا|ریٹ")
ORDER_WORDS = _rx(r"\b(order|chahiye|chahte|chahta|chahti|want|need|bhej do|bhejo|bhej dein|de do|dedo|dein|mangwana|mangwani|banwana|book|bana do|bana dein|i'?ll take|lena|leni|le lun|lunga|lungi)\b",
                  r"چاہیے|آرڈر|بھیج|منگوانا|بنوانا")
GREETING = _rx(r"^\s*(assalam o alaikum|assalam|asalam|salam|salaam|aoa|hi|hello|hey|السلام علیکم|سلام)[\s,!.]*(bhai|ji|sir|jee)?[\s,!.]*$")
THANKS = _rx(r"\b(shukriya|thanks|thank you|thank u|jazakallah|jazak allah|meherbani)\b", r"شکریہ|جزاک")
_YES_CORE = (r"haan|ji|g|yes|yeah|yep|yup|ok|okay|okk|theek|confirm|confirmed|done|sure|bilkul|zaroor|kar do|kardo|"
             r"kar dein|ho jaye|chalega|perfect|correct|sahi|ha|👍")
_YES_FILL = r"hai|he|please|bhai|sir"
YES = _rx(rf"^(?=.*(?:^|\s)(?:{_YES_CORE})(?:$|[\s!.,]))\s*(?:(?:{_YES_CORE}|{_YES_FILL})[\s!.,]*){{1,4}}$",
          r"^(?=.*(?:جی|ہاں|ٹھیک|اوکے|کنفرم))\s*(?:(?:جی|ہاں|ٹھیک|ہے|اوکے|کنفرم)[\s!.،]*){1,3}$")
NO = _rx(r"^\s*(nahi|no|nope|na|mat|ruko|wait|ghalat|galat|not correct|change)[\s!.,]*(ji|bhai|please|hai)?[\s!.,]*$", r"^\s*(نہیں|نہ|غلط)[\s!.،]*$")

# The customer is done: the whole message is a closing phrase (optionally with "thanks"/"ji"/"bhai").
_END_CORE = (r"nothing|nothing else|nothing more|nah|no thanks|no thank you|no need|not now|never ?mind|that ?'? ?s all|"
             r"that is all|bye|bye bye|goodbye|good bye|khuda hafiz|allah hafiz|kuch nahi|kuch bhi nahi|kuch nai|"
             r"kuch nahi chahiye|nahi chahiye|abhi nahi|bas|bas itna|bas yahi|rehne do|rehne dein|chhoro|chodo|"
             r"stop|end|exit|quit|baad mein|later")
_END_FILL = r"ji|jee|bhai|sir|thanks|thank you|shukriya|please|abhi|for now|hai|that ?'? ?s it"
END_CHAT = _rx(rf"^\s*(?:(?:{_END_FILL})[\s!.,]*)*(?:{_END_CORE})[\s!.,]*(?:(?:{_END_FILL})[\s!.,]*)*$",
               r"^\s*(?:کچھ نہیں|کچھ بھی نہیں|بس|خدا حافظ|اللہ حافظ|رہنے دیں|نہیں چاہیے|ابھی نہیں)[\s!.،]*(?:شکریہ|جی)?[\s!.،]*$")


def detect_intent(text: str, has_items: bool = False, has_open_order: bool = False) -> str:
    t = normalize(text)
    if detect_switch(text):
        return "language_switch"
    if YES.search(t):
        return "confirm_yes"
    if NO.search(t):
        return "confirm_no"
    if END_CHAT.search(t):
        return "end_chat"
    if PHOTO.search(t):
        if CATALOG_SCOPE.search(t) and not CUSTOM.search(t):
            return "show_catalog"
        return "request_photo_or_media"
    if REFUND.search(t):
        return "refund_request"
    if DISCOUNT.search(t):
        return "discount_request"
    if CANCEL.search(t):
        return "cancel_order"
    if COMPLAINT.search(t) and not has_items:
        return "complaint"
    if STATUS.search(t) and not has_items:
        return "order_status"
    if has_items and has_open_order and CHANGE.search(t):
        return "change_order"
    if has_items and has_open_order and ADD.search(t):
        return "add_to_order"
    if re.search(r"\bmenu\b|\b(price|rate) ?list\b|مینو", t) and not has_items:
        return "product_question"
    if QUESTION.search(t) and (not has_items or "?" in t) and not ORDER_WORDS.search(t):
        return "product_question"
    if has_items or ORDER_WORDS.search(t):
        return "new_order"
    if GREETING.search(t):
        return "greeting"
    if THANKS.search(t):
        return "thanks"
    if t.strip() in ("?", "menu"):
        return "product_question"
    return "other"


def is_yes(text: str) -> bool:
    return bool(YES.search(normalize(text)))


def is_no(text: str) -> bool:
    return bool(NO.search(normalize(text)))
