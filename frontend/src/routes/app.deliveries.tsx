import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Bike } from "lucide-react";

import { ApproveBookingCard, DeliveryTimeline, trackUrl } from "@/components/delivery-panel";
import { DeliveryMap } from "@/components/delivery-map";
import { EmptyNote, PageHeader, Paper, Stamp } from "@/components/paper";
import { STATE_LABEL, stateOf, useDeliveries } from "@/lib/delivery";
import { rs } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/deliveries")({
  head: () => ({ meta: [{ title: "Deliveries — Karobar Copilot" }] }),
  component: DeliveriesPage,
});

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function DeliveriesPage() {
  const { jobs, now, simulateFailure, setSimulateFailure } = useDeliveries();
  const [sel, setSel] = useState<string | null>(null);
  const live = jobs.filter((j) => !["delivered", "cancelled", "failed"].includes(stateOf(j, now).state));
  const done = jobs.filter((j) => ["delivered", "cancelled", "failed"].includes(stateOf(j, now).state)).slice(0, 10);
  const shown = jobs.find((j) => j.id === sel) ?? live.find((j) => stateOf(j, now).state !== "awaiting_approval") ?? live[0] ?? jobs[0];
  const st = shown ? stateOf(shown, now) : null;
  return (
    <>
      <PageHeader kicker="Demo Courier · mock, live courier later" title="Deliveries" sub="Book a rider from an order's detail. Bookings wait for your approval; once approved the courier is booked automatically and the order moves itself to on the way and delivered.">
        <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={simulateFailure} onChange={(e) => setSimulateFailure(e.target.checked)} className="accent-primary" /> Simulate "no rider found"</label>
        <Link to="/app/orders" className="text-sm font-semibold text-primary hover:underline">Order board</Link>
      </PageHeader>
      {jobs.length === 0 ? <EmptyNote>No bookings yet. Open a delivery order that is baking or ready and press “Send for delivery”.</EmptyNote> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          {shown && st ? (
            <Paper title={`${shown.orderId} · ${shown.customer}`} icon={<Bike />} action={<Stamp tone={st.state === "delivered" ? "sage" : "ink"}>{STATE_LABEL[st.state]}</Stamp>}>
              {st.state === "awaiting_approval" ? <ApproveBookingCard job={shown} /> : <DeliveryTimeline job={shown} now={now} />}
              <DeliveryMap job={shown} progress={st.progress} showRider={["picked_up", "en_route", "delivered"].includes(st.state)} className="mt-3" />
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                <span>{shown.items}</span>
                <span className="text-muted-foreground">{shown.quote.to}</span>
                {st.state !== "delivered" && st.state !== "awaiting_approval" ? <span className="tabular-nums">ETA <b>{mmss(st.etaSec)}</b></span> : null}
                <span className="text-muted-foreground">{shown.rider.name} · {shown.rider.phone} (fake)</span>
                <a href={trackUrl(shown.token)} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">Customer tracking page</a>
              </div>
            </Paper>
          ) : <div />}
          <div className="grid content-start gap-4">
            <Paper title={`Active (${live.length})`}>
              {live.length === 0 ? <p className="text-sm text-muted-foreground">Nothing on the road.</p> : (
                <ul className="space-y-2">{live.map((j) => { const s = stateOf(j, now); return (
                  <li key={j.id}><button type="button" onClick={() => setSel(j.id)} className={cn("w-full rounded-md border p-2.5 text-left text-sm", shown?.id === j.id ? "border-primary bg-accent" : "border-border hover:bg-accent/50")}>
                    <span className="flex justify-between"><span className="hand text-lg">{j.orderId}</span><span className="text-xs tabular-nums">{s.state === "awaiting_approval" ? "needs approval" : `ETA ${mmss(s.etaSec)}`}</span></span>
                    <span className="block text-xs text-muted-foreground">{STATE_LABEL[s.state]} · fee {rs(j.quote.fee)}</span>
                  </button></li>); })}</ul>
              )}
            </Paper>
            <Paper title="Recent">
              {done.length === 0 ? <p className="text-sm text-muted-foreground">Finished bookings show here.</p> : <ul className="space-y-1.5 text-sm">{done.map((j) => <li key={j.id}><button type="button" onClick={() => setSel(j.id)} className="flex w-full justify-between hover:text-primary"><span>{j.orderId} · {j.customer}</span><span className="text-xs text-muted-foreground">{STATE_LABEL[stateOf(j, now).state]}</span></button></li>)}</ul>}
            </Paper>
          </div>
        </div>
      )}
    </>
  );
}
