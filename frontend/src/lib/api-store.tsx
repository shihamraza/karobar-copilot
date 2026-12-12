// API-backed store (SI-6). Same shape as the in-browser demo store, so every screen works unchanged.
// Reads poll the FastAPI backend (NFR-PERF-2: 2 s on live views); actions call the matching endpoint,
// then refetch. API money is integer paisa: converted to rupees here, at the boundary, and nowhere else.
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { API_URL, ApiError, api } from "./api";
import { session } from "./auth";
import { emptyConv, type Conv, type Draft, type Lang } from "./bot";
import { accountNameFor, useAccountKey } from "./account";
import { BUSINESSES, DEMO_NOW, seedTables, type Approval, type BizType, type Channel, type Customer, type Escalation, type InventoryItem, type Message, type Order, type OrderItem, type Payment, type PaymentProof, type Product, type TableState, type Thread } from "./demo-data";
import type { Fulfilment, Status } from "./orders";
import { StoreCtx, type Analytics, type AttendLog, type NewOrder, type Notice, type OrderPatch, type Outbox, type Settings, type StockLog, type StockReason, type Store, type StoreState, type Zone } from "./store";

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;
const rs = (paisa: number | null | undefined) => (paisa ?? 0) / 100;
const toPaisa = (rupees: number) => Math.round(rupees * 100);
const num = (id: string) => Number(String(id).split("-").pop());
const iso = (s: string | null | undefined) => (s ? (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`) : new Date().toISOString());

const LANG_LABEL: Record<string, string> = { en: "English", ur_roman: "Roman Urdu", ur_script: "Urdu script", ur: "Urdu", mixed: "Mixed", unknown: "Not sure yet" };
const customerLang = (pref: string, script: string): Lang => (pref === "en" ? "en" : script === "urdu" ? "urdu" : "roman");
const PACK_LABEL: Record<string, string> = { flavour: "Flavour", size: "Size", message_on_cake: "Message on cake", reference_photo: "Reference photo", slot: "Slot", waiter: "Waiter" };
const PACK_KEY = Object.fromEntries(Object.entries(PACK_LABEL).map(([k, v]) => [v, k]));

function describeExtracted(x: J): string {
  if (!x) return "";
  const p = x.parse;
  if (p) {
    return [
      (p.items ?? []).map((i: J) => `${i.qty} × ${i.product_name}${i.variant ? ` (${i.variant})` : ""}`).join(", "),
      (p.unknown_items ?? []).length ? `unknown: ${p.unknown_items.join(", ")}` : "",
      p.fulfilment ? `fulfilment: ${p.fulfilment}` : "",
      p.address ? `address: ${p.address}` : "",
      p.deadline ? `deadline: ${new Date(p.deadline).toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", hour: "numeric", minute: "2-digit" })}` : "",
      p.message_on_cake ? `message on cake: ${p.message_on_cake}` : "",
    ].filter(Boolean).join(" · ");
  }
  const d = (x.decision ?? []).filter((s: string) => s !== "handled");
  if (x.escalation || d.some((s: string) => s.startsWith("escalat"))) return `escalation: ${x.escalation?.reason ?? d.join(", ")}`;
  return d.join(" · ");
}

function paymentOf(c: J): PaymentProof {
  const view: string | null = c.screenshot_view_url ?? null;
  return { verdict: c.verdict ?? "incomplete", checks: c.checks ?? [], note: c.note,
    screenshotUrl: view ? (view.startsWith("http") ? view : `${API_URL}${view}`) : null,
    amount: c.extracted?.amount_rupees ?? null, transactionId: c.extracted?.transaction_id || undefined, provider: c.extracted?.provider || undefined };
}

function mapMessage(m: J): Message {
  const dir: Message["dir"] = m.direction === "in" ? "in" : m.sender === "owner" ? "owner" : "bot";
  const meta = dir === "in" && (m.intent || m.detected_language)
    ? { language: LANG_LABEL[m.detected_language] ?? m.detected_language ?? "", intent: m.intent ?? "other", confidence: m.confidence ?? 0.9, extracted: describeExtracted(m.extracted), parser: m.parser ?? undefined }
    : null;
  const view: string | null = m.media_view_url ?? null;
  const mediaUrl = view ? (view.startsWith("http") ? view : `${API_URL}${view}`) : null;
  const mediaKind = m.media_kind ?? (m.transcript ? "audio" : m.media_url ? "image" : null);
  return { id: String(m.id), dir, text: m.transcript ?? m.text ?? "", at: iso(m.at), meta, mediaUrl, mediaKind, quickReplies: m.quick_replies };
}

