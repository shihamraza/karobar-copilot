"""Rule-based order extraction (FR-BOT-3..6, NFR-AI-1). Works offline; also the Bedrock fallback.

Pipeline on normalised tokens:
  1. pull out address ("address ...", "pata ...", "پتہ ...")       -> removed from the token stream
  2. pull out cake message ("upar X likhna", "write X on it")      -> pack_fields.message_on_cake
  3. parse the deadline (timeparse)                                 -> its tokens are ignored below
  4. fulfilment words (delivery / pickup / dine-in, table N)
  5. product alias matching (exact n-gram, then fuzzy), variant matching, quantity + unit
  6. "number + unknown noun" -> unknown_items (uncatalogued, escalated)
"""
from __future__ import annotations

import difflib
import re
from dataclasses import asdict, dataclass, field
from datetime import datetime
from typing import Any

from app.nlp.normalize import normalize
from app.nlp.numbers import NUMBER_WORDS, PRODUCT_UNIT_FAMILY, UNITS, WEAK_NUMBER_WORDS, read_quantity, word_value
from app.nlp.timeparse import parse_time


@dataclass
class CatalogProduct:
    id: int
    name: str
    unit: str
    aliases: list[str]  # all scripts
    variants: list[dict] = field(default_factory=list)  # {"name", "aliases": [...]}


@dataclass
class ParsedItem:
    product_id: int
    product_name: str
    qty: float | None  # None = quantity not stated
    variant: str | None = None
    notes: str = ""
    matched: str = ""
    fuzzy: bool = False


@dataclass
class ParseResult:
    items: list[ParsedItem] = field(default_factory=list)
    unknown_items: list[str] = field(default_factory=list)
    fulfilment: str | None = None
    address: str | None = None
    table_number: str | None = None
    deadline: datetime | None = None
    deadline_has_time: bool = False
    message_on_cake: str | None = None
    notes: list[str] = field(default_factory=list)
    confidence: float = 0.0

    def to_json(self) -> dict[str, Any]:
        d = asdict(self)
        d["deadline"] = self.deadline.isoformat() if self.deadline else None
        return d


ADDRESS_KEYS = ["ghar ka address", "ghar ka pata", "delivery address", "address", "pata", "location", "deliver to",
                "deliver at", "send to", "پتہ", "ایڈریس", "ایڈرس", "پتا"]
ADDRESS_HINTS = re.compile(r"\b(house|h#|h\s?no|ghar|street|st|gali|block|phase|sector|road|rd|flat|apartment|apt|"
                           r"floor|mohalla|colony|town|society|dha|bahria|gulberg|gulshan|clifton|johar|model town|"
                           r"near|nazd|plot)\b|مکان|گلی|بلاک|فیز|سیکٹر|روڈ")
# a strong address start: "delivery, House 12 Street 4 ..." has no "address" keyword but is clearly one
ADDRESS_START = re.compile(r"\b(house|h ?#|h ?no|flat|plot|apartment|apt|street|gali|block|sector|phase)\s*[#.:]?\s*[\w-]*\d"
                           r"|مکان|گلی|بلاک|سیکٹر|فیز")
