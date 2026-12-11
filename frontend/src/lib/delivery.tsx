// Delivery booking with a mock courier ("Demo Courier"). SRS 1.2 keeps real courier integration out of scope,
// so this sits behind a provider interface (book / cancel / track) that a real courier adapter can replace later.
// Booking spends money, so nothing is booked until the owner approves (FR-APP-3, NFR-PRIV-3).
// Job state is derived from timestamps, so every open tab (owner, tracking page) shows the same rider position.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { BUSINESSES, type BizType, type Order } from "./demo-data";
import { session } from "./auth";
import { useStore } from "./store";

export type DeliveryState = "awaiting_approval" | "searching" | "rider_assigned" | "at_pickup" | "picked_up" | "en_route" | "delivered" | "failed" | "cancelled";
export type Pt = [number, number];
export type Quote = { from: string; to: string; fromPt: Pt; toPt: Pt; route: Pt[]; km: number; etaMin: number; fee: number; cod: number; known: boolean };
export type Job = {
  id: string; token: string; orderId: string; customer: string; items: string; quote: Quote; createdAt: number;
  approvedAt: number | null; cancelledAt: number | null; failAfterSearch: boolean; rider: { name: string; phone: string; vehicle: string };
  fired: string[];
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
  awaiting_approval: "Waiting for your approval", searching: "Finding a rider", rider_assigned: "Rider on the way to pick up", at_pickup: "Rider at pickup",
  picked_up: "Picked up", en_route: "On the way to the customer", delivered: "Delivered", failed: "No rider found", cancelled: "Cancelled",
};

const RIDERS = [{ name: "Rider Usman (demo)", phone: "+920000000771", vehicle: "Motorbike · LEA-0000" }, { name: "Rider Kamran (demo)", phone: "+920000000772", vehicle: "Motorbike · LEB-0000" }, { name: "Rider Ali (demo)", phone: "+920000000773", vehicle: "Motorbike · LEC-0000" }];
const KEY = "kc-deliveries-v1";
const load = (): Job[] => { try { return JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as Job[]; } catch { return []; } };
const save = (jobs: Job[]) => { try { window.localStorage.setItem(KEY, JSON.stringify(jobs)); } catch { /* storage blocked */ } };

type Ctx = {
  jobs: Job[]; now: number; simulateFailure: boolean; setSimulateFailure: (v: boolean) => void;
  quote: (o: Order) => Quote; request: (o: Order, customer: string) => void; approve: (id: string) => void; reject: (id: string) => void; cancel: (id: string) => void;
  jobFor: (orderId: string) => Job | undefined; byToken: (token: string) => Job | undefined;
};
const DeliveryCtx = createContext<Ctx | null>(null);
export const useDeliveries = () => { const c = useContext(DeliveryCtx); if (!c) throw new Error("DeliveryProvider missing"); return c; };

