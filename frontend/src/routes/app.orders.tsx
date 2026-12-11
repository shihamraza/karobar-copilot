import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { ArrowRight, Bell, Bike, Camera, LayoutGrid, List, MessageCircle, MonitorSmartphone, Pencil, Plus, ShoppingBag, Trash2, Utensils, Footprints, X } from "lucide-react";
import { z } from "zod";

import { EmptyNote, PageHeader, STATUS_NOTE, Stamp, statusLabel } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DEMO_NOW, dueLabel, fmtDue, hoursFromNow, hoursLeft, rs, type Channel, type Order, type OrderItem, type Payment } from "@/lib/demo-data";
import { BOARD_STATUSES, canCancel, nextStatus, type Fulfilment, type Status } from "@/lib/orders";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { DeliveryPanel } from "@/components/delivery-panel";
import { LangChip } from "@/components/lang-chip";
import { OrderPrint } from "@/components/order-print";
import { dayKey, useStore } from "@/lib/store";
import { useCloser } from "@/lib/url-state";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/orders")({
  validateSearch: z.object({
    q: z.string().optional(), order: z.string().optional(), view: z.enum(["board", "list"]).optional(), channel: z.string().optional(),
    payment: z.string().optional(), when: z.enum(["any", "today", "tomorrow", "week", "late"]).optional(), status: z.string().optional(), cancelled: z.boolean().optional(),
  }),
  head: () => ({ meta: [{ title: "Order board — Karobar Copilot" }] }),
  component: OrdersPage,
});

const TILT = ["-rotate-1", "rotate-1", "rotate-[0.4deg]", "-rotate-[1.4deg]", "rotate-[1.6deg]"];
const CHANNEL_ICON: Record<Channel, React.ReactNode> = { whatsapp: <MessageCircle />, simulator: <MonitorSmartphone />, instagram: <Camera />, walk_in: <Footprints /> };
const FULFIL_ICON: Record<Fulfilment, React.ReactNode> = { delivery: <Bike />, pickup: <ShoppingBag />, dine_in: <Utensils /> };
const PAY_LABEL: Record<Payment, string> = { unpaid: "Unpaid", advance_paid: "Advance paid", paid: "Paid", cod: "COD" };
// The backend's allowed_transitions wins when present (API mode); the local rules cover the demo store.
const nextOf = (o: Order): Status | null => (o.allowed ? (o.allowed.find((x) => x !== "cancelled") ?? null) : nextStatus(o.status, o.fulfilment));
const select = "h-9 rounded-md border border-input bg-card px-2.5 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-ring";

function NoteFace({ order, name, tilt, lifted }: { order: Order; name: string; tilt: string; lifted?: boolean }) {
  const { customers } = useStore();
  const lang = customers.find((c) => c.id === order.customerId)?.lang;
  const h = hoursLeft(order.deadline);
  const active = order.status !== "delivered" && order.status !== "cancelled";
  return (
    <div className={cn("sticky tape select-none p-3.5 pt-4", STATUS_NOTE[order.status], lifted ? "rotate-3 scale-105 shadow-[var(--shadow-lift)]" : tilt)}>
      <div className="flex items-start justify-between gap-2">
        <p className="hand whitespace-nowrap text-[1.4rem] font-bold leading-none">{order.id}</p>
        <span className="flex items-center gap-1.5 opacity-70 [&_svg]:size-3.5" title={`${order.channel.replace("_", " ")} · ${order.fulfilment.replace("_", " ")}`}>{CHANNEL_ICON[order.channel]}{FULFIL_ICON[order.fulfilment]}</span>
      </div>
      <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold"><span className="truncate">{name}</span><LangChip lang={lang} /></p>
      <p className="hand mt-0.5 line-clamp-2 text-lg leading-tight">{order.items.map((i) => `${i.qty} × ${i.name}${i.variant ? ` (${i.variant})` : ""}`).join(", ")}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium">
        {active && h < 0 ? <Stamp tone="primary">Late</Stamp> : active && h < 2 ? <Stamp tone="ink">Due soon</Stamp> : null}
        <span className="opacity-80">{active ? dueLabel(order.deadline) : fmtDue(order.deadline)}</span>
        <span className="ml-auto rounded-sm bg-paper/55 px-1.5 py-0.5">{PAY_LABEL[order.payment]} · {rs(order.total)}</span>
      </div>
    </div>
  );
}

