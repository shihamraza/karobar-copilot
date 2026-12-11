import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { Bars, Figure, PageHeader, Paper } from "@/components/paper";
import { history, rs } from "@/lib/demo-data";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/finance")({ head: () => ({ meta: [{ title: "Finance & insights — Karobar Copilot" }] }), component: FinancePage });

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function FinancePage() {
  const { biz, customers, orders } = useStore();
  const [span, setSpan] = useState<"day" | "week" | "month">("week");
  const hist = history(biz, 30);
  const slice = span === "day" ? hist.slice(-1) : span === "week" ? hist.slice(-7) : hist;
  const revenue = sum(slice.map((d) => d.revenue));
  const profit = sum(slice.map((d) => d.profit));
  const owes = customers.filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance);
  const per = new Map<string, number>();
  for (const o of orders) if (o.status !== "cancelled") for (const i of o.items) per.set(i.name, (per.get(i.name) ?? 0) + i.qty * (i.unitPrice - i.unitCost));
  const unpaid = orders.filter((o) => o.status !== "cancelled" && o.amountPaid < o.total);
  return (
    <>
      <PageHeader kicker="The money pages" title="Finance" sub="Revenue against profit, and who still owes you. No tax, wages or rent in this version.">
        <div className="flex rounded-full border border-border bg-muted p-0.5 text-sm" role="group" aria-label="Period">
          {(["day", "week", "month"] as const).map((v) => <button key={v} type="button" aria-pressed={span === v} onClick={() => setSpan(v)} className={cn("rounded-full px-4 py-1 font-medium capitalize", span === v ? "bg-card shadow-xs" : "text-muted-foreground")}>{v}</button>)}
        </div>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-3">
        <Paper title="Revenue vs profit" className="lg:col-span-2">
          <div className="grid grid-cols-3 gap-4">
            <Figure label="Revenue" value={rs(revenue)} />
            <Figure label="Profit" value={rs(profit)} />
            <Figure label="Margin" value={`${Math.round((profit / Math.max(revenue, 1)) * 100)}%`} />
          </div>
          <div className="mt-6"><Bars data={(span === "day" ? hist.slice(-7) : slice).map((d) => ({ label: d.label, value: d.revenue, alt: d.profit }))} format={rs} altLabel="profit" height={200} /></div>
        </Paper>
        <Paper title="Who owes me (udhaar)">
          <ul className="ledger-lines">
            {owes.map((c) => <li key={c.id} className="flex h-8 items-center justify-between gap-3"><span className="hand truncate text-xl">{c.name} <span className="text-base text-muted-foreground">{c.firstSeenDays > 30 ? "30+ days" : `${c.firstSeenDays} days`}</span></span><span className="tabular-nums font-semibold">{rs(c.balance)}</span></li>)}
          </ul>
          <p className="mt-3 flex justify-between border-t border-border pt-2 text-sm font-semibold"><span>Total</span><span className="tabular-nums">{rs(sum(owes.map((c) => c.balance)))}</span></p>
        </Paper>
        <Paper title="Profit per product">
          <ul className="space-y-2 text-sm">{[...per].sort((a, b) => b[1] - a[1]).map(([n, v]) => <li key={n} className="flex justify-between gap-3"><span className="truncate">{n}</span><span className="tabular-nums text-sage">{rs(v)}</span></li>)}</ul>
        </Paper>
        <Paper title="Payments still due" className="lg:col-span-2">
          <ul className="divide-y divide-border text-sm">
            {unpaid.map((o) => <li key={o.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate"><span className="hand mr-2 text-xl">{o.id}</span>{customers.find((c) => c.id === o.customerId)?.name} · {o.payment.replace("_", " ")}</span><span className="tabular-nums">{rs(o.total - o.amountPaid)} of {rs(o.total)}</span></li>)}
          </ul>
        </Paper>
      </div>
    </>
  );
}
