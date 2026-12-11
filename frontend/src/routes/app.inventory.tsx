import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, Copy, PackagePlus, Plus, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";

import { EmptyNote, Meter, PageHeader, Paper, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtDue, type InventoryItem } from "@/lib/demo-data";
import { useStore, type StockReason } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/inventory")({
  head: () => ({ meta: [{ title: "Inventory — Karobar Copilot" }] }),
  component: InventoryPage,
});

const field = "h-9 w-full rounded-md border border-input bg-card px-3 text-sm";

function InventoryPage() {
  const { inventory, s, restock, orders, allProducts } = useStore();
  const [adjust, setAdjust] = useState<InventoryItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [reason, setReason] = useState<"all" | StockReason>("all");
  const low = inventory.filter((i) => i.qty <= i.low);
  const list = low.map((i) => `• ${i.name}: ${i.reorder} ${i.unit}`).join("\n");
  const log = s.stockLog.filter((l) => inventory.some((i) => i.id === l.itemId) && (reason === "all" || l.reason === reason)).slice(0, 14);
  // FR-INV-8: stock needed by orders that are still "new" (stock is taken only at confirmation).
  const need = new Map<string, number>();
  for (const o of orders.filter((x) => x.status === "new")) for (const it of o.items) for (const [id, q] of allProducts.find((p) => p.id === it.productId)?.recipe ?? []) need.set(id, (need.get(id) ?? 0) + q * it.qty);
  const short = inventory.filter((i) => (need.get(i.id) ?? 0) > i.qty).map((i) => ({ i, need: Math.round((need.get(i.id) ?? 0) * 100) / 100 }));
  const copy = () => {
    void navigator.clipboard?.writeText(`Shopping list\n${list}`).catch(() => undefined);
    toast.success("Shopping list copied", { description: "Paste it into WhatsApp. Nothing is ordered automatically." });
  };
  return (
    <>
      <PageHeader kicker="What's on the shelf" title="Inventory" sub="Stock goes down when an order is confirmed and comes back if it is cancelled. Copilot never buys anything on its own.">
        <Button onClick={() => setAdding(true)}><Plus /> Add stock item</Button>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-3">
        <Paper title="Stock" className="lg:col-span-2" action={<span className="text-xs text-muted-foreground">{low.length} low · {inventory.length} items</span>}>
          {inventory.length === 0 ? <EmptyNote>No stock items yet</EmptyNote> : (
            <ul className="divide-y divide-border">
              {[...inventory].sort((a, b) => Number(b.qty <= b.low) - Number(a.qty <= a.low)).map((i) => (
                <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-semibold"><span className="truncate">{i.name}</span>{i.qty <= i.low ? <Stamp>Low</Stamp> : null}</p>
                    <p className="text-xs text-muted-foreground">{i.qty} {i.unit} left · reorder at {i.low} · buy {i.reorder} {i.unit} at a time</p>
                    <Meter value={i.low} max={Math.max(i.qty, 0.01)} className="mt-2 max-w-xs" />
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setAdjust(i)} aria-label={`Adjust ${i.name}`}><SlidersHorizontal /> <span className="hidden sm:inline">Adjust</span></Button>
                    <Button size="sm" variant="outline" onClick={() => restock(i.id)}><PackagePlus /> +{i.reorder}</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Paper>
        <div className="grid content-start gap-4">
          <div className="sticky tape rotate-1 bg-note-yellow p-5">
            <p className="text-xs font-bold uppercase tracking-[0.14em]">Shopping list</p>
            {low.length ? <p className="hand mt-2 whitespace-pre-line text-2xl leading-snug">{list}</p> : <p className="hand mt-2 text-2xl">Nothing to buy today.</p>}
            {low.length ? <Button size="sm" className="mt-3" onClick={copy}><Copy /> Copy as WhatsApp text</Button> : null}
          </div>
          <Paper title="Upcoming shortages" icon={<AlertTriangle />}>
            {short.length === 0 ? <p className="text-sm text-muted-foreground">Unconfirmed orders fit the stock you have.</p> : (
              <ul className="space-y-2 text-sm">{short.map(({ i, need: n }) => <li key={i.id} className="flex justify-between gap-2"><span>{i.name}</span><span className="tabular-nums text-primary">need {n} · have {i.qty} {i.unit}</span></li>)}</ul>
            )}
          </Paper>
          <Paper title="Stock log" action={
            <select aria-label="Filter log" value={reason} onChange={(e) => setReason(e.target.value as typeof reason)} className="h-8 rounded-md border border-input bg-card px-2 text-xs">
              <option value="all">All</option><option value="order">Orders</option><option value="restock">Restock</option><option value="waste">Waste</option><option value="correction">Corrections</option>
            </select>}>
            {log.length === 0 ? <EmptyNote>No movements yet</EmptyNote> : (
              <ul className="space-y-2 text-sm">
                {log.map((l) => (
                  <li key={l.id} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">{inventory.find((i) => i.id === l.itemId)?.name} <span className="text-xs text-muted-foreground">{l.reason}{l.orderId ? ` · ${l.orderId}` : ""}{l.note ? ` · ${l.note}` : ""} · {fmtDue(l.at)}</span></span>
                    <span className={l.change < 0 ? "tabular-nums text-primary" : "tabular-nums text-sage"}>{l.change > 0 ? "+" : ""}{l.change}</span>
                  </li>
                ))}
              </ul>
            )}
          </Paper>
        </div>
      </div>
      {adjust ? <AdjustDialog item={adjust} onClose={() => setAdjust(null)} /> : null}
      {adding ? <ItemDialog onClose={() => setAdding(false)} /> : null}
    </>
  );
}

function AdjustDialog({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const { adjustStock } = useStore();
  const [reason, setReason] = useState<Exclude<StockReason, "order">>("restock");
  const [amount, setAmount] = useState(item.reorder);
  const [note, setNote] = useState("");
  const change = reason === "waste" ? -Math.abs(amount) : reason === "restock" ? Math.abs(amount) : amount;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="tex-paper sm:max-w-md">
        <DialogHeader><DialogTitle className="font-display text-2xl">Adjust {item.name}</DialogTitle><DialogDescription>Every change is written to the stock log with its reason and time.</DialogDescription></DialogHeader>
        <div className="grid gap-3 text-sm">
          <div className="flex rounded-full border border-border bg-muted p-0.5" role="group" aria-label="Reason">
            {(["restock", "waste", "correction"] as const).map((r) => <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={cn("flex-1 rounded-full px-3 py-1 font-medium capitalize", reason === r ? "bg-card shadow-xs" : "text-muted-foreground")}>{r}</button>)}
          </div>
          <label className="grid gap-1.5"><span className="font-medium">{reason === "correction" ? `Change in ${item.unit} (use − to reduce)` : `Amount in ${item.unit}`}</span><input type="number" step="0.1" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className={field} /></label>
          <label className="grid gap-1.5"><span className="font-medium">Note (optional)</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} className={field} placeholder={reason === "waste" ? "Expired, spilled…" : ""} /></label>
          <p className="text-muted-foreground">{item.qty} → <span className="font-semibold text-foreground">{Math.max(0, Math.round((item.qty + change) * 100) / 100)}</span> {item.unit}</p>
        </div>
        <DialogFooter><Button disabled={!change} onClick={() => { adjustStock(item.id, change, reason, note.trim() || undefined); onClose(); }}>Save adjustment</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ItemDialog({ onClose }: { onClose: () => void }) {
  const { saveInventoryItem } = useStore();
  const [d, setD] = useState({ name: "", qty: 0, unit: "kg", low: 1, reorder: 5 });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="tex-paper sm:max-w-md">
        <DialogHeader><DialogTitle className="font-display text-2xl">New stock item</DialogTitle><DialogDescription>Link it to products through their recipes in Products & recipes.</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label className="col-span-2 grid gap-1.5"><span className="font-medium">Name</span><input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={50} className={field} /></label>
          <label className="grid gap-1.5"><span className="font-medium">Quantity now</span><input type="number" min={0} value={d.qty} onChange={(e) => setD({ ...d, qty: Number(e.target.value) })} className={field} /></label>
          <label className="grid gap-1.5"><span className="font-medium">Unit</span><input value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value })} maxLength={12} className={field} /></label>
          <label className="grid gap-1.5"><span className="font-medium">Low-stock at</span><input type="number" min={0} value={d.low} onChange={(e) => setD({ ...d, low: Number(e.target.value) })} className={field} /></label>
          <label className="grid gap-1.5"><span className="font-medium">Reorder amount</span><input type="number" min={0} value={d.reorder} onChange={(e) => setD({ ...d, reorder: Number(e.target.value) })} className={field} /></label>
        </div>
        <DialogFooter><Button disabled={!d.name.trim()} onClick={() => { saveInventoryItem({ ...d, name: d.name.trim() }); onClose(); }}>Add item</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
