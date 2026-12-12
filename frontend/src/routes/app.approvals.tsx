import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, Check, CircleHelp, CircleCheck, MessageSquare, X } from "lucide-react";

import { EmptyNote, PageHeader, Paper, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { fmtDue, type Approval } from "@/lib/demo-data";
import { ApproveBookingCard } from "@/components/delivery-panel";
import { useDeliveries } from "@/lib/delivery";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/approvals")({ head: () => ({ meta: [{ title: "Approvals — Karobar Copilot" }] }), component: ApprovalsPage });

const TYPE: Record<Approval["type"], string> = { status_update: "Customer update", rider: "Rider message", discount: "Discount offer", refund: "Refund", reminder: "Payment reminder", proactive: "Message to customer", cancellation: "Cancellation notice", payment: "Payment to verify", delivery: "Courier booking" };

const VERDICT = { looks_ok: ["Checks passed", "text-sage"], incomplete: ["Check the details", "text-kraft-deep"], red_flags: ["Red flags", "text-primary"] } as const;

function PaymentCard({ a }: { a: Approval }) {
  const { decideApproval } = useStore();
  const p = a.payment!;
  const [label, tone] = VERDICT[p.verdict] ?? VERDICT.incomplete;
  return (
    <article className="rounded-xl border border-border bg-paper p-5 text-foreground shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Payment to verify</p>
          <h3 className="font-display text-lg font-semibold">{a.orderId ?? "Order"} · {a.to}</h3>
          <p className={cn("text-sm font-semibold", tone)}>{label}{p.amount != null ? ` · Rs ${p.amount.toLocaleString()}` : ""}{p.provider ? ` · ${p.provider}` : ""}</p>
        </div>
        {p.screenshotUrl ? <a href={p.screenshotUrl} target="_blank" rel="noreferrer" className="shrink-0"><img src={p.screenshotUrl} alt="Payment screenshot" className="h-24 w-16 rounded-md border border-border object-cover" /></a> : null}
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {p.checks.map((c) => (
          <li key={c.check} className="flex items-start gap-2">
            {c.ok === true ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-sage" /> : c.ok === false ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-primary" /> : <CircleHelp className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
            <span>{c.detail}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Screenshots can be faked. Check your JazzCash, Easypaisa or bank app before approving. Approving marks the order paid and thanks the customer.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => decideApproval(a.id, "approved")}><Check /> Payment received</Button>
        <Button size="sm" variant="outline" onClick={() => decideApproval(a.id, "rejected", undefined, "payment not received")}><X /> Not received</Button>
      </div>
    </article>
  );
}

function Draft({ a, i }: { a: Approval; i: number }) {
  const { decideApproval } = useStore();
  const [body, setBody] = useState(a.body);
  const [note, setNote] = useState("");
  const edited = body.trim() !== a.body;
  return (
    <article className={cn("sticky tape bg-paper p-5 text-foreground", "")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">{TYPE[a.type]}</p>
          <h3 className="truncate font-display text-lg font-semibold">{a.title}</h3>
          <p className="text-xs text-muted-foreground">To: {a.to}{a.orderId ? ` · ${a.orderId}` : ""}</p>
        </div>
        <Stamp tone="ink">Draft</Stamp>
      </div>
      <label className="mt-3 block">
        <span className="sr-only">Message draft</span>
        <textarea dir="auto" value={body} onChange={(e) => setBody(e.target.value)} maxLength={600} rows={4} className={cn("ledger-lines w-full resize-none bg-transparent px-1 text-sm leading-8 focus-visible:outline-2 focus-visible:outline-ring", /[\u0600-\u06FF]/.test(body) ? "urdu" : "text-[15px]")} />
      </label>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} aria-label="Note for the decision log" placeholder="Note for the log (optional)" className="mt-2 h-8 w-full rounded-md border border-dashed border-border bg-transparent px-2 text-xs" />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" disabled={!body.trim()} onClick={() => decideApproval(a.id, "approved", body.trim(), note.trim() || undefined)}><Check /> {edited ? "Save edit & approve" : "Approve & send"}</Button>
        <Button size="sm" variant="outline" onClick={() => decideApproval(a.id, "rejected", undefined, note.trim() || undefined)}><X /> Reject</Button>
      </div>
    </article>
  );
}

function ApprovalsPage() {
  const { approvals, escalations, customers, resolveEscalation } = useStore();
  const pending = approvals.filter((a) => a.status === "pending");
  const decided = approvals.filter((a) => a.status !== "pending");
  const open = escalations.filter((e) => e.status === "open");
  const { jobs } = useDeliveries();
  // Courier bookings are ordinary approvals (type delivery), shown with their quote.
  const bookingFor = (id: string) => jobs.find((j) => j.approvalId === id);
  const bookings = pending.filter((a) => a.type === "delivery" && bookingFor(a.id));
  const drafts = pending.filter((a) => !bookings.includes(a));
  return (
    <>
      <PageHeader kicker="Nothing risky leaves without your signature" title="Approvals" sub="Messages to customers and riders, discounts and refunds wait here until you approve, edit or reject them." />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div>
          <h2 className="mb-4 font-display text-xl font-semibold">Waiting for you <span className="hand text-2xl text-primary">({pending.length})</span></h2>
          {bookings.length ? <div className="mb-5 grid gap-3 md:grid-cols-2">{bookings.map((a) => <ApproveBookingCard key={a.id} job={bookingFor(a.id)!} />)}</div> : null}
          {pending.length === 0 ? <EmptyNote>The tray is empty. Nothing to sign.</EmptyNote> : <div className="grid gap-6 md:grid-cols-2">{drafts.map((a, i) => (a.type === "payment" && a.payment ? <PaymentCard key={a.id} a={a} /> : <Draft key={a.id} a={a} i={i} />))}</div>}
        </div>
        <div className="grid content-start gap-4">
          <Paper title="Escalated by the bot" icon={<MessageSquare />}>
            {open.length === 0 ? <EmptyNote>No one is waiting.</EmptyNote> : (
              <ul className="divide-y divide-border">
                {open.map((e) => (
                  <li key={e.id} className="py-3">
                    <p className="text-sm font-semibold">{customers.find((c) => c.id === e.customerId)?.name} <span className="ml-1 text-[11px] font-semibold uppercase tracking-wider text-primary">{e.reason.replaceAll("_", " ")}</span></p>
                    <p dir="auto" className="hand mt-0.5 text-xl leading-tight text-muted-foreground">“{e.summary}”</p>
                    <div className="mt-2 flex gap-2">
                      <Button asChild size="sm" variant="outline"><Link to="/app/inbox" search={{ c: e.customerId }}>Open thread</Link></Button>
                      <Button size="sm" variant="ghost" onClick={() => resolveEscalation(e.id)}>Mark resolved</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Paper>
          <Paper title="Decision ledger">
            {decided.length === 0 ? <p className="text-sm text-muted-foreground">Every approval and rejection is written down here.</p> : (
              <ul className="space-y-3">
                {decided.map((a) => (
                  <li key={a.id} className="note-drop flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0"><span className="block truncate font-medium">{a.title}</span><span className="block text-xs text-muted-foreground">{a.decidedAt ? fmtDue(a.decidedAt) : ""}{a.note ? ` · ${a.note}` : ""}</span></span>
                    <Stamp tone={a.status === "approved" ? "sage" : "primary"}>{a.status}</Stamp>
                  </li>
                ))}
              </ul>
            )}
          </Paper>
        </div>
      </div>
    </>
  );
}
