// Seeded demo data. Everything here is made up: fake names, fake phone numbers.
// DEMO_NOW pins "today" so the server and the browser render identical dates.
import type { Fulfilment, Status } from "./orders";
import type { Lang } from "./bot";

export type BizType = "general" | "home_bakery" | "restaurant";
export type Channel = "whatsapp" | "simulator" | "instagram" | "walk_in";
export type Payment = "unpaid" | "advance_paid" | "paid" | "cod";

export const DEMO_NOW = new Date("2026-12-11T18:30:00+05:00");
const H = 3_600_000;
export const hoursFromNow = (h: number) => new Date(DEMO_NOW.getTime() + h * H).toISOString();

export const BUSINESSES: Record<BizType, { name: string; kind: string; prefix: string; making: string; capacity: number; blurb: string }> = {
  general: { name: "Noor General Store", kind: "General", prefix: "NG", making: "Packing", capacity: 30, blurb: "Kiryana, gifts and household supplies" },
  home_bakery: { name: "Meetha Ghar Bakes", kind: "Home bakery", prefix: "MG", making: "Baking", capacity: 12, blurb: "Custom cakes and tea-time boxes" },
  restaurant: { name: "Karahi Corner", kind: "Restaurant", prefix: "KC", making: "In kitchen", capacity: 60, blurb: "Karahi, biryani and chai" },
};

export type Product = {
  id: string; biz: BizType; name: string; aliases: string[]; category: string;
  price: number; cost: number; unit: string;
  variants: { name: string; delta: number }[];
  recipe: [string, number][];
  active: boolean;
};
const p = (id: string, biz: BizType, name: string, category: string, price: number, cost: number, unit: string, aliases: string[], recipe: [string, number][], variants: { name: string; delta: number }[] = []): Product =>
  ({ id, biz, name, aliases, category, price, cost, unit, variants, recipe, active: true });

export const PRODUCTS: Product[] = [
  p("g1", "general", "Gift hamper", "Gifts", 3500, 2400, "piece", ["hamper", "tohfa", "gift basket", "تحفہ"], [["ig1", 1]]),
  p("g2", "general", "Basmati rice 5 kg", "Grocery", 2100, 1750, "bag", ["basmati", "chawal", "rice", "چاول"], [["ig2", 1]]),
  p("g3", "general", "Cooking oil 5 litre", "Grocery", 2900, 2600, "can", ["cooking oil", "oil", "tel", "تیل"], [["ig3", 1]]),
  p("g4", "general", "Dry fruit box", "Gifts", 4200, 3100, "box", ["dry fruit", "mewa", "میوہ"], [["ig4", 1]]),
  p("g5", "general", "Chai patti 1 kg", "Grocery", 1600, 1250, "pack", ["chai patti", "patti", "tea", "چائے پتی"], [["ig5", 1]]),
  p("g6", "general", "Detergent 2 kg", "Household", 950, 720, "pack", ["detergent", "surf", "سرف"], []),
  p("b1", "home_bakery", "Chocolate cake", "Cakes", 2800, 1300, "kg", ["cake", "چاکلیٹ کیک", "کیک"], [["ib1", 0.4], ["ib2", 0.15], ["ib3", 0.25], ["ib4", 0.5], ["ib5", 1]]),
  p("b2", "home_bakery", "Red velvet cake", "Cakes", 3200, 1500, "kg", ["red velvet", "ریڈ ویلویٹ"], [["ib1", 0.4], ["ib3", 0.3], ["ib4", 0.5], ["ib5", 1]]),
  p("b3", "home_bakery", "Cupcakes (dozen)", "Tea time", 1800, 800, "dozen", ["cupcakes", "cupcake", "کپ کیک"], [["ib1", 0.3], ["ib3", 0.2], ["ib4", 0.4]]),
  p("b4", "home_bakery", "Brownies (box of 6)", "Tea time", 1200, 520, "box", ["brownies", "brownie", "براؤنی"], [["ib1", 0.2], ["ib2", 0.1], ["ib3", 0.15]]),
  p("b5", "home_bakery", "Chicken patties (dozen)", "Savoury", 1500, 900, "dozen", ["patties", "patty", "پیٹیز"], [["ib1", 0.5], ["ib3", 0.2]]),
  p("r1", "restaurant", "Chicken karahi", "Mains", 2400, 1300, "full", ["karahi", "کڑاہی"], [["ir1", 1]], [{ name: "full", delta: 0 }, { name: "half", delta: -1100 }]),
  p("r2", "restaurant", "Chicken biryani", "Mains", 550, 260, "plate", ["biryani", "بریانی"], [["ir1", 0.2], ["ir2", 0.25]]),
  p("r3", "restaurant", "Raita", "Sides", 120, 40, "bowl", ["raita", "رائتہ"], [["ir3", 0.15]]),
  p("r4", "restaurant", "Naan", "Sides", 60, 20, "piece", ["naan", "roti", "نان"], [["ir4", 0.12]]),
  p("r5", "restaurant", "Coke 1.5 litre", "Drinks", 280, 210, "bottle", ["coke", "coca cola", "کوک"], [["ir5", 1]]),
  p("r6", "restaurant", "Samosay", "Snacks", 60, 25, "piece", ["samosay", "samosey", "samosa", "samosas", "سموسے"], [["ir4", 0.05]]),
  p("r7", "restaurant", "Chai", "Drinks", 120, 40, "cup", ["chai", "tea", "چائے"], [["ir6", 0.01]]),
];
export const productById = (id: string) => PRODUCTS.find((x) => x.id === id);

