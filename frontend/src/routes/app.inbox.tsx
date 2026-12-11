import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Bot, CheckCheck, FilePenLine, Hand, MonitorSmartphone, PauseCircle, PlayCircle, Send, TriangleAlert } from "lucide-react";
import { z } from "zod";

import { LangChip } from "@/components/lang-chip";
import { EmptyNote, PageHeader, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { fmtDue, fmtTime, rs } from "@/lib/demo-data";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/inbox")({
  validateSearch: z.object({ c: z.string().optional() }),
  head: () => ({ meta: [{ title: "Inbox — Karobar Copilot" }] }),
  component: InboxPage,
});

const isUrdu = (t: string) => /[؀-ۿ]/.test(t);
type Filter = "all" | "unread" | "escalated" | "paused";

function InboxPage() {
  const { c } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { threads, customers, orders, escalations, ownerReply, togglePause, markRead, resolveEscalation, draftApproval } = useStore();
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"reply" | "draft">("reply");
  const [filter, setFilter] = useState<Filter>("all");
  const endRef = useRef<HTMLDivElement>(null);

  const rows = threads
    .map((t) => ({ t, cu: customers.find((x) => x.id === t.customerId) }))
    .filter((r) => r.cu && (filter === "all" || (filter === "unread" && r.t.unread > 0) || (filter === "escalated" && r.t.escalated) || (filter === "paused" && r.t.paused)))
    .sort((a, b) => (b.t.messages.at(-1)?.at ?? "").localeCompare(a.t.messages.at(-1)?.at ?? ""));
  const activeId = c && threads.some((t) => t.customerId === c) ? c : rows[0]?.t.customerId ?? "";
  const thread = threads.find((t) => t.customerId === activeId);
  const cu = customers.find((x) => x.id === activeId);
  const count = thread?.messages.length ?? 0;
  const openOrder = orders.find((o) => o.customerId === activeId && o.status !== "delivered" && o.status !== "cancelled");
  const openEsc = escalations.filter((e) => e.customerId === activeId && e.status === "open");
  const lastMeta = [...(thread?.messages ?? [])].reverse().find((m) => m.meta)?.meta;

  useEffect(() => { if (activeId) markRead(activeId); }, [activeId, count]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [count, activeId]);

  const send = () => {
    const v = text.trim().slice(0, 500);
    if (!v || !activeId || !cu) return;
    if (mode === "reply") ownerReply(activeId, v);
    else draftApproval({ type: "proactive", title: `Message to ${cu.name}`, to: cu.name, body: v, orderId: openOrder?.id ?? null });
    setText("");
  };
  const counts = { all: threads.length, unread: threads.filter((t) => t.unread > 0).length, escalated: threads.filter((t) => t.escalated).length, paused: threads.filter((t) => t.paused).length };

  return (
    <>
      <PageHeader kicker="Every conversation, in one place" title="Inbox" sub="Copilot answers on its own. You step in for escalations, take over any chat, and see exactly why the bot did what it did.">
        <Button asChild variant="outline"><Link to="/app/simulator" search={activeId ? { c: activeId } : {}}><MonitorSmartphone /> Type as this customer</Link></Button>
      </PageHeader>
      <div className="paper-card grid overflow-hidden p-0 lg:h-[calc(100vh-15rem)] lg:min-h-[580px] lg:grid-cols-[19rem_minmax(0,1fr)] 2xl:grid-cols-[19rem_minmax(0,1fr)_20rem]">
        <aside className="flex max-h-72 flex-col border-b border-border lg:max-h-none lg:border-b-0 lg:border-r" aria-label="Conversations">
          <div className="flex gap-1 overflow-x-auto border-b border-border p-2 text-xs" role="tablist" aria-label="Filter conversations">
            {(["all", "unread", "escalated", "paused"] as const).map((f) => (
              <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={cn("shrink-0 rounded-full px-2.5 py-1 font-semibold capitalize", filter === f ? "bg-espresso text-espresso-foreground" : "text-muted-foreground hover:bg-accent")}>{f} {counts[f]}</button>
            ))}
          </div>
          <ul className="flex-1 divide-y divide-border overflow-y-auto">
            {rows.length === 0 ? <li className="p-4"><EmptyNote>No conversations here</EmptyNote></li> : null}
            {rows.map(({ t, cu: who }) => {
              const last = t.messages.at(-1);
              return (
                <li key={t.key}>
                  <button type="button" aria-current={t.customerId === activeId} onClick={() => void navigate({ to: ".", search: { c: t.customerId } })} className={cn("grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent", t.customerId === activeId && "bg-accent")}>
                    <span className="grid size-9 place-items-center rounded-full bg-kraft font-display text-sm font-semibold">{who?.name.split(" ").map((p) => p[0]).join("")}</span>
                    <span className="min-w-0">
                      <span className="flex items-baseline justify-between gap-2"><span className="flex min-w-0 items-center gap-1.5"><span className={cn("truncate text-sm", t.unread ? "font-bold" : "font-semibold")}>{who?.name}</span><LangChip lang={who?.lang} className="shrink-0" /></span><span className="shrink-0 text-[10px] text-muted-foreground">{last ? fmtTime(last.at) : ""}</span></span>
                      <span className="block truncate text-xs text-muted-foreground" dir="auto">{last ? `${last.dir === "bot" ? "Copilot: " : last.dir === "owner" ? "You: " : ""}${last.text}` : "No messages yet"}</span>
                      <span className="mt-1 flex gap-1">
                        {t.escalated ? <span className="rounded-sm bg-primary/12 px-1.5 text-[10px] font-semibold text-primary">Escalated</span> : null}
                        {t.paused ? <span className="rounded-sm bg-muted px-1.5 text-[10px] font-semibold text-muted-foreground">Bot paused</span> : null}
                      </span>
                    </span>
                    {t.unread > 0 ? <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">{t.unread}</span> : <span />}
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <section className="flex min-h-[520px] min-w-0 flex-col lg:min-h-0" aria-label="Thread">
          {!thread || !cu ? <div className="grid flex-1 place-items-center p-8"><EmptyNote>Pick a conversation</EmptyNote></div> : (
            <>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
                <div className="min-w-0">
                  <h2 className="truncate font-display text-lg font-semibold">{cu.name}</h2>
                  <p className="truncate text-xs text-muted-foreground">{cu.phone} · {cu.channel.replace("_", " ")} · prefers {cu.lang === "en" ? "English" : cu.lang === "urdu" ? "Urdu script" : "Roman Urdu"}</p>
                </div>
                <div className="flex items-center gap-2">
                  {thread.escalated ? <Stamp>Escalated</Stamp> : null}
                  <Button size="sm" variant={thread.paused ? "default" : "outline"} onClick={() => togglePause(activeId)}>{thread.paused ? <><PlayCircle /> Resume bot</> : <><PauseCircle /> Take over</>}</Button>
                </div>
              </header>
              <div className="flex-1 space-y-3 overflow-y-auto tex-cream px-4 py-5 sm:px-6">
                {thread.messages.map((m) => (
                  <div key={m.id} className={cn("flex", m.dir === "in" ? "justify-start" : "justify-end")}>
                    <div className={cn("note-drop max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-xs sm:max-w-[70%]", m.dir === "in" ? "rounded-bl-sm bg-card" : m.dir === "bot" ? "rounded-br-sm bg-note-mint text-note-ink" : "rounded-br-sm bg-espresso text-espresso-foreground")}>
                      {m.dir !== "in" ? <p className="mb-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-70">{m.dir === "bot" ? <><Bot className="size-3" /> Copilot</> : <><Hand className="size-3" /> You</>}</p> : null}
                      {m.mediaUrl ? <img src={m.mediaUrl} alt="Photo sent in chat" className="mb-1.5 max-h-56 rounded-lg object-cover" loading="lazy" /> : null}
                      <p dir="auto" className={cn("whitespace-pre-line", isUrdu(m.text) && "urdu text-base")}>{m.text}</p>
                      {m.meta ? (
                        <details className="mt-1.5 text-xs">
                          <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">Why Copilot acted</summary>
                          <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 rounded-md bg-muted/70 p-2">
                            <dt className="text-muted-foreground">Language</dt><dd>{m.meta.language}</dd>
                            <dt className="text-muted-foreground">Intent</dt><dd>{m.meta.intent.replaceAll("_", " ")}</dd>
                            <dt className="text-muted-foreground">Confidence</dt><dd className={cn(m.meta.confidence < 0.6 && "font-semibold text-primary")}>{Math.round(m.meta.confidence * 100)}%</dd>
                            {m.meta.parser ? <><dt className="text-muted-foreground">Parser</dt><dd>{m.meta.parser === "bedrock" ? "Amazon Bedrock" : "Rule-based"}</dd></> : null}
                            {m.meta.extracted ? <><dt className="text-muted-foreground">Extracted</dt><dd dir="auto">{m.meta.extracted}</dd></> : null}
                          </dl>
                        </details>
                      ) : null}
                      <p className="mt-1 text-right text-[10px] opacity-55">{fmtTime(m.at)}</p>
                    </div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
              <footer className="border-t border-border p-3 sm:p-4">
                <div className="mb-2 flex gap-1 text-xs" role="group" aria-label="Message type">
                  <button type="button" aria-pressed={mode === "reply"} onClick={() => setMode("reply")} className={cn("rounded-full px-3 py-1 font-semibold", mode === "reply" ? "bg-espresso text-espresso-foreground" : "text-muted-foreground hover:bg-accent")}>Reply now</button>
                  <button type="button" aria-pressed={mode === "draft"} onClick={() => setMode("draft")} className={cn("rounded-full px-3 py-1 font-semibold", mode === "draft" ? "bg-espresso text-espresso-foreground" : "text-muted-foreground hover:bg-accent")}><FilePenLine className="mr-1 inline size-3" />Draft for approval</button>
                </div>
                <form onSubmit={(e) => { e.preventDefault(); send(); }} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} dir="auto" aria-label={mode === "reply" ? "Reply to the customer" : "Draft a message for approval"} placeholder={mode === "reply" ? `Reply to ${cu.name} as the owner` : "A proactive message waits in Approvals before it is sent"} className="h-10 min-w-0 rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring" />
                  <Button type="submit" className="h-10" disabled={!text.trim()}><Send /> {mode === "reply" ? "Send" : "Draft"}</Button>
                </form>
                {thread.paused ? <p className="mt-2 text-xs text-primary">You've taken over. Customer messages wait for you until you resume the bot.</p> : null}
              </footer>
            </>
          )}
        </section>

        <aside className="hidden flex-col gap-4 overflow-y-auto border-l border-border bg-paper/60 p-4 2xl:flex" aria-label="Customer and order context">
          {cu ? (
            <>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Customer</p>
                <p className="font-display text-lg font-semibold">{cu.name}</p>
                <p className="text-xs text-muted-foreground">{cu.pastOrders} past orders · {rs(cu.pastSpent)} spent</p>
                {cu.balance ? <p className="mt-1 text-xs font-semibold text-primary">Udhaar {rs(cu.balance)}</p> : null}
                {cu.notes ? <p className="hand mt-2 rounded-sm bg-note-yellow px-3 py-1.5 text-lg leading-tight text-note-ink">{cu.notes}</p> : null}
              </div>
              {openEsc.length ? (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Needs you</p>
                  {openEsc.map((e) => (
                    <div key={e.id} className="mt-1.5 rounded-md border border-primary/40 bg-primary/8 p-3 text-sm">
                      <p className="flex items-center gap-1.5 font-semibold"><TriangleAlert className="size-3.5 text-primary" />{e.reason.replaceAll("_", " ")}</p>
                      <p dir="auto" className="mt-0.5 text-xs text-muted-foreground">“{e.summary}”</p>
                      <Button size="sm" variant="outline" className="mt-2" onClick={() => resolveEscalation(e.id)}><CheckCheck /> Mark resolved</Button>
                    </div>
                  ))}
                </div>
              ) : null}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Open order</p>
                {openOrder ? (
                  <Link to="/app/orders" search={{ order: openOrder.id }} className="mt-1 block rounded-md bg-note-blue/70 p-3 text-sm text-note-ink hover:-translate-y-0.5">
                    <span className="hand text-xl">{openOrder.id}</span> · {openOrder.status.replaceAll("_", " ")}
                    <span className="block text-xs">{openOrder.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</span>
                    <span className="block text-xs">Due {fmtDue(openOrder.deadline)} · {rs(openOrder.total)}</span>
                  </Link>
                ) : <p className="text-sm text-muted-foreground">None right now</p>}
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Latest bot reading</p>
                {lastMeta ? (
                  <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
                    <dt className="text-muted-foreground">Language</dt><dd>{lastMeta.language}</dd>
                    <dt className="text-muted-foreground">Intent</dt><dd>{lastMeta.intent.replaceAll("_", " ")}</dd>
                    <dt className="text-muted-foreground">Confidence</dt><dd>{Math.round(lastMeta.confidence * 100)}%</dd>
                  </dl>
                ) : <p className="text-sm text-muted-foreground">No parsed messages</p>}
                <Link to="/app/debug" className="mt-2 inline-block text-xs font-semibold text-primary hover:underline">Full decision log</Link>
              </div>
            </>
          ) : null}
        </aside>
      </div>
    </>
  );
}
