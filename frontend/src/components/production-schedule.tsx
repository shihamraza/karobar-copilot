// Home-bakery production schedule (/app/pack): what to bake, the baking slots, custom orders and advances.
// Every row opens something: a "to bake" line shows its orders (and manual items), a slot shows what's in it
// and lets the owner move an order to a slot with room, an order row opens the order with "advance received".
import { Link } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { ExternalLink, PenLine, Plus, Trash2 } from "lucide-react";

import { EmptyNote, Meter, PageHeader, Paper, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fmtDue, rs, type Order } from "@/lib/demo-data";
import { SLOTS, useSchedule, type ScheduleInput, type ScheduleItem } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const ROW = "w-full rounded-md text-left transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
type Pick = { kind: "bake"; name: string } | { kind: "slot"; slot: string } | { kind: "order"; id: string } | { kind: "item"; item: ScheduleItem | null } | null;

export function ProductionSchedule() {
  const { orders, customers, s, products, editOrder: storeEdit } = useStore();
  const sched = useSchedule();
  const [pick, setPick] = useState<Pick>(null);
  const cap = s.settings.slotCapacity || 2;
  const todo = orders.filter((o) => ["new", "confirmed", "in_production"].includes(o.status));
  const nameOf = (o: Order) => customers.find((c) => c.id === o.customerId)?.name ?? "Customer";

  // "To bake": order lines plus manual items, grouped by product name, earliest deadline first.
  const groups = new Map<string, { qty: number; by: string | null; orders: Order[]; items: ScheduleItem[] }>();
  const earlier = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);
  for (const o of todo) for (const i of o.items) {
    const g = groups.get(i.name) ?? { qty: 0, by: null, orders: [], items: [] };
    groups.set(i.name, { ...g, qty: g.qty + i.qty, by: earlier(g.by, o.deadline), orders: g.orders.includes(o) ? g.orders : [...g.orders, o] });
  }
  for (const it of sched.items) {
    const g = groups.get(it.name) ?? { qty: 0, by: null, orders: [], items: [] };
    groups.set(it.name, { ...g, qty: g.qty + it.qty, by: earlier(g.by, it.due), items: [...g.items, it] });
  }
  // Slots: orders and manual items both take a place.
  const inSlot = (slot: string) => ({ orders: todo.filter((o) => o.pack["Slot"] === slot), items: sched.items.filter((i) => i.slot === slot) });
  const used = (slot: string) => { const x = inSlot(slot); return x.orders.length + x.items.length; };
  const slotList = [...new Set([...SLOTS, ...todo.map((o) => o.pack["Slot"]).filter((x): x is string => !!x), ...sched.items.map((i) => i.slot).filter(Boolean)])];
  const close = () => setPick(null);
  const editOrder = (o: Order, slot: string) => storeEdit(o.id, { pack: { ...o.pack, Slot: slot } });
  const order = pick?.kind === "order" ? orders.find((o) => o.id === pick.id) : undefined;

  return (
    <>
      <PageHeader kicker="Home bakery pack" title="Production schedule" sub="What to bake, how much, and by when. Click any line to see the orders behind it.">
        <Button onClick={() => setPick({ kind: "item", item: null })}><Plus /> Add to schedule</Button>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-3">
        <Paper title="To bake" className="lg:col-span-2">
          {groups.size === 0 ? <EmptyNote>Nothing to bake yet</EmptyNote> : (
            <ul className="ledger-lines">
              {[...groups].sort((a, b) => (a[1].by ?? "~").localeCompare(b[1].by ?? "~")).map(([name, g]) => (
                <li key={name}>
                  <button type="button" onClick={() => setPick({ kind: "bake", name })} className={cn(ROW, "flex h-8 items-center justify-between gap-3 px-1")} aria-label={`${g.qty} × ${name}: show orders`}>
                    <span className="hand truncate text-xl">{g.qty} × {name}{g.items.length ? <span className="ml-2 align-middle font-sans text-[10px] font-semibold uppercase tracking-wide text-primary">manual</span> : null}</span>
                    <span className="text-sm text-muted-foreground">{g.by ? `by ${fmtDue(g.by)}` : "no due time"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Paper>
        <Paper title={`Slots (${cap} orders each)`}>
          <ul className="space-y-1">
            {slotList.map((k) => { const n = used(k); return (
              <li key={k}>
                <button type="button" onClick={() => setPick({ kind: "slot", slot: k })} className={cn(ROW, "px-2 py-1.5")} aria-label={`Slot ${k}: ${n} of ${cap}`}>
                  <span className="flex justify-between text-sm"><span>{k}</span><span className={cn("tabular-nums", n >= cap ? "font-semibold text-primary" : "text-muted-foreground")}>{n} of {cap}</span></span>
                  <Meter value={Math.min(n, cap)} max={cap} className="mt-1" />
                </button>
              </li>); })}
          </ul>
        </Paper>
        <Paper title="Custom orders and advances" className="lg:col-span-3">
          <ul className="divide-y divide-border text-sm">
            {todo.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => setPick({ kind: "order", id: o.id })} className={cn(ROW, "grid gap-1 px-2 py-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center")}>
                  <span className="hand text-2xl">{o.id}</span>
                  <span className="min-w-0"><span className="block font-medium">{nameOf(o)}</span><span dir="auto" className="block truncate text-xs text-muted-foreground">{Object.entries(o.pack).map(([k, v]) => `${k}: ${v}`).join(" · ") || "Standard order"}</span></span>
                  <span className="tabular-nums">{o.amountPaid >= o.total / 2 ? <Stamp tone="sage">Advance in</Stamp> : <Stamp>Needs {rs(o.total / 2)} advance</Stamp>}</span>
                </button>
              </li>
            ))}
          </ul>
        </Paper>
      </div>

      <Dialog open={pick?.kind === "bake"} onOpenChange={(v) => !v && close()}>
        <DialogContent className="tex-paper sm:max-w-lg">
          {pick?.kind === "bake" ? (() => { const g = groups.get(pick.name); return (
            <>
              <DialogHeader><DialogTitle className="font-display text-2xl">{g?.qty ?? 0} × {pick.name}</DialogTitle><DialogDescription>The orders and manual items that make up this line.</DialogDescription></DialogHeader>
              <ul className="divide-y divide-border text-sm">
                {g?.orders.map((o) => <OrderLine key={o.id} o={o} who={nameOf(o)} qty={o.items.filter((i) => i.name === pick.name).reduce((n, i) => n + i.qty, 0)} onOpen={() => setPick({ kind: "order", id: o.id })} />)}
                {g?.items.map((it) => <ItemLine key={it.id} it={it} onEdit={() => setPick({ kind: "item", item: it })} onDelete={() => sched.remove(it.id)} />)}
              </ul>
            </>); })() : null}
        </DialogContent>
      </Dialog>

      <Dialog open={pick?.kind === "slot"} onOpenChange={(v) => !v && close()}>
        <DialogContent className="tex-paper sm:max-w-lg">
          {pick?.kind === "slot" ? (() => { const x = inSlot(pick.slot); const n = x.orders.length + x.items.length; return (
            <>
              <DialogHeader><DialogTitle className="font-display text-2xl">Slot {pick.slot}</DialogTitle><DialogDescription>{n} of {cap} places used. Move an order to another slot with room.</DialogDescription></DialogHeader>
              {n === 0 ? <p className="text-sm text-muted-foreground">Nothing in this slot yet.</p> : (
                <ul className="divide-y divide-border text-sm">
                  {x.orders.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <button type="button" className="text-left hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" onClick={() => setPick({ kind: "order", id: o.id })}><span className="hand text-xl">{o.id}</span> <span className="text-muted-foreground">{nameOf(o)}</span></button>
                      <SlotMove current={pick.slot} slots={slotList} used={used} cap={cap} label={`Move ${o.id} to slot`} onMove={(to) => { editOrder(o, to); setPick({ kind: "slot", slot: to }); }} />
                    </li>
                  ))}
                  {x.items.map((it) => (
                    <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <span>{it.qty} × {it.name} <ManualTag /></span>
                      <SlotMove current={pick.slot} slots={slotList} used={used} cap={cap} label={`Move ${it.name} to slot`} onMove={(to) => sched.update(it.id, { slot: to })} />
                    </li>
                  ))}
                </ul>
              )}
            </>); })() : null}
        </DialogContent>
      </Dialog>

      <Dialog open={!!order} onOpenChange={(v) => !v && close()}>
        <DialogContent className="tex-paper sm:max-w-lg">
          {order ? <OrderDetail o={order} who={nameOf(order)} /> : null}
        </DialogContent>
      </Dialog>

      <Dialog open={pick?.kind === "item"} onOpenChange={(v) => !v && close()}>
        <DialogContent className="tex-paper sm:max-w-lg">
          {pick?.kind === "item" ? <ItemForm item={pick.item} products={products.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name }))} slots={slotList} used={used} cap={cap}
            onSave={(x) => { if (pick.item) sched.update(pick.item.id, x); else sched.add(x); close(); }}
            onDelete={pick.item ? () => { sched.remove(pick.item!.id); close(); } : undefined} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