export type InventoryItem = { id: string; biz: BizType; name: string; qty: number; unit: string; low: number; reorder: number };
const inv = (id: string, biz: BizType, name: string, qty: number, unit: string, low: number, reorder: number): InventoryItem => ({ id, biz, name, qty, unit, low, reorder });
export const INVENTORY: InventoryItem[] = [
  inv("ig1", "general", "Hamper baskets", 4, "pcs", 5, 12),
  inv("ig2", "general", "Basmati rice bags", 12, "bags", 6, 10),
  inv("ig3", "general", "Cooking oil cans", 7, "cans", 5, 10),
  inv("ig4", "general", "Dry fruit boxes", 9, "boxes", 4, 8),
  inv("ig5", "general", "Chai patti packs", 3, "packs", 6, 12),
  inv("ib1", "home_bakery", "Flour", 18, "kg", 10, 20),
  inv("ib2", "home_bakery", "Cocoa powder", 1.2, "kg", 2, 3),
  inv("ib3", "home_bakery", "Butter", 6, "kg", 4, 8),
  inv("ib4", "home_bakery", "Eggs", 3, "dozen", 4, 10),
  inv("ib5", "home_bakery", "Cake boxes", 22, "pcs", 15, 30),
  inv("ir1", "restaurant", "Chicken", 14, "kg", 8, 20),
  inv("ir2", "restaurant", "Rice", 25, "kg", 10, 25),
  inv("ir3", "restaurant", "Yoghurt", 2, "kg", 3, 6),
  inv("ir4", "restaurant", "Flour", 30, "kg", 10, 25),
  inv("ir5", "restaurant", "Coke 1.5 litre", 9, "bottles", 12, 24),
  inv("ir6", "restaurant", "Tea leaves", 2, "kg", 1, 2),
];

export type Customer = {
  id: string; name: string; phone: string; channel: Channel; lang: Lang;
  notes: string; balance: number; pastOrders: number; pastSpent: number; firstSeenDays: number; lastSeenHours: number;
};
const c = (id: string, name: string, n: number, channel: Channel, lang: Lang, pastOrders: number, pastSpent: number, balance: number, firstSeenDays: number, lastSeenHours: number, notes: string): Customer =>
  ({ id, name, phone: `0300-00000${String(n).padStart(2, "0")}`, channel, lang, notes, balance, pastOrders, pastSpent, firstSeenDays, lastSeenHours });