PHOTO_ASK = re.compile(r"\b(pic|pics|picture|pictures|photo|photos|tasveer|tasveeren|image|images)\b|تصویر|تصاویر")  # "pic bhej dein" = send a photo, not delivery
DELIVERY_WORDS = re.compile(r"\b(delivery|deliver|home delivery|ghar pe bhej|ghar par bhej|ghar bhej|bhijwa|bhijwana|bhej dena|bhej dein|send it)\b|ڈیلیوری|گھر بھیج")
PICKUP_WORDS = re.compile(r"\b(pickup|pick up|pick-up|collect|khud le|le jaun|le jaunga|le jaungi|le jayenge|le jaenge|lene aa|lene aaun|lene aunga|aa ke le|aakar le|take ?away|self)\b|پک اپ|خود لے|لینے آ")
DINE_WORDS = re.compile(r"\b(dine in|dine-in|dinein|yahan khana|yahin|table)\b")
TABLE_NO = re.compile(r"\btable\s*(?:no\.?|number|#)?\s*(\d{1,3})\b|ٹیبل\s*(\d{1,3})")
CAKE_MSG = [
    re.compile(r"\b(?:upar|uper|oopar|on top|cake (?:par|pe))\s+(.+?)\s+(?:likhna|likh dena|likh dein|likhwana|likhwa dena|likh do|likhen|likhein|likhiye|likha ho|likhna hai)"),
    re.compile(r"(?:likhna|likh dena|likh dein|likh do|likhwana)\s*(?:hai|he)?\s*[:\-]?\s*['\"“]?(.+?)['\"”]?\s*$"),
    re.compile(r"\bwrite\s+['\"“]?(.+?)['\"”]?\s+on\s+(?:it|top|the cake|cake)"),
    re.compile(r"\b(?:please\s+)?write\s*[:\-]?\s*['\"“]?(.+?)['\"”]?\s*$"),  # "..., write Happy Birthday Ali"
    re.compile(r"\b(?:message|msg|text|naam)\s*(?:on (?:it|the cake|cake)|:|-)\s*['\"“]?(.+?)['\"”]?\s*$"),
    re.compile(r"اوپر\s+(.+?)\s+لکھ"),
]
NOTE_PATTERNS = re.compile(
    r"\b(kam mirch|kam mirchi|less spicy|extra spicy|spicy|teekha|teekhi|mild|no onion|without onion|bina pyaz|"
    r"no ice|less sugar|kam cheeni|kam meetha|sugar free|eggless|egg less|bina anday|extra cheese|well done)\b|کم مرچ|تیکھا")
STOP = set(
    "aur and ek extra bhi please bhai ji sir kal aaj parson chahiye want need i we me mujhe hume humein hamein ko ka "
    "ki ke se tak baje order to for the a an of with my mera meri mere apna aap ap is hai hain do de dein dena "
    "bhej bhejo bhejna karo kar kardo dedo plus , . ? ! : - wala wali wale o assalam alaikum salam total sab "
    "shaam subah raat dopahar am pm at by or yeh ye bhi mein main hi hello ok okay chahte hain chahta chahti hoon hun "
    "pls also abhi jaldi time waqt bajay bje kya kitne kitna price rate menu sath saath karachi lahore islamabad "
    "rawalpindi peshawar multan faisalabad cake cakes khana food item items cheez".split()
)


def _strip_plural(w: str) -> str:
    for suf in ("ay", "ain", "ein", "on", "es", "s", "e"):
        if len(w) > 4 and w.endswith(suf):
            return w[: -len(suf)]
    return w


class Catalog:
    def __init__(self, products: list[CatalogProduct]):
        self.products = products
        # alias (normalised, as token tuple) -> product
        self.index: dict[tuple[str, ...], CatalogProduct] = {}
        self.stem_index: dict[str, CatalogProduct] = {}
        for p in products:
            for a in {p.name, *p.aliases}:
                toks = tuple(normalize(a).split())
                if toks:
                    self.index.setdefault(toks, p)
                    if len(toks) == 1:
                        self.stem_index.setdefault(_strip_plural(toks[0]), p)
        self.max_len = max((len(k) for k in self.index), default=1)
        self.variant_words: set[str] = set()
        for p in products:
            for v in p.variants:
                for a in [v.get("name", ""), *v.get("aliases", [])]:
                    self.variant_words.update(normalize(a).split())

    def match_at(self, toks: list[str], i: int) -> tuple[CatalogProduct, int, bool] | None:
        """Longest product alias starting at token i -> (product, length, fuzzy)."""
        for n in range(min(self.max_len, len(toks) - i), 0, -1):
            key = tuple(toks[i:i + n])
            if key in self.index:
                return self.index[key], n, False
        t = toks[i]
        if len(t) >= 4 and not t.isdigit():
            st = _strip_plural(t)
            if st in self.stem_index and t not in STOP:
                return self.stem_index[st], 1, False
            # fuzzy single-token (typos: "smosay", "biryni", "choclate")
            best, score = None, 0.0
            for key, p in self.index.items():
                if len(key) == 1 and len(key[0]) >= 4:
                    r = difflib.SequenceMatcher(None, st, _strip_plural(key[0])).ratio()
                    if r > score:
                        best, score = p, r
            if best and score >= 0.82 and t not in STOP:
                # multi-token alias where this token is the head ("choclate cake")
                return best, 1, True
        # fuzzy two-token
        if i + 1 < len(toks) and len(toks[i]) >= 3:
            joined = toks[i] + " " + toks[i + 1]
            for key, p in self.index.items():
                if len(key) == 2 and difflib.SequenceMatcher(None, joined, " ".join(key)).ratio() >= 0.86:
                    return p, 2, True
        return None


