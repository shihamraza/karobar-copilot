// Mock-mode conversation bot: a small rule-based parser standing in for the model.
// Pure and deterministic so the simulator, the tests and the demo behave the same every time.
import type { Fulfilment } from "./orders";

export type Lang = "en" | "roman" | "urdu";
export type BotProduct = {
  id: string;
  name: string;
  aliases: string[];
  price: number;
  cost: number;
  variants: { name: string; delta: number }[];
};
export type DraftItem = {
  productId: string;
  name: string;
  qty: number;
  variant: string | null;
  notes: string | null;
  unitPrice: number;
  unitCost: number;
};
export type Draft = {
  items: DraftItem[];
  fulfilment: Fulfilment | null;
  address: string | null;
  deadline: string | null;
};
export type Conv = { lang: Lang | "unset"; awaiting: null | "lang" | "confirm"; draft: Draft | null };
export type EscalationReason =
  | "photo_request"
  | "discount_request"
  | "complaint"
  | "refund_request"
  | "unknown_item"
  | "low_confidence";
export type BotMeta = { language: string; intent: string; confidence: number; extracted: string };
export type BotResult = {
  reply: string;
  conv: Conv;
  meta: BotMeta;
  order: Draft | null;
  escalate: { reason: EscalationReason; summary: string } | null;
};

export const emptyConv = (): Conv => ({ lang: "unset", awaiting: null, draft: null });

const NUM: Record<string, number> = {
  ek: 1, aik: 1, one: 1, a: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4, four: 4,
  paanch: 5, panch: 5, five: 5, chay: 6, six: 6, saat: 7, aath: 8, das: 10, ten: 10,
  aadha: 0.5, adha: 0.5, derh: 1.5, dhai: 2.5, darjan: 12, dozen: 12,
  "ایک": 1, "دو": 2, "تین": 3, "چار": 4, "پانچ": 5, "چھ": 6, "دس": 10, "آدھا": 0.5, "ڈیڑھ": 1.5, "ڈھائی": 2.5, "درجن": 12,
};
const ROMAN = /\b(hai|hain|chahiye|aur|ek|kal|aaj|bhej|kahan|mera|ji|bhai|tak|baje|mein|dein|karna|theek|haan|nahi|parson|shaam|raat|likhna|mil)\b/;
const URDU = /[\u0600-\u06FF]/;

const T = {
  askLang: "Assalam o alaikum! Aap Urdu mein baat karna chahenge ya English mein? / Would you like to chat in Urdu or English?",
  soft: ["", "Main Roman Urdu mein jawab de raha hoon, English chahiye to bata dein. ", "میں اردو میں جواب دے رہا ہوں، انگلش چاہیے تو بتا دیں۔ "],
  switched: ["Sure, I'll reply in English from now on.", "Theek hai, ab se Urdu mein baat karte hain.", "ٹھیک ہے، اب سے اردو میں بات کرتے ہیں۔"],
  askItems: ["What would you like to order?", "Aap kya order karna chahenge?", "آپ کیا آرڈر کرنا چاہیں گے؟"],
  askFulfil: ["Delivery or pickup?", "Delivery chahiye ya khud pickup karenge?", "ڈیلیوری چاہیے یا خود لے جائیں گے؟"],
  askAddress: ["What is the delivery address?", "Delivery ka address bata dein?", "ڈیلیوری کا پتہ بتا دیں؟"],
  askDeadline: ["When do you need it?", "Kab tak chahiye?", "کب تک چاہیے؟"],
  head: ["Here is your order:", "Aap ka order yeh hai:", "آپ کا آرڈر یہ ہے:"],
  total: ["Total", "Total", "کل رقم"],
  by: ["Needed by", "Kab tak", "کب تک"],
  pay: ["Payment: cash on delivery or bank transfer. Shall I confirm?", "Payment: cash on delivery ya bank transfer. Confirm kar doon?", "ادائیگی: کیش آن ڈیلیوری یا بینک ٹرانسفر۔ کنفرم کر دوں؟"],
  confirmed: ["Confirmed! Your order number is {id}. Thank you.", "Confirm ho gaya! Aap ka order number {id} hai. Shukriya.", "کنفرم ہو گیا! آپ کا آرڈر نمبر {id} ہے۔ شکریہ۔"],
  escalated: ["I've passed this to the owner, who will reply shortly.", "Main ne owner ko bata diya hai, woh jald jawab denge.", "میں نے مالک کو بتا دیا ہے، وہ جلد جواب دیں گے۔"],
  noOrder: ["I can't find an open order for you yet.", "Abhi aap ka koi order nahi mila.", "ابھی آپ کا کوئی آرڈر نہیں ملا۔"],
  status: ["Your order status: ", "Aap ke order ka status: ", "آپ کے آرڈر کی صورتحال: "],
  dropped: ["No problem, I've dropped that draft.", "Theek hai, order cancel kar diya.", "ٹھیک ہے، آرڈر منسوخ کر دیا۔"],
} as const;
const pick = (v: readonly [string, string, string], lang: Lang) => v[lang === "en" ? 0 : lang === "roman" ? 1 : 2];