function mapOrder(o: J, prefix: string): Order {
  const pack: Record<string, string> = {};
  for (const [k, v] of Object.entries(o.pack_fields ?? {})) if (v !== null && v !== "") pack[PACK_LABEL[k] ?? k] = String(v);
  if (o.table_number) pack["Table"] = String(o.table_number);
  const items: OrderItem[] = (o.items ?? []).map((i: J) => ({ productId: String(i.product_id), name: i.product_name, qty: i.qty, variant: i.variant, notes: i.notes || null, unitPrice: rs(i.unit_price_paisa), unitCost: rs(i.unit_cost_paisa) }));
  return {
    id: `${prefix}-${o.id}`, biz: "general", customerId: String(o.customer_id), channel: (o.source_channel === "waiter" ? "walk_in" : o.source_channel) as Channel, status: o.status,
    fulfilment: (o.fulfilment ?? "pickup") as Fulfilment, address: o.address || null, deadline: iso(o.deadline ?? o.created_at), payment: o.payment_status,
    amountPaid: rs(o.amount_paid_paisa), total: rs(o.total_paisa), cost: rs(o.cost_paisa), items, note: o.notes || null, pack,
    events: (o.events ?? []).map((e: J) => ({ from: e.from_status, to: e.to_status, actor: e.actor, at: iso(e.at) })), createdAt: iso(o.created_at),
    allowed: o.allowed_transitions, overdue: o.is_overdue, dueSoon: o.is_due_soon,
  };
}

const NOTICE_TO = (link: string): Notice["to"] =>
  link.includes("approval") ? "/app/approvals" : link.includes("inventory") || link.includes("stock") ? "/app/inventory" : link.includes("conversation") || link.includes("escalation") ? "/app/inbox" : link.includes("schedule") || link.includes("capacity") ? "/app/schedule" : "/app/orders";
const NOTICE_KIND = (t: string): Notice["kind"] =>
  t.includes("escalat") ? "escalation" : t.includes("approval") ? "approval" : t.includes("stock") ? "low_stock" : t.includes("capacity") ? "capacity" : t.includes("table") ? "table" : "due_soon";

async function run<T>(label: string, fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
  try {
    const r = await fn();
    if (ok) toast.success(ok);
    return r;
  } catch (e) {
    const err = e as ApiError;
    let detail = err.message;
    try { const j = JSON.parse(err.message); detail = typeof j.detail === "string" ? j.detail : j.detail?.message ?? JSON.stringify(j.detail); } catch { /* plain text */ }
    if (err.status === 409) toast.error(`${label}: not allowed`, { description: detail });
    else if (err.status === 401) { toast.error("Session expired", { description: "Please sign in again." }); window.location.hash.startsWith("#/") ? (window.location.hash = "#/login") : window.location.assign("/login"); }
    else toast.error(`${label} failed`, { description: detail.slice(0, 160) });
    return undefined;
  }
}