def _match_variant(p: CatalogProduct, window: list[str]) -> tuple[str | None, set[int]]:
    """Find a variant alias inside the token window (longest first). Returns (variant, used idx)."""
    best: tuple[int, str, set[int]] | None = None
    for v in p.variants:
        for a in [v.get("name", ""), *v.get("aliases", [])]:
            at = normalize(a).split()
            if not at:
                continue
            for j in range(len(window) - len(at) + 1):
                if window[j:j + len(at)] == at:
                    if best is None or len(at) > best[0]:
                        best = (len(at), v["name"], set(range(j, j + len(at))))
    return (best[1], best[2]) if best else (None, set())


def _extract_address(t: str) -> tuple[str | None, str]:
    for key in ADDRESS_KEYS:
        m = re.search(r"(?:^|\s)" + re.escape(key) + r"\s*(?:is|hai|he|:|-)?\s*(.+)$", t)
        if m and len(m.group(1).strip()) >= 4:
            addr = m.group(1).strip()
            return addr, t[: m.start()].strip()
    return None, t


def _trim_address(addr: str, now: datetime, open_h: int, close_h: int) -> tuple[str, str]:
    """Cut a trailing time phrase off an address ("dha phase 2 house 14 aaj raat 8 tak")."""
    toks = addr.split()
    tr = parse_time(toks, now, open_h, close_h)
    if tr.used:
        first = min(tr.used)
        # include day/daypart words just before the first used index
        cut = first
        if cut > 0:
            return " ".join(toks[:cut]).strip(" ,."), " ".join(toks[cut:])
    return addr.strip(" ,."), ""


def recover_original(original: str, norm_phrase: str) -> str:
    """Find a normalised phrase in the customer's original text and return it as typed."""
    toks = norm_phrase.split()
    if not toks:
        return norm_phrase
    from app.nlp.normalize import URDU_CHAR_MAP, URDU_DIGITS

    src = (original or "").translate(URDU_DIGITS).translate(URDU_CHAR_MAP)
    rx = r"\s*".join(re.escape(t) for t in toks)
    m = re.search(rx, src, flags=re.IGNORECASE)
    return src[m.start():m.end()].strip(" ,.") if m else norm_phrase