function detect(text: string): Lang | null {
  if (URDU.test(text)) return "urdu";
  if (ROMAN.test(text.toLowerCase())) return "roman";
  return /[a-z]{3,}/i.test(text) ? "en" : null;
}

const DAY = 86_400_000;
const PKT = 5 * 3_600_000;
function parseDeadline(text: string, now: Date): { iso: string; rest: string } | null {
  let rest = text;
  let day: number | null = null;
  const dayM = rest.match(/\b(parson|day after tomorrow)\b|پرسوں/) ? 2 : rest.match(/\b(kal|tomorrow)\b|کل/) ? 1 : rest.match(/\b(aaj|today|tonight|abhi)\b|آج/) ? 0 : null;
  if (dayM !== null) day = dayM;
  const pmWord = /\b(shaam|raat|pm|evening|tonight|night|dopahar)\b|شام|رات/.test(rest);
  const amWord = /\b(subah|am|morning)\b|صبح/.test(rest);
  let hour: number | null = null;
  const m = rest.match(/(\d{1,2})(?::(\d\d))?\s*(baje|pm|am|o'?clock|بجے)(?=\s|$|[,.])/) ?? rest.match(/(?:\b(?:shaam|raat|subah|dopahar|by|at)|رات|شام)\s*(\d{1,2})(?::(\d\d))?(?=\s|$|,)/);
  let mins = 0;
  if (m && m[1]) {
    hour = Number(m[1]);
    mins = m[2] ? Number(m[2]) : 0;
    if (hour < 12 && (pmWord || (!amWord && hour < 8))) hour += 12;
    rest = rest.replace(m[0], " ");
  } else if (day !== null && /\b(raat|tonight|night)\b|رات/.test(rest)) hour = 21;
  else if (day !== null && /\b(shaam|evening)\b|شام/.test(rest)) hour = 18;
  else if (day !== null && amWord) hour = 10;
  if (day === null && hour === null) return null;
  const start = Math.floor((now.getTime() + PKT) / DAY) * DAY - PKT;
  let ts = start + (day ?? 0) * DAY + (hour ?? 18) * 3_600_000 + mins * 60_000;
  if (day === null && ts < now.getTime()) ts += DAY;
  rest = rest.replace(/\b(parson|kal|tomorrow|aaj|today|tonight|shaam|raat|subah|tak|by)\b|آج|کل|پرسوں|شام|رات|تک/g, " ");
  return { iso: new Date(ts).toISOString(), rest };
}

function extractItems(text: string, products: BotProduct[], original: string): DraftItem[] {
  const note = original.match(/upar (.+?) likh/i) ?? original.match(/write (.+?) on/i) ?? original.match(/اوپر (.+?) لکھ/);
  let work = " " + text.toLowerCase().replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))) + " ";
  if (note) work = work.replace(note[0].toLowerCase(), " ");
  const pairs = products
    .flatMap((p) => [p.name, ...p.aliases].map((a) => ({ p, a: a.toLowerCase() })))
    .sort((x, y) => y.a.length - x.a.length);
  const found: { p: BotProduct; idx: number }[] = [];
  for (const { p, a } of pairs) {
    if (found.some((f) => f.p.id === p.id)) continue;
    const idx = work.indexOf(a);
    if (idx < 0) continue;
    // Mask the match, keeping string length, so shorter aliases cannot match inside it.
    work = work.slice(0, idx) + "§".repeat(a.length) + work.slice(idx + a.length);
    found.push({ p, idx });
  }
  found.sort((x, y) => x.idx - y.idx);
  return found.map(({ p, idx }) => {
    const before = work.slice(0, idx).split(/[\s,]+/).filter(Boolean).slice(-4).reverse();
    let qty = 1;
    for (let i = 0; i < before.length; i++) {
      const tok = before[i] ?? "";
      if (tok.includes("§")) break;
      const n = /^\d+(\.\d+)?$/.test(tok) ? Number(tok) : NUM[tok];
      if (n !== undefined) {
        const unit = before[i - 1] ?? "";
        qty = /^(litre|liter|ltr|l|لیٹر)$/.test(unit) ? 1 : n;
        break;
      }
    }
    const after = work.slice(idx).replace(/^§+/, "").trim().split(/[\s,]+/)[0] ?? "";
    const variant = p.variants.find((v) => v.name === after) ?? null;
    return {
      productId: p.id,
      name: p.name,
      qty,
      variant: variant ? variant.name : null,
      notes: note?.[1] && /cake|کیک/i.test(p.name) ? `Message on cake: ${note[1].trim()}` : null,
      unitPrice: p.price + (variant?.delta ?? 0),
      unitCost: p.cost,
    };
  });
}

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi" }).format(new Date(iso));
export const draftTotal = (d: Draft) => d.items.reduce((s, i) => s + i.unitPrice * i.qty, 0);

