// Delivery booking with a mock courier ("Demo Courier"). SRS 1.2 keeps real courier integration out of scope,
// so this sits behind a provider interface (book / cancel / track) that a real courier adapter can replace later.
// Booking spends money, so nothing is booked until the owner approves (FR-APP-3, NFR-PRIV-3).
// Job state is derived from timestamps, so every open tab (owner, tracking page) shows the same rider position.
// Two modes, same shape: in demo mode jobs live in localStorage and the approval is a store approval of type
// "delivery"; with the backend, jobs come from /api/deliveries and the approval is a delivery_booking approval.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { api } from "./api";
import { session } from "./auth";
import { useDataSource } from "./data-source";
import { BUSINESSES, ORDERS, customerById, type BizType, type Order } from "./demo-data";
import { useStore } from "./store";

export type DeliveryState = "awaiting_approval" | "searching" | "rider_assigned" | "at_pickup" | "picked_up" | "en_route" | "delivered" | "failed" | "cancelled";
export type Pt = [number, number];
export type Quote = { from: string; to: string; fromPt: Pt; toPt: Pt; route: Pt[]; km: number; etaMin: number; fee: number; cod: number; known: boolean };
export type Job = {
  id: string; token: string; orderId: string; customer: string; items: string; quote: Quote; createdAt: number;
  approvedAt: number | null; cancelledAt: number | null; failAfterSearch: boolean; rider: { name: string; phone: string; vehicle: string };
  fired: string[];
  approvalId?: string | null; // the Approvals-queue item that gates the booking
  fixed?: DeliveryState; // seeded / server-driven: the state is given, not derived from the clock
  deliveredAt?: number | null; // marked delivered by hand
  etaAt?: number | null;
  pickedUpAt?: number | null;
  biz?: BizType;
};

// Stylised city: a 1000 × 640 map with seeded demo areas (no real geocoder offline).
export const AREAS: { name: string; pt: Pt; match: RegExp }[] = [
  { name: "DHA Phase 2", pt: [780, 470], match: /dha\s*(phase)?\s*2/i },
  { name: "DHA Phase 5", pt: [870, 540], match: /dha\s*(phase)?\s*5/i },
  { name: "Gulberg III", pt: [520, 300], match: /gulberg/i },
  { name: "Johar Town", pt: [220, 470], match: /johar/i },
  { name: "Model Town", pt: [470, 480], match: /model\s*town/i },
  { name: "Bahria Town", pt: [130, 580], match: /bahria/i },
  { name: "Clifton", pt: [700, 150], match: /clifton/i },
  { name: "Garden Town", pt: [360, 360], match: /garden/i },
  { name: "Cantt", pt: [650, 380], match: /cantt|cantonment/i },
  { name: "Township", pt: [300, 580], match: /township/i },
];
const SHOP: Record<BizType, { name: string; pt: Pt }> = {
  general: { name: "Shop", pt: [420, 210] },
  home_bakery: { name: "Bakery", pt: [400, 230] },
  restaurant: { name: "Restaurant", pt: [560, 210] },
};
export const geocode = (address: string | null): { name: string; pt: Pt; known: boolean } => {
  const hit = AREAS.find((a) => a.match.test(address ?? ""));
  return hit ? { name: hit.name, pt: hit.pt, known: true } : { name: "Pin needed", pt: [600, 560], known: false };
};
// Roads run on a 40 px grid, so the route is two legs (across, then down) with a mid jog.
export function routeBetween(a: Pt, b: Pt): Pt[] {
  const midY = Math.round((a[1] + (b[1] - a[1]) * 0.4) / 40) * 40;
  return [a, [a[0], midY], [b[0], midY], b];
}
const segLen = (p: Pt, q: Pt) => Math.hypot(q[0] - p[0], q[1] - p[1]);
export function pointAlong(route: Pt[], t: number): { pt: Pt; heading: number } {
  const total = route.slice(1).reduce((s, p, i) => s + segLen(route[i]!, p), 0);
  let d = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!, b = route[i]!, l = segLen(a, b);
    if (d <= l || i === route.length - 1) {
      const f = l ? Math.min(1, d / l) : 0;
      return { pt: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], heading: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
    }
    d -= l;
  }
  return { pt: route.at(-1)!, heading: 0 };
}

