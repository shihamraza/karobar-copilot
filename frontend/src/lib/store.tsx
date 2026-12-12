// In-memory demo store for the owner dashboard (mock mode). State resets on reload by design.
// Every action maps to one backend endpoint (see src/lib/api.ts and docs/API.md), so moving to the
// real FastAPI backend means swapping each action body for the matching API call.
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { emptyConv, draftTotal, runBot, type Conv, type Lang } from "./bot";
import {
  APPROVALS, BUSINESSES, CUSTOMERS, DEMO_NOW, ESCALATIONS, INVENTORY, ORDERS, PRODUCTS, THREADS, seedTables,
  fmtDue, hoursLeft, rs, type Approval, type BizType, type Channel, type Customer, type Escalation, type InventoryItem,
  type Message, type Order, type OrderItem, type Payment, type Product, type TableState, type Thread,
} from "./demo-data";
import { canTransition, holdsStock, type Fulfilment, type Status } from "./orders";
import { BY_HOUR, BY_WEEKDAY, history } from "./demo-data";
import { accountNameFor, useAccountKey } from "./account";

export type Analytics = {
  daily: { label: string; date: string; revenue: number; profit: number; orders: number }[];
  byHour: number[]; byWeekday: number[]; top: { name: string; qty: number; revenue: number }[];
  insight: string | null; insightBy: string; aov: number | null; newCustomers: number; repeatCustomers: number; hasDemo: boolean;
};
export type StockReason = "order" | "restock" | "waste" | "correction";
export type StockLog = { id: string; itemId: string; change: number; reason: StockReason; orderId: string | null; at: string; note?: string };
export type Outbox = { id: string; channel: "whatsapp"; to: string; kind: "owner_ping" | "summary" | "customer" | "rider"; text: string; at: string };
export type AttendLog = { id: string; tableId: number; waiter: string; secs: number; at: string };
export type Zone = { tableId: number; x: number; y: number; w: number; h: number };
export type Settings = {
  autoSend: boolean; summaryTime: string; ownerContact: string; riderContact: string; cctv: boolean;
  capacity: Record<BizType, number>; slotCapacity: number; slotMinutes: number; attendThresholdMin: number;
  timezone: string; currency: "PKR"; ownerLang: "en" | "roman";
  languages: { en: boolean; roman: boolean; urdu: boolean };
};
export type Notice = { id: string; kind: "escalation" | "approval" | "low_stock" | "due_soon" | "capacity" | "table"; title: string; body: string; to: "/app/approvals" | "/app/inventory" | "/app/orders" | "/app/schedule" | "/app/pack" | "/app/inbox"; search?: Record<string, string> };

type State = {
  biz: BizType; orders: Order[]; products: Product[]; customers: Customer[]; inventory: InventoryItem[]; stockLog: StockLog[];
  approvals: Approval[]; escalations: Escalation[]; threads: Thread[]; convs: Record<string, Conv>; tables: TableState[];
  zones: Zone[]; attendLog: AttendLog[]; outbox: Outbox[]; readNotices: string[]; settings: Settings; seq: number;
};
export type NewOrder = {
  customerId: string; items: OrderItem[]; fulfilment: Fulfilment; address: string | null; deadline: string;
  payment: Payment; channel: Channel; status: Status; actor: "bot" | "owner"; pack: Record<string, string>; note: string | null;
  customerName?: string;
};
export type OrderPatch = Partial<Pick<Order, "deadline" | "address" | "note" | "fulfilment" | "pack" | "items">>;

const initial = (biz: BizType = "home_bakery"): State => ({
  biz, orders: ORDERS, products: PRODUCTS, customers: CUSTOMERS, inventory: INVENTORY, approvals: APPROVALS, escalations: ESCALATIONS,
  threads: THREADS, convs: {}, tables: seedTables(), attendLog: [], seq: 1, readNotices: [],
  zones: [
    { tableId: 1, x: 6, y: 52, w: 22, h: 30 }, { tableId: 2, x: 33, y: 55, w: 16, h: 26 }, { tableId: 3, x: 55, y: 50, w: 24, h: 34 },
  ],
  outbox: [
    { id: "o1", channel: "whatsapp", to: "Owner", kind: "summary", text: "Yesterday: 14 orders · Rs 38,600 revenue · Rs 15,100 profit · 2 low-stock items · 0 open escalations.", at: new Date(DEMO_NOW.getTime() - 21.5 * 3_600_000).toISOString() },
  ],
  stockLog: [
    { id: "s1", itemId: "ib2", change: -0.3, reason: "order", orderId: "MG-2049", at: new Date(DEMO_NOW.getTime() - 3 * 3_600_000).toISOString() },
    { id: "s2", itemId: "ir5", change: -3, reason: "order", orderId: "KC-3115", at: new Date(DEMO_NOW.getTime() - 3_600_000).toISOString() },
    { id: "s3", itemId: "ig1", change: -2, reason: "order", orderId: "NG-1036", at: new Date(DEMO_NOW.getTime() - 5 * 3_600_000).toISOString() },
  ],
  settings: {
    autoSend: false, summaryTime: "21:00", ownerContact: "0300-0000000", riderContact: "0300-0000099", cctv: false,
    capacity: { general: BUSINESSES.general.capacity, home_bakery: BUSINESSES.home_bakery.capacity, restaurant: BUSINESSES.restaurant.capacity },
    slotCapacity: 2, slotMinutes: 120, attendThresholdMin: 3, timezone: "Asia/Karachi", currency: "PKR", ownerLang: "en",
    languages: { en: true, roman: true, urdu: true },
  },
});

