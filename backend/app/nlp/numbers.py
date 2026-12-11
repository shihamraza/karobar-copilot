"""Number words in English, Roman Urdu and Urdu script, fractions and units (FR-BOT-5).

Our own lexicon (urdu-text-utils / urduflow were used as references for spellings).
"""
from __future__ import annotations

import re
from dataclasses import dataclass

NUMBER_WORDS: dict[str, float] = {
    # English
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
    "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
    "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40,
    "fifty": 50, "hundred": 100, "half": 0.5, "quarter": 0.25, "a": 1, "an": 1, "single": 1, "couple": 2,
    # Roman Urdu
    "ek": 1, "aik": 1, "ik": 1, "aek": 1, "do": 2, "dou": 2, "teen": 3, "tin": 3, "char": 4, "chaar": 4,
    "paanch": 5, "panch": 5, "panj": 5, "chay": 6, "chhe": 6, "chhay": 6, "chhey": 6, "che": 6, "saat": 7,
    "sat": 7, "aath": 8, "ath": 8, "nau": 9, "nao": 9, "das": 10, "dus": 10, "gyarah": 11, "gyara": 11,
    "giyara": 11, "barah": 12, "bara": 12, "baara": 12, "baarah": 12, "terah": 13, "tera": 13, "chodah": 14,
    "chouda": 14, "pandrah": 15, "pandra": 15, "solah": 16, "sola": 16, "satrah": 17, "atharah": 18,
    "unnees": 19, "bees": 20, "pachees": 25, "tees": 30, "chalees": 40, "pachas": 50, "pachaas": 50,
    "sau": 100, "aadha": 0.5, "adha": 0.5, "aadhi": 0.5, "adhi": 0.5, "aadhe": 0.5, "derh": 1.5, "dairh": 1.5,
    "dedh": 1.5, "deydh": 1.5, "dhai": 2.5, "dhaai": 2.5, "adhai": 2.5, "aRhai": 2.5, "paao": 0.25, "pao": 0.25,
    # Urdu script
    "ایک": 1, "اک": 1, "دو": 2, "تین": 3, "چار": 4, "پانچ": 5, "چھ": 6, "چھے": 6, "سات": 7, "آٹھ": 8, "نو": 9,
    "دس": 10, "گیارہ": 11, "بارہ": 12, "تیرہ": 13, "چودہ": 14, "پندرہ": 15, "سولہ": 16, "بیس": 20, "پچیس": 25,
    "تیس": 30, "چالیس": 40, "پچاس": 50, "سو": 100, "آدھا": 0.5, "آدھی": 0.5, "آدھے": 0.5, "ڈیڑھ": 1.5,
    "ڈھائی": 2.5, "پاؤ": 0.25,
}
# Words that are numbers only when directly before a quantity-taking word (too ambiguous otherwise)
WEAK_NUMBER_WORDS = {"a", "an", "do", "sat", "tin", "che", "ath", "ik", "half", "nau", "nao", "tera", "bara", "sau", "سو", "نو", "دو"}

# Prefix modifiers: "sawa do" = 2.25, "saadhe teen" = 3.5, "paune paanch" = 4.75
MODIFIERS = {"sawa": 0.25, "sava": 0.25, "سوا": 0.25, "saadhe": 0.5, "sadhe": 0.5, "saade": 0.5, "sade": 0.5,
             "ساڑھے": 0.5, "paune": -0.25, "pone": -0.25, "پونے": -0.25}

# unit token -> (unit family, multiplier into the family's base unit)
UNITS: dict[str, tuple[str, float]] = {
    "kg": ("kg", 1), "kgs": ("kg", 1), "kilo": ("kg", 1), "kilos": ("kg", 1), "kilogram": ("kg", 1),
    "kilograms": ("kg", 1), "کلو": ("kg", 1), "کلوگرام": ("kg", 1),
    "g": ("kg", 0.001), "gm": ("kg", 0.001), "gms": ("kg", 0.001), "gram": ("kg", 0.001), "grams": ("kg", 0.001),
    "گرام": ("kg", 0.001),
    "pound": ("kg", 0.4536), "pounds": ("kg", 0.4536), "lb": ("kg", 0.4536), "lbs": ("kg", 0.4536), "پاؤنڈ": ("kg", 0.4536),
    "litre": ("litre", 1), "liter": ("litre", 1), "litres": ("litre", 1), "liters": ("litre", 1), "ltr": ("litre", 1),
    "l": ("litre", 1), "لیٹر": ("litre", 1), "ml": ("litre", 0.001),
    "dozen": ("piece", 12), "darjan": ("piece", 12), "darjun": ("piece", 12), "درجن": ("piece", 12),
    "piece": ("piece", 1), "pieces": ("piece", 1), "pcs": ("piece", 1), "pc": ("piece", 1), "adad": ("piece", 1),
    "عدد": ("piece", 1), "nos": ("piece", 1),
    "plate": ("plate", 1), "plates": ("plate", 1), "plait": ("plate", 1), "پلیٹ": ("plate", 1),
    "cup": ("piece", 1), "cups": ("piece", 1), "cap": ("piece", 1), "کپ": ("piece", 1),
    "glass": ("piece", 1), "glasses": ("piece", 1), "bottle": ("piece", 1), "bottles": ("piece", 1),
    "botal": ("piece", 1), "بوتل": ("piece", 1), "box": ("piece", 1), "dabba": ("piece", 1),
}
PRODUCT_UNIT_FAMILY = {"kg": "kg", "litre": "litre", "piece": "piece", "plate": "plate", "dozen": "piece",
                       "bottle": "piece", "cup": "piece"}

NUM_RE = re.compile(r"^\d+(?:\.\d+)?$")
FRACTION_RE = re.compile(r"^(\d+)/(\d+)$")


@dataclass
class Quantity:
    value: float
    unit_family: str | None = None
    span: tuple[int, int] = (0, 0)  # token indices [start, end)


def word_value(tok: str) -> float | None:
    if NUM_RE.match(tok):
        return float(tok)
    m = FRACTION_RE.match(tok)
    if m and int(m.group(2)):
        return int(m.group(1)) / int(m.group(2))
    return NUMBER_WORDS.get(tok)


def read_quantity(toks: list[str], i: int, strong_only: bool = False) -> Quantity | None:
    """Read a quantity starting at token i: [modifier] number [unit]. Returns None if no number."""
    start = i
    mod = 0.0
    if i < len(toks) and toks[i] in MODIFIERS:
        mod = MODIFIERS[toks[i]]
        i += 1
    if i >= len(toks):
        return None
    v = word_value(toks[i])
    if v is None:
        # bare unit with implied one: "dozen samosay", "kilo cake"
        if toks[i] in UNITS and toks[i] not in ("l", "g", "cap"):
            fam, mult = UNITS[toks[i]]
            return Quantity(mult, fam, (start, i + 1))
        return None
    if strong_only and toks[i] in WEAK_NUMBER_WORDS:
        return None
    if mod:
        v = v + mod if v >= 1 else v
    i += 1
    # "1 and a half", "ek aur aadha"? keep simple: "1.5" / "derh" are covered
    fam = None
    if i < len(toks) and toks[i] in UNITS:
        fam, mult = UNITS[toks[i]]
        v = v * mult
        i += 1
    return Quantity(round(v, 4), fam, (start, i))


def parse_number(text: str) -> float | None:
    """Convenience: first number in a short phrase (digits, words, fractions)."""
    from app.nlp.normalize import tokens

    toks = tokens(text)
    for j in range(len(toks)):
        q = read_quantity(toks, j)
        if q is not None:
            return q.value
    return None
