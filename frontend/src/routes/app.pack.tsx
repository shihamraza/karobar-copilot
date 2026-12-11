import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";

import { EmptyNote, Meter, PageHeader, Paper, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { STAFF, fmtDue, rs } from "@/lib/demo-data";
import { mmss, staffStats, useLateTablePings, useNow } from "@/lib/floor";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/pack")({ head: () => ({ meta: [{ title: "Business pack — Karobar Copilot" }] }), component: PackPage });

function PackPage() {
  const { biz } = useStore();
  if (biz === "home_bakery") return <Bakery />;
  if (biz === "restaurant") return <Restaurant />;
  return (
    <>
      <PageHeader kicker="Optional extras" title="Business packs" sub="This ledger runs the general pack, which suits any shop or service. Bakeries and restaurants get extra pages." />
      <EmptyNote>Switch the business type in <Link to="/app/settings" className="text-primary underline">Settings</Link> to see the bakery or restaurant pages.</EmptyNote>
    </>
  );
}

function Bakery() {
  const { orders, customers } = useStore();
  const todo = orders.filter((o) => ["new", "confirmed", "in_production"].includes(o.status));
  const groups = new Map<string, { qty: number; by: string }>();
  for (const o of todo) for (const i of o.items) {
    const g = groups.get(i.name);
    groups.set(i.name, { qty: (g?.qty ?? 0) + i.qty, by: g && g.by < o.deadline ? g.by : o.deadline });
  }
  const slots = new Map<string, number>();
  for (const o of todo) { const k = o.pack["Slot"]; if (k) slots.set(k, (slots.get(k) ?? 0) + 1); }
  return (
    <>
      <PageHeader kicker="Home bakery pack" title="Production schedule" sub="What to bake, how much, and by when." />
      <div className="grid gap-4 lg:grid-cols-3">
        <Paper title="To bake" className="lg:col-span-2">
          <ul className="ledger-lines">
            {[...groups].sort((a, b) => a[1].by.localeCompare(b[1].by)).map(([name, g]) => <li key={name} className="flex h-8 items-center justify-between gap-3"><span className="hand truncate text-xl">{g.qty} × {name}</span><span className="text-sm text-muted-foreground">by {fmtDue(g.by)}</span></li>)}
          </ul>
        </Paper>
        <Paper title="Slots (2 orders each)">
          {slots.size === 0 ? <EmptyNote>No slots booked</EmptyNote> : <ul className="space-y-3">{[...slots].map(([k, n]) => <li key={k}><p className="flex justify-between text-sm"><span>{k}</span><span>{n} of 2</span></p><Meter value={n} max={2} className="mt-1" /></li>)}</ul>}
        </Paper>
        <Paper title="Custom orders and advances" className="lg:col-span-3">
          <ul className="divide-y divide-border text-sm">
            {todo.map((o) => (
              <li key={o.id} className="grid gap-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
                <span className="hand text-2xl">{o.id}</span>
                <span className="min-w-0"><span className="block font-medium">{customers.find((c) => c.id === o.customerId)?.name}</span><span dir="auto" className="block truncate text-xs text-muted-foreground">{Object.entries(o.pack).map(([k, v]) => `${k}: ${v}`).join(" · ") || "Standard order"}</span></span>
                <span className="tabular-nums">{o.amountPaid >= o.total / 2 ? <Stamp tone="sage">Advance in</Stamp> : <Stamp>Needs {rs(o.total / 2)} advance</Stamp>}</span>
              </li>
            ))}
          </ul>
        </Paper>
      </div>
    </>
  );
}

function Restaurant() {
  const { s, seatTable, attendTable, clearTable, pingOwner, orders, customers } = useStore();
  const now = useNow();
  const limit = s.settings.attendThresholdMin * 60;
  useLateTablePings(s.tables, s.settings.attendThresholdMin, now, pingOwner);
  const stats = staffStats(s.attendLog);
  const dineIn = orders.filter((o) => o.fulfilment === "dine_in" && o.status !== "cancelled" && o.status !== "delivered");
  return (
    <>
      <PageHeader kicker="Restaurant pack" title="Floor & tables" sub="A timer starts when a table is seated and stops when a waiter taps their name. Occupancy is toggled by hand in mock mode; with the camera module, Rekognition person detection does it.">
        <Button asChild variant="outline"><Link to="/staff">Open the waiter screen</Link></Button>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2 xl:grid-cols-3">
          {s.tables.map((t) => {
            const secs = t.seatedAt === null ? null : Math.max(0, Math.floor((now - t.seatedAt) / 1000));
            const late = secs !== null && !t.attendedBy && secs > limit;
            return (
              <div key={t.id} className={cn("paper-card p-4", late && "border-primary")}>
                <div className="flex items-center justify-between"><h2 className="font-display text-xl font-semibold">Table {t.id}</h2><span className="text-xs text-muted-foreground">{t.seats} seats</span></div>
                <p className={cn("mt-2 font-display text-3xl tabular-nums", late && "text-primary")}>{secs === null ? "Free" : t.attendedBy ? "Attended" : mmss(secs)}</p>
                <p className="h-5 text-xs text-muted-foreground">{t.attendedBy ? `by ${t.attendedBy} after ${mmss(t.attendedAfterSecs ?? 0)}` : late ? `Waiting over ${s.settings.attendThresholdMin} min · owner pinged` : secs !== null ? "Waiting for a waiter" : ""}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {secs === null ? <Button size="sm" variant="outline" onClick={() => seatTable(t.id)}>Seat guests</Button> : (
                    <>
                      {!t.attendedBy ? STAFF.map((w) => <Button key={w.name} size="sm" onClick={() => attendTable(t.id, w.name)}>{w.name}</Button>) : null}
                      <Button size="sm" variant="ghost" onClick={() => clearTable(t.id)}>Clear</Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="grid content-start gap-4">
          <Paper title="Dine-in orders">
            {dineIn.length === 0 ? <EmptyNote>No open dine-in orders</EmptyNote> : (
              <ul className="space-y-2 text-sm">{dineIn.map((o) => <li key={o.id} className="flex justify-between gap-2"><span>Table {o.pack["Table"] ?? "?"} · <span className="hand text-lg">{o.id}</span> · {o.pack["Waiter"] ?? customers.find((c) => c.id === o.customerId)?.name}</span><Stamp tone={o.status === "ready" ? "sage" : "ink"}>{o.status.replaceAll("_", " ")}</Stamp></li>)}</ul>
            )}
          </Paper>
          <Paper title="Average time to attend">
            <ul className="space-y-3">{stats.map((w) => <li key={w.name}><p className="flex justify-between text-sm"><span>{w.name} <span className="text-xs text-muted-foreground">· {w.attended} tables</span></span><span className="tabular-nums">{mmss(w.avg)}</span></p><Meter value={w.avg} max={300} className="mt-1" /></li>)}</ul>
            <p className="mt-3 text-xs text-muted-foreground">Includes taps from the waiter screen this session.</p>
          </Paper>
        </div>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">{s.settings.cctv ? <>Camera monitoring is on: zones, detections and the AC-9 demo are on the <Link to="/app/camera" className="text-primary underline">Camera</Link> page.</> : <>The optional camera module is off. Turn it on in <Link to="/app/settings" className="text-primary underline">Settings</Link>.</>}</p>
    </>
  );
}

// FR-RST-3: the owner draws table zones as rectangles on a sample frame from staged footage.
export function ZoneEditor() {
  const { s, setZone } = useStore();
  const [tableId, setTableId] = useState(s.tables[0]?.id ?? 1);
  const [drag, setDrag] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pt = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0 };
    return { x: Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)), y: Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)) };
  };
  const start = useRef({ x: 0, y: 0 });
  return (
    <Paper title="Camera table zones" icon={<Camera />} className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">Draw zone for table <select value={tableId} onChange={(e) => setTableId(Number(e.target.value))} className="h-8 rounded-md border border-input bg-card px-2">{s.tables.map((t) => <option key={t.id} value={t.id}>{t.id}</option>)}</select></label>
        <span className="text-xs text-muted-foreground">Drag on the frame. A table counts as occupied when a detected person's box centre stays inside its zone for 3 checks in a row.</span>
      </div>
      <div ref={box} role="application" aria-label="Sample camera frame. Drag to draw a zone." className="relative aspect-video w-full max-w-3xl cursor-crosshair touch-none select-none overflow-hidden rounded-md border border-border bg-espresso"
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); const p = pt(e); start.current = p; setDrag({ ...p, w: 0, h: 0 }); }}
        onPointerMove={(e) => { if (!drag) return; const p = pt(e); setDrag({ x: Math.min(p.x, start.current.x), y: Math.min(p.y, start.current.y), w: Math.abs(p.x - start.current.x), h: Math.abs(p.y - start.current.y) }); }}
        onPointerUp={() => { if (drag && drag.w > 3 && drag.h > 3) setZone({ tableId, ...drag }); setDrag(null); }}>
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-kraft-deep/40 to-transparent" aria-hidden="true" />
        <span className="absolute left-3 top-3 rounded-sm bg-primary px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary-foreground">Staged footage, not real customers</span>
        <span className="absolute right-3 top-3 text-[11px] text-espresso-foreground/70">Frame every 3 s · Rekognition (mock)</span>
        {s.zones.map((z) => <div key={z.tableId} className="absolute border-2 border-mustard bg-mustard/15" style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, height: `${z.h}%` }}><span className="absolute -top-5 left-0 text-xs font-bold text-mustard">Table {z.tableId}</span></div>)}
        {drag ? <div className="absolute border-2 border-dashed border-paper bg-paper/10" style={{ left: `${drag.x}%`, top: `${drag.y}%`, width: `${drag.w}%`, height: `${drag.h}%` }} /> : null}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">No face recognition, no identification, and no telling staff from customers by appearance.</p>
    </Paper>
  );
}
