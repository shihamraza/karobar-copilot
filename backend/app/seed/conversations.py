"""Demo chat threads (FR-DEMO-1, FR-DEMO-3): past conversations in English, Roman Urdu and Urdu
script for the seeded customers, so the inbox, thread view and debug panel have data before the
live demo. Static messages (the bot is not run), all flagged is_demo. Includes one open photo
escalation and one paused (owner takeover) thread for the inbox markers (FR-APP-9).
"""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import utcnow
from app.models import Conversation, Customer, Escalation, Message, Order

# preset -> (item phrase per script, product name)
ITEMS = {
    "home_bakery": {"roman": "2 dozen cupcakes", "en": "2 brownies", "ur": "ایک کلو پائن ایپل کیک", "name": "Cupcake"},
    "restaurant": {"roman": "2 chicken biryani", "en": "1 mutton karahi full", "ur": "دو چکن بریانی", "name": "Chicken Biryani"},
}

# (handle, language_preference, thread). Each message: (direction, sender, text, detected_language, intent, confidence)
THREADS = {
    "+920000000101": [  # Sana: Roman Urdu, status question
        ("in", "customer", "Assalam o alaikum, mera order kahan hai?", "ur_roman", "order_status", 0.9),
        ("out", "bot", "Order #{order} ({items}) abhi deliver ho chuka hai. Shukriya!", None, None, None),
        ("in", "customer", "shukriya bhai", "ur_roman", "thanks", 0.9),
        ("out", "bot", "Aap ka bhi shukriya! 😊", None, None, None),
    ],
    "+920000000102": [  # Bilal: English, price question
        ("in", "customer", "Hi, how much is {en_item}?", "en", "product_question", 0.9),
        ("out", "bot", "Here are our prices: see the menu below. What would you like to order?", None, None, None),
        ("in", "customer", "Thanks, I'll order tomorrow", "en", "thanks", 0.9),
        ("out", "bot", "You're welcome! 😊", None, None, None),
    ],
    "+920000000103": [  # Ayesha: Urdu script
        ("in", "customer", "السلام علیکم، {ur_item} کا آرڈر کب تک ملے گا؟", "ur_script", "order_status", 0.9),
        ("out", "bot", "آرڈر نمبر {order} ابھی پہنچ چکا ہے۔ شکریہ!", None, None, None),
    ],
    "+920000000104": [  # Hamza: Roman Urdu, photo request -> open escalation
        ("in", "customer", "bhai {roman_item} ka order dena hai, pehle pic bhej dein", "ur_roman", "request_photo_or_media", 0.9),
        ("out", "bot", "Maine owner se pics bhejne ka keh diya hai, woh jald jawab denge.", None, None, None),
    ],
    "+920000000105": [  # Zara: English, complaint -> owner took over (paused)
        ("in", "customer", "My last order was late and cold 😞", "en", "complaint", 0.9),
        ("out", "bot", "I'm really sorry about this. I've informed the owner, who will contact you shortly.", None, None, None),
        ("out", "owner", "Hi Zara, really sorry! We'll add a free dessert to your next order.", None, None, None),
        ("in", "customer", "Okay thank you", "en", "thanks", 0.9),
    ],
}


def generate(db: Session, preset: str) -> int:
    items = ITEMS.get(preset, ITEMS["home_bakery"])
    made = 0
    base = utcnow() - timedelta(hours=20)
    for n, (handle, thread) in enumerate(THREADS.items()):
        cust = db.scalar(select(Customer).where(Customer.phone_or_handle == handle))
        if cust is None:
            continue
        last = db.scalar(select(Order).where(Order.customer_id == cust.id, Order.status == "delivered")
                         .order_by(Order.id.desc()))
        fill = {"order": last.id if last else 1, "items": items["name"], "en_item": items["en"],
                "ur_item": items["ur"], "roman_item": items["roman"]}
        conv = Conversation(customer_id=cust.id, channel=cust.channel, business_id=cust.business_id, is_demo=True,
                            language_state="set" if cust.language_preference != "unset" else "unknown",
                            state={"stage": "idle"}, bot_paused=(handle == "+920000000105"))
        db.add(conv)
        db.flush()
        at = base + timedelta(hours=n * 3)
        first_in = None
        for i, (direction, sender, text, lang, intent, conf) in enumerate(thread):
            m = Message(conversation_id=conv.id, direction=direction, sender=sender, text=text.format(**fill),
                        detected_language=lang, intent=intent, confidence=conf, parser="rules" if intent else None,
                        extracted={"decision": ["seeded demo thread"]} if intent else None,
                        at=at + timedelta(minutes=2 * i), business_id=cust.business_id, is_demo=True)
            db.add(m)
            db.flush()
            first_in = first_in or (m if direction == "in" else None)
        conv.last_message_at = at + timedelta(minutes=2 * len(thread))
        conv.unread_count = 1 if thread[-1][0] == "in" else 0
        if handle == "+920000000104" and first_in:
            db.add(Escalation(conversation_id=conv.id, customer_id=cust.id, message_id=first_in.id,
                              reason="photo_request", summary=f"\"{first_in.text}\"", business_id=cust.business_id,
                              is_demo=True, created_at=at))
        made += 1
    db.flush()
    return made
