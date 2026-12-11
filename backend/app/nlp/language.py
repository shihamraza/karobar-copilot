"""Language + script detection (FR-BOT-1) and the customer language choice (FR-BOT-19).

Detected language codes: en | ur_roman | ur_script | mixed | unknown.
Reply language codes (templates): en | ur_roman | ur_script.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from app.nlp.normalize import normalize, script_counts

ROMAN_MARKERS = {
    "hai", "hain", "ka", "ki", "ke", "ko", "mein", "main", "mujhe", "muje", "chahiye", "bhai", "kal", "aaj",
    "aur", "kya", "kitne", "kitna", "kitni", "bhej", "bhejo", "bhejna", "dein", "dena", "do", "karo", "kar",
    "nahi", "haan", "ji", "theek", "wala", "wali", "wale", "mera", "meri", "mere", "apna", "aap", "ap", "se",
    "tak", "baje", "shaam", "subah", "raat", "dopahar", "parson", "upar", "likhna", "hoga", "hogi", "kab",
    "kahan", "yeh", "ye", "woh", "wo", "abhi", "jaldi", "bohat", "bahut", "zara", "thora", "thoda", "sakta",
    "sakti", "sakte", "milega", "milegi", "chahte", "chahti", "chahta", "karna", "karni", "baat", "please",
    "assalam", "alaikum", "salam", "walaikum", "shukriya", "pic", "bhi", "sirf", "lekin", "magar", "gaya",
    "gayi", "raha", "rahi", "hun", "hoon", "tha", "thi", "hy", "h", "krdo", "kardo", "kr", "krna", "pe", "par",
    "liye", "lye", "ghar", "pata", "acha", "achha", "jee", "inshallah", "mashallah", "khana", "mangwana",
    "ek", "aik", "teen", "char", "paanch", "aadha", "aadhi", "derh", "dhai", "darjan", "chai", "chaye",
}
EN_MARKERS = {
    "i", "want", "the", "need", "would", "like", "to", "for", "and", "my", "is", "where", "send", "can", "you",
    "get", "of", "with", "by", "tomorrow", "today", "at", "please", "order", "an", "a", "it", "be", "have",
    "please", "deliver", "delivery", "pickup", "price", "how", "much", "what", "when", "will", "your", "me",
    "thanks", "thank", "hello", "hi", "hey", "yes", "no", "okay", "ok", "this", "that", "on", "evening",
    "morning", "night", "tonight", "could", "should", "need", "some", "pls", "please", "do", "are", "there",
    "any", "menu", "much", "cost", "address", "photo", "picture", "discount", "cancel", "status",
}
NEUTRAL = {"order", "please", "ok", "okay", "address", "delivery", "pickup", "menu", "photo", "pic", "cake", "do"}
GREETINGS = {"assalam", "o", "alaikum", "salam", "walaikum", "hi", "hello", "hey", "aoa", "asalam", "assalamualaikum",
             "salaam", "السلام", "علیکم", "سلام", "hy", "helo", "aslam", "u", "alaykum", "alikum", "wa", "w"}

# Language choice answers / switch requests
CHOICE_UR = {"urdu", "اردو", "urdoo", "roman", "roman urdu"}
CHOICE_EN = {"english", "eng", "انگریزی", "انگلش", "angrezi", "inglish", "englsh", "engish"}
SWITCH_EN = re.compile(r"\b(english|eng|angrezi)\b.*\b(please|plz|mein|me|main|baat|chat|talk|speak|reply|karein|karo|in)\b|"
                       r"\b(speak|talk|reply|chat|write)\b.*\b(english)\b|^\s*(english|eng)\s*(please|plz)?\s*$|انگریزی|انگلش")
SWITCH_UR = re.compile(r"\burdu\b.*\b(please|plz|mein|me|main|baat|chat|talk|speak|reply|karein|karo|in)\b|"
                       r"\b(speak|talk|reply|chat|write)\b.*\burdu\b|^\s*(roman )?urdu\s*(please|plz)?\s*$|اردو")


@dataclass
class LangResult:
    code: str  # en | ur_roman | ur_script | mixed | unknown
    clear: bool  # strong enough to adopt as the customer's preference without asking
    en_score: int = 0
    roman_score: int = 0
    urdu_chars: int = 0


def detect(text: str) -> LangResult:
    ur_chars, lat_chars = script_counts(text)
    toks = normalize(text).split()
    words = [t for t in toks if re.match(r"^[a-z']+$", t)]
    meaningful = [w for w in words if w not in GREETINGS]
    if ur_chars and ur_chars >= lat_chars:
        clear = ur_chars >= 6 and not _greeting_only(toks)
        return LangResult("ur_script" if lat_chars < ur_chars * 0.3 else "mixed", clear, urdu_chars=ur_chars)
    en = sum(1 for w in meaningful if w in EN_MARKERS and w not in NEUTRAL)
    ro = sum(1 for w in meaningful if w in ROMAN_MARKERS and w not in NEUTRAL)
    if ur_chars and lat_chars:
        return LangResult("mixed", False, en, ro, ur_chars)
    if en == 0 and ro == 0:
        return LangResult("unknown", False, en, ro)
    if ro > en:
        code = "ur_roman" if en == 0 or ro >= 2 * en else "mixed"
    elif en > ro:
        code = "en" if ro == 0 or en >= 2 * ro else "mixed"
    else:
        code = "mixed"
    clear = code in ("en", "ur_roman") and max(en, ro) >= 2
    if code == "mixed" and abs(ro - en) >= 2:
        code, clear = ("ur_roman" if ro > en else "en"), True
    return LangResult(code, clear, en, ro)


def _greeting_only(toks: list[str]) -> bool:
    content = [t for t in toks if t not in GREETINGS and t not in {",", ".", "!", "?", "bhai", "ji", "jee", "sir"}]
    return len(content) == 0


def is_greeting_only(text: str) -> bool:
    return _greeting_only(normalize(text).split())


def parse_choice(text: str) -> str | None:
    """Answer to 'Urdu or English?' -> 'ur' | 'en' | None."""
    t = normalize(text)
    words = set(t.split())
    if words & CHOICE_EN or "انگریزی" in t:
        return "en"
    if words & CHOICE_UR or "اردو" in t:
        return "ur"
    if t.strip() in ("1",):
        return "ur"
    if t.strip() in ("2",):
        return "en"
    return None


def detect_switch(text: str) -> str | None:
    """'English please' / 'Urdu mein baat karein' / 'اردو میں' -> 'en' | 'ur' | None."""
    t = normalize(text)
    if SWITCH_EN.search(t):
        return "en"
    if SWITCH_UR.search(t):
        return "ur"
    return None


def reply_lang(language_preference: str, preferred_script: str, fallback: str = "en") -> str:
    if language_preference == "ur":
        return "ur_script" if preferred_script == "urdu" else "ur_roman"
    if language_preference == "en":
        return "en"
    return fallback
