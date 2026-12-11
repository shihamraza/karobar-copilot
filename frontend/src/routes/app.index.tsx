import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, ArrowRight, Clock, Coins, Flame, MessageCircleWarning, PackageMinus, Send, Sparkles, TrendingUp, Users } from "lucide-react";
import { toast } from "sonner";

import { Bars, EmptyNote, Figure, Meter, PageHeader, Paper } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { BY_HOUR, BY_WEEKDAY, DEMO_NOW, HOUR_LABELS, dueLabel, history, hoursLeft, rs } from "@/lib/demo-data";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/")({ head: () => ({ meta: [{ title: "Overview — Karobar Copilot" }] }), component: Overview });

const greeting = (d: Date, tz: string) => { const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: tz }).format(d)); return h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"; };
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const pct = (a: number, b: number) => Math.round(((a - b) / Math.max(b, 1)) * 100);

function Overview() {
  const { biz, business, orders, approvals, escalations, inventory, customers, s, sendSummary, analytics, mode } = useStore();
  const [range, setRange] = useState<7 | 14 | 30>(14);
  const hist = analytics.daily.length ? analytics.daily : history(biz, 30);
  const today = hist[hist.length - 1] ?? { revenue: 0, profit: 0, orders: 0 };
  const week = hist.slice(-7);
  const prev = hist.slice(-14, -7);
  const weekRev = sum(week.map((d) => d.revenue));
  const weekProfit = sum(week.map((d) => d.profit));
  const prevRev = sum(prev.map((d) => d.revenue));
  const monthRev = sum(hist.map((d) => d.revenue));
  const monthProfit = sum(hist.map((d) => d.profit));
  const weekOrders = sum(week.map((d) => d.orders));

  const live = orders.filter((o) => o.status !== "cancelled");
  const open = live.filter((o) => o.status !== "delivered");
  const rush = open.filter((o) => hoursLeft(o.deadline) < 2 && o.status !== "ready" && o.status !== "out_for_delivery");
  const used = live.filter((o) => Math.abs(hoursLeft(o.deadline)) < 12).length;
  const cap = s.settings.capacity[biz];
  const low = inventory.filter((i) => i.qty <= i.low);
  const openEsc = escalations.filter((e) => e.status === "open");
  const pending = approvals.filter((a) => a.status === "pending");
  const udhaar = sum(customers.map((c) => c.balance));
  const repeat = customers.filter((c) => c.pastOrders >= 2).length;

  const top = new Map<string, number>();
  for (const o of live) for (const i of o.items) top.set(i.name, (top.get(i.name) ?? 0) + i.qty * i.unitPrice);
  const topList: [string, number][] = analytics.top.length ? analytics.top.slice(0, 5).map((t) => [t.name, t.revenue]) : [...top].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const topMax = topList[0]?.[1] ?? 1;
  const hours = analytics.byHour.some((v) => v > 0) ? analytics.byHour : BY_HOUR[biz];
  const weekdays = analytics.byWeekday.some((v) => v > 0) ? analytics.byWeekday : BY_WEEKDAY[biz];
  const peak = hours.indexOf(Math.max(...hours));
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  const attention = [
    ...openEsc.map((e) => ({ key: e.id, icon: <MessageCircleWarning />, title: `${customers.find((c) => c.id === e.customerId)?.name ?? "Customer"} is waiting`, body: `“${e.summary}”`, tag: e.reason.replaceAll("_", " "), to: "/app/approvals" as const, cta: "Reply" })),
    ...rush.map((o) => ({ key: o.id, icon: <Clock />, title: `${o.id} is due ${dueLabel(o.deadline)}`, body: o.items.map((i) => `${i.qty} × ${i.name}`).join(", "), tag: "not ready", to: "/app/orders" as const, cta: "Open board" })),
    ...pending.slice(0, 3).map((a) => ({ key: a.id, icon: <Send />, title: a.title, body: a.body, tag: "needs approval", to: "/app/approvals" as const, cta: "Review" })),
    ...low.map((i) => ({ key: i.id, icon: <PackageMinus />, title: `${i.name} is running low`, body: `${i.qty} ${i.unit} left, reorder at ${i.low}`, tag: "low stock", to: "/app/inventory" as const, cta: "Shopping list" })),
  ];

  return (
    <>
      <PageHeader kicker={new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: s.settings.timezone }).format(DEMO_NOW)} title={`Good ${greeting(DEMO_NOW, s.settings.timezone)}`} sub={`${open.length} open orders at ${business.name} · ${rush.length} due within two hours · ${weekOrders} orders this week`}>
        <Button variant="outline" onClick={sendSummary}><Send /> Send summary now</Button>
        <Button asChild><Link to="/app/orders">Open order board <ArrowRight /></Link></Button>
      </PageHeader>

      <section className="tex-espresso dark relative mb-5 overflow-hidden rounded-xl px-6 py-6 text-foreground sm:px-8" aria-label="Today's pulse">
        <div className="relative z-10 max-w-md">
          <p className="hand text-2xl text-mustard">Owner's pulse · demo data</p>
          <h2 className="mt-1 font-display text-3xl font-semibold sm:text-4xl">{attention.length ? `${attention.length} things need you.` : "A calm day."} The rest is handled.</h2>
          <p className="mt-2 text-sm text-muted-foreground">Copilot took {weekOrders} orders this week across chat channels and only stopped for discounts, photos, complaints and riders.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild size="sm"><Link to="/app/approvals">Review what needs you <ArrowRight /></Link></Button>
            <Button asChild size="sm" variant="outline"><Link to="/app/simulator">Try the chat simulator</Link></Button>
          </div>
        </div>
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[52%] md:block" aria-hidden="true">
          <div className="bob absolute left-[6%] top-[18%] w-40 -rotate-3"><div className="sticky tape bg-note-yellow p-3 text-note-ink"><p className="hand text-4xl font-bold leading-none">{open.length}</p><p className="text-xs font-semibold">orders open</p></div></div>
          <div className="bob2 absolute left-[38%] top-[8%] w-44 rotate-2"><div className="sticky pin bg-note-mint p-3 text-note-ink"><p className="hand text-4xl font-bold leading-none">{Math.round((used / cap) * 100)}%</p><p className="text-xs font-semibold">capacity today</p></div></div>
          <div className="bob3 absolute left-[70%] top-[24%] w-40 -rotate-2"><div className="sticky tape bg-note-pink p-3 text-note-ink"><p className="hand text-3xl font-bold leading-none">{rs(today.revenue)}</p><p className="text-xs font-semibold">revenue today</p></div></div>
          <div className="bob2 absolute bottom-[10%] left-[24%] w-48 rotate-1"><div className="sticky bg-note-blue p-3 text-note-ink"><p className="text-[11px] font-bold uppercase tracking-wider">New in chat</p><p className="hand text-xl leading-tight" dir="auto">“kal shaam 5 baje tak 1 kg cake…”</p></div></div>
          <div className="bob absolute bottom-[14%] left-[62%] w-40 -rotate-1"><div className="sticky pin bg-note-peach p-3 text-note-ink"><p className="hand text-3xl font-bold leading-none">{low.length}</p><p className="text-xs font-semibold">items to restock</p></div></div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Paper title="Revenue vs profit" icon={<TrendingUp />} className="lg:col-span-2" action={
          <div className="flex rounded-full border border-border bg-muted p-0.5 text-xs" role="group" aria-label="Date range">
            {([7, 14, 30] as const).map((r) => (
              <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)} className={cn("rounded-full px-3 py-1 font-medium transition-colors", range === r ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}>{r} days</button>
            ))}
          </div>
        }>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Figure label="Today so far" value={rs(today.revenue)} hint={`${rs(today.profit)} profit`} />
            <Figure label="This week" value={rs(weekRev)} hint={`${Math.abs(pct(weekRev, prevRev))}% vs last week`} up={weekRev >= prevRev} />
            <Figure label="Last 30 days" value={rs(monthRev)} hint={`${rs(monthProfit)} profit`} />
          </div>
          <div className="mt-6">
            <Bars data={hist.slice(-range).map((d) => ({ label: d.label, value: d.revenue, alt: d.profit }))} height={220} format={rs} altLabel="profit" />
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-kraft" /> Revenue</span>
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-sage" /> Profit (revenue minus cost)</span>
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-primary" /> Today</span>
          </div>
        </Paper>

        <div className="grid gap-4">
          <Paper title="Orders by hour" icon={<Flame />}>
            <Figure label={`Peak at ${HOUR_LABELS[peak] ?? ""}`} value={`${sum(hours)}`} hint={mode === "api" ? "orders in the last 60 days" : "orders on a typical day"} />
            <div className="mt-3"><Bars data={hours.map((v, i) => ({ label: HOUR_LABELS[i] ?? "", value: v }))} height={84} highlight={peak} /></div>
          </Paper>
          <Paper title="Today's capacity" icon={<Clock />}>
            <div className="flex items-baseline justify-between">
              <p className="font-display text-3xl font-semibold tabular-nums">{Math.round((used / cap) * 100)}%</p>
              <p className="text-xs text-muted-foreground">{used} of {cap} order slots</p>
            </div>
            <Meter value={used} max={cap} className="mt-3" />
            <p className="mt-3 text-xs text-muted-foreground">{used / cap >= 0.8 ? "Nearly full: the bot now offers customers the next free slot." : "Room to spare. The bot keeps accepting orders for today."}</p>
          </Paper>
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Paper title="Average order" icon={<Coins />}>
          <Figure label="This week" value={rs(weekRev / Math.max(weekOrders, 1))} hint={`${weekOrders} orders`} />
        </Paper>
        <Paper title="Profit margin" icon={<TrendingUp />}>
          <Figure label="This week" value={`${Math.round((weekProfit / Math.max(weekRev, 1)) * 100)}%`} hint={`${rs(weekProfit)} kept`} />
        </Paper>
        <Paper title="New vs repeat" icon={<Users />}>
          <Figure label="Customers" value={`${customers.length - repeat} new · ${repeat} repeat`} />
          <Meter value={repeat} max={customers.length + 0.01} className="mt-3" />
        </Paper>
        <Paper title="Udhaar outstanding" icon={<AlertTriangle />}>
          <Figure label="Who owes me" value={rs(udhaar)} hint={`${customers.filter((c) => c.balance > 0).length} customers`} />
          <Link to="/app/finance" className="mt-2 inline-block text-xs font-semibold text-primary underline-offset-4 hover:underline">See the list</Link>
        </Paper>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Paper title="Needs your attention" icon={<AlertTriangle />} className="lg:col-span-2" action={<span className="rounded-full bg-primary/12 px-2.5 py-0.5 text-xs font-semibold text-primary">{attention.length} open</span>}>
          {attention.length === 0 ? <EmptyNote>All caught up. Put the kettle on.</EmptyNote> : (
            <ul className="divide-y divide-border">
              {attention.map((a) => (
                <li key={a.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3">
                  <span className="grid size-9 place-items-center rounded-full bg-accent text-primary [&_svg]:size-4">{a.icon}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold" dir="auto">{a.title}</span>
                    <span className="block truncate text-xs text-muted-foreground" dir="auto">{a.body}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="hidden text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:inline">{a.tag}</span>
                    <Button asChild size="sm" variant="outline"><Link to={a.to}>{a.cta}</Link></Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Paper>

        <div className="grid content-start gap-4">
          <div className="sticky tape bg-note-yellow p-5 -rotate-1">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em]"><Sparkles className="size-3.5" /> Copilot's notes this week</p>
            {analytics.insight ? <p className="hand mt-2 text-[1.35rem] leading-snug">{analytics.insight}</p> : <ul className="hand mt-2 space-y-1.5 text-[1.35rem] leading-snug">
              <li>Revenue is {weekRev >= prevRev ? "up" : "down"} {Math.abs(pct(weekRev, prevRev))}% on last week.</li>
              <li>{topList[0]?.[0] ?? "Your top item"} is the best seller on the board.</li>
              <li>{days[weekdays.indexOf(Math.max(...weekdays))]} is your busiest day; peak hour is {HOUR_LABELS[peak]}.</li>
              {low[0] ? <li>Restock {low[0].name.toLowerCase()} before the weekend.</li> : null}
            </ul>}
            <p className="mt-3 text-[11px] opacity-70">{mode === "api" ? `Written by ${analytics.insightBy === "bedrock" ? "Amazon Bedrock" : "rules"} from computed totals only.` : "Written only from the totals above. No invented figures."}</p>
          </div>
          <Paper title="Top products" icon={<TrendingUp />}>
            <ul className="space-y-3">
              {topList.map(([name, v]) => (
                <li key={name}>
                  <div className="flex justify-between gap-3 text-sm"><span className="truncate">{name}</span><span className="tabular-nums text-muted-foreground">{rs(v)}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-kraft-deep" style={{ width: `${(v / topMax) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </Paper>
          <Paper title="Busiest days">
            <Bars data={weekdays.map((v, i) => ({ label: days[i] ?? "", value: v }))} height={96} highlight={4} />
          </Paper>
        </div>
      </div>
    </>
  );
}
