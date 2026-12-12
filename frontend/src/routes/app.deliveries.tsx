import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Bike, Check, ExternalLink, RotateCcw, X } from "lucide-react";

import { ApproveBookingCard, DeliveryTimeline, trackUrl } from "@/components/delivery-panel";
import { DeliveryMap } from "@/components/delivery-map";
import { EmptyNote, PageHeader, Paper, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { GROUP_LABEL, GROUP_OF, STATE_LABEL, stateOf, useDeliveries, type DeliveryGroup, type Job } from "@/lib/delivery";
import { rs } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/deliveries")({
  head: () => ({ meta: [{ title: "Deliveries — Karobar Copilot" }] }),
  component: DeliveriesPage,
});

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const ORDER: DeliveryGroup[] = ["awaiting_approval", "failed", "booked", "rider_assigned", "on_the_way", "delivered", "cancelled"];
const TONE: Record<DeliveryGroup, string> = {
  awaiting_approval: "text-primary", failed: "text-destructive", booked: "text-foreground", rider_assigned: "text-foreground", on_the_way: "text-foreground", delivered: "text-muted-foreground", cancelled: "text-muted-foreground",
};
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" });

function DeliveriesPage() {
  const { jobs, now, simulateFailure, setSimulateFailure } = useDeliveries();
  const [sel, setSel] = useState<string | null>(null);
  const [filter, setFilter] = useState<DeliveryGroup | "all" | "active">("all");
  const groupOf = (j: Job) => GROUP_OF[stateOf(j, now).state];
  const counts = Object.fromEntries(ORDER.map((g) => [g, jobs.filter((j) => groupOf(j) === g).length])) as Record<DeliveryGroup, number>;
  const activeGroups: DeliveryGroup[] = ["awaiting_approval", "booked", "rider_assigned", "on_the_way"];
  const visible = (g: DeliveryGroup) => filter === "all" || filter === g || (filter === "active" && activeGroups.includes(g));
  // Default detail: the booking that is moving right now, else the first one needing the owner.
  const live = jobs.filter((j) => ["booked", "rider_assigned", "on_the_way"].includes(groupOf(j)) && !j.fixed);
  const shown = jobs.find((j) => j.id === sel) ?? live[0] ?? jobs.find((j) => groupOf(j) === "awaiting_approval") ?? jobs[0];
  return (
    <>
      <PageHeader kicker="Demo Courier · mock, live courier later" title="Deliveries" sub="Send a delivery order from its detail. The booking waits in Approvals; once approved the courier is booked automatically and the order moves itself to on the way and delivered.">
        <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={simulateFailure} onChange={(e) => setSimulateFailure(e.target.checked)} className="accent-primary" /> Simulate "no rider found"</label>
        <Link to="/app/orders" className="text-sm font-semibold text-primary hover:underline">Order board</Link>
      </PageHeader>
      {jobs.length === 0 ? <EmptyNote>No bookings yet. Open a delivery order that is confirmed, baking or ready and press “Send for delivery”.</EmptyNote> : (
        <>
          <div role="group" aria-label="Filter deliveries" className="mb-4 flex flex-wrap gap-1.5">
            {([["all", "All", jobs.length], ["active", "Active", activeGroups.reduce((n, g) => n + counts[g], 0)], ...ORDER.map((g) => [g, GROUP_LABEL[g], counts[g]] as const)] as const).map(([k, label, n]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", filter === k ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/60 hover:bg-accent")}>
                {label} <span className="tabular-nums opacity-70">{n}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="grid content-start gap-4">
              {ORDER.filter((g) => visible(g) && counts[g] > 0).map((g) => (
                <Paper key={g} title={`${GROUP_LABEL[g]} (${counts[g]})`}>
                  <ul className="divide-y divide-border/70">
                    {jobs.filter((j) => groupOf(j) === g).map((j) => <Row key={j.id} job={j} now={now} selected={shown?.id === j.id} onPick={() => setSel(j.id)} />)}
                  </ul>
                </Paper>
              ))}
              {ORDER.every((g) => !visible(g) || counts[g] === 0) ? <p className="text-sm text-muted-foreground">No bookings with this status.</p> : null}
            </div>
            {shown ? <Detail job={shown} now={now} /> : null}
          </div>
        </>
      )}
    </>
  );
}

function Row({ job: j, now, selected, onPick }: { job: Job; now: number; selected: boolean; onPick: () => void }) {
  const st = stateOf(j, now);
  const g = GROUP_OF[st.state];
  const eta = g === "delivered" || g === "cancelled" || g === "failed" ? "—" : g === "awaiting_approval" ? `~${j.quote.etaMin} min` : st.etaSec ? mmss(st.etaSec) : "—";
  return (
    <li>
      <button type="button" onClick={onPick} aria-current={selected || undefined}
        className={cn("grid w-full grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-md px-2 py-2.5 text-left text-sm transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[5.5rem_minmax(0,1.2fr)_minmax(0,1fr)_8rem_4.5rem]", selected && "bg-accent ring-1 ring-primary/40")}>
        <span className="hand text-lg leading-none">{j.orderId}</span>
        <span className="min-w-0"><span className="block truncate font-medium">{j.customer}</span><span className="block truncate text-xs text-muted-foreground">{j.quote.to}</span></span>
        <span className="hidden min-w-0 truncate text-xs text-muted-foreground sm:block">{j.rider.name ? <>{j.rider.name}<br />{j.rider.phone}</> : "No rider yet"}</span>
        <span className={cn("hidden text-xs font-semibold sm:block", TONE[g])}>{STATE_LABEL[st.state]}</span>
        <span className="text-right text-xs tabular-nums"><span className="sm:hidden block font-semibold">{GROUP_LABEL[g]}</span>ETA {eta}</span>
      </button>
    </li>
  );
}

function Detail({ job, now }: { job: Job; now: number }) {
  const { retry, cancel, markDelivered } = useDeliveries();
  const st = stateOf(job, now);
  const g = GROUP_OF[st.state];
  return (
    <div className="lg:sticky lg:top-4 lg:self-start">
      <Paper title={`${job.orderId} · ${job.customer}`} icon={<Bike />} action={<Stamp tone={g === "delivered" ? "sage" : "ink"}>{GROUP_LABEL[g]}</Stamp>}>
        {g === "awaiting_approval" ? <ApproveBookingCard job={job} /> : g === "failed" ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
            <p className="font-semibold text-destructive">No rider found</p>
            <p className="mt-1 text-xs text-muted-foreground">Retry sends a new booking to Approvals. Cancel drops it.</p>
            <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => retry(job.id)}><RotateCcw /> Retry booking</Button><Button size="sm" variant="outline" onClick={() => cancel(job.id)}><X /> Cancel booking</Button></div>
          </div>
        ) : g !== "cancelled" ? <DeliveryTimeline job={job} now={now} /> : null}
        <DeliveryMap job={job} progress={st.progress} showRider={g === "on_the_way" || g === "delivered"} className="mt-3" />
        <dl className="mt-3 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Items</dt><dd>{job.items}</dd>
          <dt className="text-muted-foreground">Address</dt><dd>{job.quote.to}</dd>
          <dt className="text-muted-foreground">Rider</dt><dd>{job.rider.name ? `${job.rider.name} · ${job.rider.phone} (fake)` : "Not assigned yet"}</dd>
          <dt className="text-muted-foreground">Fee · collects</dt><dd>{rs(job.quote.fee)} · {job.quote.cod ? rs(job.quote.cod) : "prepaid"}</dd>
          <dt className="text-muted-foreground">ETA</dt><dd className="tabular-nums">{g === "delivered" ? "Delivered" : g === "cancelled" || g === "failed" ? "—" : g === "awaiting_approval" ? `about ${job.quote.etaMin} min once booked` : `${mmss(st.etaSec)}${job.etaAt ? ` (by ${clock(job.etaAt)})` : ""}`}</dd>
          <dt className="text-muted-foreground">Requested</dt><dd>{job.createdAt ? clock(job.createdAt) : "—"}{job.approvedAt ? ` · booked ${clock(job.approvedAt)}` : ""}</dd>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild><Link to="/app/orders" search={{ order: job.orderId }}><ExternalLink /> Open order</Link></Button>
          {["booked", "rider_assigned", "on_the_way"].includes(g) ? <Button size="sm" variant="outline" onClick={() => markDelivered(job.id)}><Check /> Mark delivered</Button> : null}
          {["booked", "rider_assigned"].includes(g) ? <Button size="sm" variant="ghost" className="text-destructive" onClick={() => cancel(job.id)}>Cancel booking</Button> : null}
          {g !== "cancelled" ? <a href={trackUrl(job.token)} target="_blank" rel="noreferrer" className="self-center text-sm font-semibold text-primary hover:underline">Customer tracking page</a> : null}
        </div>
      </Paper>
    </div>
  );
}
