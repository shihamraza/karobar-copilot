"""Text normalisation for English, Urdu script and Roman Urdu.

Spelling-variant idea inspired by Zaid-maker/urdu-text-utils (Roman Urdu variants) and
GurusGeek/urduflow (script routing); the lists below were written for this project (see CREDITS.md).
"""
from __future__ import annotations

import re
import unicodedata

URDU_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
ARABIC_RANGE = re.compile(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]")
LATIN_LETTER = re.compile(r"[A-Za-z]")

# Arabic-script letter variants -> canonical Urdu letters
URDU_CHAR_MAP = str.maketrans({
    "ي": "ی", "ى": "ی", "ك": "ک", "ه": "ہ", "ة": "ہ", "ۀ": "ہ", "ؤ": "و", "أ": "ا", "إ": "ا",
    "،": ",", "؟": "?", "۔": ".", "٫": ".",
})
DIACRITICS = re.compile(r"[ً-ٰٟۖ-ۭ]")

# Common Roman Urdu spelling variants -> one canonical form (only words the parser keys on)
ROMAN_VARIANTS: dict[str, str] = {
    "chahye": "chahiye", "chaiye": "chahiye", "chahie": "chahiye", "chahiay": "chahiye", "chaheye": "chahiye",
    "chahiyay": "chahiye", "chiye": "chahiye", "chahiyea": "chahiye", "chahyee": "chahiye", "chayie": "chahiye",
    "chahte": "chahte", "chahtay": "chahte",
    "thek": "theek", "thik": "theek", "theak": "theek", "tik": "theek", "thk": "theek",
    "haan": "haan", "han": "haan", "hn": "haan", "haa": "haan", "ha": "haan", "hanji": "haan ji", "jee": "ji",
    "nai": "nahi", "nahin": "nahi", "nhi": "nahi", "nae": "nahi", "nahee": "nahi", "na": "nahi",
    "kahan": "kahan", "kahaan": "kahan", "kidhar": "kahan", "kidhr": "kahan", "kahn": "kahan",
    "shaam": "shaam", "sham": "shaam", "shām": "shaam",
    "subha": "subah", "subhe": "subah", "subh": "subah", "sobah": "subah",
    "rat": "raat", "raath": "raat",
    "dopehar": "dopahar", "dopher": "dopahar", "dupehar": "dopahar", "dopahr": "dopahar",
    "bje": "baje", "bajay": "baje", "bjay": "baje", "bajey": "baje", "bajy": "baje",
    "kl": "kal", "aj": "aaj", "aja": "aaj", "parso": "parson", "parsoon": "parson", "parsun": "parson",
    "aur": "aur", "or": "aur", "ar": "aur",
    "plz": "please", "pls": "please", "plzz": "please",
    "bhae": "bhai", "bhaijan": "bhai",
    "addres": "address", "adress": "address", "adres": "address", "addrss": "address",
    "delivry": "delivery", "dilivery": "delivery", "delevery": "delivery", "dlvry": "delivery",
    "piza": "pizza",
    "salam": "salam", "slm": "salam", "aoa": "assalam o alaikum",
    "shukria": "shukriya", "shukriyah": "shukriya", "thx": "thanks", "thanku": "thanks",
}

EMOJI = re.compile(
    "[\U0001F000-\U0001FAFF\U00002600-\U000027BF\U0001F900-\U0001F9FF‍️←-⇿⬀-⯿]"
)


def normalize(text: str) -> str:
    """Lowercase, unify digits/letters, strip emoji, canonicalise spelling variants.
    Keeps punctuation that matters for segmenting (, . ? : / #)."""
    t = unicodedata.normalize("NFKC", text or "")
    t = t.translate(URDU_DIGITS).translate(URDU_CHAR_MAP)
    t = DIACRITICS.sub("", t)
    t = EMOJI.sub(" ", t)
    t = t.lower()
    t = re.sub(r"(\d)\s*([.,])\s*(\d)", lambda m: m.group(1) + ("." if m.group(2) == "." else ",") + m.group(3), t)
    t = re.sub(r"([!?،,;()\[\]\"“”'’])", r" \1 ", t)
    t = re.sub(r"(?<!\d)\.(?!\d)", " . ", t)
    # "12samosay" -> "12 samosay", "5baje" -> "5 baje" (but keep "5:30", "1.5", "5pm" handled below)
    t = re.sub(r"(\d)([a-z؀-ۿ]{2,})", r"\1 \2", t)
    t = re.sub(r"\b(\d{1,2}) (am|pm)\b", r"\1\2", t)
    t = re.sub(r"(?:(?<=\s)|^)[x×*](\d+)\b", r"x \1", t)  # "biryani x2" -> "biryani x 2"
    words = []
    for w in t.split():
        # collapse elongations: "chahiyeeee" -> "chahiyee", "pleaseee" -> "pleasee"
        w = re.sub(r"([a-z])\1{2,}", r"\1\1", w)
        words.append(ROMAN_VARIANTS.get(w, w))
    return " ".join(words)


def tokens(text: str) -> list[str]:
    return normalize(text).split()


def script_counts(text: str) -> tuple[int, int]:
    """(urdu_script_letters, latin_letters)"""
    return len(ARABIC_RANGE.findall(text or "")), len(LATIN_LETTER.findall(text or ""))