export const CUSTOMERS: Customer[] = [
  c("c1", "Sana Tariq", 1, "whatsapp", "roman", 9, 41200, 0, 210, 1, "Prefers evening delivery."),
  c("c2", "Bilal Ahmed", 2, "whatsapp", "en", 3, 9800, 2400, 64, 3, "Pays by bank transfer."),
  c("c3", "Hina Qureshi", 3, "instagram", "urdu", 14, 88500, 0, 380, 5, "Orders for office events."),
  c("c4", "Usman Raza", 4, "whatsapp", "roman", 1, 1900, 5600, 12, 20, "Udhaar since last week."),
  c("c5", "Mahnoor Ali", 5, "simulator", "en", 0, 0, 0, 1, 2, "New customer."),
  c("c6", "Fahad Sheikh", 6, "whatsapp", "roman", 6, 27300, 1250, 150, 9, "Always asks for extra raita."),
  c("c7", "Zainab Malik", 7, "whatsapp", "urdu", 11, 63400, 0, 300, 30, ""),
  c("c8", "Imran Butt", 8, "walk_in", "roman", 2, 5400, 3100, 40, 52, "Shop next door."),
];
export const customerById = (id: string) => CUSTOMERS.find((x) => x.id === id);

export type OrderItem = { productId: string; name: string; qty: number; variant: string | null; notes: string | null; unitPrice: number; unitCost: number };
export type OrderEvent = { from: Status | null; to: Status; actor: "bot" | "owner" | "system"; at: string };
export type Order = {
  id: string; biz: BizType; customerId: string; channel: Channel; status: Status; fulfilment: Fulfilment;
  address: string | null; deadline: string; payment: Payment; amountPaid: number; total: number; cost: number;
  items: OrderItem[]; note: string | null; pack: Record<string, string>; events: OrderEvent[]; createdAt: string;
  allowed?: Status[]; overdue?: boolean; dueSoon?: boolean;
};

const FLOW: Status[] = ["new", "confirmed", "in_production", "ready", "out_for_delivery", "delivered"];
type Seed = [id: string, biz: BizType, cust: string, status: Status, fulfilment: Fulfilment, dueH: number, payment: Payment, items: [string, number, (string | null)?, (string | null)?][], extra?: { address?: string; note?: string; pack?: Record<string, string>; channel?: Channel }];
function build([id, biz, customerId, status, fulfilment, dueH, payment, raw, extra]: Seed): Order {
  const items: OrderItem[] = raw.flatMap(([pid, qty, variant, notes]) => {
    const pr = productById(pid);
    if (!pr) return [];
    const delta = pr.variants.find((v) => v.name === variant)?.delta ?? 0;
    return [{ productId: pid, name: pr.name, qty, variant: variant ?? null, notes: notes ?? null, unitPrice: pr.price + delta, unitCost: pr.cost }];
  });
  const total = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
  const cost = items.reduce((s, i) => s + i.unitCost * i.qty, 0);
  const steps = status === "cancelled" ? ["new", "confirmed", "cancelled"] as Status[] : FLOW.slice(0, FLOW.indexOf(status) + 1).filter((s) => fulfilment === "delivery" || s !== "out_for_delivery");
  const createdH = dueH - 26;
  const events: OrderEvent[] = steps.map((to, i) => ({
    from: i === 0 ? null : (steps[i - 1] ?? null), to, actor: i < 2 ? "bot" : "owner",
    at: hoursFromNow(Math.min(createdH + i * 3, -0.2 * (steps.length - i))),
  }));
  return {
    id, biz, customerId, channel: extra?.channel ?? customerById(customerId)?.channel ?? "whatsapp", status, fulfilment,
    address: extra?.address ?? null, deadline: hoursFromNow(dueH), payment,
    amountPaid: payment === "paid" ? total : payment === "advance_paid" ? Math.round(total / 2) : 0,
    total, cost, items, note: extra?.note ?? null, pack: extra?.pack ?? {}, events, createdAt: events[0]?.at ?? hoursFromNow(createdH),
  };
}