const ManualTag = () => <span className="ml-1 rounded-full border border-primary/40 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-primary">manual</span>;

function OrderLine({ o, who, qty, onOpen }: { o: Order; who: string; qty: number; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className={cn(ROW, "flex items-center justify-between gap-3 px-2 py-2.5")}>
        <span><span className="hand text-xl">{o.id}</span> <span className="text-muted-foreground">{who} · {qty}</span></span>
        <span className="text-xs text-muted-foreground">by {fmtDue(o.deadline)}{o.pack["Slot"] ? ` · ${o.pack["Slot"]}` : ""}</span>
      </button>
    </li>
  );
}

function ItemLine({ it, onEdit, onDelete }: { it: ScheduleItem; onEdit: () => void; onDelete: () => void }) {
  return (
    <li className="flex items-center justify-between gap-2 px-2 py-2.5">
      <span>{it.qty} × {it.name} <ManualTag /><span className="block text-xs text-muted-foreground">{it.due ? `by ${fmtDue(it.due)}` : "no due time"}{it.slot ? ` · ${it.slot}` : ""}{it.notes ? ` · ${it.notes}` : ""}</span></span>
      <span className="flex gap-1"><Button size="sm" variant="ghost" onClick={onEdit} aria-label={`Edit ${it.name}`}><PenLine /></Button><Button size="sm" variant="ghost" className="text-destructive" onClick={onDelete} aria-label={`Delete ${it.name}`}><Trash2 /></Button></span>
    </li>
  );
}

