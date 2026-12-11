"""Customer-facing reply templates in English, Roman Urdu and Urdu script (FR-BOT-9, FR-BOT-19,
NFR-USE-3). Every price, item and status in a reply is filled from the database, never invented.
"""
from __future__ import annotations

from datetime import datetime

T: dict[str, dict[str, str]] = {
    "ask_language": {
        "all": "Assalam o alaikum! Aap Urdu mein baat karna chahenge ya English mein?\nWould you like to chat in Urdu or English?",
    },
    "lang_set": {
        "en": "Great, we'll chat in English. 😊",
        "ur_roman": "Theek hai, hum Urdu mein baat karenge. 😊",
        "ur_script": "ٹھیک ہے، ہم اردو میں بات کریں گے۔ 😊",
    },
    "lang_inferred": {
        "en": "(I'll reply in English. Urdu chahiye to bata dein.)",
        "ur_roman": "(Main Roman Urdu mein jawab de raha hoon, English chahiye to bata dein.)",
        "ur_script": "(میں اردو میں جواب دے رہا ہوں، انگریزی چاہیے تو بتا دیں۔)",
    },
    "greeting": {
        "en": "Welcome to {biz}! What would you like to order? Type \"menu\" to see what we have.",
        "ur_roman": "Walaikum assalam! {biz} mein khush aamdeed. Kya order karna chahenge? Menu dekhne ke liye \"menu\" likhein.",
        "ur_script": "وعلیکم السلام! {biz} میں خوش آمدید۔ کیا آرڈر کرنا چاہیں گے؟ مینو کے لیے \"مینو\" لکھیں۔",
    },
    "ask_items": {
        "en": "What would you like to order?",
        "ur_roman": "Aap kya order karna chahenge?",
        "ur_script": "آپ کیا آرڈر کرنا چاہیں گے؟",
    },
    "ask_qty": {
        "en": "How many {item} would you like?",
        "ur_roman": "{item} kitne chahiye?",
        "ur_script": "{item} کتنے چاہییں؟",
    },
    "ask_fulfilment": {
        "en": "Delivery or pickup?",
        "ur_roman": "Delivery chahiye ya pickup karenge?",
        "ur_script": "ڈیلیوری چاہیے یا خود لینے آئیں گے؟",
    },
    "ask_address": {
        "en": "Please share the delivery address.",
        "ur_roman": "Delivery ka address bata dein please.",
        "ur_script": "براہ کرم ڈیلیوری کا پتہ بتا دیں۔",
    },
    "ask_deadline": {
        "en": "When do you need it? (e.g. today 8 pm, tomorrow 5 pm)",
        "ur_roman": "Kab tak chahiye? (jaise aaj raat 8 baje, kal shaam 5 baje)",
        "ur_script": "کب تک چاہیے؟ (جیسے آج رات 8 بجے، کل شام 5 بجے)",
    },
    "ask_deadline_again": {
        "en": "Sorry, I didn't get the time. Please write it like \"tomorrow 5 pm\".",
        "ur_roman": "Maazrat, waqt samajh nahi aaya. Aise likhein: \"kal shaam 5 baje\".",
        "ur_script": "معذرت، وقت سمجھ نہیں آیا۔ ایسے لکھیں: \"کل شام 5 بجے\"۔",
    },
    "deadline_past": {
        "en": "That time has already passed. When do you need it? (e.g. tomorrow 5 pm)",
        "ur_roman": "Yeh waqt guzar chuka hai. Kab tak chahiye? (jaise kal shaam 5 baje)",
        "ur_script": "یہ وقت گزر چکا ہے۔ کب تک چاہیے؟ (جیسے کل شام 5 بجے)",
    },
    "readback_head": {"en": "Your order:", "ur_roman": "Aapka order:", "ur_script": "آپ کا آرڈر:"},
    "readback_total": {"en": "Total: {total}", "ur_roman": "Total: {total}", "ur_script": "کل رقم: {total}"},
    "readback_delivery_fee": {"en": "Delivery fee: {fee}", "ur_roman": "Delivery charges: {fee}", "ur_script": "ڈیلیوری چارجز: {fee}"},
    "readback_deadline": {"en": "When: {when}", "ur_roman": "Waqt: {when}", "ur_script": "وقت: {when}"},
    "readback_delivery": {"en": "Delivery to: {address}", "ur_roman": "Delivery: {address}", "ur_script": "ڈیلیوری: {address}"},
    "readback_pickup": {"en": "Pickup", "ur_roman": "Pickup (aap khud lenge)", "ur_script": "پک اپ (آپ خود لیں گے)"},
    "readback_dine_in": {"en": "Dine-in, table {table}", "ur_roman": "Dine-in, table {table}", "ur_script": "ڈائن اِن، ٹیبل {table}"},
    "readback_message": {"en": "Message on cake: \"{msg}\"", "ur_roman": "Cake par likhna: \"{msg}\"", "ur_script": "کیک پر لکھنا: \"{msg}\""},
    "readback_notes": {"en": "Notes: {notes}", "ur_roman": "Hidayat: {notes}", "ur_script": "ہدایات: {notes}"},
    "pay_advance": {
        "en": "Payment: {pct}% advance ({amount}) to confirm, rest on {when}. {instructions}",
        "ur_roman": "Payment: {pct}% advance ({amount}) confirm karne ke liye, baqi {when} par. {instructions}",
        "ur_script": "ادائیگی: کنفرم کرنے کے لیے {pct}% ایڈوانس ({amount})، باقی {when} پر۔ {instructions}",
    },
    "pay_cod": {
        "en": "Payment: cash on {when}. {instructions}",
        "ur_roman": "Payment: {when} par cash. {instructions}",
        "ur_script": "ادائیگی: {when} پر نقد۔ {instructions}",
    },
    "pay_when_delivery": {"en": "delivery", "ur_roman": "delivery", "ur_script": "ڈیلیوری"},
    "pay_when_pickup": {"en": "pickup", "ur_roman": "pickup", "ur_script": "پک اپ"},
    "confirm_prompt": {
        "en": "Reply \"yes\" to confirm or \"no\" to change something.",
        "ur_roman": "Confirm karne ke liye \"ha\" likhein, kuch badalna ho to \"nahi\".",
        "ur_script": "کنفرم کرنے کے لیے \"جی\" لکھیں، کچھ بدلنا ہو تو \"نہیں\"۔",
    },
    "confirmed": {
        "en": "Thank you! Order #{id} is confirmed for {when}. We'll keep you posted.",
        "ur_roman": "Shukriya! Order #{id} confirm ho gaya, {when} ke liye. Hum aap ko update dete rahenge.",
        "ur_script": "شکریہ! آرڈر نمبر {id} کنفرم ہو گیا، {when} کے لیے۔ ہم آپ کو اپڈیٹ دیتے رہیں گے۔",
    },
    "ask_what_change": {
        "en": "No problem. What would you like to change? You can send the corrected order.",
        "ur_roman": "Koi masla nahi. Kya change karna hai? Sahi order dobara likh dein.",
        "ur_script": "کوئی مسئلہ نہیں۔ کیا تبدیل کرنا ہے؟ درست آرڈر دوبارہ لکھ دیں۔",
    },
    "draft_cancelled": {
        "en": "Okay, I've cancelled this order. Message us anytime to order again. Allah Hafiz! 👋",
        "ur_roman": "Theek hai, yeh order cancel kar diya. Jab chahein dobara order kar sakte hain. Allah Hafiz! 👋",
        "ur_script": "ٹھیک ہے، یہ آرڈر منسوخ کر دیا۔ جب چاہیں دوبارہ آرڈر کر سکتے ہیں۔ اللہ حافظ! 👋",
    },
    "escalated": {
        "en": "Thanks! I've passed this to the owner, who will reply to you shortly.",
        "ur_roman": "Shukriya! Maine owner ko bata diya hai, woh jald aap ko jawab denge.",
        "ur_script": "شکریہ! میں نے مالک کو بتا دیا ہے، وہ جلد آپ کو جواب دیں گے۔",
    },
    "escalated_photo": {
        "en": "I've asked the owner to send you photos. They'll reply shortly.",
        "ur_roman": "Maine owner se pics bhejne ka keh diya hai, woh jald jawab denge.",
        "ur_script": "میں نے مالک سے تصاویر بھیجنے کا کہہ دیا ہے، وہ جلد جواب دیں گے۔",
    },
    "escalated_complaint": {
        "en": "I'm really sorry about this. I've informed the owner, who will contact you shortly.",
        "ur_roman": "Hamein afsos hai. Maine owner ko bata diya hai, woh jald aap se rabta karenge.",
        "ur_script": "ہمیں افسوس ہے۔ میں نے مالک کو بتا دیا ہے، وہ جلد آپ سے رابطہ کریں گے۔",
    },
    "unknown_items": {
        "en": "{items} isn't on our menu; I've asked the owner, who will reply shortly.",
        "ur_roman": "{items} hamare menu mein nahi hai; maine owner se pooch liya hai, woh jald batayenge.",
        "ur_script": "{items} ہمارے مینو میں نہیں ہے؛ میں نے مالک سے پوچھ لیا ہے، وہ جلد بتائیں گے۔",
    },
    "status_reply": {
        "en": "Order #{id} ({items}) is {status}. {when_line}",
        "ur_roman": "Order #{id} ({items}) abhi {status} hai. {when_line}",
        "ur_script": "آرڈر نمبر {id} ({items}) ابھی {status} ہے۔ {when_line}",
    },
    "status_when": {"en": "Due: {when}.", "ur_roman": "Waqt: {when}.", "ur_script": "وقت: {when}۔"},
    "payment_received": {
        "en": "Thanks! Got your payment screenshot for order #{id} 🧾. The owner will confirm it shortly.",
        "ur_roman": "Shukriya! Order #{id} ki payment ka screenshot mil gaya 🧾. Owner jald confirm kar denge.",
        "ur_script": "شکریہ! آرڈر #{id} کی ادائیگی کا اسکرین شاٹ مل گیا 🧾۔ مالک جلد تصدیق کر دیں گے۔",
    },
    "ref_photo_saved": {
        "en": "Got your reference photo 📷, I've attached it to your order for the baker.",
        "ur_roman": "Reference photo mil gayi 📷, aapke order ke saath laga di hai.",
        "ur_script": "ریفرنس تصویر مل گئی 📷، آپ کے آرڈر کے ساتھ لگا دی ہے۔",
    },
    "readback_ref_photo": {
        "en": "Reference photo: attached ✓",
        "ur_roman": "Reference photo: lag gayi ✓",
        "ur_script": "ریفرنس تصویر: لگا دی گئی ✓",
    },
    "goodbye": {
        "en": "No problem! Message us anytime you'd like to order. Allah Hafiz! 👋",
        "ur_roman": "Koi baat nahi! Jab bhi order karna ho, message kar dein. Allah Hafiz! 👋",
        "ur_script": "کوئی بات نہیں! جب بھی آرڈر کرنا ہو، میسج کر دیں۔ اللہ حافظ! 👋",
    },
    "goodbye_draft": {
        "en": "No problem, I've cleared this order. Message us anytime you'd like to order. Allah Hafiz! 👋",
        "ur_roman": "Koi baat nahi, yeh order khatam kar diya. Jab bhi order karna ho, message kar dein. Allah Hafiz! 👋",
        "ur_script": "کوئی بات نہیں، یہ آرڈر ختم کر دیا۔ جب بھی آرڈر کرنا ہو، میسج کر دیں۔ اللہ حافظ! 👋",
    },
    "goodbye_kept": {
        "en": "Okay, your order stays as it is. Allah Hafiz! 👋",
        "ur_roman": "Theek hai, aapka order waisa hi rahega. Allah Hafiz! 👋",
        "ur_script": "ٹھیک ہے، آپ کا آرڈر ویسا ہی رہے گا۔ اللہ حافظ! 👋",
    },
    "nothing_to_cancel": {
        "en": "You don't have an active order to cancel, so there's nothing to do. Message us anytime you'd like to order. Allah Hafiz! 👋",
        "ur_roman": "Aapka koi active order nahi hai jo cancel karna ho. Jab bhi order karna ho, message kar dein. Allah Hafiz! 👋",
        "ur_script": "آپ کا کوئی فعال آرڈر نہیں جسے منسوخ کیا جائے۔ جب بھی آرڈر کرنا ہو، میسج کر دیں۔ اللہ حافظ! 👋",
    },
    "no_active_order": {
        "en": "I couldn't find an active order for you. Would you like to place one?",
        "ur_roman": "Aapka koi active order nahi mila. Kya naya order karna chahenge?",
        "ur_script": "آپ کا کوئی فعال آرڈر نہیں ملا۔ کیا نیا آرڈر کرنا چاہیں گے؟",
    },
    "pending_confirmation": {
        "en": "Your order isn't confirmed yet. Please reply \"yes\" to confirm it.",
        "ur_roman": "Aapka order abhi confirm nahi hua. Confirm karne ke liye \"ha\" likhein.",
        "ur_script": "آپ کا آرڈر ابھی کنفرم نہیں ہوا۔ کنفرم کرنے کے لیے \"جی\" لکھیں۔",
    },
    "catalog_head": {
        "en": "Sure! Here's what we have — take a look:",
        "ur_roman": "Zaroor! Yeh hai hamara menu, dekh lijiye:",
        "ur_script": "ضرور! یہ ہے ہمارا مینو، دیکھ لیجیے:",
    },
    "price_head": {"en": "Here are our prices:", "ur_roman": "Hamari prices:", "ur_script": "ہماری قیمتیں:"},
    "menu_head": {"en": "Our menu:", "ur_roman": "Hamara menu:", "ur_script": "ہمارا مینو:"},
    "menu_tail": {
        "en": "What would you like to order?",
        "ur_roman": "Kya order karna chahenge?",
        "ur_script": "کیا آرڈر کرنا چاہیں گے؟",
    },
    "delivery_fee_info": {
        "en": "Delivery charges are {fee}.",
        "ur_roman": "Delivery charges {fee} hain.",
        "ur_script": "ڈیلیوری چارجز {fee} ہیں۔",
    },
    "hours_info": {
        "en": "We take orders from {open}:00 to {close}:00.",
        "ur_roman": "Hum {open}:00 se {close}:00 baje tak orders lete hain.",
        "ur_script": "ہم {open}:00 سے {close}:00 بجے تک آرڈر لیتے ہیں۔",
    },
    "capacity_full": {
        "en": "Sorry, we're fully booked for {when}. The next available time is {next}. Is that okay? (yes/no)",
        "ur_roman": "Maazrat, {when} ki booking full hai. Agla available waqt {next} hai. Kya yeh theek hai? (ha/nahi)",
        "ur_script": "معذرت، {when} کی بکنگ مکمل ہے۔ اگلا دستیاب وقت {next} ہے۔ کیا یہ ٹھیک ہے؟ (جی/نہیں)",
    },
    "capacity_none": {
        "en": "Sorry, we're fully booked for the next two weeks. The owner will contact you.",
        "ur_roman": "Maazrat, agle do hafte booking full hai. Owner aap se rabta karenge.",
        "ur_script": "معذرت، اگلے دو ہفتے بکنگ مکمل ہے۔ مالک آپ سے رابطہ کریں گے۔",
    },
    "cancel_confirm_q": {
        "en": "Do you want to cancel order #{id} ({items})? (yes/no)",
        "ur_roman": "Kya aap order #{id} ({items}) cancel karna chahte hain? (ha/nahi)",
        "ur_script": "کیا آپ آرڈر نمبر {id} ({items}) منسوخ کرنا چاہتے ہیں؟ (جی/نہیں)",
    },
    "cancel_done": {
        "en": "Order #{id} has been cancelled.",
        "ur_roman": "Order #{id} cancel ho gaya hai.",
        "ur_script": "آرڈر نمبر {id} منسوخ ہو گیا ہے۔",
    },
    "cancel_kept": {
        "en": "Okay, your order stays as it is.",
        "ur_roman": "Theek hai, aapka order waisa hi rahega.",
        "ur_script": "ٹھیک ہے، آپ کا آرڈر ویسا ہی رہے گا۔",
    },
    "change_readback": {
        "en": "Updated order #{id}:",
        "ur_roman": "Order #{id} ki nayi tafseel:",
        "ur_script": "آرڈر نمبر {id} کی نئی تفصیل:",
    },
    "change_done": {
        "en": "Done! Order #{id} has been updated.",
        "ur_roman": "Ho gaya! Order #{id} update kar diya.",
        "ur_script": "ہو گیا! آرڈر نمبر {id} اپڈیٹ کر دیا۔",
    },
    "too_late": {
        "en": "Order #{id} is already being prepared, so I've asked the owner to help. They'll reply shortly.",
        "ur_roman": "Order #{id} ki tayyari shuru ho chuki hai, is liye maine owner ko bata diya hai. Woh jald jawab denge.",
        "ur_script": "آرڈر نمبر {id} کی تیاری شروع ہو چکی ہے، اس لیے میں نے مالک کو بتا دیا ہے۔ وہ جلد جواب دیں گے۔",
    },
    "thanks_reply": {
        "en": "You're welcome! 😊",
        "ur_roman": "Aap ka bhi shukriya! 😊",
        "ur_script": "آپ کا بھی شکریہ! 😊",
    },
    "voice_failed": {
        "en": "Sorry, I couldn't understand the voice note. Could you please type your message?",
        "ur_roman": "Maazrat, voice note samajh nahi aaya. Please apna message likh kar bhej dein.",
        "ur_script": "معذرت، وائس نوٹ سمجھ نہیں آیا۔ براہ کرم اپنا پیغام لکھ کر بھیج دیں۔",
    },
    "status_update": {
        "en": "Update on order #{id}: {status}.",
        "ur_roman": "Order #{id} ka update: {status}.",
        "ur_script": "آرڈر نمبر {id} کی اپڈیٹ: {status}۔",
    },
}

