import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { RotateCw } from "lucide-react";

import { EmptyNote, Flip, PageHeader, STATUS_NOTE, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fmtDue, rs } from "@/lib/demo-data";
import { z } from "zod";

import { useStore } from "@/lib/store";
import { useCloser } from "@/lib/url-state";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/customers")({ validateSearch: z.object({ customer: z.string().optional() }), head: () => ({ meta: [{ title: "Customers — Karobar Copilot" }] }), component: CustomersPage });

function CustomersPage() {
  const { customers, orders } = useStore();
  const [q, setQ] = useState("");
  const [owes, setOwes] = useState(false);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const openId = search.customer ?? null;
  const setOpenId = (id: string) => void navigate({ to: ".", search: { customer: id } });
  const close = useCloser();
  const rows = customers.filter((c) => (!owes || c.balance > 0) && (c.name.toLowerCase().includes(q.trim().toLowerCase()) || c.phone.includes(q.trim()))).map((c) => {
    const mine = orders.filter((o) => o.customerId === c.id && o.status !== "cancelled");
    const count = c.pastOrders + mine.length;
    const spent = c.pastSpent + mine.reduce((a, o) => a + o.total, 0);
    return { c, count, spent, vip: spent >= 50000, repeat: count >= 2 };
  });
  return (
    <>
      <PageHeader kicker="Your regulars, on index cards" title="Customers" sub="Tap a card to turn it over and see history, spend and notes.">
        <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={owes} onChange={(e) => setOwes(e.target.checked)} className="size-4 accent-primary" /> Owes money</label>
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" placeholder="Search name or phone" className="h-9 w-56 rounded-md border border-input bg-card px-3 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-ring" />
      </PageHeader>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map(({ c, count, spent, vip, repeat }) => (
          <div key={c.id}>
            <Flip label={`${c.name}, turn card`} className="h-56"
              front={
                <span className="paper-card ledger-lines flex h-full flex-col p-5">
                  <span className="flex items-start justify-between gap-2">
                    <span className="grid size-11 place-items-center rounded-full bg-kraft font-display text-base font-semibold">{c.name.split(" ").map((p) => p[0]).join("")}</span>
                    <span className="flex gap-1.5">{vip ? <Stamp tone="primary">VIP</Stamp> : null}{repeat ? <Stamp tone="sage">Repeat</Stamp> : <Stamp tone="ink">New</Stamp>}</span>
                  </span>
                  <span className="mt-3 block font-display text-xl font-semibold">{c.name}</span>
                  <span className="block text-sm text-muted-foreground">{c.phone} · {c.channel.replace("_", " ")}</span>
                  <span className="hand mt-auto flex items-center justify-between text-xl text-muted-foreground"><span>{c.lang === "en" ? "English" : c.lang === "urdu" ? "اردو" : "Roman Urdu"} · seen {c.lastSeenHours < 24 ? `${c.lastSeenHours}h` : `${Math.round(c.lastSeenHours / 24)}d`} ago</span><RotateCw className="size-4" /></span>
                </span>
              }
              back={
                <span className="sticky flex h-full flex-col bg-note-yellow p-5">
                  <span className="grid grid-cols-3 gap-2 text-center">
                    <span><span className="block font-display text-xl font-semibold tabular-nums">{count}</span><span className="text-[11px] uppercase tracking-wider opacity-70">orders</span></span>
                    <span><span className="block font-display text-xl font-semibold tabular-nums">{rs(spent).replace("Rs ", "")}</span><span className="text-[11px] uppercase tracking-wider opacity-70">spent</span></span>
                    <span><span className="block font-display text-xl font-semibold tabular-nums">{c.balance ? rs(c.balance).replace("Rs ", "") : "0"}</span><span className="text-[11px] uppercase tracking-wider opacity-70">udhaar</span></span>
                  </span>
                  <span className="hand mt-4 block text-2xl leading-tight">{c.notes || "No notes yet."}</span>
                  <span className="mt-auto text-xs opacity-70">Customer for {c.firstSeenDays} days</span>
                </span>
              }
            />
            <div className="mt-2 flex gap-3 text-xs font-semibold">
              <button type="button" onClick={() => setOpenId(c.id)} className="text-primary underline-offset-4 hover:underline">Details & notes</button>
              <Link to="/app/inbox" search={{ c: c.id }} className="text-muted-foreground underline-offset-4 hover:text-primary hover:underline">Open thread</Link>
            </div>
          </div>
        ))}
      </div>
      {rows.length === 0 ? <EmptyNote>No customers match</EmptyNote> : null}
      <Sheet open={openId !== null} onOpenChange={(o) => { if (!o) close(() => void navigate({ to: ".", search: {}, replace: true })); }}>
        <SheetContent className="w-full overflow-y-auto tex-paper p-0 sm:max-w-lg">{openId ? <CustomerDetail id={openId} key={openId} /> : null}</SheetContent>
      </Sheet>
    </>
  );
}