export function DeliveryProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  const [jobs, setJobs] = useState<Job[]>(load);
  const [now, setNow] = useState(() => Date.now());
  const [simulateFailure, setSimulateFailure] = useState(false);
  const storeRef = useRef(store);
  storeRef.current = store;
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  useEffect(() => { const on = (e: StorageEvent) => { if (e.key === KEY) setJobs(load()); }; window.addEventListener("storage", on); return () => window.removeEventListener("storage", on); }, []);
  const update = (fn: (js: Job[]) => Job[]) => setJobs((js) => { const next = fn(js); save(next); return next; });

  // Side effects fire once per job when the derived state crosses a step: order status, payment, owner ping.
  useEffect(() => {
    const st = storeRef.current;
    if (session()?.role !== "owner") return; // only the owner's screen drives order changes (the public tracking page just watches)
    for (const j of jobs) {
      const { state } = stateOf(j, now);
      const fire = (k: string, fn: () => void) => { if (!j.fired.includes(k)) { update((js) => js.map((x) => (x.id === j.id ? { ...x, fired: [...x.fired, k] } : x))); fn(); } };
      const order = st.orders.find((o) => o.id === j.orderId);
      if (["picked_up", "en_route", "delivered"].includes(state)) fire("out", () => { if (order && order.status === "ready") st.moveOrder(j.orderId, "out_for_delivery"); });
      if (state === "delivered") fire("done", () => {
        const o = st.orders.find((x) => x.id === j.orderId);
        if (o && o.status !== "delivered") st.moveOrder(j.orderId, "delivered");
        if (j.quote.cod > 0) st.setPayment(j.orderId, "paid", o?.total);
        toast.success(`${j.orderId} delivered by Demo Courier`, { description: j.quote.cod > 0 ? `Rider collected Rs ${j.quote.cod.toLocaleString("en-PK")}` : undefined });
      });
      if (state === "failed") fire("failed", () => { toast.error("No rider found", { description: "Falling back to your own rider: a WhatsApp draft is in Approvals." }); st.assignRider(j.orderId); st.pingOwner(`No courier rider found for ${j.orderId}. Own-rider message drafted.`); });
      if (state === "rider_assigned") fire("assigned", () => toast(`${j.rider.name} is heading to pick up ${j.orderId}`));
    }
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<Ctx>(() => {
    const quote = (o: Order): Quote => {
      const shop = SHOP[store.biz];
      const to = geocode(o.address);
      const route = routeBetween(shop.pt, to.pt);
      const px = route.slice(1).reduce((s, p, i) => s + segLen(route[i]!, p), 0);
      const km = Math.round((px / 90) * 10) / 10;
      return { from: `${store.business.name} (${shop.name})`, to: o.address ?? "No address", fromPt: shop.pt, toPt: to.pt, route, km, etaMin: Math.round(10 + km * 3), fee: Math.round((150 + km * 30) / 10) * 10, cod: Math.max(0, o.total - o.amountPaid), known: to.known };
    };
    return {
      jobs, now, simulateFailure, setSimulateFailure, quote,
      request(o, customer) {
        if (jobs.some((j) => j.orderId === o.id && !j.cancelledAt && stateOf(j, Date.now()).state !== "failed")) { toast("This order already has a delivery booking"); return; }
        const id = `DC-${Math.floor(Date.now() / 1000) % 100000}`;
        const rider = RIDERS[Math.floor(Math.random() * RIDERS.length)]!;
        update((js) => [{ id, token: crypto.randomUUID().replaceAll("-", ""), orderId: o.id, customer, items: o.items.map((i) => `${i.qty} × ${i.name}`).join(", "), quote: quote(o), createdAt: Date.now(), approvedAt: null, cancelledAt: null, failAfterSearch: simulateFailure, rider, fired: [] }, ...js]);
        toast("Delivery booking waiting for your approval", { description: "It spends money, so nothing is booked until you approve." });
      },
      approve(id) { update((js) => js.map((j) => (j.id === id ? { ...j, approvedAt: Date.now() } : j))); toast.success("Booking approved · finding a rider"); },
      reject(id) { update((js) => js.map((j) => (j.id === id ? { ...j, cancelledAt: Date.now() } : j))); toast("Booking rejected. Nothing was booked."); },
      cancel(id) { update((js) => js.map((j) => (j.id === id ? { ...j, cancelledAt: Date.now() } : j))); toast("Booking cancelled"); },
      jobFor: (orderId) => jobs.find((j) => j.orderId === orderId && !j.cancelledAt) ?? jobs.find((j) => j.orderId === orderId),
      byToken: (token) => jobs.find((j) => j.token === token),
    };
  }, [jobs, now, simulateFailure, store.biz, store.business.name]); // eslint-disable-line react-hooks/exhaustive-deps
  return <DeliveryCtx.Provider value={value}>{children}</DeliveryCtx.Provider>;
}

export const shopName = (biz: BizType) => BUSINESSES[biz].name;
