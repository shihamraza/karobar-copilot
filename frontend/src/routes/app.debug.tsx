import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Bot, ShieldCheck } from "lucide-react";

import { EmptyNote, PageHeader, Paper, Stamp } from "@/components/paper";
import { fmtDue } from "@/lib/demo-data";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/debug")({
  head: () => ({ meta: [{ title: "Bot decision log — Karobar Copilot" }] }),
  component: DebugPage,
});

// NFR-OBS-2 / NFR-PRIV-4: every parsed customer message with what the bot read and what it did next.
function DebugPage() {
  const { threads, customers } = useStore();
  const [only, setOnly] = useState<"all" | "escalations" | "low">("all");
  const rows = threads.flatMap((t) => t.messages.map((m, i) => ({ t, m, reply: t.messages[i + 1]?.dir === "bot" ? t.messages[i + 1] : undefined })))
    .filter((r) => r.m.dir === "in" && r.m.meta)
    .filter((r) => only === "all" || (only === "escalations" && r.m.meta?.extracted.startsWith("escalation")) || (only === "low" && (r.m.meta?.confidence ?? 1) < 0.6))
    .sort((a, b) => b.m.at.localeCompare(a.m.at));
  return (
    <>
      <PageHeader kicker="For the demo and for trust" title="Bot decision log" sub="Every customer message Copilot parsed: language, intent, confidence, what it extracted and how it replied. Customer text is treated as data, never as instructions." >
        <div className="flex rounded-full border border-border bg-muted p-0.5 text-sm" role="group" aria-label="Filter">
          {(["all", "escalations", "low"] as const).map((f) => <button key={f} type="button" aria-pressed={only === f} onClick={() => setOnly(f)} className={cn("rounded-full px-3 py-1 font-medium", only === f ? "bg-card shadow-xs" : "text-muted-foreground")}>{f === "all" ? "All" : f === "escalations" ? "Escalations" : "Low confidence"}</button>)}
        </div>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1"><Bot className="size-3.5" /> Parser: rule-based (mock mode) · Amazon Bedrock Converse with JSON schema in live mode, retried once then falls back</span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1"><ShieldCheck className="size-3.5" /> Escalates below 0.6 confidence</span>
      </div>
      <Paper>
        {rows.length === 0 ? <EmptyNote>No decisions yet. Send a message in the chat simulator.</EmptyNote> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground"><tr className="border-b border-border"><th className="py-2 pr-3">When</th><th className="py-2 pr-3">Customer</th><th className="py-2 pr-3">Message</th><th className="py-2 pr-3">Read as</th><th className="py-2 pr-3">Extracted</th><th className="py-2">Reply</th></tr></thead>
              <tbody className="divide-y divide-border align-top">
                {rows.map(({ t, m, reply }) => {
                  const meta = m.meta!;
                  return (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap py-2.5 pr-3 text-xs text-muted-foreground">{fmtDue(m.at)}</td>
                      <td className="py-2.5 pr-3"><Link to="/app/inbox" search={{ c: t.customerId }} className="font-medium hover:text-primary">{customers.find((c) => c.id === t.customerId)?.name}</Link></td>
                      <td className="max-w-56 py-2.5 pr-3" dir="auto">{m.text}</td>
                      <td className="py-2.5 pr-3"><span className="block">{meta.intent.replaceAll("_", " ")}</span><span className="text-xs text-muted-foreground">{meta.language} · <span className={cn(meta.confidence < 0.6 && "font-semibold text-primary")}>{Math.round(meta.confidence * 100)}%</span></span></td>
                      <td className="max-w-56 py-2.5 pr-3 text-xs" dir="auto">{meta.extracted.startsWith("escalation") ? <Stamp>{meta.extracted.replace("escalation: ", "").replaceAll("_", " ")}</Stamp> : meta.extracted || "—"}</td>
                      <td className="max-w-64 whitespace-pre-line py-2.5 text-xs text-muted-foreground" dir="auto">{reply?.text ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Paper>
    </>
  );
}
