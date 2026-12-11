import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, CalendarClock, ChefHat, Gauge, Settings } from "lucide-react";

import { EmptyNote, Meter, PageHeader, Paper, STATUS_NOTE, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { DEMO_NOW, fmtDue, fmtTime, hoursLeft } from "@/lib/demo-data";
import { dayKey, dayLoad, nextFreeDay, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/schedule")({
  head: () => ({ meta: [{ title: "Schedule & capacity — Karobar Copilot" }] }),
  component: SchedulePage,
});

const DAY = 86_400_000;
const dayName = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Karachi" }).format(new Date(iso));

function SchedulePage() {
  const { orders, customers, s, biz, business } = useStore();
  const cap = s.settings.capacity[biz];
  const days = Array.from({ length: 7 }, (_, i) => new Date(DEMO_NOW.getTime() + i * DAY).toISOString());
  const [sel, setSel] = useState(days[0] ?? DEMO_NOW.toISOString());
  const live = orders.filter((o) => o.status !== "cancelled");
  const onDay = (iso: string) => live.filter((o) => dayKey(o.deadline) === dayKey(iso)).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const todayLoad = dayLoad(orders, biz, DEMO_NOW.toISOString());
  const pct = Math.round((todayLoad / cap) * 100);
  const nameOf = (id: string) => customers.find((c) => c.id === id)?.name ?? "Customer";

  // FR-SCH-2: confirmed and in-production work grouped by product and time window.
  const win = s.settings.slotMinutes * 60_000;
  const work = live.filter((o) => o.status === "confirmed" || o.status === "in_production");
  const groups = new Map<string, { name: string; qty: number; by: string; ids: string[] }>();
  for (const o of work) {
    const bucket = new Date(Math.ceil(new Date(o.deadline).getTime() / win) * win).toISOString();
    for (const i of o.items) {
      const k = `${i.name}|${bucket}`;
      const g = groups.get(k) ?? { name: i.name, qty: 0, by: bucket, ids: [] };
      g.qty += i.qty; if (!g.ids.includes(o.id)) g.ids.push(o.id);
      groups.set(k, g);
    }
  }
  const production = [...groups.values()].sort((a, b) => a.by.localeCompare(b.by));

  // FR-SCH-7: orders that can't be met — late and not ready, or beyond the day's capacity.
  const atRisk: { id: string; why: string }[] = [];
  for (const o of live) {
    if (["new", "confirmed", "in_production"].includes(o.status) && hoursLeft(o.deadline) < 0) atRisk.push({ id: o.id, why: `Deadline passed ${fmtTime(o.deadline)} and it isn't ready` });
  }
  for (const d of days) {
    const list = onDay(d);
    list.slice(cap).forEach((o) => atRisk.push({ id: o.id, why: `${dayName(d)} is over capacity (${list.length}/${cap})` }));
  }

  // Per-slot capacity for the selected day.
  const selOrders = onDay(sel);
  const slotMap = new Map<string, number>();
  for (const o of selOrders) {
    const start = new Date(Math.floor(new Date(o.deadline).getTime() / win) * win).toISOString();
    slotMap.set(start, (slotMap.get(start) ?? 0) + 1);
  }
  const next = nextFreeDay(orders, biz, DEMO_NOW.toISOString(), cap);

  return (
    <>
      <PageHeader kicker="Production & pickup windows" title="Schedule & capacity" sub={`What's due, how full each day is, and when the next slot opens. ${business.name} takes ${cap} orders a day.`}>
        <Button asChild variant="outline"><Link to="/app/settings"><Settings /> Capacity rules</Link></Button>
      </PageHeader>

      <div className={cn("paper-card mb-4 flex flex-wrap items-center gap-4 p-4", pct >= 100 ? "border-primary bg-primary/8" : pct >= 80 ? "border-mustard bg-note-yellow/50" : "")} role="status">
        <span className={cn("grid size-11 place-items-center rounded-full", pct >= 80 ? "bg-primary text-primary-foreground" : "bg-sage text-paper")}><Gauge className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-semibold">{pct >= 100 ? "Today is fully booked" : pct >= 80 ? "Today is nearly full" : "Room to spare today"}</p>
          <p className="text-sm text-muted-foreground">{todayLoad} of {cap} order slots booked · {pct >= 100 ? `the bot now offers ${fmtDue(next)} to new customers` : pct >= 80 ? "you've been pinged; the bot still accepts orders until 100%" : "the bot keeps accepting orders"}</p>
        </div>
        <div className="w-full sm:w-56"><Meter value={todayLoad} max={cap} /><p className="mt-1 text-right text-xs font-semibold tabular-nums">{pct}%</p></div>
        {pct >= 100 ? <Stamp>Full</Stamp> : pct >= 80 ? <Stamp tone="mustard">80% warning</Stamp> : <Stamp tone="sage">Open</Stamp>}
      </div>

      <Paper title="Next 7 days" icon={<CalendarClock />} className="mb-4">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <div className="grid min-w-[900px] grid-cols-7 gap-2">
            {days.map((d, i) => {
              const list = onDay(d);
              const p = Math.round((list.length / cap) * 100);
              return (
                <button key={d} type="button" onClick={() => setSel(d)} aria-pressed={dayKey(sel) === dayKey(d)} className={cn("flex min-h-56 flex-col rounded-lg border p-2.5 text-left transition-colors", dayKey(sel) === dayKey(d) ? "border-primary bg-accent" : "border-dashed border-border bg-paper/50 hover:bg-accent/50")}>
                  <span className="flex items-baseline justify-between"><span className="font-display font-semibold">{i === 0 ? "Today" : dayName(d).split(" ")[0]}</span><span className="text-xs text-muted-foreground">{dayName(d).split(" ").slice(1).join(" ")}</span></span>
                  <Meter value={list.length} max={cap} className="mt-2" />
                  <span className={cn("mt-1 text-right text-[11px] font-semibold tabular-nums", p >= 100 ? "text-primary" : "text-muted-foreground")}>{list.length}/{cap}</span>
                  <span className="mt-1 flex flex-col gap-1.5">
                    {list.slice(0, 4).map((o) => <span key={o.id} className={cn("rounded-sm px-1.5 py-1 text-[11px] leading-tight text-note-ink", STATUS_NOTE[o.status])}><span className="font-semibold">{fmtTime(o.deadline)}</span> · {o.id}<span className="block truncate">{o.items[0]?.qty} × {o.items[0]?.name}</span></span>)}
                    {list.length > 4 ? <span className="text-[11px] text-muted-foreground">+{list.length - 4} more</span> : null}
                    {list.length === 0 ? <span className="hand text-lg text-muted-foreground/70">free</span> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </Paper>

      <div className="grid gap-4 lg:grid-cols-3">
        <Paper title={biz === "restaurant" ? "Kitchen list" : biz === "home_bakery" ? "To bake" : "To pack"} icon={<ChefHat />} className="lg:col-span-2">
          {production.length === 0 ? <EmptyNote>Nothing confirmed to prepare</EmptyNote> : (
            <ul className="ledger-lines">
              {production.map((g) => (
                <li key={g.name + g.by} className="flex min-h-8 items-center justify-between gap-3">
                  <span className="hand truncate text-xl">{g.qty} × {g.name} <span className="text-muted-foreground">by {fmtTime(g.by)}{dayKey(g.by) !== dayKey(DEMO_NOW.toISOString()) ? `, ${dayName(g.by).split(" ")[0]}` : ""}</span></span>
                  <span className="text-xs text-muted-foreground">{g.ids.join(", ")}</span>
                </li>
              ))}
            </ul>
          )}
        </Paper>
        <div className="grid content-start gap-4">
          <Paper title="Can't be met" icon={<AlertTriangle />}>
            {atRisk.length === 0 ? <p className="text-sm text-muted-foreground">Every deadline fits the capacity you set.</p> : (
              <ul className="space-y-2 text-sm">
                {atRisk.map((r) => <li key={r.id + r.why}><Link to="/app/orders" search={{ order: r.id }} className="hand text-xl text-primary hover:underline">{r.id}</Link> <span className="text-xs text-muted-foreground">{r.why}</span></li>)}
              </ul>
            )}
          </Paper>
          <Paper title={`Slots on ${dayKey(sel) === dayKey(DEMO_NOW.toISOString()) ? "today" : dayName(sel)}`}>
            <p className="mb-3 text-xs text-muted-foreground">{s.settings.slotCapacity} orders per {s.settings.slotMinutes / 60}-hour slot</p>
            {slotMap.size === 0 ? <EmptyNote>No bookings</EmptyNote> : (
              <ul className="space-y-3">
                {[...slotMap].sort((a, b) => a[0].localeCompare(b[0])).map(([start, n]) => (
                  <li key={start}>
                    <p className="flex justify-between text-sm"><span>{fmtTime(start)} – {fmtTime(new Date(new Date(start).getTime() + win).toISOString())}</span><span className={cn("tabular-nums", n > s.settings.slotCapacity && "font-semibold text-primary")}>{n} of {s.settings.slotCapacity}</span></p>
                    <Meter value={n} max={s.settings.slotCapacity} className="mt-1" />
                  </li>
                ))}
              </ul>
            )}
          </Paper>
          <div className="sticky tape -rotate-1 bg-note-blue p-4">
            <p className="text-xs font-bold uppercase tracking-[0.14em]">Next opening</p>
            <p className="hand mt-1 text-2xl">{fmtDue(next)}</p>
            <p className="mt-1 text-xs opacity-75">The bot offers this when a customer asks for a full day.</p>
          </div>
        </div>
      </div>
      {selOrders.length ? (
        <Paper title={`Due ${dayKey(sel) === dayKey(DEMO_NOW.toISOString()) ? "today" : dayName(sel)}`} className="mt-4">
          <ul className="divide-y divide-border text-sm">
            {selOrders.map((o) => (
              <li key={o.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 py-2 sm:grid-cols-[5rem_6rem_minmax(0,1fr)_auto]">
                <span className="font-semibold tabular-nums">{fmtTime(o.deadline)}</span>
                <Link to="/app/orders" search={{ order: o.id }} className="hand text-xl hover:text-primary">{o.id}</Link>
                <span className="col-span-2 truncate sm:col-span-1">{nameOf(o.customerId)} · {o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</span>
                <span className={cn("rounded-sm px-2 py-0.5 text-xs font-semibold text-note-ink", STATUS_NOTE[o.status])}>{o.status.replaceAll("_", " ")}</span>
              </li>
            ))}
          </ul>
        </Paper>
      ) : null}
    </>
  );
}
