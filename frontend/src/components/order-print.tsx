// Kitchen ticket (KOT) and customer receipt for one order: print, or send the receipt text through Approvals.
import { useState } from "react";
import { Printer, ReceiptText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { fmtDue, rs, type Order } from "@/lib/demo-data";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function OrderPrint({ order, name }: { order: Order; name: string }) {
  const { business, draftApproval } = useStore();
  const [kind, setKind] = useState<"kot" | "receipt">("kot");
  const due = order.total - order.amountPaid;
  const receiptText = [
    `${business.name} — receipt`, `Order ${order.id} · ${fmtDue(order.createdAt)}`,
    ...order.items.map((i) => `${i.qty} × ${i.name}${i.variant ? ` (${i.variant})` : ""}  ${rs(i.qty * i.unitPrice)}`),
    `Total ${rs(order.total)} · Paid ${rs(order.amountPaid)}${due > 0 ? ` · Due ${rs(due)}` : ""}`, "Shukriya! (demo receipt)",
  ].join("\n");
  return (
    <Dialog>
      <DialogTrigger asChild><Button variant="outline"><ReceiptText /> Ticket / receipt</Button></DialogTrigger>
      <DialogContent className="tex-paper sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{kind === "kot" ? "Kitchen ticket" : "Receipt"}</DialogTitle>
          <DialogDescription>Print it, or send the receipt to the customer (it waits in Approvals first).</DialogDescription>
        </DialogHeader>
        <div className="flex rounded-full border border-border bg-muted p-0.5 text-sm" role="group" aria-label="Document">
          {(["kot", "receipt"] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("flex-1 rounded-full py-1 font-medium", kind === k ? "bg-card shadow-xs" : "text-muted-foreground")}>{k === "kot" ? "Kitchen ticket" : "Receipt"}</button>)}
        </div>
        <div id="print-area" className="rounded-md border border-dashed border-border bg-paper p-4 font-mono text-sm">
          {kind === "kot" ? (
            <>
              <p className="text-center font-bold">KOT · {order.id}</p>
              <p className="text-center text-xs">{order.pack["Table"] ? `Table ${order.pack["Table"]}` : order.fulfilment.replace("_", " ")} · due {fmtDue(order.deadline)}</p>
              <hr className="my-2 border-dashed" />
              {order.items.map((i) => <p key={i.productId + (i.variant ?? "")} className="text-base font-bold">{i.qty} × {i.name}{i.variant ? ` (${i.variant})` : ""}</p>)}
              {order.note || order.items.some((i) => i.notes) ? <p className="mt-2 text-xs">NOTE: {[order.note, ...order.items.map((i) => i.notes)].filter(Boolean).join("; ")}</p> : null}
              {Object.entries(order.pack).filter(([k]) => k !== "Table").map(([k, v]) => <p key={k} className="text-xs" dir="auto">{k}: {v}</p>)}
            </>
          ) : <pre className="whitespace-pre-wrap" dir="auto">{receiptText}</pre>}
        </div>
        <DialogFooter className="gap-2">
          {kind === "receipt" ? <Button variant="outline" onClick={() => draftApproval({ type: "proactive", title: `Receipt for ${order.id}`, to: name, body: receiptText, orderId: order.id })}>Send receipt (needs approval)</Button> : null}
          <Button onClick={() => window.print()}><Printer /> Print</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