// Demo timeline (seconds after approval). The whole run takes about a minute on stage.
const T = { assigned: 4, atPickup: 12, pickedUp: 18, delivered: 58 };
export function stateOf(j: Job, now: number): { state: DeliveryState; progress: number; etaSec: number } {
  if (j.cancelledAt) return { state: "cancelled", progress: 0, etaSec: 0 };
  if (j.deliveredAt) return { state: "delivered", progress: 1, etaSec: 0 };
  if (j.fixed) {
    const etaSec = j.etaAt ? Math.max(0, (j.etaAt - now) / 1000) : 0;
    const progress = j.fixed === "delivered" ? 1 : j.fixed === "en_route" ? (j.pickedUpAt && j.etaAt && j.etaAt > j.pickedUpAt ? Math.min(0.95, Math.max(0.05, (now - j.pickedUpAt) / (j.etaAt - j.pickedUpAt))) : 0.55) : 0;
    return { state: j.fixed, progress, etaSec: j.fixed === "awaiting_approval" ? j.quote.etaMin * 60 : etaSec };
  }
  if (!j.approvedAt) return { state: "awaiting_approval", progress: 0, etaSec: j.quote.etaMin * 60 };
  const s = (now - j.approvedAt) / 1000;
  if (j.failAfterSearch && s > 8) return { state: "failed", progress: 0, etaSec: 0 };
  if (s < T.assigned) return { state: "searching", progress: 0, etaSec: T.delivered - s };
  if (s < T.atPickup) return { state: "rider_assigned", progress: 0, etaSec: T.delivered - s };
  if (s < T.pickedUp) return { state: "at_pickup", progress: 0, etaSec: T.delivered - s };
  if (s < T.pickedUp + 2) return { state: "picked_up", progress: 0, etaSec: T.delivered - s };
  if (s < T.delivered) return { state: "en_route", progress: (s - T.pickedUp - 2) / (T.delivered - T.pickedUp - 2), etaSec: T.delivered - s };
  return { state: "delivered", progress: 1, etaSec: 0 };
}
export const STATE_LABEL: Record<DeliveryState, string> = {
  awaiting_approval: "Waiting for your approval", searching: "Booked · finding a rider", rider_assigned: "Rider on the way to pick up", at_pickup: "Rider at pickup",
  picked_up: "Picked up", en_route: "On the way to the customer", delivered: "Delivered", failed: "No rider found", cancelled: "Cancelled",
};
// The page groups the detailed states into the statuses the owner thinks in.
export type DeliveryGroup = "awaiting_approval" | "booked" | "rider_assigned" | "on_the_way" | "delivered" | "failed" | "cancelled";
export const GROUP_OF: Record<DeliveryState, DeliveryGroup> = {
  awaiting_approval: "awaiting_approval", searching: "booked", rider_assigned: "rider_assigned", at_pickup: "rider_assigned",
  picked_up: "on_the_way", en_route: "on_the_way", delivered: "delivered", failed: "failed", cancelled: "cancelled",
};
export const GROUP_LABEL: Record<DeliveryGroup, string> = {
  awaiting_approval: "Awaiting approval", booked: "Booked", rider_assigned: "Rider assigned", on_the_way: "On the way", delivered: "Delivered", failed: "No rider found", cancelled: "Cancelled",
};
const SERVER_STATE: Record<string, DeliveryState> = { awaiting_approval: "awaiting_approval", booked: "searching", rider_assigned: "rider_assigned", on_the_way: "en_route", delivered: "delivered", failed: "failed", cancelled: "cancelled" };

const RIDERS = [{ name: "Rider Usman (demo)", phone: "+920000000771", vehicle: "Motorbike · LEA-0000" }, { name: "Rider Kamran (demo)", phone: "+920000000772", vehicle: "Motorbike · LEB-0000" }, { name: "Rider Ali (demo)", phone: "+920000000773", vehicle: "Motorbike · LEC-0000" }];
const NO_RIDER = { name: "", phone: "", vehicle: "" };

export function quoteFor(o: Pick<Order, "address" | "total" | "amountPaid">, biz: BizType): Quote {
  const shop = SHOP[biz];
  const to = geocode(o.address);
  const route = routeBetween(shop.pt, to.pt);
  const px = route.slice(1).reduce((s, p, i) => s + segLen(route[i]!, p), 0);
  const km = Math.round((px / 90) * 10) / 10;
  return { from: `${BUSINESSES[biz].name} (${shop.name})`, to: o.address ?? "No address", fromPt: shop.pt, toPt: to.pt, route, km, etaMin: Math.round(10 + km * 3), fee: Math.round((150 + km * 30) / 10) * 10, cod: Math.max(0, o.total - o.amountPaid), known: to.known };
}