const SEEDS: Seed[] = [
  ["NG-1038", "general", "c3", "new", "delivery", 20, "unpaid", [["g1", 6], ["g4", 2]], { address: "Gulberg III, Office 12", note: "Corporate gifts, add ribbon." }],
  ["NG-1037", "general", "c1", "confirmed", "delivery", 3, "cod", [["g2", 2], ["g3", 1], ["g5", 1]], { address: "DHA Phase 2, House 14" }],
  ["NG-1036", "general", "c2", "in_production", "pickup", 1.5, "advance_paid", [["g1", 2]], { note: "Customer will collect after Maghrib." }],
  ["NG-1035", "general", "c8", "ready", "pickup", -1, "unpaid", [["g6", 3], ["g5", 2]], { note: "Udhaar — shop next door." }],
  ["NG-1034", "general", "c6", "out_for_delivery", "delivery", 0.5, "cod", [["g3", 2], ["g2", 1]], { address: "Johar Town, Block C, House 7" }],
  ["NG-1033", "general", "c7", "delivered", "delivery", -5, "paid", [["g4", 1], ["g1", 1]], { address: "Model Town, Street 4" }],
  ["NG-1032", "general", "c4", "delivered", "delivery", -28, "unpaid", [["g2", 2], ["g6", 1]], { address: "Bahria Town, Sector B" }],
  ["NG-1031", "general", "c1", "cancelled", "delivery", -20, "unpaid", [["g1", 1]], { address: "DHA Phase 2, House 14" }],
  ["NG-1039", "general", "c5", "new", "pickup", 44, "unpaid", [["g4", 1]], {}],

  ["MG-2051", "home_bakery", "c1", "new", "pickup", 22.5, "unpaid", [["b1", 1, null, "Message on cake: Happy Birthday Sana"]], { pack: { Flavour: "Chocolate fudge", Size: "1 kg", "Message on cake": "Happy Birthday Sana", "Reference photo": "link pending" } }],
  ["MG-2050", "home_bakery", "c3", "confirmed", "delivery", 18, "advance_paid", [["b2", 2], ["b3", 2]], { address: "Gulberg III, Office 12", pack: { Flavour: "Red velvet, cream cheese", Size: "2 kg", "Message on cake": "Congratulations Team", Slot: "12:00–2:00 PM" } }],
  ["MG-2049", "home_bakery", "c7", "in_production", "delivery", 2, "advance_paid", [["b1", 2]], { address: "Model Town, Street 4", pack: { Flavour: "Chocolate", Size: "2 kg", "Message on cake": "مبارک ہو", Slot: "8:00–10:00 PM" } }],
  ["MG-2048", "home_bakery", "c2", "in_production", "pickup", 1, "paid", [["b4", 3], ["b5", 1]], { pack: { Slot: "6:00–8:00 PM" } }],
  ["MG-2047", "home_bakery", "c6", "ready", "pickup", -0.5, "advance_paid", [["b3", 1]], { note: "Running late, will collect by 7." }],
  ["MG-2046", "home_bakery", "c5", "out_for_delivery", "delivery", 0.4, "cod", [["b4", 2]], { address: "Clifton Block 5, Flat 3B" }],
  ["MG-2045", "home_bakery", "c4", "delivered", "delivery", -6, "unpaid", [["b1", 1], ["b5", 2]], { address: "Bahria Town, Sector B" }],
  ["MG-2044", "home_bakery", "c8", "delivered", "pickup", -24, "paid", [["b3", 3]], {}],
  // Delivery orders behind the seeded Demo Courier bookings (lib/delivery.tsx SEED_JOBS).
  ["MG-2043", "home_bakery", "c4", "ready", "delivery", 1.5, "cod", [["b3", 2]], { address: "DHA Phase 5, House 21" }],
  ["MG-2042", "home_bakery", "c6", "ready", "delivery", 1, "paid", [["b4", 2], ["b5", 1]], { address: "Garden Town, 21-B" }],
  ["MG-2041", "home_bakery", "c8", "ready", "delivery", 0.8, "cod", [["b1", 1]], { address: "Cantt, 6 Sarwar Road" }],
  ["MG-2040", "home_bakery", "c2", "delivered", "delivery", -30, "paid", [["b3", 2]], { address: "Gulberg III, Office 12" }],
  ["MG-2039", "home_bakery", "c1", "ready", "delivery", 0.5, "advance_paid", [["b1", 1], ["b5", 1]], { address: "Township, Block 3" }],
  ["MG-2052", "home_bakery", "c3", "confirmed", "delivery", 46, "advance_paid", [["b1", 3], ["b3", 4]], { address: "Gulberg III, Office 12", pack: { Flavour: "Chocolate", Size: "3 × 1 kg", Slot: "4:00–6:00 PM" } }],

  ["KC-3120", "restaurant", "c6", "new", "delivery", 1.5, "cod", [["r1", 2, "half"], ["r3", 1], ["r5", 1]], { address: "Johar Town, Block C, House 7", note: "Extra raita as always." }],
  ["KC-3119", "restaurant", "c1", "confirmed", "delivery", 1.2, "cod", [["r6", 12], ["r7", 2]], { address: "DHA Phase 2, House 14" }],
  ["KC-3118", "restaurant", "c8", "in_production", "dine_in", 0.3, "unpaid", [["r1", 1, "full"], ["r4", 6], ["r3", 2]], { pack: { Table: "4", Waiter: "Asif" }, channel: "walk_in" }],
  ["KC-3117", "restaurant", "c2", "in_production", "pickup", 0.5, "paid", [["r2", 4], ["r5", 2]], {}],
  ["KC-3116", "restaurant", "c7", "ready", "delivery", -0.3, "cod", [["r2", 2], ["r3", 2]], { address: "Model Town, Street 4" }],
  ["KC-3115", "restaurant", "c3", "out_for_delivery", "delivery", 0.2, "paid", [["r1", 3, "full"], ["r4", 12], ["r5", 3]], { address: "Gulberg III, Office 12" }],
  ["KC-3114", "restaurant", "c5", "delivered", "dine_in", -1.5, "paid", [["r2", 2], ["r7", 2]], { pack: { Table: "2", Waiter: "Rubina" }, channel: "walk_in" }],
  ["KC-3113", "restaurant", "c4", "delivered", "delivery", -3, "unpaid", [["r1", 1, "half"], ["r4", 4]], { address: "Bahria Town, Sector B" }],
  ["KC-3112", "restaurant", "c6", "cancelled", "delivery", -4, "unpaid", [["r2", 1]], { address: "Johar Town, Block C, House 7" }],
];
export const ORDERS: Order[] = SEEDS.map(build);