function CustomerDetail({ id }: { id: string }) {
  const { customers, orders, updateCustomer, draftApproval, biz } = useStore();
  const c = customers.find((x) => x.id === id);
  const [notes, setNotes] = useState(c?.notes ?? "");
  if (!c) return null;
  const mine = orders.filter((o) => o.customerId === id).sort((a, b) => b.deadline.localeCompare(a.deadline));
  const spent = c.pastSpent + mine.filter((o) => o.status !== "cancelled").reduce((a, o) => a + o.total, 0);
  const count = c.pastOrders + mine.filter((o) => o.status !== "cancelled").length;
  const reminder = c.lang === "urdu" ? `${c.name} صاحب، ${rs(c.balance)} کا حساب باقی ہے۔ جب سہولت ہو بھیج دیں۔ شکریہ۔` : c.lang === "en" ? `Hi ${c.name}, a balance of ${rs(c.balance)} is still due. Please send it when convenient. Thank you!` : `${c.name}, ${rs(c.balance)} ka hisaab baqi hai. Jab sahulat ho bhej dein. Shukriya.`;
  return (
    <div className="ledger-margin min-h-full">
      <SheetHeader className="border-b border-border p-6 pl-16 text-left">
        <SheetTitle className="font-display text-3xl">{c.name}</SheetTitle>
        <SheetDescription>{c.phone} (fake) · {c.channel.replace("_", " ")} · {c.lang === "en" ? "English" : c.lang === "urdu" ? "Urdu script" : "Roman Urdu"} · customer for {c.firstSeenDays} days</SheetDescription>
        <div className="flex gap-1.5 pt-1">{spent >= 50000 ? <Stamp>VIP</Stamp> : null}{count >= 2 ? <Stamp tone="sage">Repeat</Stamp> : <Stamp tone="ink">New</Stamp>}</div>
      </SheetHeader>
      <div className="space-y-6 p-6 pl-16 text-sm">
        <div className="grid grid-cols-3 gap-3">
          <div><p className="text-xs text-muted-foreground">Orders</p><p className="font-display text-2xl font-semibold tabular-nums">{count}</p></div>
          <div><p className="text-xs text-muted-foreground">Total spent</p><p className="font-display text-2xl font-semibold tabular-nums">{rs(spent)}</p></div>
          <div><p className="text-xs text-muted-foreground">Udhaar</p><p className={c.balance ? "font-display text-2xl font-semibold tabular-nums text-primary" : "font-display text-2xl font-semibold"}>{rs(c.balance)}</p></div>
        </div>
        {c.balance > 0 ? <Button variant="outline" onClick={() => draftApproval({ type: "reminder", title: `Udhaar reminder for ${c.name}`, to: c.name, body: reminder, orderId: null })}>Draft a payment reminder</Button> : null}
        <form onSubmit={(e) => { e.preventDefault(); updateCustomer(c.id, { notes: notes.trim() }); }}>
          <label className="font-display text-base font-semibold" htmlFor="notes">Notes</label>
          <textarea id="notes" dir="auto" rows={3} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} className="hand ledger-lines mt-2 w-full resize-none rounded-md border border-input bg-note-yellow/60 px-3 text-xl leading-8 text-note-ink" placeholder="Prefers evening delivery…" />
          <Button type="submit" size="sm" className="mt-2" disabled={notes.trim() === c.notes}>Save note</Button>
        </form>
        <div>
          <h3 className="mb-2 font-display text-base font-semibold">Orders at this {biz === "restaurant" ? "restaurant" : biz === "home_bakery" ? "bakery" : "shop"}</h3>
          {mine.length === 0 ? <p className="text-muted-foreground">No orders in this ledger yet.</p> : (
            <ul className="space-y-2">
              {mine.map((o) => (
                <li key={o.id}><Link to="/app/orders" search={{ order: o.id }} className={cn("block rounded-sm px-3 py-2 text-note-ink hover:-translate-y-0.5", STATUS_NOTE[o.status])}><span className="hand text-xl">{o.id}</span> · {o.status.replaceAll("_", " ")} · {rs(o.total)}<span className="block text-xs">{fmtDue(o.deadline)} · {o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</span></Link></li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Last seen {c.lastSeenHours < 24 ? `${c.lastSeenHours} h` : `${Math.round(c.lastSeenHours / 24)} d`} ago · created automatically from the chat identity on first contact.</p>
      </div>
    </div>
  );
}