// Seeded bookings, one or more per status, on real seeded delivery orders. They stay where they are
// (fixed) until the owner acts; the awaiting one is linked to its seeded approval.
const SEED: [orderId: string, state: DeliveryState, minsAgo: number, approvalId?: string][] = [
  ["MG-2043", "awaiting_approval", 6, "a-dlv-1"], ["MG-2042", "searching", 9], ["MG-2041", "rider_assigned", 14], ["MG-2046", "en_route", 22],
  ["MG-2045", "delivered", 300], ["MG-2040", "delivered", 1800], ["MG-2039", "failed", 40],
  ["KC-3119", "awaiting_approval", 5, "a-dlv-2"], ["KC-3116", "rider_assigned", 10], ["KC-3115", "en_route", 18], ["KC-3113", "delivered", 180],
  ["NG-1034", "en_route", 25], ["NG-1033", "delivered", 320],
];
const FIRED: Partial<Record<DeliveryState, string[]>> = { rider_assigned: ["assigned"], en_route: ["assigned", "out"], delivered: ["assigned", "out", "done"], failed: ["failed"] };
export function seedJobs(at = Date.now()): Job[] {
  return SEED.flatMap(([orderId, state, ago, approvalId], i) => {
    const o = ORDERS.find((x) => x.id === orderId);
    if (!o) return [];
    const q = quoteFor(o, o.biz);
    const created = at - ago * 60_000;
    const booked = state !== "awaiting_approval";
    const hasRider = ["rider_assigned", "en_route", "delivered"].includes(state);
    return [{
      id: `DC-${7001 + i}`, token: `demo${String(7001 + i)}${orderId.replace("-", "").toLowerCase()}`, orderId, biz: o.biz, customer: customerById(o.customerId)?.name ?? "Customer",
      items: o.items.map((x) => `${x.qty} × ${x.name}`).join(", "), quote: q, createdAt: created, approvedAt: booked ? created + 60_000 : null, cancelledAt: null,
      failAfterSearch: state === "failed", rider: hasRider ? RIDERS[i % RIDERS.length]! : NO_RIDER, fired: FIRED[state] ?? [], approvalId: approvalId ?? null, fixed: state,
      etaAt: ["searching", "rider_assigned", "en_route"].includes(state) ? at + Math.max(5, q.etaMin - ago / 2) * 60_000 : null,
      pickedUpAt: state === "en_route" || state === "delivered" ? created + 8 * 60_000 : null,
      deliveredAt: null,
    }];
  });
}

const KEY = "kc-deliveries-v2";
const load = (): Job[] => { try { const raw = window.localStorage.getItem(KEY); return raw ? (JSON.parse(raw) as Job[]) : seedJobs(); } catch { return seedJobs(); } };
const save = (jobs: Job[]) => { try { window.localStorage.setItem(KEY, JSON.stringify(jobs)); } catch { /* storage blocked */ } };

type Ctx = {
  jobs: Job[]; now: number; simulateFailure: boolean; setSimulateFailure: (v: boolean) => void;
  quote: (o: Order) => Quote; request: (o: Order, customer: string) => void; approve: (id: string) => void; reject: (id: string) => void; cancel: (id: string) => void;
  retry: (id: string) => void; markDelivered: (id: string) => void;
  jobFor: (orderId: string) => Job | undefined; byToken: (token: string) => Job | undefined;
};
const DeliveryCtx = createContext<Ctx | null>(null);
export const useDeliveries = () => { const c = useContext(DeliveryCtx); if (!c) throw new Error("DeliveryProvider missing"); return c; };