export type Message = { id: string; dir: "in" | "bot" | "owner"; text: string; at: string; meta: { language: string; intent: string; confidence: number; extracted: string; parser?: string } | null; mediaUrl?: string | null; mediaKind?: "audio" | "image" | "file" | null; quickReplies?: string[] | null };
export type Thread = { key: string; biz: BizType; customerId: string; messages: Message[]; paused: boolean; escalated: boolean; unread: number };
const msg = (id: string, dir: Message["dir"], text: string, h: number, meta: Message["meta"] = null): Message => ({ id, dir, text, at: hoursFromNow(h), meta });
const thread = (biz: BizType, customerId: string, messages: Message[], flags: Partial<Pick<Thread, "paused" | "escalated" | "unread">> = {}): Thread =>
  ({ key: `${biz}:${customerId}`, biz, customerId, messages, paused: false, escalated: false, unread: 0, ...flags });
export const THREADS: Thread[] = [
  thread("restaurant", "c6", [
    msg("m1", "in", "2 chicken karahi half, ek extra raita, 1.5 litre Coke", -1.1, { language: "Roman Urdu", intent: "new_order", confidence: 0.93, extracted: "2 × Chicken karahi (half), 1 × Raita, 1 × Coke 1.5 litre" }),
    msg("m2", "bot", "Delivery chahiye ya khud pickup karenge?", -1.09),
    msg("m3", "in", "delivery, Johar Town Block C House 7, 8 baje tak", -1, { language: "Roman Urdu", intent: "add_to_order", confidence: 0.9, extracted: "fulfilment: delivery · address: Johar Town Block C House 7 · deadline: 8:00 pm" }),
    msg("m4", "bot", "Aap ka order yeh hai:\n• 2 × Chicken karahi (half)\n• 1 × Raita\n• 1 × Coke 1.5 litre\nTotal: Rs 3,000\nConfirm kar doon?", -0.99),
  ], { unread: 1 }),
  thread("restaurant", "c4", [
    msg("m5", "in", "bhai kal ki karahi thandi thi, paisay wapas chahiye", -2, { language: "Roman Urdu", intent: "complaint", confidence: 0.91, extracted: "escalation: refund_request" }),
    msg("m6", "bot", "Main ne owner ko bata diya hai, woh jald jawab denge.", -1.99),
  ], { escalated: true, unread: 1 }),
  thread("home_bakery", "c1", [
    msg("m7", "in", "bhai kal shaam 5 baje tak 1 kg chocolate cake chahiye, upar Happy Birthday Sana likhna", -3, { language: "Roman Urdu", intent: "new_order", confidence: 0.94, extracted: "1 × Chocolate cake · deadline: Sat 5:00 pm · Message on cake: Happy Birthday Sana" }),
    msg("m8", "bot", "Delivery chahiye ya khud pickup karenge?", -2.99),
    msg("m9", "in", "pickup", -2.9, { language: "English", intent: "add_to_order", confidence: 0.88, extracted: "fulfilment: pickup" }),
    msg("m10", "bot", "Aap ka order yeh hai:\n• 1 × Chocolate cake — Message on cake: Happy Birthday Sana\nTotal: Rs 2,800\nKab tak: Sat 12 Dec, 5:00 pm\nConfirm kar doon?", -2.89),
    msg("m11", "in", "cake ki pic bhej dein pehle", -0.6, { language: "Roman Urdu", intent: "request_photo_or_media", confidence: 0.92, extracted: "escalation: photo_request" }),
    msg("m12", "bot", "Main ne owner ko bata diya hai, woh jald jawab denge.", -0.59),
  ], { escalated: true, unread: 2 }),
  thread("home_bakery", "c7", [
    msg("m13", "in", "میرا آرڈر کہاں ہے؟", -0.4, { language: "Urdu script", intent: "order_status", confidence: 0.95, extracted: "status: Baking" }),
    msg("m14", "bot", "آپ کے آرڈر کی صورتحال: Baking", -0.39),
  ]),
  thread("general", "c3", [
    msg("m15", "in", "6 gift hamper aur 2 dry fruit box chahiye kal tak, thora discount mil sakta hai?", -1.5, { language: "Roman Urdu", intent: "product_question", confidence: 0.9, extracted: "escalation: discount_request" }),
    msg("m16", "bot", "Main ne owner ko bata diya hai, woh jald jawab denge.", -1.49),
  ], { escalated: true, unread: 1 }),
  thread("general", "c1", [
    msg("m17", "in", "2 basmati, 1 oil aur 1 chai patti aaj raat 9 baje tak, address DHA Phase 2 House 14", -6, { language: "Roman Urdu", intent: "new_order", confidence: 0.93, extracted: "2 × Basmati rice 5 kg, 1 × Cooking oil 5 litre, 1 × Chai patti 1 kg" }),
    msg("m18", "bot", "Confirm ho gaya! Aap ka order number NG-1037 hai. Shukriya.", -5.9),
  ]),
];