export function ApiStoreProvider({ children, bizHint }: { children: ReactNode; bizHint?: string }) {
  const qc = useQueryClient();
  // Staff tokens can read orders and products only (FR-SEC-2); owner-only queries stay off for them.
  const owner = session()?.role !== "staff";
  const poll = (ms: number) => ({ refetchInterval: ms, refetchIntervalInBackground: false, staleTime: ms / 2 });
  const ownerPoll = (ms: number) => ({ ...poll(ms), enabled: owner });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: api.settings, ...ownerPoll(10_000) });
  // Board data: every open order, plus orders closed in the last 3 days (the API caps a list at 300, oldest deadline first).
  const ordersQ = useQuery({
    queryKey: ["orders"],
    queryFn: async () => {
      const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
      const [open, closed] = await Promise.all([api.orders({ include_closed: false }), api.ordersQuery(`status=delivered&status=cancelled&date_from=${encodeURIComponent(since)}&limit=300`)]);
      const seen = new Set<number>();
      return [...(open as J[]), ...(closed as J[])].filter((o) => (seen.has(o.id) ? false : (seen.add(o.id), true)));
    },
    ...poll(3000),
  });
  const customersQ = useQuery({ queryKey: ["customers"], queryFn: () => api.customers(), ...ownerPoll(5000) });
  const productsQ = useQuery({ queryKey: ["products"], queryFn: api.products, ...poll(15_000) });
  const inventoryQ = useQuery({ queryKey: ["inventory"], queryFn: api.inventory, ...ownerPoll(3000) });
  const logsQ = useQuery({ queryKey: ["stock-logs"], queryFn: api.stockLogs, ...ownerPoll(5000) });
  const approvalsQ = useQuery({ queryKey: ["approvals"], queryFn: () => api.approvals(""), ...ownerPoll(2000) });
  const escalationsQ = useQuery({ queryKey: ["escalations"], queryFn: () => api.escalations(""), ...ownerPoll(2000) });
  const convsQ = useQuery({ queryKey: ["conversations"], queryFn: api.conversations, ...ownerPoll(2000) });
  const notifQ = useQuery({ queryKey: ["notifications"], queryFn: api.notifications, ...ownerPoll(2000) });
  const ownerQ = useQuery({ queryKey: ["owner-messages"], queryFn: api.ownerMessages, ...ownerPoll(3000) });
  const dashQ = useQuery({ queryKey: ["dashboard"], queryFn: api.dashboard, ...ownerPoll(30_000) });
  const insightQ = useQuery({ queryKey: ["insights"], queryFn: api.insights, ...ownerPoll(60_000) });
  const summaryQ = useQuery({ queryKey: ["summary"], queryFn: api.summaryPreview, ...ownerPoll(15_000) });
  const convList = (convsQ.data ?? []) as J[];
  const detailQs = useQueries({ queries: convList.map((c) => ({ queryKey: ["conversation", c.id], queryFn: () => api.conversation(c.id), ...poll(2000) })) });
  const productList = (productsQ.data ?? []) as J[];
  const recipeQs = useQueries({ queries: productList.map((p) => ({ queryKey: ["recipe", p.id], queryFn: () => api.recipe(p.id), staleTime: 30_000 })) });

  // Things the backend doesn't keep yet: table timers (until C's CCTV router), zones, owner pings typed by staff.
  const [tables, setTables] = useState<TableState[]>(() => seedTables());
  const [zones, setZones] = useState<Zone[]>([{ tableId: 1, x: 6, y: 52, w: 22, h: 30 }, { tableId: 2, x: 33, y: 55, w: 16, h: 26 }, { tableId: 3, x: 55, y: 50, w: 24, h: 34 }]);
  const [attendLog, setAttendLog] = useState<AttendLog[]>([]);
  const [localOutbox, setLocalOutbox] = useState<Outbox[]>([]);
  const [localSettings, setLocalSettings] = useState({ attendThresholdMin: 3 });

  const refresh = (...keys: string[]) => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] })));

  const accountKey = useAccountKey();
  const store = useMemo((): Store => {
    const b = (settingsQ.data ?? {}) as J;
    const biz = (b.type ?? bizHint ?? "home_bakery") as BizType;
    const prefix = BUSINESSES[biz]?.prefix ?? "KC";
    const orders = ((ordersQ.data ?? []) as J[]).map((o) => ({ ...mapOrder(o, prefix), biz }));
    const products: Product[] = productList.map((p, i) => ({
      id: String(p.id), biz, name: p.name, aliases: [...(p.aliases?.en ?? []), ...(p.aliases?.roman ?? []), ...(p.aliases?.ur ?? [])], category: p.category, price: rs(p.price_paisa), cost: rs(p.recipe_cost_paisa ?? p.cost_price_paisa),
      unit: p.unit, variants: (p.variants ?? []).map((v: J) => ({ name: v.name, delta: rs(v.price_delta_paisa) })), recipe: ((recipeQs[i]?.data ?? []) as J[]).map((r) => [String(r.item_id), r.qty_per_unit] as [string, number]), active: p.active,
    }));
    const inventory: InventoryItem[] = ((inventoryQ.data ?? []) as J[]).map((i) => ({ id: String(i.id), biz, name: i.name, qty: i.quantity, unit: i.unit, low: i.low_stock_threshold, reorder: i.reorder_quantity }));
    const customers: Customer[] = ((customersQ.data ?? []) as J[]).map((c) => ({
      id: String(c.id), name: c.name, phone: c.phone_or_handle, channel: (c.channel === "waiter" ? "walk_in" : c.channel) as Channel, lang: customerLang(c.language_preference, c.preferred_script), notes: c.notes ?? "",
      balance: rs(c.outstanding_balance_paisa),
      // Server totals cover all history; the board only holds recent orders, so subtract those to avoid double counting.
      pastOrders: Math.max(0, (c.order_count ?? 0) - orders.filter((o) => o.customerId === String(c.id) && o.status !== "cancelled").length),
      pastSpent: Math.max(0, rs(c.total_spent_paisa) - orders.filter((o) => o.customerId === String(c.id) && o.status !== "cancelled").reduce((a, o) => a + o.total, 0)),
      firstSeenDays: Math.max(0, Math.round((Date.now() - new Date(iso(c.first_seen)).getTime()) / 86_400_000)), lastSeenHours: Math.max(0, Math.round((Date.now() - new Date(iso(c.last_seen)).getTime()) / 3_600_000)),
    }));
    const nameOf = (id: string) => customers.find((c) => c.id === id)?.name ?? "Customer";
    const approvals: Approval[] = ((approvalsQ.data ?? []) as J[]).map((a) => {
      const p = a.drafted_payload ?? {};
      const to = p.customer_id ? nameOf(String(p.customer_id)) : a.type.includes("rider") ? `Rider · ${p.to ?? ""}` : p.to_name ?? p.customer_name ?? p.to ?? "Customer";
      const type = (a.type === "payment_verification" ? "payment" : a.type === "delivery_booking" ? "delivery" : a.type.includes("rider") ? "rider" : a.type.includes("refund") ? "refund" : a.type.includes("discount") ? "discount" : a.type.includes("cancel") ? "cancellation" : a.type.includes("status") ? "status_update" : a.type.includes("remind") ? "reminder" : "proactive") as Approval["type"];
      return { id: String(a.id), biz, type, title: a.title, to: String(to), body: p.text ?? p.message ?? p.body ?? JSON.stringify(p), orderId: a.order_id ? `${prefix}-${a.order_id}` : null, status: a.status, decidedAt: a.decided_at ? iso(a.decided_at) : null, note: a.note || undefined, error: a.execution_result?.error, payment: a.type === "payment_verification" ? paymentOf(a.context ?? {}) : undefined };
    });
    const escalations: Escalation[] = ((escalationsQ.data ?? []) as J[]).map((e) => ({ id: String(e.id), biz, customerId: String(e.customer_id), reason: e.reason, summary: String(e.summary ?? "").replace(/^"|"$/g, ""), at: iso(e.created_at), status: e.status === "open" ? "open" : "resolved" }));
    const details = detailQs.map((q) => q.data as J).filter(Boolean);
    const threads: Thread[] = convList.map((c) => {
      const d = details.find((x) => x.id === c.id);
      return { key: `${biz}:${c.customer_id}`, biz, customerId: String(c.customer_id), messages: (d?.messages ?? []).map(mapMessage), paused: c.bot_paused, escalated: c.has_open_escalation, unread: c.unread_count };
    });
    const convIdOf = (customerId: string) => convList.find((c) => String(c.customer_id) === customerId)?.id as number | undefined;
    const notifs = (notifQ.data ?? []) as J[];
    const notices: Notice[] = notifs.map((n) => {
      const link = String(n.link ?? "");
      const ord = link.match(/orders\/(\d+)/)?.[1];
      const conv = link.match(/inbox\/(\d+)|conversations\/(\d+)/);
      const convId = Number(conv?.[1] ?? conv?.[2]);
      const cust = convList.find((c) => c.id === convId)?.customer_id;
      const search: Record<string, string> | undefined = ord ? { order: `${prefix}-${ord}` } : cust ? { c: String(cust) } : undefined;
      return { id: String(n.id), kind: NOTICE_KIND(n.type), title: n.title, body: n.body, to: ord ? "/app/orders" : conv ? "/app/inbox" : NOTICE_TO(link), ...(search ? { search } : {}) };
    });
    const unreadNotices = notices.filter((n) => !notifs.find((x) => String(x.id) === n.id)?.read);
    const outbox: Outbox[] = [...localOutbox, ...((ownerQ.data ?? []) as J[]).map((m) => ({ id: `om-${m.id}`, channel: "whatsapp" as const, to: m.to, kind: (m.kind?.includes("summary") ? "summary" : m.kind?.includes("rider") ? "rider" : m.kind?.includes("customer") ? "customer" : "owner_ping") as Outbox["kind"], text: m.text, at: iso(m.at) }))];
    const stockLog: StockLog[] = ((logsQ.data ?? []) as J[]).map((l) => ({ id: String(l.id), itemId: String(l.item_id), change: l.change, reason: l.reason, orderId: l.order_id ? `${prefix}-${l.order_id}` : null, at: iso(l.at), note: l.note || undefined }));
    const settings: Settings = {
      autoSend: !!b.auto_send_status_updates, summaryTime: b.summary_time ?? "21:00", ownerContact: b.owner_contact ?? "", riderContact: b.rider_contact ?? "", cctv: (b.enabled_modules ?? []).includes("cctv"),
      capacity: { general: b.capacity_per_day ?? 10, home_bakery: b.capacity_per_day ?? 10, restaurant: b.capacity_per_day ?? 10 }, slotCapacity: b.capacity_per_slot ?? 2, slotMinutes: b.slot_minutes ?? 60,
      attendThresholdMin: localSettings.attendThresholdMin, timezone: b.timezone ?? "Asia/Karachi", currency: "PKR", ownerLang: b.owner_language === "ur" ? "roman" : "en",
      languages: { en: (b.supported_languages ?? ["en"]).includes("en"), roman: (b.supported_languages ?? []).includes("ur"), urdu: (b.supported_languages ?? []).includes("ur") },
    };
    const s: StoreState = { biz, orders, products, customers, inventory, stockLog, approvals, escalations, threads, convs: {}, tables, zones, attendLog, outbox, readNotices: [], settings, seq: 1 };

    const dash = (dashQ.data ?? {}) as J;
    const daily = ((dash.revenue_profit ?? []) as J[]).slice(-30).map((p) => ({ label: new Date(`${p.period}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }), date: `${p.period}T12:00:00Z`, revenue: rs(p.revenue_paisa), profit: rs(p.profit_paisa), orders: p.orders }));
    const byHour24 = (dash.orders_by_hour ?? []) as number[];
    const analytics: Analytics = {
      daily, byHour: byHour24.length === 24 ? byHour24.slice(10, 22) : Array(12).fill(0), byWeekday: (dash.orders_by_weekday ?? Array(7).fill(0)) as number[],
      top: ((dash.top_products ?? []) as J[]).map((t) => ({ name: t.name, qty: t.qty, revenue: rs(t.revenue_paisa) })),
      insight: (insightQ.data as J)?.text ?? null, insightBy: (insightQ.data as J)?.generated_by ?? "rules", aov: dash.average_order_value_paisa != null ? rs(dash.average_order_value_paisa) : null,
      newCustomers: dash.new_customers ?? 0, repeatCustomers: dash.repeat_customers ?? 0, hasDemo: !!dash.has_demo_data,
    };

    const conv = (customerId: string): Conv => {
      const c = convList.find((x) => String(x.customer_id) === customerId);
      const d = details.find((x) => x.id === c?.id);
      const st = d?.state ?? {};
      const lang: Conv["lang"] = c?.language_state !== "set" ? "unset" : customerLang(c.language_preference, customers.find((x) => x.id === customerId)?.lang === "urdu" ? "urdu" : "latin");
      const dr = st.draft;
      const draft: Draft | null = dr ? {
        items: (dr.items ?? []).map((i: J) => { const p = products.find((x) => x.id === String(i.product_id)); return { productId: String(i.product_id), name: i.name, qty: i.qty, variant: i.variant, notes: i.notes || null, unitPrice: (p?.price ?? 0) + (p?.variants.find((v) => v.name === i.variant)?.delta ?? 0), unitCost: p?.cost ?? 0 }; }),
        fulfilment: dr.fulfilment ?? null, address: dr.address ?? null, deadline: dr.deadline ? iso(dr.deadline) : null,
      } : null;
      const stage = st.stage ?? d?.stage ?? "idle";
      return { ...emptyConv(), lang, awaiting: stage === "awaiting_language" ? "lang" : stage === "awaiting_confirmation" || stage === "confirming" ? "confirm" : null, draft };
    };

    const ping = (text: string) => setLocalOutbox((o) => [{ id: `local-${Date.now()}`, channel: "whatsapp", to: `Owner · ${settings.ownerContact}`, kind: "owner_ping", text, at: new Date().toISOString() }, ...o]);
    const patchSettings = (body: J) => run("Saving settings", () => api.updateSettings(body)).then(() => refresh("settings"));
    const orderBody = (input: Partial<NewOrder> & { items?: OrderItem[] }) => ({
      ...(input.items ? { items: input.items.map((i) => ({ product_id: num(i.productId), qty: i.qty, variant: i.variant, notes: i.notes ?? "" })) } : {}),
      ...(input.fulfilment ? { fulfilment: input.fulfilment } : {}),
      ...(input.address !== undefined ? { address: input.address ?? "" } : {}),
      ...(input.deadline ? { deadline: input.deadline } : {}),
      ...(input.pack ? { pack_fields: Object.fromEntries(Object.entries(input.pack).filter(([k]) => k !== "Table").map(([k, v]) => [PACK_KEY[k] ?? k, v])), ...(input.pack["Table"] ? { table_number: input.pack["Table"] } : {}) } : {}),
    });

    const self: Store = {
      mode: "api",
      analytics,
      s,
      biz,
      business: { ...(BUSINESSES[biz] ?? BUSINESSES.general), name: accountNameFor(biz) ?? b.name ?? BUSINESSES[biz]?.name },
      orders, allProducts: products, products: products.filter((p) => p.active), inventory, approvals, escalations, threads, customers, outbox, notices, unreadNotices, conv,

      setBiz(next: BizType) {
        if (next === "general") { void patchSettings({ type: "general" }); return; }
        if (!window.confirm(`Switch to the ${BUSINESSES[next].kind} demo? This resets the backend demo data.`)) return;
        void run("Switching business", () => api.resetDemo(next), `Opened the ${BUSINESSES[next].kind.toLowerCase()} demo`).then(() => qc.invalidateQueries());
      },
      moveOrder(id: string, to: Status) {
        void run(`Moving ${id}`, () => api.moveOrder(num(id), to), `${id} moved to ${to.replaceAll("_", " ")}`).then(() => refresh("orders", "inventory", "approvals", "notifications", "stock-logs", "owner-messages"));
        return true;
      },
      addOrder(input: NewOrder) {
        const body = { ...orderBody(input), ...(input.customerId ? { customer_id: num(input.customerId) } : { customer_name: input.customerName ?? "Walk-in", customer_phone: "+920000000000" }), source_channel: input.pack["Waiter"] ? "waiter" : input.channel, payment_status: input.payment, notes: input.note ?? "", confirm: input.status === "confirmed" };
        void run("Creating order", () => api.createOrder(body), "Order added to the board").then(() => refresh("orders", "inventory", "notifications"));
        return "";
      },
      editOrder(id: string, patch: OrderPatch) {
        const body = { ...orderBody({ ...patch, pack: patch.pack }), ...(patch.note !== undefined ? { notes: patch.note ?? "" } : {}) };
        void run(`Saving ${id}`, () => api.updateOrder(num(id), body), `${id} updated`).then(() => refresh("orders", "inventory"));
      },
      setPayment(id: string, payment: Payment, amountPaid?: number) {
        const before = orders.find((o) => o.id === id);
        void run("Saving payment", () => api.setPayment(num(id), { payment_status: payment, ...(amountPaid !== undefined ? { amount_paid_paisa: toPaisa(amountPaid) } : {}) })).then((r) => {
          if (r !== undefined) toast.success(`Payment for ${id} saved`, before ? { duration: 5000, action: { label: "Undo", onClick: () => self.setPayment(id, before.payment, before.amountPaid) } } : undefined);
          return refresh("orders", "customers");
        });
      },
      assignRider(id: string) { void run("Drafting rider message", () => api.assignRider(num(id)), "Rider message drafted · waiting in Approvals").then(() => refresh("approvals")); },
      notifyCustomer(id: string) { void run("Drafting customer update", () => api.notifyCustomer(num(id)), "Customer update drafted").then(() => refresh("approvals", "owner-messages")); },
      draftApproval(a: Pick<Approval, "type" | "title" | "to" | "body" | "orderId">) {
        const cust = customers.find((c) => a.to.startsWith(c.name));
        const cid = cust ? convIdOf(cust.id) : undefined;
        if (!cid) { toast.error("No chat with this customer yet", { description: "Drafts are sent through the customer's conversation." }); return ""; }
        void run("Drafting message", () => api.draftMessage(cid, a.body), "Draft sent to your approval queue").then(() => refresh("approvals"));
        return "";
      },
      decideApproval(id: string, status: "approved" | "rejected", body?: string, note?: string) {
        const orig = approvals.find((x) => x.id === id);
        const p = status === "approved" ? api.approve(Number(id), { ...(body && body !== orig?.body ? { edited_text: body } : {}), note: note ?? "" }) : api.reject(Number(id), note ?? "");
        void run(status === "approved" ? "Approving" : "Rejecting", () => p, status === "approved" ? (orig?.type === "delivery" ? "Booking approved · Demo Courier is finding a rider" : "Approved and sent") : "Rejected. Nothing was sent.").then(() => refresh("approvals", "owner-messages", "orders", "conversations", "deliveries"));
      },
      resolveEscalation(id: string) { void run("Resolving", () => api.resolveEscalation(Number(id)), "Escalation resolved").then(() => refresh("escalations", "conversations", "notifications")); },
      customerSays(customerId: string, text: string, opts: { channel?: Channel; voice?: boolean } = {}) {
        const call = opts.voice ? () => api.simulatorVoice(num(customerId), text) : () => api.simulatorSend({ customer_id: num(customerId), text });
        return run("Sending", call).then(() => refresh("conversations", "orders", "escalations", "notifications", "inventory", "approvals", "customers"));
      },
      addCustomer(name: string, channel: Channel = "simulator") {
        const phone = `+92000000${String(Date.now()).slice(-4)}`;
        const tmp = `new:${phone}`;
        void run("Adding customer", () => api.createCustomer({ name: name.trim() || "New Demo Customer", phone_or_handle: phone, channel, language_preference: "unset", preferred_script: "latin" })).then(() => refresh("customers"));
        return tmp;
      },
      resetConversation(customerId: string) { const cid = convIdOf(customerId); if (cid) void run("Resetting chat", () => api.resetConversation(cid), "Chat reset").then(() => refresh("conversations", "conversation")); },
      ownerReply(customerId: string, text: string) { const cid = convIdOf(customerId); if (cid) void run("Sending reply", () => api.reply(cid, text)).then(() => refresh("conversations", "conversation", "owner-messages")); },
      togglePause(customerId: string) {
        const c = convList.find((x) => String(x.customer_id) === customerId);
        if (c) void run("Updating chat", () => api.pause(c.id, !c.bot_paused), c.bot_paused ? "Bot resumed for this chat." : "Bot paused. You're in charge of this chat.").then(() => refresh("conversations"));
      },
      markRead(_customerId: string) { /* the backend marks a thread read when it is opened */ },
      updateCustomer(id: string, patch: Partial<Pick<Customer, "notes" | "name" | "lang">>) {
        void run("Saving customer", () => api.updateCustomer(Number(id), { ...(patch.notes !== undefined ? { notes: patch.notes } : {}), ...(patch.name ? { name: patch.name } : {}) }), "Customer card updated").then(() => refresh("customers"));
      },
      adjustStock(itemId: string, change: number, reason: StockReason, note?: string) {
        if (reason === "order") return;
        void run("Adjusting stock", () => api.adjustStock(Number(itemId), { change, reason, note: note ?? "" })).then((r) => {
          if (r !== undefined) toast.success(`Stock ${change > 0 ? "+" : ""}${change} logged as ${reason}`, { duration: 5000, action: { label: "Undo", onClick: () => self.adjustStock(itemId, -change, "correction", "Undo") } });
          return refresh("inventory", "stock-logs", "notifications");
        });
      },
      restock(itemId: string) { const i = inventory.find((x) => x.id === itemId); if (i) self.adjustStock(itemId, i.reorder, "restock"); },
      saveInventoryItem(item: Omit<InventoryItem, "biz" | "id"> & { id?: string }) {
        const body = { name: item.name, unit: item.unit, low_stock_threshold: item.low, reorder_quantity: item.reorder };
        void run("Saving stock item", () => (item.id ? api.updateInventoryItem(Number(item.id), body) : api.createInventoryItem({ ...body, quantity: item.qty })), `${item.name} saved`).then(() => refresh("inventory"));
      },
      saveProduct(p: Omit<Product, "biz" | "id"> & { id?: string }) {
        const isUr = (a: string) => /[؀-ۿ]/.test(a);
        const body = { name: p.name, category: p.category, price_paisa: toPaisa(p.price), cost_price_paisa: toPaisa(p.cost), unit: p.unit, active: p.active, variants: p.variants.map((v) => ({ name: v.name, price_delta_paisa: toPaisa(v.delta), aliases: [] })), aliases: { en: p.aliases.filter((a) => !isUr(a)), ur: p.aliases.filter(isUr), roman: [] } };
        void run("Saving product", async () => {
          const saved = (p.id ? await api.updateProduct(Number(p.id), body) : await api.createProduct(body)) as J;
          const old = (p.id ? ((await api.recipe(Number(p.id))) as J[]) : []);
          for (const r of old) await api.deleteRecipeLine(r.id);
          for (const [itemId, q] of p.recipe) await api.addRecipeLine({ product_id: saved.id, item_id: Number(itemId), qty_per_unit: q });
        }, `${p.name} saved`).then(() => refresh("products", "recipe"));
      },
      toggleProduct(id: string) { const p = products.find((x) => x.id === id); if (p) void run("Updating product", () => api.updateProduct(Number(id), { active: !p.active }), p.active ? `${p.name} deactivated` : `${p.name} is back on the menu`).then(() => refresh("products")); },
      seatTable(id: number) { setTables((ts) => ts.map((t) => (t.id === id ? { ...t, seatedAt: Date.now(), attendedBy: null, attendedAfterSecs: null } : t))); },
      attendTable(id: number, waiter: string) {
        const t = tables.find((x) => x.id === id);
        if (!t || t.seatedAt === null || t.attendedBy) return;
        const secs = Math.round((Date.now() - t.seatedAt) / 1000);
        setTables((ts) => ts.map((x) => (x.id === id ? { ...x, attendedBy: waiter, attendedAfterSecs: secs } : x)));
        setAttendLog((l) => [{ id: `t-${Date.now()}`, tableId: id, waiter, secs, at: new Date().toISOString() }, ...l]);
        toast.success(`Table ${id}: ${waiter} is on it`);
      },
      clearTable(id: number) { setTables((ts) => ts.map((t) => (t.id === id ? { ...t, seatedAt: null, attendedBy: null, attendedAfterSecs: null } : t))); },
      setZone(zone: Zone) { setZones((zs) => [...zs.filter((z) => z.tableId !== zone.tableId), zone]); },
      pingOwner: ping,
      updateSettings(patch: Partial<Settings>) {
        const body: J = {};
        if (patch.capacity) body.capacity_per_day = patch.capacity[biz];
        if (patch.slotCapacity !== undefined) body.capacity_per_slot = patch.slotCapacity;
        if (patch.slotMinutes !== undefined) body.slot_minutes = patch.slotMinutes;
        if (patch.autoSend !== undefined) body.auto_send_status_updates = patch.autoSend;
        if (patch.summaryTime !== undefined) body.summary_time = patch.summaryTime;
        if (patch.ownerContact !== undefined) body.owner_contact = patch.ownerContact;
        if (patch.riderContact !== undefined) body.rider_contact = patch.riderContact;
        if (patch.timezone !== undefined) body.timezone = patch.timezone;
        if (patch.ownerLang !== undefined) body.owner_language = patch.ownerLang === "roman" ? "ur" : "en";
        if (patch.languages) body.supported_languages = [...(patch.languages.en ? ["en"] : []), ...(patch.languages.roman || patch.languages.urdu ? ["ur"] : [])];
        if (patch.cctv !== undefined) body.enabled_modules = patch.cctv ? [...new Set([...(b.enabled_modules ?? []), "cctv"])] : (b.enabled_modules ?? []).filter((m: string) => m !== "cctv");
        if (patch.attendThresholdMin !== undefined) setLocalSettings({ attendThresholdMin: patch.attendThresholdMin });
        if (Object.keys(body).length) void patchSettings(body);
      },
      markNotice(id: string) { void api.readNotification(Number(id)).then(() => refresh("notifications")).catch(() => undefined); },
      markAllNotices() { void run("Marking read", () => api.readAllNotifications()).then(() => refresh("notifications")); },
      summaryText() { return (summaryQ.data as J)?.text ?? "Loading the summary…"; },
      sendSummary() { void run("Sending summary", () => api.sendSummary(), "Daily summary sent to the owner's WhatsApp").then(() => refresh("owner-messages", "summary")); },
      resetDemo() { void run("Resetting demo", () => api.resetDemo(biz === "restaurant" ? "restaurant" : "home_bakery"), "Demo data reset").then(() => qc.invalidateQueries()); },
    } as unknown as Store;
    return self;
  }, [settingsQ.data, ordersQ.data, customersQ.data, productsQ.data, inventoryQ.data, logsQ.data, approvalsQ.data, escalationsQ.data, convsQ.data, notifQ.data, ownerQ.data, dashQ.data, insightQ.data, summaryQ.data, detailQs.map((q) => q.dataUpdatedAt).join(), recipeQs.map((q) => q.dataUpdatedAt).join(), tables, zones, attendLog, localOutbox, localSettings, accountKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if ((owner && settingsQ.isLoading) || ordersQ.isLoading) {
    return (
      <div className="tex-cream grid min-h-screen place-items-center" aria-busy="true">
        <p className="hand animate-pulse text-3xl text-muted-foreground">Opening the ledger…</p>
      </div>
    );
  }
  void DEMO_NOW;
  return <StoreCtx.Provider value={store}>{children}</StoreCtx.Provider>;
}