export function runBot(text: string, prev: Conv, products: BotProduct[], now: Date, statusText: string | null): BotResult {
  const lower = text.toLowerCase();
  const seen = detect(text);
  const conv: Conv = { ...prev, draft: prev.draft ? { ...prev.draft, items: [...prev.draft.items] } : null };
  const language = seen === "urdu" ? "Urdu script" : seen === "roman" ? "Roman Urdu" : "English";
  const out = (reply: string, intent: string, confidence: number, extracted = "", extra: Partial<BotResult> = {}): BotResult => ({
    reply, conv, meta: { language, intent, confidence, extracted }, order: null, escalate: null, ...extra,
  });

  // Language switch, or the answer to the one-time language question.
  const wantsEn = /\benglish\b|انگلش|انگریزی/.test(lower);
  const wantsUr = /\burdu\b|اردو/.test(lower);
  if ((wantsEn || wantsUr) && (conv.awaiting === "lang" || lower.split(/\s+/).length <= 5)) {
    conv.lang = wantsEn ? "en" : seen === "urdu" ? "urdu" : "roman";
    conv.awaiting = conv.draft ? conv.awaiting === "lang" ? null : conv.awaiting : null;
    const l = conv.lang;
    return out(`${pick(T.switched, l)} ${conv.draft ? "" : pick(T.askItems, l)}`.trim(), "language_switch", 0.95, `language_preference: ${l}`);
  }

  let soft = "";
  if (conv.lang === "unset") {
    const clear = seen === "urdu" || (seen === "roman" && lower.split(/\s+/).length > 3) || (seen === "en" && lower.split(/\s+/).length > 3);
    if (!clear || !seen) {
      conv.awaiting = "lang";
      return out(T.askLang, "greeting", 0.9, "language_preference: unset");
    }
    conv.lang = seen;
    soft = pick(T.soft, seen);
  }
  const lang: Lang = conv.lang === "urdu" || conv.lang === "en" ? conv.lang : seen === "urdu" ? "urdu" : "roman";
  const esc = (reason: EscalationReason, intent: string, confidence = 0.9) =>
    out(soft + pick(T.escalated, lang), intent, confidence, `escalation: ${reason}`, { escalate: { reason, summary: text } });

  if (/\b(pic|pics|photo|picture|tasveer|image|video)\b|تصویر|فوٹو/.test(lower)) return esc("photo_request", "request_photo_or_media");
  if (/\b(discount|riayat|kam kar|concession|sasta)\b|رعایت|ڈسکاؤنٹ/.test(lower)) return esc("discount_request", "product_question");
  if (/\b(refund|paisay wapas|paise wapas|money back)\b|ریفنڈ/.test(lower)) return esc("refund_request", "complaint");
  if (/\b(complain|complaint|kharab|bura|stale|worst|ganda|galat)\b|شکایت|خراب/.test(lower)) return esc("complaint", "complaint");
  if (/\b(kahan|kidhar|status|where.*order|track)\b|کہاں/.test(lower)) {
    return out(soft + (statusText ? pick(T.status, lang) + statusText : pick(T.noOrder, lang)), "order_status", 0.92, statusText ? `status: ${statusText}` : "no open order");
  }

  if (conv.awaiting === "confirm" && conv.draft) {
    if (/\b(ha|haan|han|ji|yes|ok|okay|theek|thik|confirm|sure)\b|جی|ہاں|ٹھیک/.test(lower)) {
      const order = conv.draft;
      conv.draft = null;
      conv.awaiting = null;
      return out(pick(T.confirmed, lang), "confirm_order", 0.97, "customer confirmed", { order });
    }
    if (/\b(no|nahi|nahin|cancel|rehne)\b|نہیں/.test(lower)) {
      conv.draft = null;
      conv.awaiting = null;
      return out(pick(T.dropped, lang), "cancel_order", 0.9, "draft dropped");
    }
  }

  // Extraction: address and time come out first so their digits are never read as quantities.
  let work = text;
  let address: string | null = null;
  const addr = work.match(/(?:address|pata|پتہ)[:\s]+(.+)$/i) ?? work.match(/\b((?:dha|gulberg|model town|johar town|bahria|clifton|f-\d+)[^,.!?]*)/i);
  if (addr?.[1]) {
    address = addr[1].trim();
    work = work.replace(addr[0], " ");
  }
  const when = parseDeadline(work.toLowerCase(), now);
  if (when) work = when.rest;
  const items = extractItems(work, products, text);
  const hadDraft = conv.draft !== null;
  const draft: Draft = conv.draft ?? { items: [], fulfilment: null, address: null, deadline: null };

  if (items.length === 0 && !hadDraft && !address && !when) {
    if (/\b(salam|hello|hi|hey|assalam)\b|سلام/.test(lower)) return out(soft + pick(T.askItems, lang), "greeting", 0.85);
    if (/\b(order|chahiye|want|need|bhej|send)\b|چاہیے/.test(lower)) return esc("unknown_item", "new_order", 0.55);
    return esc("low_confidence", "other", 0.4);
  }
  for (const it of items) {
    const i = draft.items.findIndex((d) => d.productId === it.productId && d.variant === it.variant);
    if (i >= 0) draft.items[i] = it;
    else draft.items.push(it);
  }
  if (address) {
    draft.address = address;
    draft.fulfilment = "delivery";
  } else if (/\b(pick ?up|khud|le ja|collect)\b|خود/.test(lower)) draft.fulfilment = "pickup";
  else if (/\b(deliver|delivery|bhej|home)\b|ڈیلیوری/.test(lower)) draft.fulfilment = "delivery";
  else if (hadDraft && items.length === 0 && !when && draft.fulfilment === "delivery" && !draft.address) draft.address = text.trim();
  if (when) draft.deadline = when.iso;
  conv.draft = draft;
  conv.awaiting = null;

  const extracted = [
    draft.items.map((i) => `${i.qty} × ${i.name}${i.variant ? ` (${i.variant})` : ""}`).join(", "),
    draft.fulfilment ? `fulfilment: ${draft.fulfilment}` : "",
    draft.address ? `address: ${draft.address}` : "",
    draft.deadline ? `deadline: ${fmt(draft.deadline)}` : "",
  ].filter(Boolean).join(" · ");
  const intent = hadDraft ? "add_to_order" : "new_order";
  const ask = (v: readonly [string, string, string]) => out(soft + pick(v, lang), intent, 0.82, extracted);
  if (draft.items.length === 0) return ask(T.askItems);
  if (!draft.fulfilment) return ask(T.askFulfil);
  if (draft.fulfilment === "delivery" && !draft.address) return ask(T.askAddress);
  if (!draft.deadline) return ask(T.askDeadline);

  conv.awaiting = "confirm";
  const lines = draft.items.map((i) => `• ${i.qty} × ${i.name}${i.variant ? ` (${i.variant})` : ""}${i.notes ? ` — ${i.notes}` : ""}`);
  const reply = [
    soft + pick(T.head, lang),
    ...lines,
    `${pick(T.total, lang)}: Rs ${draftTotal(draft).toLocaleString("en-PK")}`,
    `${pick(T.by, lang)}: ${fmt(draft.deadline)}${draft.address ? ` · ${draft.address}` : ""}`,
    pick(T.pay, lang),
  ].join("\n");
  return out(reply, intent, 0.9, extracted);
}
