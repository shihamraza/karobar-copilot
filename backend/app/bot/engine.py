"""Conversation engine (FR-BOT-1..19, FR-CUS-1, FR-APP-2, FR-APP-6, NFR-AI-1..4, NFR-SEC-4).

receive -> (voice: transcribe) -> detect language/script -> language choice -> detect intent ->
extract (Bedrock, validated; fallback rules) -> decide -> reply (templates, DB facts only).

The engine may only *reply to the customer's own message*. It has no code path that sends a
proactive message, contacts a rider, refunds, discounts or spends money: those exist only in
app/services/approvals.py and run after owner approval (FR-APP-6).

Dialogue state lives in Conversation.state:
  stage: idle | awaiting_language | collecting | awaiting_confirmation | awaiting_cancel | awaiting_change
  asking: items | qty | fulfilment | address | deadline | change
  draft: {"items": [...], "fulfilment", "address", "deadline" (UTC iso), "message_on_cake", "notes", "table_number"}
  draft_order_id: Order row (status new) created at read-back time
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.aws import transcribe as aws_transcribe
from app.aws.bedrock import get_bedrock
from app.channels.base import InboundMessage
from app.config import get_settings
from app.db import utcnow
from app.models import Business, Conversation, Customer, Message, Order, OrderEvent, Product
from app.nlp import intent as intent_mod
from app.nlp import language as lang_mod
from app.nlp.extract import ParsedItem, ParseResult, catalog_from_products, parse_order
from app.nlp.numbers import parse_number
from app.nlp.templates import QUICK_FULFIL, QUICK_LANG, QUICK_YES_NO, fmt_when, status_text, t
from app.services import capacity, inventory
from app.services import orders as order_svc
from app.services.common import audit, fmt_qty, get_business, local_now, mask_phone, rupees, to_local, to_utc_naive, tz
from app.services.escalations import escalate
from app.services.messaging import send_to_customer
from app.services.notifications import notify

log = logging.getLogger("karobar.bot")

ESCALATING_INTENTS = {
    "request_photo_or_media": ("photo_request", "escalated_photo"),
    "discount_request": ("discount_request", "escalated"),
    "refund_request": ("refund_request", "escalated"),
    "complaint": ("complaint", "escalated_complaint"),
}
FEE_Q = re.compile(r"delivery (charges|fee|charge)|ڈیلیوری چارج")
HOURS_Q = re.compile(r"\b(timing|timings|khule|open|band|close|kab tak)\b")
MENU_Q = re.compile(r"\b(menu|price list|kya kya|what do you have|items)\b|مینو")


@dataclass
class Analysis:
    intent: str
    parse: ParseResult
    parser: str  # rules | bedrock
    confidence: float


@dataclass
class HandleResult:
    conversation: Conversation
    customer: Customer
    inbound: Message
    replies: list[Message] = field(default_factory=list)
    duplicate: bool = False


class Ctx:
    def __init__(self, db: Session, biz: Business, conv: Conversation, customer: Customer, msg: Message):
        self.db, self.biz, self.conv, self.customer, self.msg = db, biz, conv, customer, msg
        self.state: dict[str, Any] = dict(conv.state or {})
        self.replies: list[Message] = []
        self.prefix: list[str] = []
        self.decision: list[str] = []

    @property
    def lang(self) -> str:
        return lang_mod.reply_lang(self.customer.language_preference, self.customer.preferred_script,
                                   "ur_roman" if self.biz.default_language == "ur" else "en")

    def say(self, text: str, quick: list[str] | None = None) -> None:
        if self.prefix:
            text = "\n".join(self.prefix + [text])
            self.prefix = []
        self.replies.append(send_to_customer(self.db, self.conv, text, sender="bot", quick_replies=quick))

    def save_state(self) -> None:
        self.conv.state = dict(self.state)


# =============================================================================== entry point
def handle_inbound(db: Session, inbound: InboundMessage) -> HandleResult:
    biz = get_business(db)
    # idempotency by provider message id (NFR-REL-3)
    if inbound.provider_message_id:
        dup = db.scalar(select(Message).where(Message.provider_message_id == inbound.provider_message_id))
        if dup:
            conv = db.get(Conversation, dup.conversation_id)
            return HandleResult(conv, db.get(Customer, conv.customer_id), dup, [], duplicate=True)

    customer = db.scalar(select(Customer).where(Customer.channel == inbound.channel,
                                                Customer.phone_or_handle == inbound.sender))
    if customer is None:  # FR-CUS-1
        customer = Customer(name=inbound.sender_name or "", phone_or_handle=inbound.sender, channel=inbound.channel,
                            business_id=biz.id)
        db.add(customer)
        db.flush()
    customer.last_seen = utcnow()
    if inbound.sender_name and not customer.name:
        customer.name = inbound.sender_name

    conv = db.scalar(select(Conversation).where(Conversation.customer_id == customer.id,
                                                Conversation.channel == inbound.channel))
    if conv is None:
        conv = Conversation(customer_id=customer.id, channel=inbound.channel, business_id=biz.id,
                            is_demo=customer.is_demo, state={})
        db.add(conv)
        db.flush()

    msg = Message(conversation_id=conv.id, direction="in", sender="customer", text=inbound.text or "",
                  media_url=inbound.media_url, provider_message_id=inbound.provider_message_id,
                  business_id=biz.id, is_demo=conv.is_demo)
    db.add(msg)
    conv.unread_count = (conv.unread_count or 0) + 1
    conv.last_message_at = utcnow()
    db.flush()
    ctx = Ctx(db, biz, conv, customer, msg)
    log.info("conv=%s cust=%s inbound len=%d", conv.id, mask_phone(customer.phone_or_handle), len(msg.text))

    text = inbound.text or ""
    if inbound.media_url:  # FR-CH-4 / DR-6: copy WhatsApp media to S3 so Transcribe and the owner can use it
        stored = _store_media(inbound)
        if stored:
            msg.media_url = stored
            inbound = InboundMessage(**{**inbound.__dict__, "media_url": stored})
    is_image = bool(inbound.media_url) and not _is_audio(inbound)
    # FR-PACK-1: a photo during a bakery order is the customer's reference photo, not an escalation
    if is_image and not conv.bot_paused and biz.type == "home_bakery" \
            and ctx.state.get("stage") in ("collecting", "awaiting_confirmation"):
        draft = dict(ctx.state.get("draft") or {})
        draft["reference_photo"] = inbound.media_url
        ctx.state["draft"] = draft
        ctx.decision.append("reference photo attached to draft")
        ctx.say(t("ref_photo_saved", ctx.lang))
        if not text.strip():
            if ctx.state.get("stage") == "awaiting_confirmation":
                _read_back(ctx)
            else:
                _next_step(ctx)
            return _finish(ctx, "reference_photo")
    # FR-PAY-1: an image after an order that still owes payment = payment screenshot -> owner verifies
    if is_image and not conv.bot_paused and ctx.state.get("stage", "idle") == "idle":
        from app.services import payments

        owed = payments.awaiting_payment(db, customer.id, ctx.state.get("last_order_id"))
        if owed is not None:
            a = payments.submit(db, conv, owed, inbound.media_url, local_now(biz))
            ctx.decision.append(f"payment screenshot -> approval #{a.id} ({a.context.get('verdict')})")
            ctx.say(t("payment_received", ctx.lang, id=owed.id))
            return _finish(ctx, "payment_screenshot")
    # voice notes (FR-BOT-16 [C])
    if inbound.media_url and not text.strip():
        is_audio = _is_audio(inbound)
        tr = aws_transcribe.transcribe(inbound.media_url) if is_audio else None
        if tr:
            msg.transcript, text = tr[0], tr[0]
        elif not conv.bot_paused:
            if is_audio:
                ctx.say(t("voice_failed", ctx.lang if customer.language_preference != "unset" else "ur_roman"))
            else:  # an image from the customer: the owner should look at it
                escalate(db, conv, "other", "Customer sent an image.", message_id=msg.id)
                ctx.say(t("escalated", ctx.lang))
            return _finish(ctx, "media_without_text")

    if conv.bot_paused:  # owner took over (FR-BOT-14)
        ctx.decision.append("bot paused: no reply")
        return _finish(ctx, "paused")

    try:
        _handle_text(ctx, text)
    except Exception:  # never silence (FR-BOT-17, NFR-REL-2)
        log.exception("conv=%s bot error", conv.id)
        escalate(db, conv, "other", f"Bot error while handling: {text[:200]}", message_id=msg.id)
        ctx.say(t("escalated", ctx.lang))
        ctx.decision.append("error -> escalated")
    return _finish(ctx, "handled")


def _is_audio(inbound: InboundMessage) -> bool:
    mt = (inbound.media_type or "")
    return mt.startswith("audio") or mt == "voice" or (inbound.media_url or "").lower().endswith(
        (".ogg", ".mp3", ".m4a", ".wav", ".opus", ".amr"))


def _store_media(inbound: InboundMessage) -> str | None:
    """Fetch provider media (Meta media id / Twilio URL) and store it in S3. None = keep as is
    (mock mode, already stored, or fetch failed; the caller then falls back gracefully)."""
    url = inbound.media_url or ""
    if not (url.startswith("meta-media:") or url.startswith("http")) or inbound.channel != "whatsapp":
        return None
    try:
        from app.aws import s3
        from app.channels import get_adapter

        data = get_adapter("whatsapp").fetch_media(url)
        if not data:
            return None
        audio = _is_audio(inbound)
        return s3.put_bytes(data, "voice" if audio else "photos", "ogg" if audio else "jpg",
                            "audio/ogg" if audio else "image/jpeg")
    except Exception:
        log.exception("storing inbound media failed")
        return None


def _finish(ctx: Ctx, outcome: str) -> HandleResult:
    ctx.save_state()
    ex = dict(ctx.msg.extracted or {})
    ex["decision"] = ctx.decision + [outcome]
    ex["stage_after"] = ctx.state.get("stage", "idle")
    ctx.msg.extracted = ex
    ctx.db.flush()
    return HandleResult(ctx.conv, ctx.customer, ctx.msg, ctx.replies)


# =============================================================================== language choice
def _set_language(ctx: Ctx, pref: str, lr: lang_mod.LangResult | None = None) -> None:
    ctx.customer.language_preference = pref
    if lr and lr.code == "ur_script":
        ctx.customer.preferred_script = "urdu"
    elif pref == "en" or (lr and lr.code in ("ur_roman", "en")):
        ctx.customer.preferred_script = "latin"
    ctx.conv.language_state = "set"
    audit(ctx.db, "bot", "language_set", {"customer_id": ctx.customer.id, "pref": pref,
                                          "script": ctx.customer.preferred_script})


def _handle_text(ctx: Ctx, text: str) -> None:
    lr = lang_mod.detect(text)
    ctx.msg.detected_language = lr.code
    cust = ctx.customer
    stage = ctx.state.get("stage", "idle")

    # mirror the customer's Urdu script on every message (FR-BOT-9)
    if cust.language_preference == "ur" and lr.code in ("ur_script", "ur_roman"):
        cust.preferred_script = "urdu" if lr.code == "ur_script" else "latin"

    if cust.language_preference == "unset":
        if stage == "awaiting_language":
            choice = lang_mod.parse_choice(text) or lang_mod.detect_switch(text)
            pending = ctx.state.pop("pending_text", None)
            if choice:
                # Urdu chosen by typing in Urdu script -> reply in Urdu script
                if choice == "ur" and lr.code == "ur_script":
                    cust.preferred_script = "urdu"
                elif choice == "ur" and pending and lang_mod.detect(pending).code == "ur_script":
                    cust.preferred_script = "urdu"
                _set_language(ctx, choice)
                ctx.state["stage"] = "idle"
                ctx.msg.intent = "language_switch"
                ctx.decision.append(f"language chosen: {choice}")
                if pending:
                    ctx.prefix.append(t("lang_set", ctx.lang))
                    _process(ctx, pending, from_pending=True)
                    if ctx.prefix:  # nothing else said
                        ctx.say(t("greeting", ctx.lang, biz=ctx.biz.name))
                else:
                    ctx.say(t("lang_set", ctx.lang) + "\n" + t("greeting", ctx.lang, biz=ctx.biz.name).split("! ", 1)[-1])
                return
            # did not answer the question: infer and move on (ask only once)
            pref = "en" if lr.code == "en" else ("ur" if lr.code in ("ur_roman", "ur_script", "mixed") and lr.roman_score + lr.urdu_chars > 0
                                                 else ctx.biz.default_language if ctx.biz.default_language in ("en", "ur") else "ur")
            _set_language(ctx, pref, lr)
            ctx.state["stage"] = "idle"
            ctx.prefix.append(t("lang_inferred", ctx.lang))
            ctx.decision.append(f"language inferred after unanswered choice: {pref}")
            # keep the first message: "2 karahi ..." + "delivery" -> one order
            _process(ctx, f"{pending}\n{text}" if pending else text)
            return
        if lr.clear and not lang_mod.is_greeting_only(text):
            pref = "en" if lr.code == "en" else "ur"
            _set_language(ctx, pref, lr)
            ctx.prefix.append(t("lang_inferred", ctx.lang))
            ctx.decision.append(f"language inferred from first message: {lr.code}")
            _process(ctx, text)
            return
        # ambiguous first message: greet bilingually and ask once (FR-BOT-19)
        ctx.state["stage"] = "awaiting_language"
        if not lang_mod.is_greeting_only(text):
            ctx.state["pending_text"] = text
        ctx.conv.language_state = "awaiting_choice"
        ctx.msg.intent = "greeting"
        ctx.decision.append("asked language choice")
        ctx.say(t("ask_language", "all"), QUICK_LANG)
        return

    switch = lang_mod.detect_switch(text)
    if switch:
        _set_language(ctx, switch, lr if switch == "ur" else None)
        ctx.msg.intent = "language_switch"
        ctx.decision.append(f"language switched to {switch}")
        ctx.say(t("lang_set", ctx.lang))
        _reprompt(ctx)
        return
    _process(ctx, text)


# =============================================================================== analysis
def _catalog(ctx: Ctx) -> list[Product]:
    return list(ctx.db.scalars(select(Product).where(Product.active.is_(True), Product.business_id == ctx.biz.id)))


def _rules_unsure(intent: str, pr: ParseResult, stage: str, asking: str | None = None) -> bool:
    """When to ask Bedrock: only for order-like messages the rule parser could not fully read."""
    if stage == "collecting" and asking in ("items", "change", "qty") and not pr.items:
        return intent not in ("confirm_yes", "confirm_no", "cancel_order", "language_switch")
    if intent in ("new_order", "add_to_order", "change_order"):
        return (not pr.items or bool(pr.unknown_items) or pr.confidence < 0.85
                or any(i.qty is None for i in pr.items))
    return intent == "other" and stage == "idle"


def analyze(ctx: Ctx, text: str) -> Analysis:
    """Rules first (fast, free, deterministic); Bedrock only when the rules are unsure
    (DECISIONS #26). Bedrock output is schema-validated; any failure keeps the rules result."""
    products = _catalog(ctx)
    now = local_now(ctx.biz)
    expecting = ctx.state.get("asking")
    stage = ctx.state.get("stage", "idle")
    open_order = order_svc.latest_active_order(ctx.db, ctx.customer.id) is not None

    rules = parse_order(text, catalog_from_products(products), now, ctx.biz.opening_hour, ctx.biz.closing_hour, expecting)
    intent = intent_mod.detect_intent(text, bool(rules.items), open_order)
    conf = rules.confidence if rules.items else (0.9 if intent not in ("other", "new_order") else 0.3)
    result = Analysis(intent, rules, "rules", conf)

    br = get_bedrock()
    if not (br.available and _rules_unsure(intent, rules, stage, expecting)):
        return result
    cat = [{"id": p.id, "name": p.name, "unit": p.unit, "variants": [v.get("name") for v in p.variants or []],
            "aliases": (p.aliases or {}).get("roman", [])[:4] + (p.aliases or {}).get("ur", [])[:2]} for p in products]
    context = f"stage={stage}; bot is asking for: {expecting or 'nothing'}"
    out = br.parse_message(text, cat, now.replace(tzinfo=None).isoformat(timespec="minutes"), context)
    if out is None:
        ctx.decision.append(f"bedrock failed -> rules ({br.last_error or 'unknown'})")
        return result
    ids = {p.id: p for p in products}
    pr = ParseResult(
        items=[ParsedItem(i.product_id, ids[i.product_id].name, i.qty, i.variant, i.notes)
               for i in out.items if i.product_id in ids],
        unknown_items=out.unknown_items + [f"#{i.product_id}" for i in out.items if i.product_id not in ids],
        fulfilment=out.fulfilment or rules.fulfilment, address=out.address or rules.address,
        table_number=out.table_number or rules.table_number,
        message_on_cake=out.message_on_cake or rules.message_on_cake, notes=out.notes or rules.notes,
        confidence=out.confidence,
    )
    if out.deadline_local:
        try:
            d = datetime.fromisoformat(out.deadline_local)
            pr.deadline = d.replace(tzinfo=tz(ctx.biz)) if d.tzinfo is None else d.astimezone(tz(ctx.biz))
            pr.deadline_has_time = True
        except ValueError:
            pass
    if not pr.deadline and rules.deadline:  # deterministic times beat the model
        pr.deadline, pr.deadline_has_time = rules.deadline, rules.deadline_has_time
    if len(pr.items) < len(rules.items):  # the model lost items the rules found: keep the rules
        ctx.decision.append("bedrock returned fewer items than rules -> rules")
        return result
    b_intent = out.intent if out.intent != "other" else intent_mod.detect_intent(text, bool(pr.items), open_order)
    ctx.decision.append("rules unsure -> bedrock")
    return Analysis(b_intent, pr, "bedrock", pr.confidence)


# =============================================================================== dispatcher
def _process(ctx: Ctx, text: str, from_pending: bool = False) -> None:
    a = analyze(ctx, text)
    if not from_pending:
        ctx.msg.intent = a.intent
        ctx.msg.confidence = round(a.confidence, 2)
        ctx.msg.parser = a.parser
        ctx.msg.extracted = {"parse": a.parse.to_json(), "stage_before": ctx.state.get("stage", "idle")}
    ctx.decision.append(f"intent={a.intent} parser={a.parser} conf={a.confidence:.2f}")
    stage = ctx.state.get("stage", "idle")
    asking = ctx.state.get("asking")
    db = ctx.db

    # 1. escalate instead of answering (FR-BOT-11). While typing an address we don't escalate on keywords.
    if a.intent in ESCALATING_INTENTS and asking != "address":
        reason, tpl = ESCALATING_INTENTS[a.intent]
        order = order_svc.latest_active_order(db, ctx.customer.id, include_new=True)
        escalate(db, ctx.conv, reason, f"\"{text[:300]}\"", message_id=ctx.msg.id, order_id=order.id if order else None)
        ctx.decision.append(f"escalated: {reason}")
        ctx.say(t(tpl, ctx.lang))
        return

    # 2. the customer is done ("nothing", "bas", "bye"): end the session politely, no escalation
    if a.intent == "end_chat":
        return _end_chat(ctx, stage)

    # 3. pending yes/no questions
    if stage == "awaiting_cancel":
        ctx.state["stage"] = "idle"
        if a.intent == "confirm_yes":
            return _do_cancel(ctx)
        if a.intent == "confirm_no":
            ctx.state.pop("cancel_order_id", None)
            ctx.say(t("cancel_kept", ctx.lang))
            return
        stage = "idle"
    if stage == "awaiting_change":
        ctx.state["stage"] = "idle"
        if a.intent == "confirm_yes":
            return _apply_change(ctx)
        if a.intent == "confirm_no":
            ctx.state.pop("change", None)
            ctx.say(t("cancel_kept", ctx.lang))
            return
        stage = "idle"

    # 4. cancellation
    if a.intent == "cancel_order":
        if stage in ("collecting", "awaiting_confirmation"):
            return _cancel_draft(ctx)
        order = order_svc.latest_active_order(db, ctx.customer.id)
        if order is None:  # nothing to cancel: close the session instead of offering a new order
            ctx.state = {"stage": "idle"}
            ctx.say(t("nothing_to_cancel", ctx.lang))
        elif order.status == "confirmed":  # before production: handled by the bot (FR-BOT-18)
            ctx.state.update(stage="awaiting_cancel", cancel_order_id=order.id)
            ctx.say(t("cancel_confirm_q", ctx.lang, id=order.id, items=order_svc.items_summary(order)),
                    QUICK_YES_NO.get(ctx.lang))
        else:  # in production or later: escalate
            escalate(db, ctx.conv, "order_change", f"Customer wants to cancel order #{order.id} ({order.status}).",
                     message_id=ctx.msg.id, order_id=order.id)
            ctx.say(t("too_late", ctx.lang, id=order.id))
        return

    # 5. status questions (answered from the DB only, FR-BOT-10)
    if a.intent == "order_status":
        if stage == "awaiting_confirmation":
            ctx.say(t("pending_confirmation", ctx.lang), QUICK_YES_NO.get(ctx.lang))
            return
        if stage != "collecting":
            return _status_reply(ctx)
        return _next_step(ctx)  # order not placed yet: repeat the open question

    # 6. read-back pending
    if stage == "awaiting_confirmation":
        if a.intent == "confirm_yes":
            return _confirm_draft(ctx)
        if a.intent == "confirm_no":
            ctx.state.update(stage="collecting", asking="change")
            ctx.say(t("ask_what_change", ctx.lang))
            return
        if _merge(ctx, a.parse, text):
            return _next_step(ctx)
        if a.intent in ("product_question", "show_catalog"):
            _send_catalog(ctx) if a.intent == "show_catalog" else _answer_question(ctx, a, text)
            ctx.say(t("confirm_prompt", ctx.lang), QUICK_YES_NO.get(ctx.lang))
            return
        ctx.say(t("confirm_prompt", ctx.lang), QUICK_YES_NO.get(ctx.lang))
        return

    # 7. collecting missing details
    if stage == "collecting":
        if a.parse.unknown_items:
            _unknown_items(ctx, a.parse.unknown_items)
        merged = _merge(ctx, a.parse, text)
        if not merged and a.intent in ("product_question", "show_catalog"):
            _send_catalog(ctx) if a.intent == "show_catalog" else _answer_question(ctx, a, text)
            return _next_step(ctx)
        if not merged and ctx.state.pop("deadline_past", None):
            ctx.say(t("deadline_past", ctx.lang))  # understood, just in the past: not a failed attempt
            return
        if not merged:
            n = ctx.state.get("attempts", 0) + 1
            ctx.state["attempts"] = n
            if n >= 2:  # NFR-AI-1: never a silently wrong order -> escalate
                escalate(db, ctx.conv, "low_confidence",
                         f"Could not understand the answer for '{asking}': \"{text[:200]}\"", message_id=ctx.msg.id)
                ctx.state["attempts"] = 0
                ctx.say(t("escalated", ctx.lang))
                return
            if asking == "deadline":
                past = ctx.state.pop("deadline_past", None)
                ctx.say(t("deadline_past" if past else "ask_deadline_again", ctx.lang))
                return
        else:
            ctx.state["attempts"] = 0
        return _next_step(ctx)

    # 8. changes / additions to a confirmed order (FR-BOT-18)
    if a.intent in ("change_order", "add_to_order") and a.parse.items:
        order = order_svc.latest_active_order(db, ctx.customer.id)
        if order is not None:
            return _propose_change(ctx, order, a)

    # 8b. catalog photo request (FR-BOT-11 hybrid): send the photos we have on file
    if a.intent == "show_catalog":
        return _send_catalog(ctx)

    # 9. product questions
    if a.intent == "product_question":
        return _answer_question(ctx, a, text)

    # 10. new order
    if a.intent in ("new_order", "add_to_order", "change_order") or a.parse.items:
        if a.parse.unknown_items:
            _unknown_items(ctx, a.parse.unknown_items)
            if not a.parse.items:
                return
        if a.parse.items and a.confidence < get_settings().low_confidence_threshold:
            escalate(db, ctx.conv, "low_confidence", f"Low parse confidence ({a.confidence:.2f}): \"{text[:200]}\"",
                     message_id=ctx.msg.id)
            ctx.say(t("escalated", ctx.lang))
            return
        ctx.state.update(stage="collecting", draft={}, attempts=0)
        ctx.state.pop("draft_order_id", None)
        _merge(ctx, a.parse, text)
        return _next_step(ctx)

    # 11. small talk
    if a.intent == "greeting":
        ctx.say(t("greeting", ctx.lang, biz=ctx.biz.name))
        return
    if a.intent in ("thanks", "confirm_yes"):
        ctx.say(t("thanks_reply", ctx.lang))
        return
    if a.intent == "confirm_no":
        ctx.say(t("ask_items", ctx.lang))
        return

    # 12. anything else: not answerable from data -> escalate (FR-BOT-11)
    escalate(db, ctx.conv, "unanswerable", f"\"{text[:300]}\"", message_id=ctx.msg.id)
    ctx.decision.append("escalated: unanswerable")
    ctx.say(t("escalated", ctx.lang))


# =============================================================================== draft handling
def _merge(ctx: Ctx, p: ParseResult, text: str) -> bool:
    """Merge parsed fields into the draft. Returns True if anything changed."""
    d: dict[str, Any] = dict(ctx.state.get("draft") or {})
    asking = ctx.state.get("asking")
    changed = False
    items: list[dict] = [dict(i) for i in d.get("items", [])]
    if asking == "change" and p.items:
        items = []  # the corrected order replaces the old one
    for it in p.items:
        hit = next((x for x in items if x["product_id"] == it.product_id and (x.get("variant") == it.variant or not it.variant or not x.get("variant"))), None)
        if hit:
            if it.qty:
                hit["qty"] = it.qty
            if it.variant:
                hit["variant"] = it.variant
        else:
            items.append({"product_id": it.product_id, "name": it.product_name, "qty": it.qty, "variant": it.variant,
                          "notes": it.notes})
        changed = True
    if asking == "qty" and not any(it.qty for it in p.items):
        n = parse_number(text)
        target = next((x for x in items if not x.get("qty")), None)
        if n and target:
            target["qty"] = n
            changed = True
    d["items"] = items
    if p.fulfilment and p.fulfilment != d.get("fulfilment"):
        d["fulfilment"] = p.fulfilment
        changed = True
    if p.address:
        d["address"] = p.address
        d.setdefault("fulfilment", "delivery")
        changed = True
    if p.table_number:
        d["table_number"] = p.table_number
        changed = True
    if p.deadline:
        dl = to_utc_naive(p.deadline)
        if dl > utcnow() - timedelta(minutes=5):
            d["deadline"] = dl.isoformat()
            ctx.state.pop("deadline_past", None)
            changed = True
        else:
            ctx.state["deadline_past"] = True
    if p.message_on_cake:
        d["message_on_cake"] = p.message_on_cake
        changed = True
    if p.notes:
        d["notes"] = sorted(set(d.get("notes", []) + p.notes))
        changed = True
    ctx.state["draft"] = d
    return changed


def _next_step(ctx: Ctx) -> None:
    """Ask for the first missing required field, one at a time (FR-BOT-7), else read back."""
    d = ctx.state.get("draft") or {}
    items = d.get("items", [])
    lang = ctx.lang
    if d.get("fulfilment") is None and d.get("table_number"):
        d["fulfilment"] = "dine_in"
    if d.get("fulfilment") == "dine_in" and not d.get("deadline"):
        d["deadline"] = (utcnow() + timedelta(minutes=30)).isoformat()
    ctx.state["draft"] = d
    if not items:
        ctx.state.update(stage="collecting", asking="items")
        ctx.say(t("ask_items", lang))
        return
    missing_qty = next((x for x in items if not x.get("qty")), None)
    if missing_qty:
        ctx.state.update(stage="collecting", asking="qty")
        ctx.say(t("ask_qty", lang, item=missing_qty["name"]))
        return
    if not d.get("fulfilment"):
        ctx.state.update(stage="collecting", asking="fulfilment")
        ctx.say(t("ask_fulfilment", lang), QUICK_FULFIL.get(lang))
        return
    if d["fulfilment"] == "delivery" and not d.get("address"):
        ctx.state.update(stage="collecting", asking="address")
        ctx.say(t("ask_address", lang))
        return
    if not d.get("deadline"):
        ctx.state.update(stage="collecting", asking="deadline")
        ctx.say(t("deadline_past" if ctx.state.pop("deadline_past", None) else "ask_deadline", lang))
        return
    _read_back(ctx)


def _upsert_draft_order(ctx: Ctx) -> Order:
    d = ctx.state["draft"]
    db = ctx.db
    order = db.get(Order, ctx.state["draft_order_id"]) if ctx.state.get("draft_order_id") else None
    if order is None or order.status != "new":
        order = Order(customer_id=ctx.customer.id, conversation_id=ctx.conv.id, source_channel=ctx.conv.channel,
                      status="new", business_id=ctx.biz.id, is_demo=ctx.conv.is_demo)
        db.add(order)
        db.flush()
        db.add(OrderEvent(order_id=order.id, from_status=None, to_status="new", actor="bot",
                          note="parsed from chat", business_id=ctx.biz.id, is_demo=order.is_demo))
        ctx.state["draft_order_id"] = order.id
    order.fulfilment = d.get("fulfilment")
    order.address = d.get("address") or ""
    order.table_number = d.get("table_number")
    order.deadline = datetime.fromisoformat(d["deadline"]) if d.get("deadline") else None
    order.notes = ", ".join(d.get("notes", []))
    pf = dict(order.pack_fields or {})
    if d.get("message_on_cake"):
        pf["message_on_cake"] = d["message_on_cake"]
    if d.get("reference_photo"):
        pf["reference_photo"] = d["reference_photo"]
    if ctx.biz.type == "home_bakery":  # FR-PACK-1: flavour and size/weight of the (first) cake
        cake = next((i for i in d.get("items", []) if _unit_of(ctx, i["product_id"]) == "kg"), None)
        if cake:
            pf["flavour"] = re.sub(r"\s*cake$", "", cake["name"], flags=re.I) or cake["name"]
            pf["size"] = f"{cake['qty']:g} kg" if cake.get("qty") else ""
    order.pack_fields = pf
    order.delivery_fee_paisa = ctx.biz.delivery_fee_paisa if order.fulfilment == "delivery" else 0
    order_svc.set_items(db, order, [{"product_id": i["product_id"], "qty": i["qty"], "variant": i.get("variant"),
                                     "notes": i.get("notes", "")} for i in d["items"]])
    db.flush()
    return order


def _order_lines(ctx: Ctx, order: Order) -> list[str]:
    lines = []
    for it in order.items:
        p = it.product
        unit = f" {p.unit}" if p.unit in ("kg", "litre") else "×"
        v = f" ({it.variant})" if it.variant else ""
        lines.append(f"• {fmt_qty(it.qty)}{unit} {p.name}{v} — {rupees(int(round(it.unit_price_paisa * it.qty)))}")
    return lines


def _unit_of(ctx: Ctx, product_id: int) -> str:
    p = ctx.db.get(Product, product_id)
    return p.unit if p else "piece"


def _read_back(ctx: Ctx, head_key: str = "readback_head", order: Order | None = None) -> None:
    """FR-BOT-8: items, total, deadline and payment instructions, then ask to confirm."""
    lang = ctx.lang
    order = order or _upsert_draft_order(ctx)
    now = local_now(ctx.biz)
    lines = [t(head_key, lang, id=order.id)] + _order_lines(ctx, order)
    if order.delivery_fee_paisa:
        lines.append(t("readback_delivery_fee", lang, fee=rupees(order.delivery_fee_paisa)))
    lines.append(t("readback_total", lang, total=rupees(order.total_paisa)))
    if order.deadline:
        lines.append(t("readback_deadline", lang, when=fmt_when(to_local(order.deadline, ctx.biz), now, lang)))
    if order.fulfilment == "delivery":
        lines.append(t("readback_delivery", lang, address=order.address))
    elif order.fulfilment == "pickup":
        lines.append(t("readback_pickup", lang))
    elif order.fulfilment == "dine_in":
        lines.append(t("readback_dine_in", lang, table=order.table_number or "-"))
    if (order.pack_fields or {}).get("message_on_cake"):
        lines.append(t("readback_message", lang, msg=order.pack_fields["message_on_cake"]))
    if (order.pack_fields or {}).get("reference_photo"):
        lines.append(t("readback_ref_photo", lang))
    if order.notes:
        lines.append(t("readback_notes", lang, notes=order.notes))
    lines.append(_payment_line(ctx, order))
    lines.append(t("confirm_prompt", lang))
    if head_key == "readback_head":
        ctx.state.update(stage="awaiting_confirmation", asking=None)
    ctx.say("\n".join(lines), QUICK_YES_NO.get(lang))


def _payment_line(ctx: Ctx, order: Order) -> str:
    lang = ctx.lang
    when = t("pay_when_delivery" if order.fulfilment == "delivery" else "pay_when_pickup", lang)
    instr = ctx.biz.payment_instructions or ""
    if ctx.biz.advance_percent:
        amt = int(round(order.total_paisa * ctx.biz.advance_percent / 100))
        return t("pay_advance", lang, pct=ctx.biz.advance_percent, amount=rupees(amt), when=when, instructions=instr).strip()
    return t("pay_cod", lang, when=when, instructions=instr).strip()


def _confirm_draft(ctx: Ctx) -> None:
    db = ctx.db
    order = db.get(Order, ctx.state.get("draft_order_id") or 0)
    if order is None or order.status != "new":
        ctx.state.update(stage="idle")
        ctx.say(t("ask_items", ctx.lang))
        return
    # capacity check at confirmation (FR-BOT-13, FR-SCH-5)
    if order.deadline and not capacity.has_room(db, order.deadline, exclude_order_id=order.id):
        nxt = capacity.next_available(db, order.deadline, exclude_order_id=order.id)
        now = local_now(ctx.biz)
        old = fmt_when(to_local(order.deadline, ctx.biz), now, ctx.lang)
        if nxt is None:
            escalate(db, ctx.conv, "other", f"Fully booked; no slot found for order #{order.id}.", order_id=order.id)
            ctx.say(t("capacity_none", ctx.lang))
            return
        order.deadline = nxt
        d = ctx.state.get("draft") or {}
        d["deadline"] = nxt.isoformat()
        ctx.state["draft"] = d
        ctx.decision.append("capacity full -> offered next slot")
        ctx.say(t("capacity_full", ctx.lang, when=old, next=fmt_when(to_local(nxt, ctx.biz), now, ctx.lang)),
                QUICK_YES_NO.get(ctx.lang))
        return
    order_svc.change_status(db, order, "confirmed", "bot", "customer confirmed in chat")  # deducts stock
    if ctx.biz.advance_percent:
        order.payment_status = "unpaid"
        order.pack_fields = {**(order.pack_fields or {}), "advance_due_paisa": int(round(order.total_paisa * ctx.biz.advance_percent / 100))}
    else:
        order.payment_status = "cod" if order.fulfilment == "delivery" else "unpaid"
    order_svc.recompute_customer_balance(db, ctx.customer.id)
    when = fmt_when(to_local(order.deadline, ctx.biz), local_now(ctx.biz), ctx.lang) if order.deadline else ""
    when_en = fmt_when(to_local(order.deadline, ctx.biz), local_now(ctx.biz), "en") if order.deadline else "no deadline"
    notify(db, "new_order", f"New order #{order.id} from {ctx.customer.name or ctx.customer.phone_or_handle}",
           f"{order_svc.items_summary(order)} — {rupees(order.total_paisa)}, due {when_en}", link=f"/orders/{order.id}")
    ctx.state = {"stage": "idle", "last_order_id": order.id}
    ctx.decision.append(f"order #{order.id} confirmed")
    ctx.say(t("confirmed", ctx.lang, id=order.id, when=when))


def _end_chat(ctx: Ctx, stage: str) -> None:
    """Close the session: drop any unconfirmed draft, keep confirmed orders, reset to idle.
    The language choice is on the customer, so the next message continues in the same language."""
    if stage in ("collecting", "awaiting_confirmation"):
        order = ctx.db.get(Order, ctx.state.get("draft_order_id") or 0)
        if order is not None and order.status == "new":
            order_svc.change_status(ctx.db, order, "cancelled", "customer", "customer ended the chat before confirming")
        had_draft = bool((ctx.state.get("draft") or {}).get("items")) or order is not None
        ctx.state = {"stage": "idle"}
        ctx.say(t("goodbye_draft" if had_draft else "goodbye", ctx.lang))
    elif stage in ("awaiting_cancel", "awaiting_change"):
        ctx.state = {"stage": "idle"}
        ctx.say(t("goodbye_kept", ctx.lang))
    else:
        ctx.state = {"stage": "idle"}
        ctx.say(t("goodbye", ctx.lang))
    ctx.decision.append(f"session ended by customer (stage was {stage})")


def _cancel_draft(ctx: Ctx) -> None:
    order = ctx.db.get(Order, ctx.state.get("draft_order_id") or 0)
    if order is not None and order.status == "new":
        order_svc.change_status(ctx.db, order, "cancelled", "customer", "customer cancelled before confirming")
    ctx.state = {"stage": "idle"}
    ctx.say(t("draft_cancelled", ctx.lang))


def _do_cancel(ctx: Ctx) -> None:
    order = ctx.db.get(Order, ctx.state.pop("cancel_order_id", 0) or 0)
    if order is None:
        ctx.say(t("no_active_order", ctx.lang))
        return
    if order.status == "confirmed":
        order_svc.change_status(ctx.db, order, "cancelled", "customer", "cancelled by customer in chat")  # restores stock
        order_svc.recompute_customer_balance(ctx.db, order.customer_id)
        notify(ctx.db, "info", f"Order #{order.id} cancelled by customer", order_svc.items_summary(order),
               link=f"/orders/{order.id}")
        ctx.say(t("cancel_done", ctx.lang, id=order.id))
    else:
        escalate(ctx.db, ctx.conv, "order_change", f"Customer wants to cancel order #{order.id} ({order.status}).",
                 order_id=order.id)
        ctx.say(t("too_late", ctx.lang, id=order.id))


def _propose_change(ctx: Ctx, order: Order, a: Analysis) -> None:
    if order.status != "confirmed":
        escalate(ctx.db, ctx.conv, "order_change", f"Change requested for order #{order.id} ({order.status}): "
                 f"{a.parse.to_json().get('items')}", message_id=ctx.msg.id, order_id=order.id)
        ctx.say(t("too_late", ctx.lang, id=order.id))
        return
    current = [{"product_id": i.product_id, "qty": i.qty, "variant": i.variant, "notes": i.notes} for i in order.items]
    new_items = [{"product_id": i.product_id, "qty": i.qty or 1, "variant": i.variant, "notes": i.notes} for i in a.parse.items]
    if a.intent == "add_to_order":
        for n in new_items:
            hit = next((c for c in current if c["product_id"] == n["product_id"] and c.get("variant") == n.get("variant")), None)
            if hit:
                hit["qty"] += n["qty"]
            else:
                current.append(n)
        proposed = current
    else:
        proposed = new_items
    ctx.state.update(stage="awaiting_change", change={"order_id": order.id, "items": proposed})
    lines = [t("change_readback", ctx.lang, id=order.id)]
    total = 0
    for it in proposed:
        p = ctx.db.get(Product, it["product_id"])
        price = order_svc.unit_price(p, it.get("variant"))
        total += int(round(price * it["qty"]))
        unit = f" {p.unit}" if p.unit in ("kg", "litre") else "×"
        v = f" ({it['variant']})" if it.get("variant") else ""
        lines.append(f"• {fmt_qty(it['qty'])}{unit} {p.name}{v} — {rupees(int(round(price * it['qty'])))}")
    lines.append(t("readback_total", ctx.lang, total=rupees(total + (order.delivery_fee_paisa or 0))))
    lines.append(t("confirm_prompt", ctx.lang))
    ctx.say("\n".join(lines), QUICK_YES_NO.get(ctx.lang))


def _apply_change(ctx: Ctx) -> None:
    ch = ctx.state.pop("change", None) or {}
    order = ctx.db.get(Order, ch.get("order_id") or 0)
    if order is None or order.status != "confirmed":
        if order is not None:
            escalate(ctx.db, ctx.conv, "order_change", f"Change for order #{order.id} arrived after it moved to {order.status}.",
                     order_id=order.id)
            ctx.say(t("too_late", ctx.lang, id=order.id))
        return
    inventory.restore_for_order(ctx.db, order)
    order_svc.set_items(ctx.db, order, ch["items"])
    ctx.db.flush()
    inventory.deduct_for_order(ctx.db, order)
    ctx.db.add(OrderEvent(order_id=order.id, from_status=order.status, to_status=order.status, actor="customer",
                          note="items changed in chat", business_id=order.business_id, is_demo=order.is_demo))
    order_svc.recompute_customer_balance(ctx.db, order.customer_id)
    notify(ctx.db, "info", f"Order #{order.id} changed by customer", order_svc.items_summary(order), link=f"/orders/{order.id}")
    ctx.say(t("change_done", ctx.lang, id=order.id))


# =============================================================================== answers from DB facts
def _status_reply(ctx: Ctx) -> None:
    order = order_svc.latest_active_order(ctx.db, ctx.customer.id)
    if order is None:
        ctx.say(t("no_active_order", ctx.lang))
        return
    lang = ctx.lang
    when_line = t("status_when", lang, when=fmt_when(to_local(order.deadline, ctx.biz), local_now(ctx.biz), lang)) if order.deadline else ""
    ctx.say(t("status_reply", lang, id=order.id, items=order_svc.items_summary(order),
              status=status_text(order.status, lang), when_line=when_line).strip())


def _product_line(p: Product) -> str:
    unit = f" / {p.unit}" if p.unit in ("kg", "litre", "dozen", "plate") else ""
    s = f"• {p.name}: {rupees(p.price_paisa)}{unit}"
    vs = [f"{v['name']} {rupees(p.price_paisa + int(v.get('price_delta_paisa', 0)))}" for v in (p.variants or [])]
    return s + (f" ({', '.join(vs)})" if vs else "")


def _send_catalog(ctx: Ctx) -> None:
    """FR-BOT-11 (hybrid): a generic 'show me your menu/products' request is a direct reply made
    of the catalog photos we have — one image message per product, captioned name + price. Only
    *specific/custom* photo requests escalate (ESCALATING_INTENTS['request_photo_or_media']).
    If no product has a photo on file, fall back to the text menu (still answerable from data)."""
    lang = ctx.lang
    prods = [p for p in _catalog(ctx) if (p.photo_uri or "").strip()]
    if not prods:
        all_prods = _catalog(ctx)[:20]
        ctx.say("\n".join([t("menu_head", lang)] + [_product_line(p) for p in all_prods] + [t("menu_tail", lang)]))
        ctx.decision.append("show_catalog: no photos on file -> text menu")
        return
    ctx.say(t("catalog_head", lang))
    for p in prods[:10]:  # keep the burst small; WhatsApp sends one image per message
        caption = _product_line(p)[2:] if _product_line(p).startswith("• ") else _product_line(p)
        ctx.replies.append(send_to_customer(ctx.db, ctx.conv, caption, sender="bot", media_url=p.photo_uri))
    ctx.say(t("menu_tail", lang))
    ctx.decision.append(f"show_catalog: sent {min(len(prods), 10)} catalog photo(s)")


def _answer_question(ctx: Ctx, a: Analysis, text: str) -> None:
    from app.nlp.normalize import normalize

    nt = normalize(text)
    lang = ctx.lang
    if a.parse.items:
        prods = [ctx.db.get(Product, i.product_id) for i in a.parse.items]
        ctx.say("\n".join([t("price_head", lang)] + [_product_line(p) for p in prods if p]))
        return
    if FEE_Q.search(nt):
        ctx.say(t("delivery_fee_info", lang, fee=rupees(ctx.biz.delivery_fee_paisa or 0)))
        return
    if HOURS_Q.search(nt):
        ctx.say(t("hours_info", lang, open=ctx.biz.opening_hour, close=ctx.biz.closing_hour))
        return
    if MENU_Q.search(nt) or re.search(r"\b(price|prices|rate|rates)\b|قیمت", nt):
        prods = _catalog(ctx)[:20]
        ctx.say("\n".join([t("menu_head", lang)] + [_product_line(p) for p in prods] + [t("menu_tail", lang)]))
        return
    if a.parse.unknown_items:
        _unknown_items(ctx, a.parse.unknown_items)
        return
    escalate(ctx.db, ctx.conv, "unanswerable", f"\"{text[:300]}\"", message_id=ctx.msg.id)
    ctx.say(t("escalated", lang))


def _unknown_items(ctx: Ctx, names: list[str]) -> None:
    escalate(ctx.db, ctx.conv, "unknown_item", f"Asked for items not in catalog: {', '.join(names)}",
             message_id=ctx.msg.id)
    ctx.decision.append(f"unknown items escalated: {names}")
    ctx.prefix.append(t("unknown_items", ctx.lang, items=", ".join(names)))
    if not ctx.state.get("stage") or ctx.state.get("stage") == "idle":
        # nothing else will be said if there are no known items
        if not (ctx.state.get("draft") or {}).get("items"):
            msg = "\n".join(ctx.prefix)
            ctx.prefix = []
            ctx.replies.append(send_to_customer(ctx.db, ctx.conv, msg, sender="bot"))


def _reprompt(ctx: Ctx) -> None:
    """After a language switch, repeat the open question in the new language."""
    stage = ctx.state.get("stage")
    if stage == "awaiting_confirmation" and ctx.state.get("draft_order_id"):
        order = ctx.db.get(Order, ctx.state["draft_order_id"])
        if order and order.status == "new":
            _read_back(ctx, order=order)
    elif stage == "collecting":
        _next_step(ctx)
