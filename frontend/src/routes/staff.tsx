import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { ArrowLeft, BellRing, ChefHat, ClipboardList, Clock, LayoutDashboard, LayoutGrid, LogOut, Minus, Plus, Send, Timer, Trophy, UserRound, UtensilsCrossed } from "lucide-react";
import { z } from "zod";

import { EmptyNote, Logo, Meter, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { logout, session, setStaffName } from "@/lib/auth";
import { COUNTER_STAFF, DEMO_NOW, STAFF, dueLabel, fmtTime, hoursFromNow, rs, type Order } from "@/lib/demo-data";
import { mmss, staffStats, useLateTablePings, useNow } from "@/lib/floor";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Tab = "floor" | "order" | "ready" | "shift";

// Optional CCTV module (FR-RST): live-camera ping banner. Found with import.meta.glob so the staff screen
// still builds when src/lib/cctv/ is deleted (NFR-MAIN-4); it renders nothing unless a camera is live.
const cctvBanner = Object.values(import.meta.glob<{ default: React.ComponentType<{ name: string; lang: "en" | "ru" }> }>("../lib/cctv/staff-banner.tsx"))[0];
const CctvBanner = cctvBanner ? lazy(cctvBanner) : null;
// Read-only live camera view: a waiter can watch the tables the camera sees, on their own device.
const cctvLive = Object.values(import.meta.glob<{ default: React.ComponentType<{ name?: string; lang?: "en" | "ru" }> }>("../lib/cctv/live-tables.tsx"))[0];
const CctvLive = cctvLive ? lazy(cctvLive) : null;

// Staff screen labels in English or Roman Urdu (FR-CAT-3 language preferences), remembered per device.
const RU: Record<string, string> = {
  "Floor": "Hall", "Take order": "Order likhein", "New sale": "Nayi sale", "Ready to serve": "Tayyar khana", "Ready for pickup": "Pickup ke liye tayyar", "My shift": "Meri shift",
  "Call owner": "Malik ko bulayein", "I'm on it": "Main aa raha hoon", "Seat guests": "Mehman bithayein", "Clear": "Khali karein", "Add items": "Aur likhein",
  "Send to kitchen": "Kitchen bhejein", "Add to order": "Order mein dalein", "Save sale": "Sale save karein", "Served": "Serve ho gaya", "Handed over": "De diya",
  "Waiting for a waiter": "Waiter ka intezar", "Ready for guests": "Khali hai", "Free": "Khali", "Start": "Shuru", "Mark ready": "Tayyar hai",
  "In the kitchen": "Kitchen mein", "Being prepared": "Ban raha hai", "Tables I attended": "Meri tables", "Waiting too long · owner pinged": "Bohat dair · malik ko bataya",
};
let staffLang: "en" | "ru" = (() => { try { return (window.localStorage.getItem("kc-staff-lang") as "en" | "ru") ?? "en"; } catch { return "en"; } })();
const t = (en: string) => (staffLang === "ru" ? RU[en] ?? en : en);
function tr(en: string) { return t(en); } // used where `t` is a table variable

export const Route = createFileRoute("/staff")({
  validateSearch: z.object({ tab: z.enum(["floor", "order", "ready", "shift"]).optional(), table: z.number().optional() }),
  beforeLoad: () => {
    // FR-SEC-2: reachable with the staff PIN (or by the owner, to preview it).
    if (!session()) throw redirect({ to: "/login", search: { role: "staff" } });
  },
  head: () => ({ meta: [{ title: "Staff screen — Karobar Copilot" }] }),
  component: StaffScreen,
});

function StaffScreen() {
  const { biz, business, s, pingOwner } = useStore();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const who = session();
  const [name, setName] = useState(who?.name ?? "");
  const restaurant = biz === "restaurant";
  const tab: Tab = search.tab ?? (restaurant ? "floor" : "order");
  const go = (t: Tab, table?: number) => void navigate({ to: "/staff", search: { tab: t, ...(table ? { table } : {}) } });
  const now = useNow();
  const [, setLangTick] = useState(0);
  const toggleLang = () => { staffLang = staffLang === "en" ? "ru" : "en"; try { window.localStorage.setItem("kc-staff-lang", staffLang); } catch { /* ignore */ } setLangTick((x) => x + 1); };
  useLateTablePings(restaurant ? s.tables : [], s.settings.attendThresholdMin, now, pingOwner);

  // The CCTV banner also mounts here (invisible) so a fresh window follows the camera to the restaurant.
  if (!name) return <>{CctvBanner ? <Suspense fallback={null}><CctvBanner name="" lang={staffLang} /></Suspense> : null}<PickName restaurant={restaurant} owner={who?.role === "owner"} onPick={(n) => { setStaffName(n); setName(n); }} /></>;

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    ...(restaurant ? [{ id: "floor" as const, label: t("Floor"), icon: <LayoutGrid /> }] : []),
    { id: "order", label: t(restaurant ? "Take order" : "New sale"), icon: <ClipboardList /> },
    { id: "ready", label: t(restaurant ? "Ready to serve" : "Ready for pickup"), icon: <ChefHat /> },
    { id: "shift", label: t("My shift"), icon: <Trophy /> },
  ];

  return (
    <div className="tex-cream min-h-screen pb-20 text-foreground md:pb-0">
      <header className="tex-espresso dark [position:sticky] top-0 z-20 flex flex-wrap items-center gap-3 px-4 py-3 text-foreground sm:px-6">
        {tab !== (restaurant ? "floor" : "order") ? (
          <button type="button" aria-label="Back" onClick={() => ((window.history.state as { __TSR_index?: number } | null)?.__TSR_index ? window.history.back() : go(restaurant ? "floor" : "order"))} className="grid size-10 shrink-0 place-items-center rounded-full border border-border hover:bg-accent"><ArrowLeft className="size-5" /></button>
        ) : <Logo className="size-9" />}
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-semibold leading-tight">{business.name}</p>
          <p className="truncate text-xs text-muted-foreground">{restaurant ? "Waiter screen" : "Counter screen"} · staff PIN · <span className="font-semibold text-mustard">demo data</span></p>
        </div>
        <button type="button" onClick={() => { setStaffName(""); setName(""); }} className="flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-accent" aria-label={`Signed in as ${name}. Switch person`}>
          <UserRound className="size-4" /> <span className="max-w-20 truncate">{name}</span>
        </button>
        <Button size="sm" variant="ghost" onClick={toggleLang} aria-label="Switch labels between English and Roman Urdu">{staffLang === "en" ? "Roman Urdu" : "English"}</Button>
        <Button size="sm" variant="outline" onClick={() => pingOwner(`${name} is asking for the owner at the ${restaurant ? "floor" : "counter"}.`)}><BellRing /> <span className="hidden sm:inline">{t("Call owner")}</span></Button>
        {who?.role === "owner" ? <Button asChild size="sm" variant="outline"><Link to="/app" aria-label="Back to dashboard"><LayoutDashboard /> <span className="hidden sm:inline">Back to dashboard</span></Link></Button> : null}
        <Button size="icon" variant="ghost" aria-label="Lock screen" onClick={() => { logout(); void navigate({ to: "/login", search: { role: "staff" } }); }}><LogOut /></Button>
      </header>

      {CctvBanner ? <Suspense fallback={null}><CctvBanner name={name} lang={staffLang} /></Suspense> : null}
      {CctvLive ? <Suspense fallback={null}><CctvLive lang={staffLang} /></Suspense> : null}
      <ShiftStrip name={name} restaurant={restaurant} now={now} onGo={go} />

      <nav aria-label="Staff sections" className="mx-auto hidden max-w-6xl gap-2 px-4 pt-4 sm:px-6 md:flex">
        {tabs.map((t) => (
          <button key={t.id} type="button" aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)} className={cn("flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold [&_svg]:size-4", tab === t.id ? "bg-espresso text-espresso-foreground" : "bg-card text-muted-foreground shadow-xs hover:text-foreground")}>{t.icon}{t.label}</button>
        ))}
      </nav>

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        {tab === "floor" && restaurant ? <Floor name={name} now={now} onTakeOrder={(t) => go("order", t)} /> : null}
        {tab === "order" ? <TakeOrder name={name} restaurant={restaurant} table={search.table} onSent={() => go(restaurant ? "floor" : "ready")} /> : null}
        {tab === "ready" ? <Ready restaurant={restaurant} now={now} /> : null}
        {tab === "shift" ? <Shift name={name} restaurant={restaurant} /> : null}
      </main>

      <nav aria-label="Staff sections" className={cn("fixed inset-x-0 bottom-0 z-30 grid border-t border-kraft-deep/60 tex-kraft pb-[env(safe-area-inset-bottom)] md:hidden", restaurant ? "grid-cols-4" : "grid-cols-3")}>
        {tabs.map((t) => <button key={t.id} type="button" onClick={() => go(t.id)} aria-current={tab === t.id ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold [&_svg]:size-5", tab === t.id ? "text-primary" : "text-foreground/75")}>{t.icon}{t.label}</button>)}
      </nav>
    </div>
  );
}

function PickName({ restaurant, owner, onPick }: { restaurant: boolean; owner: boolean; onPick: (n: string) => void }) {
  const names = restaurant ? STAFF.map((w) => w.name) : COUNTER_STAFF;
  return (
    <main className="tex-kraft relative grid min-h-screen place-items-center px-4">
      {/* The owner opens this from the sidebar to preview it, so give them a clear way back (Back works too). */}
      {owner ? <Button asChild variant="outline" className="absolute left-4 top-4 bg-card"><Link to="/app"><ArrowLeft /> Back to dashboard</Link></Button> : null}
      <div className="paper-card deckle w-full max-w-md p-7 text-center shadow-[var(--shadow-lift)]">
        <p className="hand text-2xl text-primary">Shift starting</p>
        <h1 className="font-display text-3xl font-semibold">Who's on this screen?</h1>
        <p className="mt-1 text-sm text-muted-foreground">Taps on tables and orders are recorded under your name.</p>
        <div className="mt-5 grid gap-2">
          {names.map((n) => <Button key={n} size="lg" variant="outline" className="h-14 text-lg" onClick={() => onPick(n)}><UserRound /> {n}</Button>)}
        </div>
        {owner ? <Button asChild variant="ghost" className="mt-3 w-full"><Link to="/app"><LayoutDashboard /> Back to dashboard</Link></Button> : null}
        <Link to="/login" search={{ role: "staff" }} className="mt-4 inline-block text-xs text-muted-foreground hover:text-foreground">Not you? Lock the screen</Link>
      </div>
    </main>
  );
}

function ShiftStrip({ name, restaurant, now, onGo }: { name: string; restaurant: boolean; now: number; onGo: (t: Tab) => void }) {
  const { s, orders } = useStore();
  const limit = s.settings.attendThresholdMin * 60;
  const waiting = s.tables.filter((t) => t.seatedAt !== null && !t.attendedBy);
  const late = waiting.filter((t) => t.seatedAt !== null && (now - t.seatedAt) / 1000 > limit);
  const ready = orders.filter((o) => o.status === "ready" && (restaurant ? o.fulfilment === "dine_in" : o.fulfilment === "pickup"));
  const mine = s.attendLog.filter((l) => l.waiter === name);
  const cells = [
    ...(restaurant ? [{ label: "Waiting for a waiter", value: String(waiting.length), hot: late.length > 0, sub: late.length ? `${late.length} over ${s.settings.attendThresholdMin} min` : "all within time", tab: "floor" as Tab }] : []),
    { label: t(restaurant ? "Ready to serve" : "Ready for pickup"), value: String(ready.length), hot: ready.length > 0, sub: ready.length ? "tap to hand over" : "nothing waiting", tab: "ready" as Tab },
    ...(restaurant ? [{ label: "Tables I attended", value: String(mine.length), hot: false, sub: mine.length ? `avg ${mmss(mine.reduce((a, l) => a + l.secs, 0) / mine.length)}` : "this shift", tab: "shift" as Tab }] : [{ label: "Open orders", value: String(orders.filter((o) => !["delivered", "cancelled"].includes(o.status)).length), hot: false, sub: "open on the board", tab: "ready" as Tab }]),
  ];
  return (
    <div className={cn("mx-auto grid max-w-6xl gap-2 px-4 pt-4 sm:gap-3 sm:px-6", cells.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
      {cells.map((c) => (
        <button key={c.label} type="button" onClick={() => onGo(c.tab)} className={cn("paper-card flex flex-col items-start gap-0.5 p-2.5 text-left sm:flex-row sm:items-center sm:gap-3 sm:p-3", c.hot && "border-primary bg-primary/8")}>
          <span className={cn("font-display text-3xl font-semibold tabular-nums", c.hot && "text-primary")}>{c.value}</span>
          <span className="min-w-0"><span className="block text-xs font-semibold leading-tight sm:text-sm">{c.label}</span><span className="hidden truncate text-xs text-muted-foreground sm:block">{c.sub}</span></span>
        </button>
      ))}
    </div>
  );
}

function Floor({ name, now, onTakeOrder }: { name: string; now: number; onTakeOrder: (table: number) => void }) {
  const { s, orders, seatTable, attendTable, clearTable } = useStore();
  const limit = s.settings.attendThresholdMin * 60;
  const orderFor = (id: number) => orders.find((o) => o.fulfilment === "dine_in" && o.pack["Table"] === String(id) && !["delivered", "cancelled"].includes(o.status));
  return (
    <>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-display text-2xl font-semibold">Floor</h1>
        <p className="text-xs text-muted-foreground">Tap <b>I'm on it</b> when you reach a table: it stops the timer. Over {s.settings.attendThresholdMin} min, the owner is pinged.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {s.tables.map((t) => {
          const secs = t.seatedAt === null ? null : Math.max(0, Math.floor((now - t.seatedAt) / 1000));
          const waiting = secs !== null && !t.attendedBy;
          const late = waiting && secs! > limit;
          const order = orderFor(t.id);
          return (
            <article key={t.id} className={cn("sticky flex min-h-48 flex-col p-4", t.seatedAt === null ? "bg-paper" : late ? "bg-note-pink ring-2 ring-primary" : waiting ? "bg-note-yellow" : "bg-note-mint")} aria-label={`Table ${t.id}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="hand text-4xl font-bold leading-none">T{t.id}</p>
                <span className="text-xs font-semibold opacity-70">{t.seats} seats</span>
              </div>
              <p className={cn("mt-2 font-display text-3xl font-semibold tabular-nums", late && "text-primary")}>
                {t.seatedAt === null ? tr("Free") : waiting ? mmss(secs!) : t.attendedBy}
              </p>
              <p className="min-h-5 text-xs opacity-80">
                {t.seatedAt === null ? tr("Ready for guests") : late ? tr("Waiting too long · owner pinged") : waiting ? tr("Waiting for a waiter") : `${t.attendedBy === name ? "Your table" : "Attended"} · in ${mmss(t.attendedAfterSecs ?? 0)}`}
              </p>
              {order ? <p className="mt-1 text-xs font-semibold"><span className="hand text-base">{order.id}</span> · {order.status === "ready" ? "food ready" : order.status === "in_production" ? "in kitchen" : order.status.replaceAll("_", " ")}</p> : null}
              <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                {t.seatedAt === null ? <Button size="sm" variant="outline" className="h-11 flex-1" onClick={() => seatTable(t.id)}>{tr("Seat guests")}</Button> : null}
                {waiting ? <Button size="sm" className="h-11 flex-1" onClick={() => attendTable(t.id, name)}><Timer /> {tr("I'm on it")}</Button> : null}
                {t.seatedAt !== null && !waiting ? <Button size="sm" className="h-11 flex-1" onClick={() => onTakeOrder(t.id)}><ClipboardList /> {tr(order ? "Add items" : "Take order")}</Button> : null}
                {t.seatedAt !== null ? <Button size="sm" variant="ghost" className="h-11" onClick={() => clearTable(t.id)}>{tr("Clear")}</Button> : null}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

function TakeOrder({ name, restaurant, table, onSent }: { name: string; restaurant: boolean; table: number | undefined; onSent: () => void }) {
  const { products, s, customers, addCustomer, addOrder, editOrder, orders, mode } = useStore();
  const [tableNo, setTableNo] = useState<number>(table ?? s.tables.find((t) => t.seatedAt !== null)?.id ?? 1);
  const [cat, setCat] = useState("All");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [variant, setVariant] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [guest, setGuest] = useState("");
  const [when, setWhen] = useState<"now" | "1h" | "3h">("now");
  const cats = useMemo(() => ["All", ...new Set(products.map((p) => p.category))], [products]);
  const vOf = (pid: string) => variant[pid] ?? products.find((p) => p.id === pid)?.variants[0]?.name ?? "";
  const key = (pid: string) => `${pid}|${vOf(pid)}`;
  const lines = Object.entries(cart).filter(([, q]) => q > 0).map(([k, q]) => {
    const [pid, v] = k.split("|");
    const p = products.find((x) => x.id === pid)!;
    const delta = p.variants.find((x) => x.name === v)?.delta ?? 0;
    return { productId: p.id, name: p.name, qty: q, variant: v || null, notes: null, unitPrice: p.price + delta, unitCost: p.cost };
  });
  const total = lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
  const existing = restaurant ? orders.find((o) => o.fulfilment === "dine_in" && o.pack["Table"] === String(tableNo) && ["confirmed", "in_production"].includes(o.status)) : undefined;
  const bump = (pid: string, d: number) => setCart((c) => ({ ...c, [key(pid)]: Math.max(0, (c[key(pid)] ?? 0) + d) }));

  const send = () => {
    if (!lines.length) return;
    if (existing) {
      // Adding to an open table order (FR-BOT-18 style change before it's ready).
      const merged = [...existing.items];
      for (const l of lines) { const i = merged.findIndex((m) => m.productId === l.productId && m.variant === l.variant); if (i >= 0) merged[i] = { ...merged[i]!, qty: merged[i]!.qty + l.qty }; else merged.push(l); }
      editOrder(existing.id, { items: merged, note: [existing.note, note.trim()].filter(Boolean).join("; ") || null });
    } else {
      const label = restaurant ? `Table ${tableNo} guests` : guest.trim() || "Walk-in customer";
      // API mode: the backend matches or creates one walk-in customer by name; demo store keeps its own list.
      const cid = mode === "api" ? "" : customers.find((c) => c.name === label && c.channel === "walk_in")?.id ?? String(addCustomer(label, "walk_in"));
      addOrder({
        customerId: cid, items: lines, fulfilment: restaurant ? "dine_in" : "pickup", address: null,
        deadline: hoursFromNow(restaurant ? 0.5 : when === "now" ? 0.25 : when === "1h" ? 1 : 3), payment: "unpaid", channel: "walk_in",
        status: "confirmed", actor: "owner", pack: restaurant ? { Table: String(tableNo), Waiter: name } : { "Taken by": name }, note: note.trim() || null, customerName: label,
      });
    }
    setCart({}); setNote(""); setGuest("");
    onSent();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h1 className="mr-auto font-display text-2xl font-semibold">{restaurant ? "Take order" : "New counter sale"}</h1>
          {restaurant ? (
            <label className="flex items-center gap-2 text-sm font-medium">Table
              <select value={tableNo} onChange={(e) => setTableNo(Number(e.target.value))} className="h-11 rounded-md border border-input bg-card px-3 text-base">{s.tables.map((t) => <option key={t.id} value={t.id}>T{t.id} · {t.seatedAt === null ? "free" : t.attendedBy ?? "waiting"}</option>)}</select>
            </label>
          ) : null}
        </div>
        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Menu category">
          {cats.map((c) => <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} className={cn("h-10 shrink-0 rounded-full px-4 text-sm font-semibold", cat === c ? "bg-espresso text-espresso-foreground" : "bg-card shadow-xs")}>{c}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {products.filter((p) => cat === "All" || p.category === cat).map((p) => {
            const q = cart[key(p.id)] ?? 0;
            const price = p.price + (p.variants.find((v) => v.name === vOf(p.id))?.delta ?? 0);
            return (
              <div key={p.id} className={cn("paper-card flex flex-col p-3", q > 0 && "border-primary ring-1 ring-primary")}>
                <button type="button" onClick={() => bump(p.id, 1)} className="text-left">
                  <span className="block font-display text-base font-semibold leading-tight">{p.name}</span>
                  <span className="mt-0.5 block text-sm tabular-nums text-muted-foreground">{rs(price)} · {p.unit}</span>
                </button>
                {p.variants.length ? (
                  <div className="mt-2 flex gap-1" role="group" aria-label={`${p.name} size`}>
                    {p.variants.map((v) => <button key={v.name} type="button" aria-pressed={vOf(p.id) === v.name} onClick={() => setVariant((x) => ({ ...x, [p.id]: v.name }))} className={cn("h-8 flex-1 rounded-md border text-xs font-semibold capitalize", vOf(p.id) === v.name ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{v.name}</button>)}
                  </div>
                ) : null}
                <div className="mt-auto flex items-center justify-between pt-3">
                  <button type="button" aria-label={`Fewer ${p.name}`} onClick={() => bump(p.id, -1)} disabled={!q} className="grid size-10 place-items-center rounded-full border border-border disabled:opacity-40"><Minus className="size-4" /></button>
                  <span className="hand text-3xl font-bold tabular-nums">{q}</span>
                  <button type="button" aria-label={`More ${p.name}`} onClick={() => bump(p.id, 1)} className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground"><Plus className="size-4" /></button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <aside className="sticky tape self-start bg-paper p-5">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">{restaurant ? `Table ${tableNo}` : "Counter order"} · {name}</p>
        {existing ? <p className="mt-1 text-xs text-primary">Adds to open order <span className="hand text-base">{existing.id}</span> ({existing.items.map((i) => `${i.qty} ${i.name}`).join(", ")})</p> : null}
        {!restaurant ? (
          <div className="mt-3 grid gap-2">
            <input value={guest} onChange={(e) => setGuest(e.target.value)} maxLength={40} aria-label="Customer name (optional)" placeholder="Customer name (optional)" className="h-11 rounded-md border border-input bg-card px-3" />
            <div className="flex rounded-full border border-border bg-muted p-0.5 text-sm" role="group" aria-label="Pickup time">
              {(["now", "1h", "3h"] as const).map((w) => <button key={w} type="button" aria-pressed={when === w} onClick={() => setWhen(w)} className={cn("h-9 flex-1 rounded-full font-medium", when === w ? "bg-card shadow-xs" : "text-muted-foreground")}>{w === "now" ? "Now" : w === "1h" ? "In 1 h" : "In 3 h"}</button>)}
            </div>
          </div>
        ) : null}
        {lines.length === 0 ? <p className="hand mt-4 text-2xl text-muted-foreground">Tap dishes to add them</p> : (
          <ul className="ledger-lines mt-3">
            {lines.map((l) => <li key={l.productId + (l.variant ?? "")} className="flex h-8 items-center justify-between gap-2"><span className="hand truncate text-xl">{l.qty} × {l.name}{l.variant ? ` (${l.variant})` : ""}</span><span className="text-sm tabular-nums">{rs(l.qty * l.unitPrice)}</span></li>)}
          </ul>
        )}
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} aria-label="Kitchen note" placeholder="Kitchen note: less spicy, no onion…" className="mt-3 h-11 w-full rounded-md border border-dashed border-border bg-transparent px-3 text-sm" />
        <p className="mt-4 flex justify-between font-display text-xl font-semibold"><span>Total</span><span className="tabular-nums">{rs(total)}</span></p>
        <Button size="lg" className="mt-3 h-12 w-full text-base" disabled={!lines.length} onClick={send}><Send /> {t(restaurant ? (existing ? "Add to order" : "Send to kitchen") : "Save sale")}</Button>
        <p className="mt-2 text-xs text-muted-foreground">Lands on the owner's order board as confirmed; stock is deducted.</p>
      </aside>
    </div>
  );
}

function Ready({ restaurant, now }: { restaurant: boolean; now: number }) {
  const { orders, moveOrder, customers } = useStore();
  const mine = (o: Order) => (restaurant ? o.fulfilment === "dine_in" : o.fulfilment === "pickup");
  const ready = orders.filter((o) => mine(o) && o.status === "ready");
  const cooking = orders.filter((o) => mine(o) && (o.status === "in_production" || o.status === "confirmed")).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const label = (o: Order) => (restaurant ? `Table ${o.pack["Table"] ?? "?"}` : customers.find((c) => c.id === o.customerId)?.name ?? "Customer");
  void now;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section>
        <h1 className="mb-3 flex items-center gap-2 font-display text-2xl font-semibold"><UtensilsCrossed className="size-5 text-primary" /> {restaurant ? "Ready to serve" : "Ready for pickup"} <span className="hand text-2xl text-primary">({ready.length})</span></h1>
        {ready.length === 0 ? <EmptyNote>Nothing waiting on the pass</EmptyNote> : (
          <ul className="grid gap-3">
            {ready.map((o) => (
              <li key={o.id} className="sticky tape bg-note-mint p-4 text-note-ink">
                <div className="flex items-start justify-between gap-2"><p className="font-display text-xl font-semibold">{label(o)}</p><span className="hand text-xl">{o.id}</span></div>
                <p className="hand text-xl leading-tight">{o.items.map((i) => `${i.qty} × ${i.name}${i.variant ? ` (${i.variant})` : ""}`).join(", ")}</p>
                {o.note ? <p className="mt-1 text-xs font-semibold">Note: {o.note}</p> : null}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-xs">{o.pack["Waiter"] ? `Waiter ${o.pack["Waiter"]} · ` : ""}{rs(o.total)} · {o.payment === "paid" ? "paid" : "collect payment"}</span>
                  <Button className="h-11" onClick={() => moveOrder(o.id, "delivered")}>{t(restaurant ? "Served" : "Handed over")}</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="mb-3 flex items-center gap-2 font-display text-2xl font-semibold"><Clock className="size-5 text-primary" /> {restaurant ? "In the kitchen" : "Being prepared"}</h2>
        {cooking.length === 0 ? <EmptyNote>Kitchen is clear</EmptyNote> : (
          <ul className="paper-card divide-y divide-border p-0">
            {cooking.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1"><span className="block font-semibold">{label(o)} · <span className="hand text-lg">{o.id}</span></span><span className="block truncate text-xs text-muted-foreground">{o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</span></span>
                <span className="text-xs tabular-nums text-muted-foreground">{fmtTime(o.deadline)} · {dueLabel(o.deadline)}</span>
                <Button size="sm" variant="outline" className="h-10" onClick={() => moveOrder(o.id, o.status === "confirmed" ? "in_production" : "ready")}>{t(o.status === "confirmed" ? "Start" : "Mark ready")}</Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">Staff can move food along and hand it over. Cancelling, refunds and customer messages stay with the owner.</p>
      </section>
    </div>
  );
}

function Shift({ name, restaurant }: { name: string; restaurant: boolean }) {
  const { s, orders } = useStore();
  const stats = staffStats(s.attendLog);
  const me = stats.find((x) => x.name === name);
  const log = s.attendLog.filter((l) => l.waiter === name);
  const taken = orders.filter((o) => o.pack["Waiter"] === name || o.pack["Taken by"] === name);
  const takenTotal = taken.reduce((a, o) => a + o.total, 0);
  const best = [...stats].sort((a, b) => a.avg - b.avg)[0];
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section className="paper-card p-5 lg:col-span-2">
        <h1 className="font-display text-2xl font-semibold">{name}'s shift</h1>
        <p className="text-sm text-muted-foreground">{new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Karachi" }).format(DEMO_NOW)}</p>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {restaurant ? <div><p className="text-xs text-muted-foreground">Tables attended</p><p className="font-display text-3xl font-semibold tabular-nums">{log.length}</p></div> : null}
          {restaurant ? <div><p className="text-xs text-muted-foreground">My average time</p><p className="font-display text-3xl font-semibold tabular-nums">{me ? mmss(me.avg) : "—"}</p></div> : null}
          <div><p className="text-xs text-muted-foreground">Orders taken</p><p className="font-display text-3xl font-semibold tabular-nums">{taken.length}</p><p className="text-xs text-muted-foreground">{rs(takenTotal)}</p></div>
        </div>
        <h2 className="mt-6 font-display text-lg font-semibold">My activity</h2>
        {log.length === 0 && taken.length === 0 ? <EmptyNote>Nothing yet this shift</EmptyNote> : (
          <ul className="mt-2 space-y-1.5 text-sm">
            {log.map((l) => <li key={l.id} className="flex justify-between"><span>Attended table {l.tableId}</span><span className={cn("tabular-nums", l.secs > s.settings.attendThresholdMin * 60 ? "text-primary" : "text-sage")}>{mmss(l.secs)}</span></li>)}
            {taken.map((o) => <li key={o.id} className="flex justify-between"><span>Took <span className="hand text-lg">{o.id}</span>{o.pack["Table"] ? ` · table ${o.pack["Table"]}` : ""}</span><span className="tabular-nums">{rs(o.total)}</span></li>)}
          </ul>
        )}
      </section>
      {restaurant ? (
        <section className="paper-card p-5">
          <h2 className="font-display text-lg font-semibold">Time to attend</h2>
          <p className="text-xs text-muted-foreground">Target: under {s.settings.attendThresholdMin} min</p>
          <ul className="mt-3 space-y-3">
            {stats.map((w) => <li key={w.name}><p className="flex justify-between text-sm"><span className={cn(w.name === name && "font-semibold")}>{w.name}{w.name === name ? " (you)" : ""}</span><span className="tabular-nums">{mmss(w.avg)}</span></p><Meter value={w.avg} max={s.settings.attendThresholdMin * 60 * 1.5} className="mt-1" /></li>)}
          </ul>
          {best ? <p className="mt-4 flex items-center gap-2 text-sm"><Stamp tone="sage">Fastest</Stamp> {best.name}</p> : null}
        </section>
      ) : null}
    </div>
  );
}