export type PaymentCheck = { check: string; ok: boolean | null; detail: string };
export type PaymentProof = { verdict: "looks_ok" | "incomplete" | "red_flags"; checks: PaymentCheck[]; screenshotUrl: string | null; note?: string; amount?: number | null; transactionId?: string; provider?: string };
export type Approval = { id: string; biz: BizType; type: "status_update" | "rider" | "discount" | "refund" | "reminder" | "proactive" | "cancellation" | "payment" | "delivery"; payment?: PaymentProof; note?: string; title: string; to: string; body: string; orderId: string | null; status: "pending" | "approved" | "rejected" | "failed"; decidedAt: string | null; error?: string };
export const APPROVALS: Approval[] = [
  { id: "a-dlv-1", biz: "home_bakery", type: "delivery", title: "Book delivery for MG-2043", to: "Demo Courier", body: "Book Demo Courier for MG-2043 to DHA Phase 5, House 21. Rider collects cash on delivery.", orderId: "MG-2043", status: "pending", decidedAt: null },
  { id: "a-dlv-2", biz: "restaurant", type: "delivery", title: "Book delivery for KC-3119", to: "Demo Courier", body: "Book Demo Courier for KC-3119 to DHA Phase 2, House 14. Rider collects cash on delivery.", orderId: "KC-3119", status: "pending", decidedAt: null },
  { id: "a1", biz: "restaurant", type: "rider", title: "Assign rider for KC-3116", to: "Rider · 0300-0000099", body: "Salam! Pickup from Karahi Corner: order KC-3116, 2 biryani + 2 raita. Drop: Model Town, Street 4. COD Rs 1,340.", orderId: "KC-3116", status: "pending", decidedAt: null },
  { id: "a2", biz: "restaurant", type: "refund", title: "Refund request from Usman Raza", to: "Usman Raza", body: "Usman bhai, maazrat. Hum Rs 1,300 refund kar rahe hain aur agli dafa karahi hamari taraf se garam garam.", orderId: "KC-3113", status: "pending", decidedAt: null },
  { id: "a3", biz: "restaurant", type: "status_update", title: "Status update for KC-3115", to: "Hina Qureshi", body: "آپ کا آرڈر KC-3115 راستے میں ہے، تقریباً 15 منٹ میں پہنچ جائے گا۔", orderId: "KC-3115", status: "pending", decidedAt: null },
  { id: "a4", biz: "home_bakery", type: "reminder", title: "Advance payment reminder for MG-2051", to: "Sana Tariq", body: "Sana, aap ke cake (MG-2051) ke liye 50% advance Rs 1,400 bhej dein to hum baking shuru kar dein. Shukriya!", orderId: "MG-2051", status: "pending", decidedAt: null },
  { id: "a5", biz: "home_bakery", type: "status_update", title: "Status update for MG-2046", to: "Mahnoor Ali", body: "Your brownies (MG-2046) are out for delivery and should reach you in about 20 minutes.", orderId: "MG-2046", status: "pending", decidedAt: null },
  { id: "a6", biz: "general", type: "discount", title: "Discount for Hina Qureshi", to: "Hina Qureshi", body: "ہینا صاحبہ، 6 گفٹ ہیمپر اور 2 ڈرائی فروٹ باکس پر ہم 5٪ رعایت دے سکتے ہیں۔ کل رقم Rs 27,930 بنے گی۔", orderId: "NG-1038", status: "pending", decidedAt: null },
  { id: "a7", biz: "general", type: "rider", title: "Assign rider for NG-1037", to: "Rider · 0300-0000099", body: "Salam! Pickup from Noor General Store: order NG-1037. Drop: DHA Phase 2, House 14. COD Rs 8,700.", orderId: "NG-1037", status: "pending", decidedAt: null },
  { id: "a8", biz: "general", type: "reminder", title: "Udhaar reminder for Usman Raza", to: "Usman Raza", body: "Usman bhai, Rs 5,600 ka hisaab baqi hai. Jab sahulat ho bhej dein. Shukriya.", orderId: null, status: "pending", decidedAt: null },
];