function DraggableNote({ order, name, index, onOpen }: { order: Order; name: string; index: number; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: order.id });
  const { moveOrder, biz } = useStore();
  const next = nextOf(order);
  return (
    <li className={cn("note-drop", isDragging && "opacity-30")}>
      <div ref={setNodeRef} {...listeners} {...attributes} onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter") onOpen(); }} aria-label={`Order ${order.id} for ${name}. Press Enter for details.`} className="cursor-grab touch-none rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring active:cursor-grabbing">
        <NoteFace order={order} name={name} tilt={TILT[index % TILT.length] ?? ""} />
      </div>
      {next ? (
        <button type="button" onClick={() => moveOrder(order.id, next)} className="mt-1.5 flex w-full items-center justify-end gap-1 pr-1 text-[11px] font-semibold text-muted-foreground hover:text-primary">
          Move to {statusLabel(next, biz)} <ArrowRight className="size-3" />
        </button>
      ) : null}
    </li>
  );
}

function Column({ status, orders, onOpen }: { status: Status; orders: Order[]; onOpen: (id: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const { biz, customers } = useStore();
  return (
    <section ref={setNodeRef} aria-label={`${statusLabel(status, biz)} column`} className={cn("flex w-[240px] shrink-0 flex-col rounded-lg border border-dashed p-2.5 transition-colors xl:w-auto xl:min-w-0", isOver ? "border-primary bg-primary/8" : "border-border/80 bg-paper/45")}>
      <header className="mb-4 flex items-center justify-between px-1">
        <h2 className="font-display text-base font-semibold">{statusLabel(status, biz)}</h2>
        <span className="hand text-xl text-muted-foreground">{orders.length}</span>
      </header>
      <ul className="flex min-h-24 flex-1 flex-col gap-4 px-1 pb-2">
        {orders.map((o, i) => <DraggableNote key={o.id} order={o} index={i} name={customers.find((c) => c.id === o.customerId)?.name ?? "Customer"} onOpen={() => onOpen(o.id)} />)}
        {orders.length === 0 ? <li className="hand py-6 text-center text-lg text-muted-foreground/70">nothing here</li> : null}
      </ul>
    </section>
  );
}

function OrdersPage() {
  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { orders, customers, moveOrder, biz } = useStore();
  // Filters, view and the open order live in the URL, so back closes the order and restores the filters.
  const search = Route.useSearch();
  const set = (patch: Record<string, string | boolean | undefined>, push = false) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: !push });
  const channel = (search.channel ?? "all") as "all" | Channel;
  const setChannel = (v: string) => set({ channel: v === "all" ? undefined : v });
  const payment = (search.payment ?? "all") as "all" | Payment;
  const setPayment = (v: string) => set({ payment: v === "all" ? undefined : v });
  const showCancelled = Boolean(search.cancelled);
  const setShowCancelled = (v: boolean) => set({ cancelled: v || undefined });
  const view = search.view ?? "board";
  const setView = (v: "board" | "list") => set({ view: v === "board" ? undefined : v });
  const statusF = (search.status ?? "open") as "all" | "open" | Status;
  const setStatusF = (v: string) => set({ status: v === "open" ? undefined : v });
  const when = search.when ?? "any";
  const setWhen = (v: string) => set({ when: v === "any" ? undefined : v });
  const openId = search.order ?? null;
  const setOpenId = (id: string) => set({ order: id }, true);
  const close = useCloser();
  const [dragId, setDragId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));

  const needle = (q ?? "").trim().toLowerCase();
  const nameOf = (o: Order) => customers.find((c) => c.id === o.customerId)?.name ?? "Customer";
  const todayK = dayKey(DEMO_NOW.toISOString());
  const tomorrowK = dayKey(new Date(DEMO_NOW.getTime() + 86_400_000).toISOString());
  const matchWhen = (o: Order) => when === "any" || (when === "today" && dayKey(o.deadline) === todayK) || (when === "tomorrow" && dayKey(o.deadline) === tomorrowK) || (when === "week" && hoursLeft(o.deadline) >= -24 && hoursLeft(o.deadline) <= 24 * 7) || (when === "late" && hoursLeft(o.deadline) < 0 && !["delivered", "cancelled"].includes(o.status));
  const matchStatus = (o: Order) => view === "board" || statusF === "all" || (statusF === "open" ? !["delivered", "cancelled"].includes(o.status) : o.status === statusF);
  const shown = orders.filter((o) =>
    (channel === "all" || o.channel === channel) && (payment === "all" || o.payment === payment) && matchWhen(o) && matchStatus(o) &&
    (!needle || nameOf(o).toLowerCase().includes(needle) || o.id.toLowerCase().includes(needle) || o.items.some((i) => i.name.toLowerCase().includes(needle))),
  ).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const columns: Status[] = showCancelled ? [...BOARD_STATUSES, "cancelled"] : BOARD_STATUSES;
  const dragged = orders.find((o) => o.id === dragId);
  const opened = orders.find((o) => o.id === openId);

  const onDragEnd = (e: DragEndEvent) => {
    setDragId(null);
    if (e.over) moveOrder(String(e.active.id), e.over.id as Status);
  };

  return (
    <>
      <PageHeader kicker="Pinned to the board" title="Order board" sub="Drag a note to the next column, or use the button under it. Notes turn up here the moment a customer confirms in chat.">
        <NewOrder />
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <input value={q ?? ""} onChange={(e) => set({ q: e.target.value || undefined })} aria-label="Filter notes" placeholder="Filter by customer, item or number" className={cn(select, "w-full sm:w-64")} />
        <select aria-label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as "all" | Channel)} className={select}>
          <option value="all">All channels</option><option value="whatsapp">WhatsApp</option><option value="simulator">Simulator</option><option value="instagram">Instagram</option><option value="walk_in">Walk-in</option>
        </select>
        <select aria-label="Payment" value={payment} onChange={(e) => setPayment(e.target.value as "all" | Payment)} className={select}>
          <option value="all">Any payment</option>{(Object.keys(PAY_LABEL) as Payment[]).map((p) => <option key={p} value={p}>{PAY_LABEL[p]}</option>)}
        </select>
        <select aria-label="Deadline" value={when} onChange={(e) => setWhen(e.target.value as typeof when)} className={select}>
          <option value="any">Any date</option><option value="today">Due today</option><option value="tomorrow">Due tomorrow</option><option value="week">This week</option><option value="late">Late</option>
        </select>
        {view === "list" ? (
          <select aria-label="Status" value={statusF} onChange={(e) => setStatusF(e.target.value as typeof statusF)} className={select}>
            <option value="open">Open orders</option><option value="all">All statuses</option>{[...BOARD_STATUSES, "cancelled" as Status].map((st) => <option key={st} value={st}>{statusLabel(st, biz)}</option>)}
          </select>
        ) : <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} className="size-4 accent-primary" /> Show cancelled</label>}
        <div className="ml-auto flex rounded-full border border-border bg-muted p-0.5 text-sm" role="group" aria-label="View">
          <button type="button" aria-pressed={view === "board"} onClick={() => setView("board")} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1 font-medium", view === "board" ? "bg-card shadow-xs" : "text-muted-foreground")}><LayoutGrid className="size-3.5" /> Board</button>
          <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1 font-medium", view === "list" ? "bg-card shadow-xs" : "text-muted-foreground")}><List className="size-3.5" /> List</button>
        </div>
      </div>
      {view === "list" ? <OrderTable orders={shown} nameOf={nameOf} onOpen={setOpenId} /> : null}

      {view === "board" ? <DndContext id="order-board" sensors={sensors} onDragStart={(e) => setDragId(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setDragId(null)}>
        <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className={cn("flex gap-3 xl:grid", showCancelled ? "xl:grid-cols-7" : "xl:grid-cols-6")}>
            {columns.map((st) => <Column key={st} status={st} orders={shown.filter((o) => o.status === st)} onOpen={setOpenId} />)}
          </div>
        </div>
        <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" }}>
          {dragged ? <div className="w-[220px]"><NoteFace order={dragged} name={nameOf(dragged)} tilt="" lifted /></div> : null}
        </DragOverlay>
      </DndContext> : null}

      <Sheet open={opened !== undefined} onOpenChange={(o) => { if (!o) close(() => set({ order: undefined })); }}>
        <SheetContent className="w-full overflow-y-auto tex-paper p-0 sm:max-w-lg">
          {opened ? <OrderDetail order={opened} name={nameOf(opened)} key={opened.id} /> : null}
        </SheetContent>
      </Sheet>
      <p className="sr-only" aria-live="polite">{shown.length} notes on the {biz.replace("_", " ")} board</p>
    </>
  );
}

