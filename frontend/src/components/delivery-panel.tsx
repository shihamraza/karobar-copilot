import { useState } from "react";
import { Bike, Check, Copy, MapPin, Phone, Truck, X } from "lucide-react";
import { toast } from "sonner";

import { DeliveryMap } from "@/components/delivery-map";
import { Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { STATE_LABEL, stateOf, useDeliveries, type DeliveryState, type Job } from "@/lib/delivery";
import { rs, type Order } from "@/lib/demo-data";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const trackUrl = (token: string) => (import.meta.env.MODE === "demo" ? `${window.location.origin}${window.location.pathname}#/track/${token}` : `${window.location.origin}/track/${token}`);
const STEPS: DeliveryState[] = ["searching", "rider_assigned", "at_pickup", "picked_up", "en_route", "delivered"];
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function DeliveryTimeline({ job, now }: { job: Job; now: number }) {
  const { state } = stateOf(job, now);
  const at = STEPS.indexOf(state);
  return (
    <ol className="grid grid-cols-6 gap-1" aria-label="Delivery progress">
      {STEPS.map((s, i) => (
        <li key={s} className="min-w-0">
          <div className={cn("h-1.5 rounded-full", i <= at ? "bg-primary" : "bg-muted")} />
          <p className={cn("mt-1 truncate text-[10px]", i === at ? "font-semibold text-foreground" : "text-muted-foreground")}>{STATE_LABEL[s].replace("Rider on the way to pick up", "To pickup").replace("On the way to the customer", "On the way")}</p>
        </li>
      ))}
    </ol>
  );
}

export function ApproveBookingCard({ job, compact }: { job: Job; compact?: boolean }) {
  const { approve, reject } = useDeliveries();
  const { draftApproval, customers } = useStore();
  const ok = () => {
    approve(job.id);
    // FR-ORD-10: the tracking link goes to the customer through the normal approval rules, in their language.
    const c = customers.find((x) => x.name === job.customer);
    const link = trackUrl(job.token);
    const body = c?.lang === "en" ? `Your order ${job.orderId} is booked for delivery. Track the rider live: ${link}` : c?.lang === "urdu" ? `آپ کا آرڈر ${job.orderId} ڈیلیوری کے لیے بک ہو گیا ہے۔ رائیڈر کو یہاں دیکھیں: ${link}` : `Aap ka order ${job.orderId} delivery ke liye book ho gaya hai. Rider ko live dekhein: ${link}`;
    draftApproval({ type: "status_update", title: `Tracking link for ${job.orderId}`, to: job.customer, body, orderId: job.orderId });
  };
  return (
    <div className={cn("rounded-lg border border-primary/50 bg-primary/8 p-3 text-sm", compact && "p-2.5")}>
      <p className="flex items-center gap-2 font-semibold"><Truck className="size-4 text-primary" /> Book Demo Courier for {job.orderId}?</p>
      <p className="mt-1 text-xs text-muted-foreground">{job.quote.km} km · about {job.quote.etaMin} min · fee <b className="text-foreground">{rs(job.quote.fee)}</b>{job.quote.cod ? ` · rider collects ${rs(job.quote.cod)}` : " · already paid"}</p>
      <div className="mt-2 flex gap-2">
        <Button size="sm" onClick={ok}><Check /> Approve booking</Button>
        <Button size="sm" variant="outline" onClick={() => reject(job.id)}><X /> Reject</Button>
      </div>
    </div>
  );
}

export function DeliveryPanel({ order, customer }: { order: Order; customer: string }) {
  const { jobFor, quote, request, cancel, retry, markDelivered, now, simulateFailure, setSimulateFailure } = useDeliveries();
  const [open, setOpen] = useState(false);
  const job = jobFor(order.id);
  const eligible = order.fulfilment === "delivery" && ["confirmed", "in_production", "ready"].includes(order.status);
  if (!job && !eligible) return null;
  const st = job ? stateOf(job, now) : null;
  const q = quote(order);
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-2 font-display text-base font-semibold"><Bike className="size-4 text-primary" /> Delivery <span className="text-xs font-normal text-muted-foreground">Demo Courier · mock, live courier later</span></h3>
      {job && st?.state === "failed" ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p className="font-semibold text-destructive">No courier rider was found for {order.id}.</p>
          <p className="mt-1 text-xs text-muted-foreground">Retry sends a new booking to Approvals. Cancel drops it (you can use your own rider).</p>
          <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => retry(job.id)}>Retry booking</Button><Button size="sm" variant="outline" onClick={() => cancel(job.id)}>Cancel booking</Button></div>
        </div>
      ) : !job || st?.state === "cancelled" ? (
        <>{eligible ? <Button variant="outline" onClick={() => setOpen(true)}><Truck /> Send for delivery</Button> : null}</>
      ) : st?.state === "awaiting_approval" ? <ApproveBookingCard job={job} /> : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Stamp tone={st?.state === "delivered" ? "sage" : "ink"}>{STATE_LABEL[st!.state]}</Stamp>
            {st && st.state !== "delivered" ? <span className="text-sm tabular-nums">ETA <b>{mmss(st.etaSec)}</b></span> : null}
          </div>
          <DeliveryTimeline job={job} now={now} />
          <DeliveryMap job={job} progress={st?.progress ?? 0} showRider={["picked_up", "en_route", "delivered"].includes(st!.state)} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>{job.rider.name} · {job.rider.vehicle}</span>
            <span className="flex items-center gap-1"><Phone className="size-3" /> {job.rider.phone} (fake)</span>
            {job.quote.cod ? <span>Collects {rs(job.quote.cod)}</span> : <span>Prepaid</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard?.writeText(trackUrl(job.token)).catch(() => undefined); toast.success("Tracking link copied"); }}><Copy /> Copy tracking link</Button>
            <Button size="sm" variant="ghost" asChild><a href={trackUrl(job.token)} target="_blank" rel="noreferrer"><MapPin /> Open customer view</a></Button>
            {st && ["searching", "rider_assigned", "at_pickup"].includes(st.state) ? <Button size="sm" variant="ghost" className="text-destructive" onClick={() => cancel(job.id)}>Cancel booking</Button> : null}
            {st && st.state !== "delivered" ? <Button size="sm" variant="ghost" onClick={() => markDelivered(job.id)}><Check /> Mark delivered</Button> : null}
          </div>
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="tex-paper sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Send {order.id} for delivery</DialogTitle>
            <DialogDescription>Quote from Demo Courier (mock). Booking spends money, so it waits for your approval before anything is booked.</DialogDescription>
          </DialogHeader>
          <DeliveryMap job={{ id: "q", token: "", orderId: order.id, customer, items: "", quote: q, createdAt: 0, approvedAt: null, cancelledAt: null, failAfterSearch: false, rider: { name: "", phone: "", vehicle: "" }, fired: [] }} progress={0} showRider={false} />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Pickup</dt><dd>{q.from}</dd>
            <dt className="text-muted-foreground">Drop</dt><dd>{q.to}{q.known ? "" : <span className="block text-xs text-primary">Area not recognised: pin placed for the demo</span>}</dd>
            <dt className="text-muted-foreground">Distance · ETA</dt><dd>{q.km} km · about {q.etaMin} min</dd>
            <dt className="text-muted-foreground">Delivery fee</dt><dd className="font-semibold">{rs(q.fee)}</dd>
            <dt className="text-muted-foreground">Rider collects</dt><dd>{q.cod ? rs(q.cod) : "Nothing (paid)"}</dd>
          </dl>
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={simulateFailure} onChange={(e) => setSimulateFailure(e.target.checked)} className="accent-primary" /> Demo: simulate "no rider found" (you can then retry or cancel)</label>
          <DialogFooter><Button onClick={() => { request(order, customer); setOpen(false); }}><Truck /> Request booking</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