export type Escalation = { id: string; biz: BizType; customerId: string; reason: string; summary: string; at: string; status: "open" | "resolved" };
export const ESCALATIONS: Escalation[] = [
  { id: "e1", biz: "restaurant", customerId: "c4", reason: "refund_request", summary: "bhai kal ki karahi thandi thi, paisay wapas chahiye", at: hoursFromNow(-2), status: "open" },
  { id: "e2", biz: "home_bakery", customerId: "c1", reason: "photo_request", summary: "cake ki pic bhej dein pehle", at: hoursFromNow(-0.6), status: "open" },
  { id: "e3", biz: "general", customerId: "c3", reason: "discount_request", summary: "thora discount mil sakta hai?", at: hoursFromNow(-1.5), status: "open" },
];

// seatedAt is a wall-clock time (ms) so timers keep running across screens and refreshes.
export type TableState = { id: number; seats: number; seatedAt: number | null; attendedBy: string | null; attendedAfterSecs: number | null };
export const seedTables = (now = Date.now()): TableState[] => [
  { id: 1, seats: 4, seatedAt: now - 95_000, attendedBy: null, attendedAfterSecs: null },
  { id: 2, seats: 2, seatedAt: null, attendedBy: null, attendedAfterSecs: null },
  { id: 3, seats: 6, seatedAt: now - 230_000, attendedBy: null, attendedAfterSecs: null },
  { id: 4, seats: 4, seatedAt: now - 1_500_000, attendedBy: "Asif", attendedAfterSecs: 110 },
  { id: 5, seats: 2, seatedAt: null, attendedBy: null, attendedAfterSecs: null },
  { id: 6, seats: 8, seatedAt: now - 40_000, attendedBy: null, attendedAfterSecs: null },
];
export const TABLES = seedTables();
export const STAFF = [
  { name: "Asif", avgSecs: 148, attended: 23 },
  { name: "Rubina", avgSecs: 96, attended: 31 },
  { name: "Kashif", avgSecs: 231, attended: 17 },
];
export const COUNTER_STAFF = ["Bilal", "Saima"];