const now = () => DEMO_NOW.toISOString();
const PKT = 5 * 3_600_000;
const DAY = 86_400_000;
export const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date(iso));

// ---- Customer-language templates (en, Roman Urdu, Urdu script), FR-ORD-10 and FR-BOT-13.
const li = (l: Lang) => (l === "en" ? 0 : l === "roman" ? 1 : 2);
export function statusTemplate(lang: Lang, id: string, to: Status): string {
  const t: Partial<Record<Status, [string, string, string]>> = {
    confirmed: [`Your order ${id} is confirmed. Thank you!`, `Aap ka order ${id} confirm ho gaya hai. Shukriya!`, `آپ کا آرڈر ${id} کنفرم ہو گیا ہے۔ شکریہ!`],
    in_production: [`We've started preparing order ${id}.`, `Order ${id} ki tayyari shuru ho gayi hai.`, `آرڈر ${id} کی تیاری شروع ہو گئی ہے۔`],
    ready: [`Your order ${id} is ready.`, `Aap ka order ${id} tayyar hai.`, `آپ کا آرڈر ${id} تیار ہے۔`],
    out_for_delivery: [`Your order ${id} is out for delivery.`, `Aap ka order ${id} raste mein hai.`, `آپ کا آرڈر ${id} راستے میں ہے۔`],
    delivered: [`Order ${id} delivered. We hope you enjoy it!`, `Order ${id} deliver ho gaya. Umeed hai pasand aayega!`, `آرڈر ${id} پہنچ گیا۔ امید ہے پسند آئے گا!`],
    cancelled: [`Order ${id} has been cancelled.`, `Order ${id} cancel kar diya gaya hai.`, `آرڈر ${id} منسوخ کر دیا گیا ہے۔`],
  };
  return t[to]?.[li(lang)] ?? `Order ${id}: ${to.replaceAll("_", " ")}`;
}
function capacityText(lang: Lang, day: string, next: string): string {
  return [
    `Sorry, we're fully booked for ${day}. The next free slot is ${next}. Shall I book it for then?`,
    `Maazrat, ${day} ke liye hum full hain. Agla khali waqt ${next} hai. Kya us waqt ke liye book kar doon?`,
    `معذرت، ${day} کے لیے ہم مکمل بک ہیں۔ اگلا خالی وقت ${next} ہے۔ کیا اس وقت کے لیے بک کر دوں؟`,
  ][li(lang)] ?? "";
}

function moveStock(s: State, order: Order, sign: 1 | -1): Pick<State, "inventory" | "stockLog" | "seq"> {
  const delta = new Map<string, number>();
  for (const it of order.items) for (const [itemId, q] of s.products.find((p) => p.id === it.productId)?.recipe ?? []) delta.set(itemId, (delta.get(itemId) ?? 0) + q * it.qty * sign);
  let seq = s.seq;
  const logs: StockLog[] = [...delta].map(([itemId, change]) => ({ id: `s-${seq++}`, itemId, change: Math.round(change * 100) / 100, reason: sign < 0 ? "order" : "correction", orderId: order.id, at: now(), note: sign > 0 ? "Restored on cancel" : undefined }));
  return {
    inventory: s.inventory.map((i) => (delta.has(i.id) ? { ...i, qty: Math.max(0, Math.round((i.qty + (delta.get(i.id) ?? 0)) * 100) / 100) } : i)),
    stockLog: [...logs, ...s.stockLog], seq,
  };
}

function ping(st: State, text: string, kind: Outbox["kind"] = "owner_ping", to = `Owner · ${st.settings.ownerContact}`): State {
  return { ...st, seq: st.seq + 1, outbox: [{ id: `o-${st.seq}`, channel: "whatsapp", to, kind, text, at: now() }, ...st.outbox] };
}

/** Orders that take a capacity slot on the same business-timezone day as `iso`. */
export function dayLoad(orders: Order[], biz: BizType, iso: string): number {
  const k = dayKey(iso);
  return orders.filter((o) => o.biz === biz && o.status !== "cancelled" && dayKey(o.deadline) === k).length;
}
export function nextFreeDay(orders: Order[], biz: BizType, iso: string, cap: number): string {
  let t = new Date(iso).getTime();
  for (let i = 0; i < 14; i++) {
    t += DAY;
    if (dayLoad(orders, biz, new Date(t).toISOString()) < cap) return new Date(t).toISOString();
  }
  return new Date(t).toISOString();
}