/* eslint-disable @typescript-eslint/no-explicit-any */
const ms = (s: string | null | undefined) => (s ? Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`) : null);

export function DeliveryProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  const { mode } = useDataSource();
  const who = session();
  const server = mode === "api" && who?.role === "owner";
  const qc = useQueryClient();
  const [local, setLocal] = useState<Job[]>(load);
  const [now, setNow] = useState(() => Date.now());
  const [simulateFailure, setSimulateFailure] = useState(false);
  const storeRef = useRef(store);
  storeRef.current = store;
  const remote = useQuery({ queryKey: ["deliveries"], queryFn: api.deliveries, enabled: server, refetchInterval: 2000, refetchIntervalInBackground: false });
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === KEY) setLocal(load()); };
    const reset = () => { const fresh = seedJobs(); save(fresh); setLocal(fresh); };
    window.addEventListener("storage", on);
    window.addEventListener("kc-demo-reset", reset);
    return () => { window.removeEventListener("storage", on); window.removeEventListener("kc-demo-reset", reset); };
  }, []);
  const update = (fn: (js: Job[]) => Job[]) => setLocal((js) => { const next = fn(js); save(next); return next; });

  const prefix = BUSINESSES[store.biz].prefix;
  const serverJobs = useMemo<Job[]>(() => ((remote.data ?? []) as any[]).map((d) => {
    const orderId = `${prefix}-${d.order_id}`;
    const o = store.orders.find((x) => x.id === orderId);
    const q = quoteFor({ address: d.address || o?.address || null, total: o?.total ?? 0, amountPaid: o?.amountPaid ?? 0 }, store.biz);
    return {
      id: String(d.id), token: d.token, orderId, biz: store.biz, customer: d.customer_name || "Customer", items: d.items,
      quote: { ...q, km: d.distance_km || q.km, fee: d.fee_paisa / 100, cod: d.cod_paisa / 100 }, createdAt: ms(d.created_at) ?? 0,
      approvedAt: ms(d.booked_at), cancelledAt: ms(d.cancelled_at), failAfterSearch: d.simulate_failure,
      rider: { name: d.rider_name, phone: d.rider_phone, vehicle: d.rider_vehicle }, fired: [], approvalId: d.approval_id ? String(d.approval_id) : null,
      fixed: SERVER_STATE[d.status] ?? "searching", etaAt: ms(d.eta_at), pickedUpAt: ms(d.picked_up_at), deliveredAt: null,
    };
  }), [remote.data, prefix, store.biz, store.orders]);

  // Demo mode: the booking follows its approval in the Approvals queue (approved → book, rejected → cancel).
  useEffect(() => {
    if (server) return;
    const waiting = local.filter((j) => j.approvalId && !j.cancelledAt && !j.deliveredAt && stateOf(j, Date.now()).state === "awaiting_approval");
    for (const j of waiting) {
      const a = store.s.approvals.find((x) => x.id === j.approvalId);
      if (a?.status === "approved") update((js) => js.map((x) => (x.id === j.id ? { ...x, fixed: undefined, approvedAt: Date.now() } : x)));
      if (a?.status === "rejected") update((js) => js.map((x) => (x.id === j.id ? { ...x, cancelledAt: Date.now() } : x)));
    }
  }, [store.s.approvals, local, server]); // eslint-disable-line react-hooks/exhaustive-deps

  // Side effects fire once per job when the derived state crosses a step: order status, payment, owner ping.
  useEffect(() => {
    if (server) return; // the backend moves orders itself
    const st = storeRef.current;
    if (session()?.role !== "owner") return; // only the owner's screen drives order changes (the public tracking page just watches)
    for (const j of local) {
      const { state } = stateOf(j, now);
      const fire = (k: string, fn: () => void) => { if (!j.fired.includes(k)) { update((js) => js.map((x) => (x.id === j.id ? { ...x, fired: [...x.fired, k] } : x))); fn(); } };
      const order = st.s.orders.find((o) => o.id === j.orderId);
      if (["picked_up", "en_route", "delivered"].includes(state)) fire("out", () => { if (order && order.status === "ready") st.moveOrder(j.orderId, "out_for_delivery"); });
      if (state === "delivered") fire("done", () => {
        const o = st.s.orders.find((x) => x.id === j.orderId);
        if (o && o.status !== "delivered") st.moveOrder(j.orderId, "delivered");
        if (j.quote.cod > 0) st.setPayment(j.orderId, "paid", o?.total);
        toast.success(`${j.orderId} delivered by Demo Courier`, { description: j.quote.cod > 0 ? `Rider collected Rs ${j.quote.cod.toLocaleString("en-PK")}` : undefined });
      });
      if (state === "failed") fire("failed", () => { toast.error(`No rider found for ${j.orderId}`, { description: "Retry the booking or cancel it on the Deliveries page." }); st.pingOwner(`No courier rider found for ${j.orderId}. Retry or cancel the booking.`); });
      if (state === "rider_assigned") fire("assigned", () => toast(`${j.rider.name} is heading to pick up ${j.orderId}`));
    }
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = server ? serverJobs : local;
  const value = useMemo<Ctx>(() => {
    const quote = (o: Order) => quoteFor(o, store.biz);
    const jobs = server ? all : all.filter((j) => (j.biz ?? store.biz) === store.biz);
    const find = (id: string) => all.find((j) => j.id === id);
    const after = (p: Promise<unknown>, ok: string) => p.then(() => { toast.success(ok); return qc.invalidateQueries({ queryKey: ["deliveries"] }); }).then(() => qc.invalidateQueries({ queryKey: ["approvals"] })).catch((e: Error) => toast.error(e.message));
    const requestLocal = (o: Order, customer: string, fail: boolean) => {
      const q = quote(o);
      const approvalId = store.draftApproval({ type: "delivery", title: `Book delivery for ${o.id}`, to: "Demo Courier", orderId: o.id, body: `Book Demo Courier for ${o.id} to ${q.to}: ${q.km} km, fee Rs ${q.fee.toLocaleString("en-PK")}${q.cod ? `, rider collects Rs ${q.cod.toLocaleString("en-PK")}` : ", prepaid"}.` });
      const id = `DC-${Math.floor(Date.now() / 1000) % 100000}`;
      const rider = RIDERS[Math.floor(Math.random() * RIDERS.length)]!;
      update((js) => [{ id, token: crypto.randomUUID().replaceAll("-", ""), orderId: o.id, biz: store.biz, customer, items: o.items.map((i) => `${i.qty} × ${i.name}`).join(", "), quote: q, createdAt: Date.now(), approvedAt: null, cancelledAt: null, failAfterSearch: fail, rider, fired: [], approvalId }, ...js]);
      toast("Delivery booking waiting in Approvals", { description: "It spends money, so nothing is booked until you approve." });
    };
    const active = (orderId: string) => jobs.find((j) => j.orderId === orderId && !["cancelled", "failed", "delivered"].includes(stateOf(j, Date.now()).state));
    return {
      jobs, now, simulateFailure, setSimulateFailure, quote,
      request(o, customer) {
        if (active(o.id)) { toast("This order already has a delivery booking"); return; }
        if (server) { void after(api.requestDelivery(Number(o.id.split("-").pop()), simulateFailure), "Delivery booking waiting in Approvals"); return; }
        requestLocal(o, customer, simulateFailure);
      },
      approve(id) {
        const j = find(id);
        if (j?.approvalId) { store.decideApproval(j.approvalId, "approved"); if (server) setTimeout(() => void qc.invalidateQueries({ queryKey: ["deliveries"] }), 600); return; }
        update((js) => js.map((x) => (x.id === id ? { ...x, fixed: undefined, approvedAt: Date.now() } : x)));
      },
      reject(id) {
        const j = find(id);
        if (j?.approvalId) { store.decideApproval(j.approvalId, "rejected"); if (server) setTimeout(() => void qc.invalidateQueries({ queryKey: ["deliveries"] }), 600); return; }
        update((js) => js.map((x) => (x.id === id ? { ...x, cancelledAt: Date.now() } : x)));
      },
      cancel(id) {
        if (server) { void after(api.cancelDelivery(Number(id)), "Booking cancelled"); return; }
        const j = find(id);
        if (j?.approvalId && store.s.approvals.find((a) => a.id === j.approvalId)?.status === "pending") store.decideApproval(j.approvalId, "rejected");
        update((js) => js.map((x) => (x.id === id ? { ...x, cancelledAt: Date.now() } : x)));
        toast("Booking cancelled");
      },
      retry(id) {
        if (server) { void after(api.retryDelivery(Number(id)), "New booking waiting in Approvals"); return; }
        const j = find(id);
        const o = j && store.s.orders.find((x) => x.id === j.orderId);
        if (!j || !o) return;
        update((js) => js.map((x) => (x.id === id ? { ...x, cancelledAt: Date.now() } : x)));
        requestLocal(o, j.customer, false);
      },
      markDelivered(id) {
        if (server) { void after(api.markDelivered(Number(id)), "Marked delivered"); return; }
        update((js) => js.map((x) => (x.id === id ? { ...x, deliveredAt: Date.now(), fired: x.fired.filter((k) => k !== "done") } : x)));
      },
      jobFor: (orderId) => active(orderId) ?? jobs.find((j) => j.orderId === orderId),
      byToken: (token) => all.find((j) => j.token === token),
    };
  }, [all, now, simulateFailure, server, store, qc]); // eslint-disable-line react-hooks/exhaustive-deps
  return <DeliveryCtx.Provider value={value}>{children}</DeliveryCtx.Provider>;
}

export const shopName = (biz: BizType) => BUSINESSES[biz].name;
