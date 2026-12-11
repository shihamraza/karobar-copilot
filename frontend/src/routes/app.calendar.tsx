import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { PageHeader, STATUS_NOTE, statusLabel } from "@/components/paper";
import { DEMO_NOW, fmtTime, type Order } from "@/lib/demo-data";
import { BOARD_STATUSES } from "@/lib/orders";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/calendar")({ head: () => ({ meta: [{ title: "Calendar — Karobar Copilot" }] }), component: CalendarPage });

const DAY = 86_400_000;
const key = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date(d));
const hourOf = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Karachi" }).format(new Date(iso)));
// Monday of the demo week (11 Dec 2026 is a Friday).
const WEEK = Array.from({ length: 7 }, (_, i) => new Date(DEMO_NOW.getTime() + (i - 4) * DAY));

function Slip({ o, name }: { o: Order; name: string }) {
  return (
    <Link to="/app/orders" search={{ order: o.id }} className={cn("sticky block px-2 py-1.5 text-xs hover:-translate-y-0.5", STATUS_NOTE[o.status], o.status === "cancelled" && "line-through opacity-60")}>
      <span className="flex justify-between gap-2 font-semibold"><span>{fmtTime(o.deadline)}</span><span className="hand text-base leading-none">{o.id}</span></span>
      <span className="block truncate">{name}</span>
      <span className="block truncate opacity-75">{o.items.map((i) => `${i.qty} ${i.name}`).join(", ")}</span>
    </Link>
  );
}

function CalendarPage() {
  const { orders, customers, biz } = useStore();
  const [view, setView] = useState<"week" | "day">("week");
  const [day, setDay] = useState(key(DEMO_NOW));
  const nameOf = (o: Order) => customers.find((c) => c.id === o.customerId)?.name ?? "Customer";
  const on = (k: string) => orders.filter((o) => key(o.deadline) === k).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const todayKey = key(DEMO_NOW);
  const dayOrders = on(day);

  return (
    <>
      <PageHeader kicker="What's due, and when" title="Calendar" sub="Deadlines for the week, coloured by where each order stands.">
        <div className="flex rounded-full border border-border bg-muted p-0.5 text-sm" role="group" aria-label="Calendar view">
          {(["week", "day"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cn("rounded-full px-4 py-1 font-medium capitalize", view === v ? "bg-card shadow-xs" : "text-muted-foreground")}>{v}</button>)}
        </div>
      </PageHeader>

      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {BOARD_STATUSES.map((s) => <span key={s} className="flex items-center gap-1.5"><i className={cn("size-3 rounded-[2px] border border-border", STATUS_NOTE[s])} />{statusLabel(s, biz)}</span>)}
      </div>

      {view === "week" ? (
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div className="paper-card grid min-w-[840px] grid-cols-7 divide-x divide-border overflow-hidden p-0">
            {WEEK.map((d) => {
              const k = key(d);
              const list = on(k);
              return (
                <section key={k} className={cn("min-h-[420px]", k === todayKey && "bg-accent/50")}>
                  <button type="button" onClick={() => { setDay(k); setView("day"); }} className="block w-full border-b border-border px-3 py-2.5 text-left hover:bg-accent">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "Asia/Karachi" }).format(d)}</span>
                    <span className={cn("font-display text-2xl font-semibold", k === todayKey && "text-primary")}>{new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: "Asia/Karachi" }).format(d)}</span>
                    <span className="hand ml-2 text-lg text-muted-foreground">{list.length ? `${list.length} due` : ""}</span>
                  </button>
                  <div className="space-y-2.5 p-2.5">{list.map((o) => <Slip key={o.id} o={o} name={nameOf(o)} />)}</div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="paper-card overflow-hidden p-0">
          <div className="flex flex-wrap gap-1.5 border-b border-border p-3">
            {WEEK.map((d) => { const k = key(d); return <button key={k} type="button" aria-pressed={k === day} onClick={() => setDay(k)} className={cn("rounded-full px-3 py-1 text-sm font-medium", k === day ? "bg-primary text-primary-foreground" : "hover:bg-accent")}>{new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", timeZone: "Asia/Karachi" }).format(d)}</button>; })}
          </div>
          <ol>
            {Array.from({ length: 15 }, (_, i) => i + 9).map((h) => {
              const list = dayOrders.filter((o) => Math.min(23, Math.max(9, hourOf(o.deadline))) === h);
              return (
                <li key={h} className="grid min-h-12 grid-cols-[4.5rem_minmax(0,1fr)] border-b border-border/70 last:border-0">
                  <span className="border-r border-primary/30 px-3 py-2 text-right text-xs tabular-nums text-muted-foreground">{h % 12 === 0 ? 12 : h % 12} {h < 12 ? "am" : "pm"}</span>
                  <div className="grid gap-2 p-2 sm:grid-cols-2 lg:grid-cols-4">{list.map((o) => <Slip key={o.id} o={o} name={nameOf(o)} />)}</div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </>
  );
}