function makeStore(s: State, commit: (next: State) => void, get: () => State) {
  const upsertThread = (st: State, customerId: string, fn: (t: Thread) => Thread): Thread[] => {
    const key = `${st.biz}:${customerId}`;
    const base: Thread = st.threads.find((t) => t.key === key) ?? { key, biz: st.biz, customerId, messages: [], paused: false, escalated: false, unread: 0 };
    return [fn(base), ...st.threads.filter((t) => t.key !== key)];
  };
  const message = (st: State, dir: Message["dir"], text: string, meta: Message["meta"] = null): Message => ({ id: `m-${st.seq}-${dir}-${Math.random().toString(36).slice(2, 6)}`, dir, text, at: now(), meta });
  const customerName = (st: State, id: string) => st.customers.find((c) => c.id === id)?.name ?? "Customer";
  const customerLang = (st: State, id: string): Lang => {
    const conv = st.convs[`${st.biz}:${id}`];
    if (conv && conv.lang !== "unset") return conv.lang;
    return st.customers.find((c) => c.id === id)?.lang ?? "en";
  };
  const lowCrossed = (before: InventoryItem[], after: InventoryItem[]) => after.filter((a) => {
    const b = before.find((x) => x.id === a.id);
    return b && b.qty > b.low && a.qty <= a.low;
  });
  const withLowPings = (prev: State, next: State): State => {
    let st = next;
    for (const i of lowCrossed(prev.inventory, next.inventory)) {
      st = ping(st, `Low stock: ${i.name} is down to ${i.qty} ${i.unit} (reorder at ${i.low}). Added to the shopping list.`);
      toast.warning(`${i.name} is low`, { description: "Added to the shopping list" });
    }
    return st;
  };
  const withCapacityPing = (st: State, iso: string): State => {
    const cap = st.settings.capacity[st.biz];
    const load = dayLoad(st.orders, st.biz, iso);
    if (load >= cap) { toast.error("Capacity reached", { description: `${load} of ${cap} slots booked for ${fmtDue(iso).split(",")[0]}. The bot now offers the next free day.` }); return ping(st, `Capacity reached: ${load}/${cap} orders for ${fmtDue(iso).split(",")[0]}. New customers are offered the next free slot.`); }
    if (load / cap >= 0.8 && (load - 1) / cap < 0.8) { toast.warning("Capacity above 80%", { description: `${load} of ${cap} slots booked` }); return ping(st, `Heads up: ${load}/${cap} orders booked for ${fmtDue(iso).split(",")[0]} (80%+).`); }
    return st;
  };

  const createOrder = (st: State, input: NewOrder): { next: State; order: Order } => {
    const nums = st.orders.filter((o) => o.biz === st.biz).map((o) => Number(o.id.split("-")[1] ?? 0));
    const id = `${BUSINESSES[st.biz].prefix}-${Math.max(1000, ...nums) + 1}`;
    const total = input.items.reduce((a, i) => a + i.unitPrice * i.qty, 0);
    const events: Order["events"] = [{ from: null, to: "new", actor: input.actor, at: now() }];
    if (input.status === "confirmed") events.push({ from: "new", to: "confirmed", actor: input.actor, at: now() });
    const order: Order = {
      id, biz: st.biz, customerId: input.customerId, channel: input.channel, status: input.status, fulfilment: input.fulfilment,
      address: input.address, deadline: input.deadline, payment: input.payment,
      amountPaid: input.payment === "paid" ? total : input.payment === "advance_paid" ? Math.round(total / 2) : 0,
      total, cost: input.items.reduce((a, i) => a + i.unitCost * i.qty, 0), items: input.items, note: input.note, pack: input.pack, events, createdAt: now(),
    };
    let next: State = { ...st, orders: [order, ...st.orders] };
    if (holdsStock(order.status)) next = withLowPings(next, { ...next, ...moveStock(next, order, -1) });
    next = withCapacityPing(next, order.deadline);
    return { next, order };
  };

  const queueOrSend = (st: State, a: Omit<Approval, "id" | "biz" | "status" | "decidedAt">, routine: boolean): State => {
    if (routine && st.settings.autoSend) {
      toast(`Sent to ${a.to}`, { description: "Auto-send is on for routine updates" });
      return ping(st, a.body, "customer", a.to);
    }
    return { ...st, seq: st.seq + 1, approvals: [{ ...a, id: `a-${st.seq}`, biz: st.biz, status: "pending", decidedAt: null }, ...st.approvals] };
  };

  // ---- Notifications (FR-APP-1, FR-APP-7): derived from live state, read marks kept by id.
  const notices = (st: State): Notice[] => {
    const out: Notice[] = [];
    const cust = (id: string) => customerName(st, id);
    for (const e of st.escalations.filter((x) => x.biz === st.biz && x.status === "open")) out.push({ id: `esc:${e.id}`, kind: "escalation", title: `${cust(e.customerId)} needs you: ${e.reason.replaceAll("_", " ")}`, body: `“${e.summary}”`, to: "/app/inbox", search: { c: e.customerId } });
    for (const a of st.approvals.filter((x) => x.biz === st.biz && x.status === "pending")) out.push({ id: `appr:${a.id}`, kind: "approval", title: `Draft to approve: ${a.title}`, body: a.body, to: "/app/approvals" });
    for (const o of st.orders.filter((x) => x.biz === st.biz && ["new", "confirmed", "in_production"].includes(x.status) && hoursLeft(x.deadline) < 2)) out.push({ id: `due:${o.id}`, kind: "due_soon", title: `${o.id} due ${hoursLeft(o.deadline) < 0 ? "and late" : "soon"}, not ready`, body: `${cust(o.customerId)} · ${o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}`, to: "/app/orders", search: { order: o.id } });
    for (const i of st.inventory.filter((x) => x.biz === st.biz && x.qty <= x.low)) out.push({ id: `low:${i.id}:${i.qty}`, kind: "low_stock", title: `${i.name} is low`, body: `${i.qty} ${i.unit} left · reorder ${i.reorder} ${i.unit}`, to: "/app/inventory" });
    const cap = st.settings.capacity[st.biz];
    const load = dayLoad(st.orders, st.biz, now());
    if (load / cap >= 0.8) out.push({ id: `cap:${load}`, kind: "capacity", title: load >= cap ? "Today is fully booked" : "Capacity above 80% today", body: `${load} of ${cap} order slots used`, to: "/app/schedule" });
    if (st.biz === "restaurant") for (const t of st.tables.filter((x) => x.seatedAt !== null && !x.attendedBy && (Date.now() - x.seatedAt) / 1000 > st.settings.attendThresholdMin * 60)) out.push({ id: `table:${t.id}`, kind: "table", title: `Table ${t.id} is waiting`, body: `No waiter for over ${st.settings.attendThresholdMin} minutes`, to: "/app/pack" });
    return out;
  };

  const list = notices(s);
  const hist = history(s.biz, 30);
  const analytics: Analytics = { daily: hist, byHour: BY_HOUR[s.biz], byWeekday: BY_WEEKDAY[s.biz], top: [], insight: null, insightBy: "rules", aov: null, newCustomers: 0, repeatCustomers: 0, hasDemo: true };
  const store = {
    mode: "mock" as "mock" | "api",
    analytics,
    s,
    biz: s.biz,
    business: { ...BUSINESSES[s.biz], name: accountNameFor(s.biz) ?? BUSINESSES[s.biz].name },
    orders: s.orders.filter((o) => o.biz === s.biz),
    allProducts: s.products.filter((p) => p.biz === s.biz),
    products: s.products.filter((p) => p.biz === s.biz && p.active),
    inventory: s.inventory.filter((i) => i.biz === s.biz),
    approvals: s.approvals.filter((a) => a.biz === s.biz),
    escalations: s.escalations.filter((e) => e.biz === s.biz),
    threads: s.threads.filter((t) => t.biz === s.biz),
    customers: s.customers,
    outbox: s.outbox,
    notices: list,
    unreadNotices: list.filter((n) => !s.readNotices.includes(n.id)),
    conv: (customerId: string): Conv => s.convs[`${s.biz}:${customerId}`] ?? emptyConv(),

    setBiz(biz: BizType) {
      commit({ ...get(), biz });
      toast(`Opened ${BUSINESSES[biz].name}`, { description: `${BUSINESSES[biz].kind} pack` });
    },
    // POST /api/orders/{id}/status
    moveOrder(id: string, to: Status): boolean {
      const st = get();
      const order = st.orders.find((o) => o.id === id);
      if (!order || order.status === to) return false;
      if (!canTransition(order.status, to, order.fulfilment)) {
        toast.error("That move isn't allowed", { description: `${id} can't go from ${order.status.replaceAll("_", " ")} to ${to.replaceAll("_", " ")}.` });
        return false;
      }
      const moved: Order = { ...order, status: to, events: [...order.events, { from: order.status, to, actor: "owner", at: now() }] };
      let next: State = { ...st, orders: st.orders.map((o) => (o.id === id ? moved : o)) };
      if (to === "confirmed") next = withLowPings(next, { ...next, ...moveStock(next, moved, -1) });
      if (to === "cancelled" && holdsStock(order.status)) next = { ...next, ...moveStock(next, moved, 1) };
      // Customer status updates are drafted in the customer's language and wait for approval, unless auto-send is on.
      if (["ready", "out_for_delivery", "delivered", "cancelled"].includes(to)) {
        const name = customerName(st, order.customerId);
        next = queueOrSend(next, { type: to === "cancelled" ? "cancellation" : "status_update", title: `${to === "cancelled" ? "Cancellation notice" : "Status update"} for ${id}`, to: name, body: statusTemplate(customerLang(st, order.customerId), id, to), orderId: id }, to !== "cancelled");
      }
      commit(next);
      toast.success(`${id} moved to ${to.replaceAll("_", " ")}`, to === "cancelled" && holdsStock(order.status) ? { description: "Stock returned to the shelf." } : undefined);
      return true;
    },
    // POST /api/orders
    addOrder(input: NewOrder): string {
      const { next, order } = createOrder(get(), input);
      commit(next);
      toast.success(`Order ${order.id} added to the board`);
      return order.id;
    },
    // PATCH /api/orders/{id}
    editOrder(id: string, patch: OrderPatch) {
      const st = get();
      commit({ ...st, orders: st.orders.map((o) => {
        if (o.id !== id) return o;
        const items = patch.items ?? o.items;
        return { ...o, ...patch, items, total: items.reduce((a, i) => a + i.unitPrice * i.qty, 0), cost: items.reduce((a, i) => a + i.unitCost * i.qty, 0) };
      }) });
      toast.success(`${id} updated`);
    },
    // POST /api/orders/{id}/payment
    setPayment(id: string, payment: Payment, amountPaid?: number) {
      const st = get();
      const before = st.orders.find((o) => o.id === id);
      commit({ ...st, orders: st.orders.map((o) => (o.id === id ? { ...o, payment, amountPaid: amountPaid ?? (payment === "paid" ? o.total : payment === "advance_paid" ? Math.round(o.total / 2) : 0) } : o)) });
      toast.success(`Payment for ${id} marked ${payment.replace("_", " ")}`, before ? { action: { label: "Undo", onClick: () => store.setPayment(id, before.payment, before.amountPaid) }, duration: 5000 } : undefined);
    },
    // POST /api/orders/{id}/assign-rider
    assignRider(id: string) {
      const st = get();
      const o = st.orders.find((x) => x.id === id);
      if (!o) return;
      const due = o.total - o.amountPaid;
      commit({ ...st, seq: st.seq + 1, approvals: [{ id: `a-${st.seq}`, biz: st.biz, type: "rider", title: `Assign rider for ${id}`, to: `Rider · ${st.settings.riderContact}`, orderId: id, status: "pending", decidedAt: null,
        body: `Salam! Pickup from ${BUSINESSES[st.biz].name}: order ${id}, ${o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}. Drop: ${o.address ?? "address on call"}. ${o.payment === "cod" || due > 0 ? `Collect ${rs(due)}.` : "Already paid."}` }, ...st.approvals] });
      toast("Rider message drafted", { description: "It waits in Approvals until you send it." });
    },
    // POST /api/orders/{id}/notify-customer
    notifyCustomer(id: string) {
      const st = get();
      const o = st.orders.find((x) => x.id === id);
      if (!o) return;
      const name = customerName(st, o.customerId);
      commit(queueOrSend(st, { type: "status_update", title: `Status update for ${id}`, to: name, body: statusTemplate(customerLang(st, o.customerId), id, o.status), orderId: id }, true));
      if (!st.settings.autoSend) toast("Update drafted in the customer's language", { description: "Approve it to send." });
    },
    // POST /api/conversations/{id}/draft-message
    draftApproval(a: Pick<Approval, "type" | "title" | "to" | "body" | "orderId">): string {
      const st = get();
      const id = `a-${st.seq}`;
      commit({ ...st, seq: st.seq + 1, approvals: [{ ...a, id, biz: st.biz, status: "pending", decidedAt: null }, ...st.approvals] });
      if (a.type !== "delivery") toast("Draft sent to your approval queue", { description: a.title });
      return id;
    },
    // POST /api/approvals/{id}/approve | reject
    decideApproval(id: string, status: "approved" | "rejected", body?: string, note?: string) {
      let st = get();
      const a = st.approvals.find((x) => x.id === id);
      if (!a) return;
      const finalBody = body ?? a.body;
      st = { ...st, approvals: st.approvals.map((x) => (x.id === id ? { ...x, status, decidedAt: now(), body: finalBody, note: note ?? (body && body !== a.body ? "Edited before sending" : x.note) } : x)) };
      if (a.type === "delivery") {
        // A courier booking: nothing is messaged; the delivery provider books it once it sees the approval.
        if (status === "approved") toast.success("Booking approved · Demo Courier is finding a rider", { description: "Logged in the decision ledger" });
        else toast("Booking rejected. Nothing was booked.");
      } else if (status === "approved") {
        st = ping(st, finalBody, a.type === "rider" ? "rider" : "customer", a.to);
        // Owner-sent messages show in the customer's thread too.
        const cust = st.customers.find((c) => a.to.startsWith(c.name));
        if (cust) st = { ...st, threads: upsertThread(st, cust.id, (t) => ({ ...t, messages: [...t.messages, message(st, "owner", finalBody)] })) };
        toast.success("Approved and sent", { description: `To ${a.to} · logged in the decision ledger` });
      } else toast("Rejected", { description: "Nothing was sent. Logged in the decision ledger." });
      commit(st);
    },
    // POST /api/escalations/{id}/resolve
    resolveEscalation(id: string) {
      const st = get();
      const e = st.escalations.find((x) => x.id === id);
      commit({
        ...st,
        escalations: st.escalations.map((x) => (x.id === id ? { ...x, status: "resolved" } : x)),
        threads: st.threads.map((t) => (e && t.key === `${e.biz}:${e.customerId}` ? { ...t, escalated: false } : t)),
      });
      toast.success("Escalation resolved");
    },
    // POST /api/simulator/send
    customerSays(customerId: string, text: string, opts: { channel?: Channel; voice?: boolean } = {}) {
      let st = get();
      const key = `${st.biz}:${customerId}`;
      const existing = st.threads.find((t) => t.key === key);
      const shown = opts.voice ? `🎤 Voice note · transcript: ${text}` : text;
      if (existing?.paused) {
        commit({ ...st, seq: st.seq + 1, threads: upsertThread(st, customerId, (t) => ({ ...t, unread: t.unread + 1, messages: [...t.messages, message(st, "in", shown)] })) });
        toast("Bot is paused for this chat", { description: "The message waits for you in the Inbox." });
        return;
      }
      const latest = st.orders.find((o) => o.biz === st.biz && o.customerId === customerId && o.status !== "delivered" && o.status !== "cancelled");
      const statusText = latest ? `${latest.id} — ${latest.status === "in_production" ? BUSINESSES[st.biz].making : latest.status.replaceAll("_", " ")}` : null;
      const prev = st.convs[key] ?? emptyConv();
      const r = runBot(text, prev, st.products.filter((p) => p.biz === st.biz && p.active), DEMO_NOW, statusText);
      let reply = r.reply;
      let conv = r.conv;
      const inbound = message(st, "in", shown, r.meta);
      if (r.order && r.order.deadline && r.order.fulfilment) {
        const cap = st.settings.capacity[st.biz];
        if (dayLoad(st.orders, st.biz, r.order.deadline) >= cap) {
          // FR-BOT-13 / FR-SCH-5: full on that day, so offer the next free slot instead of saving.
          const next = nextFreeDay(st.orders, st.biz, r.order.deadline, cap);
          const lang = conv.lang === "unset" ? "roman" : conv.lang;
          reply = capacityText(lang, fmtDue(r.order.deadline).split(",")[0] ?? "", fmtDue(next));
          conv = { ...conv, awaiting: "confirm", draft: { ...r.order, deadline: next } };
          st = ping(st, `Capacity reached for ${fmtDue(r.order.deadline).split(",")[0]}. ${customerName(st, customerId)} was offered ${fmtDue(next)}.`);
          toast.warning("Capacity full: next slot offered", { description: fmtDue(next) });
        } else {
          const made = createOrder(st, {
            customerId, items: r.order.items, fulfilment: r.order.fulfilment, address: r.order.address, deadline: r.order.deadline,
            payment: "unpaid", channel: opts.channel ?? "simulator", status: "confirmed", actor: "bot",
            pack: st.biz === "home_bakery" ? Object.fromEntries(r.order.items.filter((i) => i.notes).map((i) => ["Message on cake", (i.notes ?? "").replace("Message on cake: ", "")])) : {},
            note: r.order.items.map((i) => i.notes).filter(Boolean).join("; ") || null,
          });
          st = made.next;
          reply = reply.replace("{id}", made.order.id);
          toast.success(`New order ${made.order.id} from chat`, { description: `${rs(draftTotal(r.order))} · customer confirmed` });
        }
      }
      if (r.escalate) {
        st = { ...st, escalations: [{ id: `e-${st.seq}`, biz: st.biz, customerId, reason: r.escalate.reason, summary: r.escalate.summary, at: now(), status: "open" }, ...st.escalations] };
        st = ping(st, `${customerName(st, customerId)} needs you (${r.escalate.reason.replaceAll("_", " ")}): “${r.escalate.summary}”`);
        toast.warning("Needs you: customer escalation", { description: r.escalate.reason.replaceAll("_", " ") });
      }
      const custs = conv.lang !== "unset" ? st.customers.map((c) => (c.id === customerId ? { ...c, lang: conv.lang as Lang, lastSeenHours: 0 } : c)) : st.customers;
      commit({
        ...st, customers: custs, seq: st.seq + 1, convs: { ...st.convs, [key]: conv },
        threads: upsertThread(st, customerId, (t) => ({ ...t, unread: t.unread + 1, escalated: t.escalated || r.escalate !== null, messages: [...t.messages, inbound, message(st, "bot", reply)] })),
      });
    },
    // POST /api/simulator/send with phone_or_handle + name (FR-CUS-1: create on first contact)
    addCustomer(name: string, channel: Channel = "simulator"): string {
      const st = get();
      const n = st.customers.length + 1;
      const id = `c${n}-${st.seq}`;
      const c: Customer = { id, name: name.trim() || `Demo customer ${n}`, phone: `0300-00009${String(n).padStart(2, "0")}`, channel, lang: "en", notes: "New from the chat simulator.", balance: 0, pastOrders: 0, pastSpent: 0, firstSeenDays: 0, lastSeenHours: 0 };
      commit({ ...st, seq: st.seq + 1, customers: [...st.customers, c] });
      return id;
    },
    // POST /api/conversations/{id}/reset-state
    resetConversation(customerId: string) {
      const st = get();
      const key = `${st.biz}:${customerId}`;
      const convs = { ...st.convs };
      delete convs[key];
      commit({ ...st, convs, threads: st.threads.filter((t) => t.key !== key) });
    },
    // POST /api/conversations/{id}/reply
    ownerReply(customerId: string, text: string) {
      const st = get();
      commit({ ...ping(st, text, "customer", customerName(st, customerId)), threads: upsertThread(st, customerId, (t) => ({ ...t, unread: 0, messages: [...t.messages, message(st, "owner", text)] })) });
    },
    // POST /api/conversations/{id}/pause
    togglePause(customerId: string) {
      const st = get();
      const paused = !st.threads.find((t) => t.key === `${st.biz}:${customerId}`)?.paused;
      commit({ ...st, threads: upsertThread(st, customerId, (t) => ({ ...t, paused })) });
      toast(paused ? "Bot paused. You're in charge of this chat." : "Bot resumed for this chat.");
    },
    markRead(customerId: string) {
      const st = get();
      const t = st.threads.find((x) => x.key === `${st.biz}:${customerId}`);
      if (t && t.unread > 0) commit({ ...st, threads: st.threads.map((x) => (x === t ? { ...x, unread: 0 } : x)) });
    },
    // PATCH /api/customers/{id}
    updateCustomer(id: string, patch: Partial<Pick<Customer, "notes" | "name" | "lang">>) {
      const st = get();
      commit({ ...st, customers: st.customers.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
      toast.success("Customer card updated");
    },
    // POST /api/inventory/{id}/adjust
    adjustStock(itemId: string, change: number, reason: StockReason, note?: string) {
      const st = get();
      const item = st.inventory.find((i) => i.id === itemId);
      if (!item || !change) return;
      const next: State = {
        ...st, seq: st.seq + 1,
        inventory: st.inventory.map((i) => (i.id === itemId ? { ...i, qty: Math.max(0, Math.round((i.qty + change) * 100) / 100) } : i)),
        stockLog: [{ id: `s-${st.seq}`, itemId, change, reason, orderId: null, at: now(), note }, ...st.stockLog],
      };
      commit(withLowPings(st, next));
      toast.success(`${item.name}: ${change > 0 ? "+" : ""}${change} ${item.unit}`, { description: `Logged as ${reason}`, duration: 5000, action: { label: "Undo", onClick: () => store.adjustStock(itemId, -change, "correction", "Undo") } });
    },
    restock(itemId: string) {
      const item = get().inventory.find((i) => i.id === itemId);
      if (item) store.adjustStock(itemId, item.reorder, "restock");
    },
    // POST /api/inventory, PATCH /api/inventory/{id}
    saveInventoryItem(item: Omit<InventoryItem, "biz" | "id"> & { id?: string }) {
      const st = get();
      if (item.id) commit({ ...st, inventory: st.inventory.map((i) => (i.id === item.id ? { ...i, ...item, id: i.id } : i)) });
      else commit({ ...st, seq: st.seq + 1, inventory: [...st.inventory, { ...item, id: `inv-${st.seq}`, biz: st.biz }] });
      toast.success(item.id ? `${item.name} updated` : `${item.name} added to stock`);
    },
    // POST /api/products, PATCH /api/products/{id}, recipe lines via /api/recipes
    saveProduct(p: Omit<Product, "biz" | "id"> & { id?: string }) {
      const st = get();
      if (p.id) commit({ ...st, products: st.products.map((x) => (x.id === p.id ? { ...x, ...p, id: x.id } : x)) });
      else commit({ ...st, seq: st.seq + 1, products: [...st.products, { ...p, id: `p-${st.seq}`, biz: st.biz }] });
      toast.success(p.id ? `${p.name} saved` : `${p.name} added to the catalog`, { description: "The bot recognises it by every alias." });
    },
    toggleProduct(id: string) {
      const st = get();
      const p = st.products.find((x) => x.id === id);
      commit({ ...st, products: st.products.map((x) => (x.id === id ? { ...x, active: !x.active } : x)) });
      toast(p?.active ? `${p.name} deactivated` : `${p?.name} is back on the menu`, { description: p?.active ? "The bot will no longer offer it." : undefined });
    },
    // FR-RST-6/7/9: seat starts the timer, a waiter's tap stops it and is logged, clearing closes the session.
    seatTable(id: number) {
      const st = get();
      commit({ ...st, tables: st.tables.map((t) => (t.id === id ? { ...t, seatedAt: Date.now(), attendedBy: null, attendedAfterSecs: null } : t)) });
    },
    attendTable(id: number, waiter: string) {
      const st = get();
      const t = st.tables.find((x) => x.id === id);
      if (!t || t.seatedAt === null || t.attendedBy) return;
      const secs = Math.round((Date.now() - t.seatedAt) / 1000);
      commit({ ...st, seq: st.seq + 1, tables: st.tables.map((x) => (x.id === id ? { ...x, attendedBy: waiter, attendedAfterSecs: secs } : x)), attendLog: [{ id: `t-${st.seq}`, tableId: id, waiter, secs, at: new Date().toISOString() }, ...st.attendLog] });
      toast.success(`Table ${id}: ${waiter} is on it`, { description: `Attended after ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` });
    },
    clearTable(id: number) {
      const st = get();
      commit({ ...st, tables: st.tables.map((t) => (t.id === id ? { ...t, seatedAt: null, attendedBy: null, attendedAfterSecs: null } : t)) });
    },
    setZone(zone: Zone) {
      const st = get();
      commit({ ...st, zones: [...st.zones.filter((z) => z.tableId !== zone.tableId), zone] });
    },
    pingOwner(text: string) { commit(ping(get(), text)); },
    updateSettings(patch: Partial<Settings>) {
      const st = get();
      commit({ ...st, settings: { ...st.settings, ...patch } });
    },
    markNotice(id: string) { const st = get(); if (!st.readNotices.includes(id)) commit({ ...st, readNotices: [...st.readNotices, id] }); },
    markAllNotices() { const st = get(); commit({ ...st, readNotices: [...new Set([...st.readNotices, ...notices(st).map((n) => n.id)])] }); },
    // POST /api/summary/send-now (FR-SUM-2)
    summaryText(): string {
      const st = get();
      const mine = st.orders.filter((o) => o.biz === st.biz && o.status !== "cancelled");
      const today = mine.filter((o) => dayKey(o.deadline) === dayKey(now()));
      const tomorrow = mine.filter((o) => dayKey(o.deadline) === dayKey(new Date(DEMO_NOW.getTime() + DAY).toISOString()));
      const revenue = today.reduce((a, o) => a + o.total, 0);
      const profit = today.reduce((a, o) => a + o.total - o.cost, 0);
      const pending = mine.filter((o) => ["ready", "out_for_delivery"].includes(o.status) || (o.fulfilment === "delivery" && o.status !== "delivered")).length;
      const low = st.inventory.filter((i) => i.biz === st.biz && i.qty <= i.low);
      const esc = st.escalations.filter((e) => e.biz === st.biz && e.status === "open").length;
      return [
        `${BUSINESSES[st.biz].name} · daily summary`,
        `Today: ${today.length} orders · ${rs(revenue)} revenue · ${rs(profit)} profit`,
        `Pending deliveries: ${pending}`,
        `Low stock: ${low.length ? low.map((i) => i.name).join(", ") : "none"}`,
        `Open escalations: ${esc}`,
        `Tomorrow's deadlines: ${tomorrow.length ? tomorrow.map((o) => o.id).join(", ") : "none"}`,
      ].join("\n");
    },
    sendSummary() {
      const st = get();
      const text = store.summaryText();
      commit(ping(st, text, "summary"));
      toast.success("Daily summary sent to your WhatsApp", { description: "Mock mode: see it under Notifications › Sent" });
    },
    // POST /api/demo/reset (FR-DEMO-4)
    resetDemo() {
      commit(initial(get().biz));
      window.dispatchEvent(new Event("kc-demo-reset"));
      toast.success("Demo data reset", { description: "Back to the seeded ledger" });
    },
  };
  return store;
}

export type Store = ReturnType<typeof makeStore>;
export type StoreState = State;
export const StoreCtx = createContext<Store | null>(null);
const Ctx = StoreCtx;

// Keep the demo session across page refreshes (cleared by "Reset demo data" or closing the tab).
const SAVE_KEY = "kc-demo-state-v2";
function load(): State {
  try {
    const raw = typeof window !== "undefined" ? window.sessionStorage.getItem(SAVE_KEY) : null;
    if (raw) return { ...initial(), ...(JSON.parse(raw) as Partial<State>) };
  } catch { /* storage blocked or old shape: start fresh */ }
  return initial();
}
function save(st: State) {
  try { window.sessionStorage.setItem(SAVE_KEY, JSON.stringify(st)); } catch { /* ignore */ }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(load);
  const ref = useRef(state);
  ref.current = state;
  const accountKey = useAccountKey();
  const store = useMemo(
    () => makeStore(state, (next) => { ref.current = next; setState(next); save(next); }, () => ref.current),
    [state, accountKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore must be used inside StoreProvider");
  return v;
}
