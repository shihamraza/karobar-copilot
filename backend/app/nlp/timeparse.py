"""Relative time phrases -> aware datetime in the business timezone (FR-BOT-6).

Handles: aaj / kal / parson / today / tomorrow / day after tomorrow / weekday names,
subah / dopahar / shaam / raat / morning / afternoon / evening / night, "5 baje", "5pm",
"5:30", "saadhe 5", "sawa 5", "8 tak", "by 8", "2 ghante mein", "in 2 hours", "abhi", "jaldi".
Returns the datetime plus the token span it used (so the order parser can ignore those numbers).
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from app.nlp.normalize import tokens as tokenize
from app.nlp.numbers import NUMBER_WORDS

DAY_WORDS = {
    "aaj": 0, "today": 0, "tonight": 0, "آج": 0, "abhi": 0,
    "kal": 1, "tomorrow": 1, "tmrw": 1, "tmr": 1, "کل": 1,
    "parson": 2, "پرسوں": 2,
}
WEEKDAYS = {
    "monday": 0, "mon": 0, "peer": 0, "pir": 0, "somwar": 0, "پیر": 0,
    "tuesday": 1, "tue": 1, "mangal": 1, "منگل": 1,
    "wednesday": 2, "wed": 2, "budh": 2, "بدھ": 2,
    "thursday": 3, "thu": 3, "jumerat": 3, "jumeraat": 3, "جمعرات": 3,
    "friday": 4, "fri": 4, "juma": 4, "jumma": 4, "jummah": 4, "جمعہ": 4,
    "saturday": 5, "sat": 5, "hafta": 5, "hafte": 5, "sanichar": 5, "ہفتہ": 5, "ہفتے": 5,
    "sunday": 6, "sun": 6, "itwar": 6, "itwaar": 6, "اتوار": 6,
}
# daypart -> (default hour, pm_shift applies to hours below this)
DAYPARTS = {
    "subah": ("morning", 10), "morning": ("morning", 10), "صبح": ("morning", 10), "savere": ("morning", 9),
    "dopahar": ("afternoon", 14), "afternoon": ("afternoon", 14), "noon": ("afternoon", 12), "دوپہر": ("afternoon", 14),
    "shaam": ("evening", 18), "evening": ("evening", 18), "شام": ("evening", 18),
    "raat": ("night", 21), "night": ("night", 21), "tonight": ("night", 21), "رات": ("night", 21),
}
HOUR_MARKERS = {"baje", "bje", "بجے", "oclock", "o'clock", "bajkar"}
BY_MARKERS = {"tak", "by", "till", "until", "before", "se", "pehle", "تک", "at", "@", "pe", "par", "ko"}
ASAP = {"abhi", "jaldi", "asap", "foran", "fauran", "now", "immediately", "فوراً", "ابھی", "جلدی"}
HALF_PAST = {"saadhe": 30, "sadhe": 30, "saade": 30, "sade": 30, "ساڑھے": 30, "sawa": 15, "sava": 15, "سوا": 15,
             "paune": -15, "pone": -15, "پونے": -15}
TIME_RE = re.compile(r"^(\d{1,2})(?::(\d{2}))?(am|pm)?$")
REL_UNITS = {"ghante": 60, "ghanta": 60, "ghanty": 60, "hour": 60, "hours": 60, "hr": 60, "hrs": 60, "گھنٹے": 60,
             "گھنٹہ": 60, "minute": 1, "minutes": 1, "min": 1, "mins": 1, "منٹ": 1}
REL_TRIGGERS = {"mein", "main", "me", "میں", "in", "baad", "بعد"}


@dataclass
class TimeResult:
    when: datetime | None
    used: set[int] = field(default_factory=set)  # token indices consumed
    has_date: bool = False
    has_time: bool = False
    asap: bool = False


def _num(tok: str) -> int | None:
    if tok.isdigit():
        return int(tok)
    v = NUMBER_WORDS.get(tok)
    return int(v) if v is not None and float(v).is_integer() and v >= 1 else None


def parse_time(text_or_tokens: str | list[str], now: datetime, open_hour: int = 9, close_hour: int = 23) -> TimeResult:
    toks = text_or_tokens if isinstance(text_or_tokens, list) else tokenize(text_or_tokens)
    res = TimeResult(None)
    day_offset: int | None = None
    weekday: int | None = None
    daypart: tuple[str, int] | None = None
    hour: int | None = None
    minute = 0
    ampm: str | None = None

    for i, t in enumerate(toks):
        if t in DAY_WORDS and t != "abhi":
            day_offset = DAY_WORDS[t]
            res.used.add(i)
            if t == "tonight":
                daypart = DAYPARTS["raat"]
        elif t in WEEKDAYS and not (t == "sat" and i + 1 < len(toks) and toks[i + 1] in ("piece", "pieces")):
            # "sat" is also Roman Urdu 7; treat as weekday only near day context
            if t == "sat" and not any(x in toks for x in ("ko", "on", "this", "next")):
                continue
            weekday = WEEKDAYS[t]
            res.used.add(i)
        elif t == "day" and i + 2 < len(toks) and toks[i + 1] == "after" and toks[i + 2] in ("tomorrow", "tmrw"):
            day_offset = 2
            res.used.update({i, i + 1, i + 2})
        elif t in DAYPARTS:
            daypart = DAYPARTS[t]
            res.used.add(i)
        elif t in ASAP:
            res.asap = True
            res.used.add(i)

    # relative: "2 ghante mein", "in 30 minutes", "aadhe ghante mein"
    for i, t in enumerate(toks):
        if t in REL_UNITS and i > 0:
            n = _num(toks[i - 1]) if toks[i - 1] not in ("aadhe", "adhe") else None
            if toks[i - 1] in ("aadhe", "adhe", "half"):
                n_min = 30
            elif n is not None:
                n_min = n * REL_UNITS[t]
            else:
                continue
            nxt = toks[i + 1] if i + 1 < len(toks) else ""
            prv2 = toks[i - 2] if i >= 2 else ""
            if nxt in REL_TRIGGERS or prv2 in ("in", "within"):
                res.when = now + timedelta(minutes=n_min)
                res.used.update({i - 1, i, i + 1})
                res.has_time = res.has_date = True
                return res

    # explicit clock time
    for i, t in enumerate(toks):
        m = TIME_RE.match(t)
        prev = toks[i - 1] if i > 0 else ""
        nxt = toks[i + 1] if i + 1 < len(toks) else ""
        cand: int | None = None
        cand_min = 0
        if m and (m.group(2) or m.group(3)):
            cand, cand_min, ampm = int(m.group(1)), int(m.group(2) or 0), m.group(3)
        elif m or _num(t) is not None:
            n = int(m.group(1)) if m else _num(t)
            # a bare number is a time only next to a time marker
            is_time = (nxt in HOUR_MARKERS or (nxt in BY_MARKERS and (daypart or day_offset is not None or weekday is not None))
                       or prev in ("at", "by", "@") or prev in HALF_PAST
                       or (prev in DAYPARTS and nxt in ("", ",", ".", "?", "!", "aur", "and"))
                       or (nxt in ("am", "pm")))
            if n is not None and 1 <= n <= 12 and is_time:
                cand = n
                if nxt in ("am", "pm"):
                    ampm = nxt
        if cand is not None and 0 <= cand <= 23:
            hour, minute = cand, cand_min
            res.used.add(i)
            if prev in HALF_PAST:
                adj = HALF_PAST[prev]
                res.used.add(i - 1)
                if adj < 0:
                    hour, minute = hour - 1, 60 + adj
                else:
                    minute = adj
            if nxt in HOUR_MARKERS or nxt in ("am", "pm"):
                res.used.add(i + 1)
                if i + 2 < len(toks) and toks[i + 2] in BY_MARKERS:
                    res.used.add(i + 2)
            elif nxt in BY_MARKERS:
                res.used.add(i + 1)
            break

    if day_offset is None and weekday is None and hour is None and daypart is None:
        if res.asap:
            res.when = now + timedelta(minutes=45)
            res.has_time = res.has_date = True
        return res

    base = now
    if weekday is not None:
        delta = (weekday - now.weekday()) % 7
        base = now + timedelta(days=delta)
        res.has_date = True
    elif day_offset is not None:
        base = now + timedelta(days=day_offset)
        res.has_date = True

    if hour is not None:
        h = hour
        if ampm == "pm" and h < 12:
            h += 12
        elif ampm == "am" and h == 12:
            h = 0
        elif ampm is None and h <= 12:
            if daypart:
                name = daypart[0]
                if name in ("afternoon", "evening") and h < 12:
                    h += 12
                elif name == "night":
                    h = h + 12 if 5 <= h < 12 else (0 if h == 12 else h)
                elif name == "morning" and h == 12:
                    h = 0
            else:
                # choose am/pm inside opening hours, preferring the nearest future time
                options = [h, h + 12] if h < 12 else [12]
                inside = [x for x in options if open_hour <= x < max(close_hour, open_hour + 1)] or options
                fut = [x for x in inside if res.has_date or base.replace(hour=x % 24, minute=minute) > now]
                h = fut[0] if fut else inside[0]
        res.has_time = True
        when = base.replace(hour=h % 24, minute=minute, second=0, microsecond=0)
        if daypart and daypart[0] == "night" and h == 0:
            when += timedelta(days=1)
    elif daypart:
        when = base.replace(hour=daypart[1], minute=0, second=0, microsecond=0)
        res.has_time = True
    else:
        # date only: default to 6 PM (read back to the customer, who can correct it)
        when = base.replace(hour=18, minute=0, second=0, microsecond=0)

    if not res.has_date and when <= now:
        when += timedelta(days=1)
    res.has_date = True
    res.when = when
    return res