function OrderDetail({ order, name }: { order: Order; name: string }) {
  const { biz, customers, orders, moveOrder, setPayment, assignRider, notifyCustomer, s, mode } = useStore();
  // The board list has no event history; the detail endpoint does (FR-ORD-3, FR-ORD-6).
  const detail = useQuery({ queryKey: ["order", order.id], queryFn: () => api.order(Number(order.id.split("-").pop())), enabled: mode === "api", refetchInterval: 3000 });
  const events = mode === "api" ? (((detail.data as { events?: { from_status: Status | null; to_status: Status; actor: string; at: string }[] } | undefined)?.events ?? []).map((e) => ({ from: e.from_status, to: e.to_status, actor: e.actor, at: /Z|[+-]\d\d:?\d\d$/.test(e.at) ? e.at : `${e.at}Z` }))) : order.events;
  const customer = customers.find((c) => c.id === order.customerId);
  const next = nextOf(order);
  const history = orders.filter((o) => o.customerId === order.customerId && o.id !== order.id);
  return (
    <div className="ledger-margin min-h-full">
      <SheetHeader className="border-b border-border p-6 pl-16 text-left">
        <div className="flex items-center gap-3">
          <SheetTitle className="hand text-4xl font-bold leading-none">{order.id}</SheetTitle>
          <Stamp tone={order.status === "cancelled" ? "primary" : order.status === "delivered" ? "sage" : "ink"}>{statusLabel(order.status, biz)}</Stamp>
        </div>
        <SheetDescription>{name} · {customer?.phone} · via {order.channel.replace("_", " ")} · {order.fulfilment.replace("_", " ")}</SheetDescription>
      </SheetHeader>
      <div className="space-y-6 p-6 pl-16 text-sm">
        <div className="grid grid-cols-2 gap-4">
          <div><p className="text-xs text-muted-foreground">Needed by</p><p className="font-semibold">{fmtDue(order.deadline)}</p><p className="text-xs text-primary">{order.status === "delivered" || order.status === "cancelled" ? "" : dueLabel(order.deadline)}</p></div>
          <div><p className="text-xs text-muted-foreground">Total · cost · profit</p><p className="font-semibold tabular-nums">{rs(order.total)}</p><p className="text-xs text-muted-foreground tabular-nums">{rs(order.cost)} cost · {rs(order.total - order.cost)} profit</p></div>
        </div>
        {order.address ? <div><p className="text-xs text-muted-foreground">Address</p><p>{order.address}</p></div> : null}

        <div>
          <h3 className="mb-2 font-display text-base font-semibold">Items</h3>
          <ul className="ledger-lines">
            {order.items.map((i) => (
              <li key={i.productId + (i.variant ?? "")} className="flex h-8 items-center justify-between gap-3">
                <span className="hand truncate text-xl">{i.qty} × {i.name}{i.variant ? ` (${i.variant})` : ""}</span>
                <span className="tabular-nums">{rs(i.qty * i.unitPrice)}</span>
              </li>
            ))}
          </ul>
          {order.items.some((i) => i.notes) || order.note ? (
            <p className="hand mt-3 rounded-sm bg-note-yellow px-3 py-2 text-xl text-note-ink">{[order.note, ...order.items.map((i) => i.notes)].filter(Boolean).join(" · ")}</p>
          ) : null}
        </div>

        {Object.keys(order.pack).length ? (
          <div>
            <h3 className="mb-2 font-display text-base font-semibold">Pack details</h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
              {Object.entries(order.pack).map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd dir="auto" className="font-medium">{v}</dd></div>)}
            </dl>
          </div>
        ) : null}

        <div>
          <h3 className="mb-2 font-display text-base font-semibold">Payment</h3>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Payment status">
            {(Object.keys(PAY_LABEL) as Payment[]).map((p) => (
              <button key={p} type="button" aria-pressed={order.payment === p} onClick={() => setPayment(order.id, p)} className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", order.payment === p ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent")}>{PAY_LABEL[p]}</button>
            ))}
          </div>
          <form className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground" onSubmit={(e) => { e.preventDefault(); const v = Number(new FormData(e.currentTarget).get("paid")); if (Number.isFinite(v) && v >= 0) setPayment(order.id, v >= order.total ? "paid" : v > 0 ? "advance_paid" : order.payment === "cod" ? "cod" : "unpaid", Math.min(v, order.total)); }}>
            <span>{rs(order.amountPaid)} received · {rs(order.total - order.amountPaid)} outstanding</span>
            <label className="ml-auto flex items-center gap-1.5">Amount received <input name="paid" type="number" min={0} max={order.total} defaultValue={order.amountPaid} key={order.amountPaid} className="h-8 w-24 rounded-md border border-input bg-card px-2 text-sm text-foreground" /></label>
            <Button type="submit" size="sm" variant="outline">Save</Button>
          </form>
        </div>

        <div className="flex flex-wrap gap-2">
          {next ? <Button onClick={() => moveOrder(order.id, next)}>Move to {statusLabel(next, biz)} <ArrowRight /></Button> : null}
          {order.fulfilment === "delivery" && ["in_production", "ready", "out_for_delivery"].includes(order.status) ? <Button variant="outline" onClick={() => assignRider(order.id)}><Bike /> Own rider (WhatsApp)</Button> : null}
          {order.status !== "cancelled" ? <Button variant="outline" onClick={() => notifyCustomer(order.id)}><Bell /> Update customer</Button> : null}
          {order.status !== "delivered" && order.status !== "cancelled" ? <EditOrder order={order} /> : null}
          <OrderPrint order={order} name={name} />
          {(order.allowed ? order.allowed.includes("cancelled") : canCancel(order.status)) ? <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => moveOrder(order.id, "cancelled")}><X /> Cancel order</Button> : null}
        </div>
        <p className="-mt-3 text-xs text-muted-foreground">Rider and customer messages are drafted in the customer's language and wait in Approvals{s.settings.autoSend ? " (routine updates auto-send is on)" : ""}.</p>

        <DeliveryPanel order={order} customer={name} />

        <div>
          <h3 className="mb-2 font-display text-base font-semibold">Customer history</h3>
          <p className="text-muted-foreground">{(customer?.pastOrders ?? 0) + history.length} earlier orders · {rs((customer?.pastSpent ?? 0) + history.reduce((a, o) => a + o.total, 0))} spent{customer && customer.balance > 0 ? ` · ${rs(customer.balance)} udhaar` : ""}</p>
          <Link to="/app/inbox" search={{ c: order.customerId }} className="mt-1 inline-block text-xs font-semibold text-primary underline-offset-4 hover:underline">Open message thread</Link>
        </div>

        <div>
          <h3 className="mb-3 font-display text-base font-semibold">Timeline</h3>
          <ol className="space-y-3 border-l border-dashed border-kraft-deep pl-4">
            {events.length === 0 ? <li className="text-xs text-muted-foreground">{detail.isLoading ? "Loading history…" : "No events yet"}</li> : null}
            {events.map((e, i) => (
              <li key={i} className="relative">
                <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full border border-kraft-deep bg-paper" />
                <p className="font-medium">{statusLabel(e.to, biz)} <span className="font-normal text-muted-foreground">by {e.actor}</span></p>
                <p className="text-xs text-muted-foreground">{fmtDue(e.at)}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

function NewOrder() {
  const { products, customers, addOrder, biz } = useStore();
  const [open, setOpen] = useState(false);
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const [lines, setLines] = useState<OrderItem[]>([]);
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState(1);
  const [fulfilment, setFulfilment] = useState<Fulfilment>(biz === "restaurant" ? "dine_in" : "pickup");
  const [address, setAddress] = useState("");
  const [due, setDue] = useState(3);
  const [payment, setPay] = useState<Payment>("unpaid");
  const pid = products.some((p) => p.id === productId) ? productId : products[0]?.id ?? "";
  const add = () => {
    const pr = products.find((p) => p.id === pid);
    if (!pr || qty <= 0) return;
    setLines((l) => [...l.filter((x) => x.productId !== pr.id), { productId: pr.id, name: pr.name, qty, variant: null, notes: null, unitPrice: pr.price, unitCost: pr.cost }]);
    setQty(1);
  };
  const total = lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
  const valid = lines.length > 0 && (fulfilment !== "delivery" || address.trim().length > 0);
  const save = () => {
    addOrder({ customerId, items: lines, fulfilment, address: fulfilment === "delivery" ? address.trim() : null, deadline: hoursFromNow(due), payment, channel: "walk_in", status: "confirmed", actor: "owner", pack: {}, note: null });
    setLines([]); setAddress(""); setOpen(false);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus /> New order</Button></DialogTrigger>
      <DialogContent className="tex-paper sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Write a new note</DialogTitle>
          <DialogDescription>For orders taken by phone or at the counter. It lands on the board as confirmed and stock is deducted.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 text-sm">
          <label className="grid gap-1.5"><span className="font-medium">Customer</span>
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={select}>{customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}</select>
          </label>
          <div className="grid gap-1.5"><span className="font-medium">Items</span>
            <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_auto] gap-2">
              <select aria-label="Product" value={pid} onChange={(e) => setProductId(e.target.value)} className={select}>{products.map((p) => <option key={p.id} value={p.id}>{p.name} · {rs(p.price)}</option>)}</select>
              <input aria-label="Quantity" type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} className={select} />
              <Button type="button" variant="outline" onClick={add}>Add item</Button>
            </div>
            {lines.length ? (
              <ul className="mt-1 divide-y divide-border rounded-md border border-border bg-card">
                {lines.map((l) => (
                  <li key={l.productId} className="flex items-center justify-between gap-2 px-3 py-1.5">
                    <span className="hand truncate text-xl">{l.qty} × {l.name}</span>
                    <span className="flex items-center gap-2 tabular-nums">{rs(l.qty * l.unitPrice)}<button type="button" aria-label={`Remove ${l.name}`} onClick={() => setLines((x) => x.filter((y) => y.productId !== l.productId))} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-3.5" /></button></span>
                  </li>
                ))}
              </ul>
            ) : <EmptyNote>Add at least one item</EmptyNote>}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="grid gap-1.5"><span className="font-medium">Fulfilment</span>
              <select value={fulfilment} onChange={(e) => setFulfilment(e.target.value as Fulfilment)} className={select}><option value="pickup">Pickup</option><option value="delivery">Delivery</option><option value="dine_in">Dine-in</option></select>
            </label>
            <label className="grid gap-1.5"><span className="font-medium">Needed</span>
              <select value={due} onChange={(e) => setDue(Number(e.target.value))} className={select}><option value={1}>In 1 hour</option><option value={3}>In 3 hours</option><option value={24}>Tomorrow</option><option value={48}>In 2 days</option></select>
            </label>
            <label className="grid gap-1.5"><span className="font-medium">Payment</span>
              <select value={payment} onChange={(e) => setPay(e.target.value as Payment)} className={select}>{(Object.keys(PAY_LABEL) as Payment[]).map((p) => <option key={p} value={p}>{PAY_LABEL[p]}</option>)}</select>
            </label>
          </div>
          {fulfilment === "delivery" ? <label className="grid gap-1.5"><span className="font-medium">Delivery address</span><input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={160} className={select} placeholder="House, street, area" /></label> : null}
        </div>
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <p className="font-display text-lg font-semibold tabular-nums">Total {rs(total)}</p>
          <Button onClick={save} disabled={!valid}>Pin to board</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OrderTable({ orders, nameOf, onOpen }: { orders: Order[]; nameOf: (o: Order) => string; onOpen: (id: string) => void }) {
  const { biz } = useStore();
  if (orders.length === 0) return <EmptyNote>No orders match these filters</EmptyNote>;
  return (
    <div className="paper-card overflow-x-auto p-0">
      <table className="w-full min-w-[820px] text-sm">
        <thead className="border-b border-border bg-muted/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
          <tr><th className="px-4 py-2.5">Order</th><th className="px-4 py-2.5">Customer</th><th className="px-4 py-2.5">Items</th><th className="px-4 py-2.5">Due</th><th className="px-4 py-2.5 text-right">Total</th><th className="px-4 py-2.5">Payment</th><th className="px-4 py-2.5">Status</th></tr>
        </thead>
        <tbody className="divide-y divide-border">
          {orders.map((o) => {
            const h = hoursLeft(o.deadline);
            const active = o.status !== "delivered" && o.status !== "cancelled";
            return (
              <tr key={o.id} className="cursor-pointer hover:bg-accent/60" onClick={() => onOpen(o.id)}>
                <td className="px-4 py-2.5"><button type="button" className="hand text-xl font-bold hover:text-primary" onClick={(e) => { e.stopPropagation(); onOpen(o.id); }}>{o.id}</button></td>
                <td className="px-4 py-2.5"><span className="block font-medium">{nameOf(o)}</span><span className="text-xs capitalize text-muted-foreground">{o.channel.replace("_", " ")} · {o.fulfilment.replace("_", " ")}</span></td>
                <td className="max-w-64 truncate px-4 py-2.5">{o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</td>
                <td className={cn("px-4 py-2.5", active && h < 0 ? "font-semibold text-primary" : active && h < 2 ? "font-semibold" : "")}>{fmtDue(o.deadline)}{active ? <span className="block text-xs">{dueLabel(o.deadline)}</span> : null}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{rs(o.total)}</td>
                <td className="px-4 py-2.5">{PAY_LABEL[o.payment]}</td>
                <td className="px-4 py-2.5"><span className={cn("rounded-sm px-2 py-0.5 text-xs font-semibold text-note-ink", STATUS_NOTE[o.status])}>{statusLabel(o.status, biz)}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function EditOrder({ order }: { order: Order }) {
  const { editOrder } = useStore();
  const [open, setOpen] = useState(false);
  const toLocal = (iso: string) => { const d = new Date(new Date(iso).getTime() + 5 * 3_600_000); return d.toISOString().slice(0, 16); };
  const [deadline, setDeadline] = useState(toLocal(order.deadline));
  const [fulfilment, setFulfilment] = useState<Fulfilment>(order.fulfilment);
  const [address, setAddress] = useState(order.address ?? "");
  const [note, setNote] = useState(order.note ?? "");
  const [qty, setQty] = useState<Record<string, number>>(Object.fromEntries(order.items.map((i) => [i.productId + (i.variant ?? ""), i.qty])));
  const [pack, setPack] = useState<Record<string, string>>(order.pack);
  const save = () => {
    const iso = new Date(`${deadline}:00+05:00`).toISOString();
    const items = order.items.map((i) => ({ ...i, qty: qty[i.productId + (i.variant ?? "")] ?? i.qty })).filter((i) => i.qty > 0);
    editOrder(order.id, { deadline: iso, fulfilment, address: fulfilment === "delivery" ? address.trim() || null : null, note: note.trim() || null, items, pack });
    setOpen(false);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline"><Pencil /> Edit</Button></DialogTrigger>
      <DialogContent className="tex-paper sm:max-w-lg">
        <DialogHeader><DialogTitle className="font-display text-2xl">Edit {order.id}</DialogTitle><DialogDescription>Change the deadline, quantities or delivery details. The customer is not messaged automatically.</DialogDescription></DialogHeader>
        <div className="grid gap-3 text-sm">
          <ul className="divide-y divide-border rounded-md border border-border bg-card">
            {order.items.map((i) => { const k = i.productId + (i.variant ?? ""); return (
              <li key={k} className="flex items-center justify-between gap-2 px-3 py-1.5"><span className="hand truncate text-xl">{i.name}{i.variant ? ` (${i.variant})` : ""}</span><input aria-label={`Quantity of ${i.name}`} type="number" min={0} value={qty[k] ?? i.qty} onChange={(e) => setQty((q) => ({ ...q, [k]: Math.max(0, Number(e.target.value)) }))} className={cn(select, "w-20")} /></li>
            ); })}
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1.5"><span className="font-medium">Needed by</span><input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={select} /></label>
            <label className="grid gap-1.5"><span className="font-medium">Fulfilment</span><select value={fulfilment} onChange={(e) => setFulfilment(e.target.value as Fulfilment)} className={select}><option value="pickup">Pickup</option><option value="delivery">Delivery</option><option value="dine_in">Dine-in</option></select></label>
          </div>
          {fulfilment === "delivery" ? <label className="grid gap-1.5"><span className="font-medium">Address</span><input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={160} className={select} /></label> : null}
          <label className="grid gap-1.5"><span className="font-medium">Special instructions</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className={select} /></label>
          {Object.keys(pack).length ? <div className="grid grid-cols-2 gap-2">{Object.entries(pack).map(([k, v]) => <label key={k} className="grid gap-1.5"><span className="font-medium">{k}</span><input dir="auto" value={v} onChange={(e) => setPack((p) => ({ ...p, [k]: e.target.value }))} maxLength={80} className={select} /></label>)}</div> : null}
        </div>
        <DialogFooter><Button onClick={save}>Save changes</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