function SlotMove({ current, slots, used, cap, label, onMove }: { current: string; slots: string[]; used: (s: string) => number; cap: number; label: string; onMove: (to: string) => void }) {
  return (
    <select aria-label={label} value="" onChange={(e) => e.target.value && onMove(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <option value="">Move to…</option>
      {slots.filter((k) => k !== current).map((k) => { const full = used(k) >= cap; return <option key={k} value={k} disabled={full}>{k} {full ? "(full)" : `(${used(k)} of ${cap})`}</option>; })}
    </select>
  );
}

function OrderDetail({ o, who }: { o: Order; who: string }) {
  const { setPayment } = useStore();
  const half = Math.round(o.total / 2);
  const advanceIn = o.amountPaid >= o.total / 2;
  return (
    <>
      <DialogHeader><DialogTitle className="font-display text-2xl">{o.id} · {who}</DialogTitle><DialogDescription>Due {fmtDue(o.deadline)} · {o.status.replace(/_/g, " ")}</DialogDescription></DialogHeader>
      <ul className="text-sm">{o.items.map((i, k) => <li key={k}>{i.qty} × {i.name}{i.variant ? ` (${i.variant})` : ""}{i.notes ? <span className="text-muted-foreground"> · {i.notes}</span> : null}</li>)}</ul>
      {Object.keys(o.pack).length ? <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">{Object.entries(o.pack).map(([k, v]) => <Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd dir="auto">{v}</dd></Fragment>)}</dl> : null}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
        <span>Total <b>{rs(o.total)}</b> · paid <b>{rs(o.amountPaid)}</b></span>
        {advanceIn ? <Stamp tone="sage">Advance in</Stamp> : <Stamp>Needs {rs(half)} advance</Stamp>}
      </div>
      <DialogFooter className="gap-2">
        <Button variant="outline" asChild><Link to="/app/orders" search={{ order: o.id }}><ExternalLink /> Open full order</Link></Button>
        {!advanceIn ? <Button onClick={() => setPayment(o.id, "advance_paid", Math.max(o.amountPaid, half))}>Mark advance received ({rs(half)})</Button> : null}
      </DialogFooter>
    </>
  );
}

const localInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pk = new Date(d.getTime() + 5 * 3_600_000); // business time (Asia/Karachi, UTC+5, no DST)
  return pk.toISOString().slice(0, 16);
};

function ItemForm({ item, products, slots, used, cap, onSave, onDelete }: { item: ScheduleItem | null; products: { id: string; name: string }[]; slots: string[]; used: (s: string) => number; cap: number; onSave: (x: ScheduleInput) => void; onDelete?: () => void }) {
  const [productId, setProductId] = useState(item?.productId ?? products[0]?.id ?? "");
  const [qty, setQty] = useState(String(item?.qty ?? 1));
  const [due, setDue] = useState(localInput(item?.due ?? null));
  const [slot, setSlot] = useState(item?.slot ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const n = Number(qty);
  const valid = productId && n > 0;
  const field = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!valid) return; onSave({ productId, name: products.find((p) => p.id === productId)?.name ?? item?.name ?? "Item", qty: n, due: due ? `${due}:00+05:00` : null, slot, notes: notes.trim() }); }} className="grid gap-3">
      <DialogHeader><DialogTitle className="font-display text-2xl">{item ? "Edit schedule item" : "Add to schedule"}</DialogTitle><DialogDescription>A manual line (not an order). It counts in “To bake” and takes a place in its slot.</DialogDescription></DialogHeader>
      <div className="grid gap-1.5"><Label htmlFor="si-product">Product</Label><select id="si-product" className={field} value={productId} onChange={(e) => setProductId(e.target.value)}>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5"><Label htmlFor="si-qty">Quantity</Label><Input id="si-qty" type="number" min="0.5" step="0.5" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
        <div className="grid gap-1.5"><Label htmlFor="si-due">Due date and time</Label><Input id="si-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></div>
      </div>
      <div className="grid gap-1.5"><Label htmlFor="si-slot">Slot</Label>
        <select id="si-slot" className={field} value={slot} onChange={(e) => setSlot(e.target.value)}>
          <option value="">No slot</option>
          {slots.map((k) => { const full = used(k) >= cap && k !== item?.slot; return <option key={k} value={k} disabled={full}>{k} {full ? "(full)" : `(${used(k)} of ${cap})`}</option>; })}
        </select>
      </div>
      <div className="grid gap-1.5"><Label htmlFor="si-notes">Notes</Label><Textarea id="si-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. for the shop counter" /></div>
      <DialogFooter className="gap-2">
        {onDelete ? <Button type="button" variant="ghost" className="mr-auto text-destructive" onClick={onDelete}><Trash2 /> Delete</Button> : null}
        <Button type="submit" disabled={!valid}>{item ? "Save" : "Add to schedule"}</Button>
      </DialogFooter>
    </form>
  );
}