STATUS_TEXT = {
    "new": {"en": "awaiting your confirmation", "ur_roman": "confirmation ka intezar", "ur_script": "کنفرمیشن کا انتظار"},
    "confirmed": {"en": "confirmed", "ur_roman": "confirm", "ur_script": "کنفرم"},
    "in_production": {"en": "being prepared", "ur_roman": "tayyar ho raha", "ur_script": "تیار ہو رہا"},
    "ready": {"en": "ready", "ur_roman": "tayyar", "ur_script": "تیار"},
    "out_for_delivery": {"en": "out for delivery", "ur_roman": "raste mein (delivery par)", "ur_script": "راستے میں"},
    "delivered": {"en": "delivered", "ur_roman": "deliver ho chuka", "ur_script": "پہنچ چکا"},
    "cancelled": {"en": "cancelled", "ur_roman": "cancel", "ur_script": "منسوخ"},
}

QUICK_LANG = ["Urdu", "English"]
QUICK_YES_NO = {"en": ["Yes", "No"], "ur_roman": ["Ha", "Nahi"], "ur_script": ["جی", "نہیں"]}
QUICK_FULFIL = {"en": ["Delivery", "Pickup"], "ur_roman": ["Delivery", "Pickup"], "ur_script": ["ڈیلیوری", "پک اپ"]}

DAY_REL = {
    0: {"en": "today", "ur_roman": "aaj", "ur_script": "آج"},
    1: {"en": "tomorrow", "ur_roman": "kal", "ur_script": "کل"},
}


def t(key: str, lang: str, **kw) -> str:
    entry = T[key]
    s = entry.get(lang) or entry.get("all") or entry.get("en")
    return s.format(**kw)


def status_text(status: str, lang: str) -> str:
    return STATUS_TEXT.get(status, {}).get(lang, status)


def fmt_when(dt_local: datetime, now_local: datetime, lang: str) -> str:
    """Local aware datetime -> 'tomorrow (Sat 12 Dec), 5:00 PM'."""
    delta = (dt_local.date() - now_local.date()).days
    clock = dt_local.strftime("%I:%M %p").lstrip("0")
    day = dt_local.strftime("%a %d %b")
    rel = DAY_REL.get(delta, {}).get(lang)
    return f"{rel} ({day}), {clock}" if rel else f"{day}, {clock}"