// Deterministic 30-day history so charts never change between renders.
const BASE: Record<BizType, [revenue: number, margin: number]> = { general: [38000, 0.19], home_bakery: [24000, 0.48], restaurant: [61000, 0.39] };
export type DayPoint = { label: string; date: string; revenue: number; profit: number; orders: number };
export function history(biz: BizType, days = 30): DayPoint[] {
  const [base, margin] = BASE[biz];
  return Array.from({ length: days }, (_, k) => {
    const i = days - 1 - k;
    const d = new Date(DEMO_NOW.getTime() - i * 24 * H);
    const dow = new Date(d.getTime() + 5 * H).getUTCDay();
    const wave = 1 + 0.22 * Math.sin(k * 1.3) + 0.1 * Math.cos(k * 0.6) + (dow === 5 || dow === 6 ? 0.28 : 0) + k * 0.006;
    const revenue = Math.round((base * wave) / 100) * 100;
    const profit = Math.round((revenue * margin * (1 + 0.08 * Math.sin(k * 0.9))) / 100) * 100;
    return {
      label: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Karachi" }).format(d),
      date: d.toISOString(), revenue, profit, orders: Math.max(3, Math.round(revenue / (biz === "restaurant" ? 1900 : biz === "home_bakery" ? 3100 : 4200))),
    };
  });
}
export const BY_HOUR: Record<BizType, number[]> = {
  general: [2, 4, 6, 5, 3, 4, 6, 8, 7, 5, 3, 1],
  home_bakery: [1, 2, 3, 2, 2, 4, 5, 6, 4, 3, 2, 1],
  restaurant: [1, 2, 3, 8, 11, 6, 3, 4, 9, 14, 12, 6],
};
export const HOUR_LABELS = ["10a", "11a", "12p", "1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p"];
export const BY_WEEKDAY: Record<BizType, number[]> = {
  general: [24, 22, 26, 25, 31, 38, 35],
  home_bakery: [6, 5, 7, 8, 11, 14, 13],
  restaurant: [48, 44, 51, 55, 72, 88, 80],
};

export const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;
const dt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", ...o });
export const fmtTime = (iso: string) => dt({ hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
export const fmtDay = (iso: string) => dt({ weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
export const fmtDue = (iso: string) => `${fmtDay(iso)}, ${fmtTime(iso)}`;
/** Hours until the deadline, measured from the pinned demo clock. */
export const hoursLeft = (iso: string) => (new Date(iso).getTime() - DEMO_NOW.getTime()) / H;
export function dueLabel(iso: string): string {
  const h = hoursLeft(iso);
  const a = Math.abs(h);
  const span = a < 1 ? `${Math.max(1, Math.round(a * 60))} min` : a < 24 ? `${Math.round(a)} h` : `${Math.round(a / 24)} d`;
  return h < 0 ? `${span} late` : `in ${span}`;
}