def parse_order(text: str, catalog: Catalog, now: datetime, open_hour: int = 9, close_hour: int = 23,
                expecting: str | None = None) -> ParseResult:
    res = ParseResult()
    t = normalize(text)
    raw_lower = (text or "").strip()

    # 1. address
    addr, t_rest = _extract_address(t)
    tail = ""
    if addr:
        addr, tail = _trim_address(addr, now, open_hour, close_hour)
        res.address = recover_original(text, addr)
        t = (t_rest + " " + tail).strip()
    elif (expecting in ("fulfilment", "address") or DELIVERY_WORDS.search(t)) and (m_as := ADDRESS_START.search(t)):
        a2, tail = _trim_address(t[m_as.start():], now, open_hour, close_hour)
        res.address = recover_original(text, a2) if a2 else None
        t = (t[:m_as.start()] + " " + tail).strip()
    elif expecting == "address" and (ADDRESS_HINTS.search(t) or len(t.split()) >= 2):
        a2, tail = _trim_address(t, now, open_hour, close_hour)
        res.address = recover_original(text, a2) if a2 else None
        t = tail

    # 2. cake / custom message (use original casing when possible)
    for rx in CAKE_MSG:
        m = rx.search(t)
        if m:
            msg = m.group(1).strip(" '\"“”:,.")
            mo = re.search(re.escape(msg), raw_lower, flags=re.IGNORECASE)
            res.message_on_cake = raw_lower[mo.start():mo.end()] if mo else msg
            t = (t[: m.start()] + " " + t[m.end():]).strip()
            break
    for m in NOTE_PATTERNS.finditer(t):
        res.notes.append(m.group(0))

    toks = t.split()

    # 3. deadline
    tr = parse_time(toks, now, open_hour, close_hour)
    if tr.when:
        res.deadline = tr.when
        res.deadline_has_time = tr.has_time
    used: set[int] = set(tr.used)

    # 4. fulfilment / table
    tm = TABLE_NO.search(t)
    if tm:
        res.table_number = tm.group(1) or tm.group(2)
        res.fulfilment = "dine_in"
        for j, tok in enumerate(toks):
            if tok == "table" or tok == res.table_number:
                used.add(j)
    if PICKUP_WORDS.search(t):
        res.fulfilment = "pickup"
    elif (DELIVERY_WORDS.search(t) and not PHOTO_ASK.search(t)) or res.address:
        res.fulfilment = res.fulfilment or "delivery"
    elif DINE_WORDS.search(t) and not res.fulfilment:
        res.fulfilment = "dine_in"

    # 5. products
    matches: list[tuple[int, int, CatalogProduct, bool]] = []
    i = 0
    while i < len(toks):
        if i in used:
            i += 1
            continue
        m = catalog.match_at(toks, i)
        if m and m[1] == 1 and word_value(toks[i]) is not None and i + 1 < len(toks) and catalog.match_at(toks, i + 1):
            m = None  # "chay samosay": number word before a product
        if m:
            p, n, fuzzy = m
            matches.append((i, i + n, p, fuzzy))
            i += n
        else:
            i += 1
    prev_end = 0
    for k, (s, e, p, fuzzy) in enumerate(matches):
        next_start = matches[k + 1][0] if k + 1 < len(matches) else len(toks)
        pre = list(range(prev_end, s))
        post = list(range(e, next_start))
        # variant: look in a small window around the product
        win_idx = [j for j in pre[-3:] + post[:3] if j not in used]
        window = [toks[j] for j in win_idx]
        variant, vused = _match_variant(p, window)
        vused_abs = {win_idx[j] for j in vused}
        # quantity: nearest number before the product (within 3 tokens), else right after
        qty = None
        fam = None
        for j in reversed(pre[-4:]):
            if j in used or j in vused_abs:
                continue
            if toks[j] in UNITS and j - 1 >= 0 and word_value(toks[j - 1]) is not None:
                continue  # let the number before the unit be read ("1.5 litre")
            q = read_quantity(toks, j)
            if q is not None and q.span[1] > s and j + 1 == s and word_value(toks[j]) is not None:
                from app.nlp.numbers import Quantity
                q = Quantity(word_value(toks[j]), None, (j, j + 1))
            if q is not None and q.span[1] <= s + 0 and all(x not in vused_abs for x in range(*q.span)):
                gap = [toks[x] for x in range(q.span[1], s) if x not in vused_abs]
                if all(g in ("extra", "aur", "more", "x", "×", "wala", "wali", "wale", "ka", "ki", "ke", "of") or g in catalog.variant_words for g in gap):
                    if toks[j] in WEAK_NUMBER_WORDS and q.span[1] - q.span[0] == 1 and toks[j] in ("a", "an", "do") and j > 0 and toks[j - 1] in ("bhej", "kar", "de", "bana"):
                        continue
                    qty, fam = q.value, q.unit_family
                    used.update(range(*q.span))
                    break
        if qty is None:
            for j in post[:3]:
                if j in used or j in vused_abs or toks[j] in ("x", "×", "*"):
                    continue
                if toks[j] in WEAK_NUMBER_WORDS:
                    continue
                q = read_quantity(toks, j)
                if q is not None:
                    qty, fam = q.value, q.unit_family
                    used.update(range(*q.span))
                break
        pfam0 = PRODUCT_UNIT_FAMILY.get(p.unit, "piece")
        if pfam0 in ("kg", "litre") and fam is None:
            for j in post[:3]:
                if j in used or j in vused_abs:
                    continue
                q = read_quantity(toks, j)
                if q is not None and q.unit_family == pfam0:
                    qty, fam = q.value, q.unit_family
                    used.update(range(*q.span))
                    break
        if qty is None and any(word_value(toks[x]) is not None for x in vused_abs):
            qty = 1.0  # a size variant such as "1.5 litre" implies one unit
        # unit family mismatch -> it was a size, e.g. "1.5 litre coke" when coke is sold per bottle
        pfam = PRODUCT_UNIT_FAMILY.get(p.unit, "piece")
        if fam and fam != pfam and fam != "piece":
            if not variant:
                size_text = f"{qty:g} {fam}"
                variant, _ = _match_variant(p, normalize(size_text).split())
            qty = 1.0
        if p.unit == "dozen" and fam == "piece" and qty:
            qty = round(qty / 12, 3) if qty >= 12 else qty
        res.items.append(ParsedItem(p.id, p.name, qty, variant, "", " ".join(toks[s:e]), fuzzy))
        used.update(range(s, e))
        used.update(vused_abs)
        prev_end = e

    # a weight/volume elsewhere ("2kg cake ... chocolate wala", "red velvet ha? 1 pound") -> the item without qty
    missing = [it for it in res.items if it.qty is None]
    if missing:
        free = []
        j = 0
        while j < len(toks):
            q = None if j in used else read_quantity(toks, j)
            if q is not None and all(x not in used for x in range(*q.span)):
                if q.unit_family in ("kg", "litre"):
                    free.append(q)
                j = q.span[1]  # don't re-read "kg" of "2 kg" as a bare "1 kg"
                continue
            j += 1
        for it in missing:
            pu = next((c.unit for c in catalog.products if c.id == it.product_id), "piece")
            fam_ok = [q for q in free if q.unit_family == PRODUCT_UNIT_FAMILY.get(pu)]
            if len(fam_ok) == 1:
                it.qty = round(fam_ok[0].value, 2)
                used.update(range(*fam_ok[0].span))
                free.remove(fam_ok[0])

    # merge duplicates of the same product+variant
    merged: dict[tuple[int, str | None], ParsedItem] = {}
    for it in res.items:
        key = (it.product_id, it.variant)
        if key in merged and it.qty and merged[key].qty:
            merged[key].qty += it.qty
        elif key not in merged:
            merged[key] = it
    res.items = list(merged.values())

    # 6. unknown items: a strong number followed by a non-stop word that is not a product/unit
    for j, tok in enumerate(toks):
        if j in used:
            continue
        v = word_value(tok)
        if v is None or tok in WEAK_NUMBER_WORDS or (tok in NUMBER_WORDS and tok in STOP):
            continue
        k = j + 1
        if k < len(toks) and toks[k] in UNITS:
            k += 1
        if k < len(toks):
            w = toks[k]
            if (k not in used and w not in STOP and w not in UNITS and w not in catalog.variant_words
                    and re.match(r"^[a-z؀-ۿ]{3,}$", w) and not catalog.match_at(toks, k)):
                phrase = w
                if k + 1 < len(toks) and toks[k + 1] not in STOP and re.match(r"^[a-z]{3,}$", toks[k + 1]) \
                        and k + 1 not in used:
                    phrase += " " + toks[k + 1]
                res.unknown_items.append(phrase)

    # confidence
    if res.items:
        conf = 1.0
        conf -= 0.15 * sum(1 for it in res.items if it.fuzzy)
        conf -= 0.25 * len(res.unknown_items)
        res.confidence = max(0.0, min(1.0, conf))
    else:
        res.confidence = 0.2 if res.unknown_items else 0.0
    return res


def catalog_from_products(products) -> Catalog:
    items = []
    for p in products:
        al = p.aliases or {}
        aliases = list(al.get("en", [])) + list(al.get("ur", [])) + list(al.get("roman", []))
        items.append(CatalogProduct(p.id, p.name, p.unit, aliases, list(p.variants or [])))
    return Catalog(items)
