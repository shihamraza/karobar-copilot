import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Bot, CheckCircle2, CircleDashed, ListChecks, Mic, Play, RotateCcw, Send, Sparkles, TriangleAlert, UserPlus } from "lucide-react";
import { z } from "zod";

import { EmptyNote, Meter, PageHeader, Paper, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { draftTotal } from "@/lib/bot";
import { fmtDue, fmtTime, rs, type BizType } from "@/lib/demo-data";
import { useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/simulator")({
  validateSearch: z.object({ c: z.string().optional() }),
  head: () => ({ meta: [{ title: "Chat simulator — Karobar Copilot" }] }),
  component: SimulatorPage,
});

// The 3-minute demo script (prompt §14), one line per click.
const SCRIPT: Record<BizType, { say: string; why: string }[]> = {
  home_bakery: [
    { say: "Assalam o alaikum", why: "Bot asks Urdu or English (FR-BOT-19)" },
    { say: "Urdu", why: "Preference stored; replies in Roman Urdu" },
    { say: "bhai kal shaam 5 baje tak 1 kg chocolate cake chahiye, upar Happy Birthday Sana likhna", why: "Items, time and cake message parsed; asks the one missing detail" },
    { say: "pickup", why: "Reads the order back with total and time" },
    { say: "ha", why: "Confirmed: lands on the board, stock drops (AC-1, AC-2)" },
    { say: "cake ki pic bhej dein", why: "Escalates; the owner is pinged (AC-3)" },
  ],
  restaurant: [
    { say: "salam", why: "Language question" },
    { say: "Urdu", why: "Roman Urdu from now on" },
    { say: "2 chicken karahi half, ek extra raita, 1.5 litre Coke", why: "Half variant, Urdu number words, litres" },
    { say: "delivery, Johar Town Block C House 7, aaj raat 9 baje", why: "Address and relative time" },
    { say: "ji theek hai", why: "Confirmed onto the board" },
    { say: "thora discount mil sakta hai?", why: "Discount request escalates" },
  ],
  general: [
    { say: "Hello", why: "Language question" },
    { say: "English", why: "English replies from now on" },
    { say: "I need 3 gift hampers by tomorrow 5 pm", why: "Item, quantity and deadline" },
    { say: "pickup", why: "Read-back with total" },
    { say: "yes confirm", why: "Order saved after confirmation" },
    { say: "paisay wapas chahiye", why: "Refund request escalates" },
  ],
};
const SAMPLES: Record<BizType, string[]> = {
  restaurant: ["assalam o alaikum, 12 samosay aur 2 chai aaj raat 8 tak, address DHA phase 2 house 14", "mera order kahan hai?", "میرا آرڈر کہاں ہے؟", "kal ki karahi thandi thi, complaint hai", "English please"],
  home_bakery: ["ایک درجن کپ کیک کل شام 6 بجے تک چاہیے", "2 brownies box parson subah 11 baje, pickup", "mera order kahan hai?", "thora discount mil sakta hai?", "Urdu mein baat karein"],
  general: ["2 basmati aur 1 cooking oil aaj raat 9 baje tak, address Gulberg III house 5", "ek chai patti aur do detergent kal tak", "mera order kahan hai?", "میں اردو", "kuch aur bhi milta hai?"],
};
const VOICE: Record<BizType, string> = {
  home_bakery: "do darjan cupcakes kal dopahar 2 baje tak chahiye pickup",
  restaurant: "teen chicken biryani aur do raita aaj raat 9 baje, delivery DHA phase 5 house 22",
  general: "ek dry fruit box kal shaam 6 baje tak, pickup",
};
const isUrdu = (t: string) => /[؀-ۿ]/.test(t);

function SimulatorPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const store = useStore();
  const qc = useQueryClient();
  const { customers, threads, orders, escalations, customerSays, addCustomer, resetConversation, conv, biz } = store;
  const fallback = customers.find((c) => c.channel === "simulator")?.id ?? customers[0]?.id ?? "";
  const activeId = search.c && customers.some((c) => c.id === search.c) ? search.c : fallback;
  const customer = customers.find((c) => c.id === activeId);
  const thread = threads.find((t) => t.customerId === activeId);
  const state = conv(activeId);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [newName, setNewName] = useState("");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceText, setVoiceText] = useState(VOICE[biz]);
  const [step, setStep] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const count = thread?.messages.length ?? 0;
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [count, activeId, typing]);
  useEffect(() => { setStep(0); }, [activeId, biz]);

  const lastMeta = [...(thread?.messages ?? [])].reverse().find((m) => m.meta)?.meta ?? null;
  const myOrders = orders.filter((o) => o.customerId === activeId).slice(0, 3);
  const myEsc = escalations.filter((e) => e.customerId === activeId && e.status === "open");
  const draft = state.draft;
  const choose = (id: string) => void navigate({ to: ".", search: { c: id }, replace: true });

  // A short pause so the reply reads like a chat, well under the 2 s mock-mode target (NFR-PERF-1).
  const say = (value: string, voice = false) => {
    const v = value.trim().slice(0, 500);
    if (!v || !activeId || typing) return;
    setTyping(true);
    setText("");
    window.setTimeout(() => { void Promise.resolve(customerSays(activeId, v, voice ? { voice: true } : {})).finally(() => setTyping(false)); }, store.mode === "api" ? 0 : 450);
  };
  const startNew = () => {
    const name = newName || "New Demo Customer";
    setNewName("");
    if (store.mode === "api") {
      // The backend creates the customer on first contact (FR-CUS-1); a greeting opens the conversation.
      void api.simulatorSend({ phone_or_handle: `+9200000${String(Date.now()).slice(-5)}`, name, text: "Assalam o alaikum" })
        .then((r) => { void qc.invalidateQueries(); choose(String(r.customer_id)); })
        .catch(() => undefined);
      return;
    }
    choose(String(addCustomer(name)));
  };

  const lastBot = [...(thread?.messages ?? [])].reverse().find((m) => m.dir !== "in");
  const quick: string[] = lastBot?.quickReplies?.length ? lastBot.quickReplies : store.mode === "api" ? [] : state.awaiting === "lang" ? ["اردو", "Urdu", "English"] : state.awaiting === "confirm" ? (state.lang === "en" ? ["Yes, confirm", "No"] : state.lang === "urdu" ? ["جی ہاں", "نہیں"] : ["Haan ji, confirm", "Nahi"]) : [];
  const missing = draft ? [
    ["Items", draft.items.length > 0], ["Delivery or pickup", Boolean(draft.fulfilment)],
    ...(draft.fulfilment === "delivery" ? [["Address", Boolean(draft.address)] as const] : []), ["Deadline", Boolean(draft.deadline)],
  ] as const : [];

  return (
    <>
      <PageHeader kicker={store.mode === "api" ? "Same bot as WhatsApp · demo customers" : "Mock mode · no real customers"} title="Chat simulator" sub="Type as a customer in English, Urdu or Roman Urdu and watch Copilot ask, read back, confirm and escalate. Confirmed orders land on the board.">
        <Button variant="outline" onClick={() => { resetConversation(activeId); setStep(0); }}><RotateCcw /> Reset this chat</Button>
        <Button asChild><Link to="/app/orders">Open board</Link></Button>
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* Chat */}
        <section className="paper-card flex min-h-[560px] flex-col overflow-hidden p-0 lg:h-[calc(100vh-16.5rem)]" aria-label="Customer chat">
          <header className="flex flex-wrap items-center gap-3 border-b border-border bg-espresso px-4 py-3 text-espresso-foreground">
            <span className="grid size-10 place-items-center rounded-full bg-kraft font-display font-semibold text-espresso">{customer?.name.split(" ").map((p) => p[0]).join("")}</span>
            <div className="min-w-0 flex-1">
              <label className="sr-only" htmlFor="as-customer">Chat as</label>
              <select id="as-customer" value={activeId} onChange={(e) => choose(e.target.value)} className="w-full truncate rounded-md border border-espresso-foreground/25 bg-transparent px-2 py-1 font-display text-base font-semibold sm:w-auto sm:max-w-full">
                {customers.map((c) => <option key={c.id} value={c.id} className="text-foreground">{c.name} · {c.channel.replace("_", " ")}</option>)}
              </select>
              <p className="mt-0.5 text-xs opacity-75">{customer?.phone} (fake) · {state.lang === "unset" ? "language not chosen yet" : `chatting in ${state.lang === "en" ? "English" : state.lang === "urdu" ? "Urdu script" : "Roman Urdu"}`}{thread?.paused ? " · bot paused by owner" : ""}</p>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); startNew(); }} className="flex w-full items-center gap-1.5 sm:w-auto">
              <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} aria-label="New customer name" placeholder="New customer name" className="h-8 min-w-0 flex-1 rounded-md sm:w-36 sm:flex-none border border-espresso-foreground/25 bg-transparent px-2 text-sm placeholder:text-espresso-foreground/55" />
              <Button type="submit" size="sm" variant="secondary"><UserPlus /> New</Button>
            </form>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto tex-cream px-4 py-5 sm:px-6" aria-live="polite">
            {count === 0 ? <EmptyNote>Say hello, or press “Send next line” in the demo script.</EmptyNote> : null}
            {thread?.messages.map((m) => (
              <div key={m.id} className={cn("flex", m.dir === "in" ? "justify-end" : "justify-start")}>
                <div className={cn("note-drop max-w-[86%] rounded-2xl px-4 py-2.5 text-sm shadow-xs sm:max-w-[72%]", m.dir === "in" ? "rounded-br-sm bg-note-mint text-note-ink" : m.dir === "bot" ? "rounded-bl-sm bg-card" : "rounded-bl-sm bg-espresso text-espresso-foreground")}>
                  {m.dir !== "in" ? <p className="mb-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-70">{m.dir === "bot" ? <><Bot className="size-3" /> Copilot</> : "Owner"}</p> : null}
                  {m.mediaUrl ? <img src={m.mediaUrl} alt="Photo sent in chat" className="mb-1.5 max-h-56 rounded-lg object-cover" loading="lazy" /> : null}
                  <p dir="auto" className={cn("whitespace-pre-line", isUrdu(m.text) && "urdu text-base")}>{m.text}</p>
                  <p className="mt-1 text-right text-[10px] opacity-55">{fmtTime(m.at)}</p>
                </div>
              </div>
            ))}
            {typing ? <div className="flex justify-start"><span className="rounded-2xl rounded-bl-sm bg-card px-4 py-3 text-sm text-muted-foreground shadow-xs"><span className="inline-flex gap-1"><span className="size-1.5 animate-bounce rounded-full bg-muted-foreground" /><span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:120ms]" /><span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:240ms]" /></span><span className="sr-only">Copilot is typing</span></span></div> : null}
            <div ref={endRef} />
          </div>

          <footer className="border-t border-border bg-paper p-3 sm:p-4">
            {quick.length ? (
              <div className="mb-2 flex flex-wrap gap-2" aria-label="Quick replies">
                {quick.map((q) => <button key={q} type="button" onClick={() => say(q)} dir="auto" className={cn("rounded-full border-2 border-primary px-4 py-1.5 text-sm font-semibold text-primary hover:bg-primary hover:text-primary-foreground", isUrdu(q) && "urdu py-0.5")}>{q}</button>)}
              </div>
            ) : null}
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
              {SAMPLES[biz].map((smp) => <button key={smp} type="button" onClick={() => say(smp)} dir="auto" className="shrink-0 rounded-full border border-border bg-card px-3 py-1 text-xs hover:bg-accent">{smp.length > 44 ? `${smp.slice(0, 44)}…` : smp}</button>)}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); say(text); }} className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-2">
              <Button type="button" variant="outline" size="icon" className="h-10 w-10" aria-label="Send a voice note" onClick={() => setVoiceOpen(true)}><Mic /></Button>
              <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} dir="auto" aria-label="Message as the customer" placeholder="Type like a customer would…" className="h-10 min-w-0 rounded-full border border-input bg-card px-4 text-sm focus-visible:outline-2 focus-visible:outline-ring" />
              <Button type="submit" className="h-10" disabled={!text.trim() || typing}><Send /> Send</Button>
            </form>
          </footer>
        </section>

        {/* What Copilot understood */}
        <div className="grid content-start gap-4">
          <Paper title="Demo script" icon={<ListChecks />} action={<span className="hand text-xl text-muted-foreground">{Math.min(step, SCRIPT[biz].length)}/{SCRIPT[biz].length}</span>}>
            <ol className="space-y-1.5 text-sm">
              {SCRIPT[biz].map((l, i) => (
                <li key={l.say} className={cn("grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-md px-2 py-1.5", i === step && "bg-note-yellow text-note-ink")}>
                  {i < step ? <CheckCircle2 className="mt-0.5 size-4 text-sage" /> : <CircleDashed className="mt-0.5 size-4 text-muted-foreground" />}
                  <span className="min-w-0"><span dir="auto" className="block truncate font-medium">“{l.say}”</span><span className="block text-xs opacity-75">{l.why}</span></span>
                </li>
              ))}
            </ol>
            <Button className="mt-3 w-full" disabled={step >= SCRIPT[biz].length || typing} onClick={() => { const l = SCRIPT[biz][step]; if (l) { say(l.say); setStep((s) => s + 1); } }}><Play /> {step >= SCRIPT[biz].length ? "Script done" : "Send next line"}</Button>
          </Paper>

          <Paper title="What Copilot understood" icon={<Sparkles />} action={state.awaiting ? <Stamp tone="ink">{state.awaiting === "lang" ? "Asked language" : "Waiting for yes"}</Stamp> : null}>
            {lastMeta ? (
              <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">Language</dt><dd>{lastMeta.language}</dd>
                <dt className="text-muted-foreground">Intent</dt><dd className="font-medium">{lastMeta.intent.replaceAll("_", " ")}</dd>
                <dt className="text-muted-foreground">Confidence</dt><dd><span className={cn("tabular-nums", lastMeta.confidence < 0.6 && "font-semibold text-primary")}>{Math.round(lastMeta.confidence * 100)}%</span><Meter value={lastMeta.confidence * 100} max={100} className="mt-1" />{lastMeta.confidence < 0.6 ? <span className="text-xs text-primary">Below 0.6, so it escalated instead of guessing</span> : null}</dd>
                <dt className="text-muted-foreground">Parser</dt><dd>{lastMeta.parser === "bedrock" ? <Stamp tone="sage">Amazon Bedrock</Stamp> : lastMeta.parser === "rules" ? <Stamp tone="ink">Rule-based</Stamp> : store.mode === "api" ? "—" : "Rule-based (mock) · Bedrock in live mode"}</dd>
                {lastMeta.extracted ? <><dt className="text-muted-foreground">Extracted</dt><dd dir="auto" className="hand text-lg leading-tight">{lastMeta.extracted}</dd></> : null}
              </dl>
            ) : <EmptyNote>Nothing parsed yet</EmptyNote>}
          </Paper>

          <Paper title="Order draft" action={<Stamp tone="mustard">Confirm before saving</Stamp>}>
            {draft && draft.items.length ? (
              <>
                <ul className="ledger-lines">
                  {draft.items.map((i) => <li key={i.productId + (i.variant ?? "")} className="flex h-8 items-center justify-between gap-3"><span className="hand truncate text-xl">{i.qty} × {i.name}{i.variant ? ` (${i.variant})` : ""}</span><span className="tabular-nums text-sm">{rs(i.qty * i.unitPrice)}</span></li>)}
                </ul>
                <p className="mt-2 flex justify-between font-display text-lg font-semibold"><span>Total</span><span className="tabular-nums">{rs(draftTotal(draft))}</span></p>
                <ul className="mt-3 grid grid-cols-2 gap-1.5 text-xs">
                  {missing.map(([label, ok]) => <li key={label} className={cn("flex items-center gap-1.5", ok ? "text-sage" : "text-primary")}>{ok ? <CheckCircle2 className="size-3.5" /> : <CircleDashed className="size-3.5" />}{label}{ok ? "" : " (will ask)"}</li>)}
                </ul>
                {draft.deadline ? <p className="mt-2 text-xs text-muted-foreground">Needed by {fmtDue(draft.deadline)}{draft.address ? ` · ${draft.address}` : ""}</p> : null}
              </>
            ) : <p className="text-sm text-muted-foreground">No draft open. Nothing is saved until the customer says yes.</p>}
          </Paper>

          <Paper title="What happened">
            {myOrders.length === 0 && myEsc.length === 0 ? <p className="text-sm text-muted-foreground">Orders and escalations from this customer show up here.</p> : (
              <ul className="space-y-2 text-sm">
                {myEsc.map((e) => <li key={e.id} className="flex items-center justify-between gap-2 rounded-md bg-primary/10 px-3 py-2"><span className="flex min-w-0 items-center gap-2"><TriangleAlert className="size-4 shrink-0 text-primary" /><span className="truncate">Escalated: {e.reason.replaceAll("_", " ")}</span></span><Link to="/app/inbox" search={{ c: activeId }} className="shrink-0 text-xs font-semibold text-primary hover:underline">Owner inbox</Link></li>)}
                {myOrders.map((o) => <li key={o.id} className="flex items-center justify-between gap-2 rounded-md bg-note-blue/60 px-3 py-2 text-note-ink"><span className="min-w-0 truncate"><span className="hand text-lg">{o.id}</span> · {o.status.replaceAll("_", " ")} · {rs(o.total)}</span><Link to="/app/orders" search={{ order: o.id }} className="shrink-0 text-xs font-semibold hover:underline">On the board</Link></li>)}
              </ul>
            )}
          </Paper>
        </div>
      </div>

      <Dialog open={voiceOpen} onOpenChange={setVoiceOpen}>
        <DialogContent className="tex-paper sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Send a voice note</DialogTitle>
            <DialogDescription>In live mode the audio goes to S3 and Amazon Transcribe. In mock mode you choose the transcript; it then runs through the normal order pipeline.</DialogDescription>
          </DialogHeader>
          <label className="grid gap-1.5 text-sm"><span className="font-medium">Audio file (optional)</span><input type="file" accept="audio/*" className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-1.5" /></label>
          <label className="grid gap-1.5 text-sm"><span className="font-medium">Mock transcript</span><textarea dir="auto" rows={3} value={voiceText} onChange={(e) => setVoiceText(e.target.value)} maxLength={300} className="rounded-md border border-input bg-card p-3" /></label>
          <Button onClick={() => { say(voiceText, true); setVoiceOpen(false); }} disabled={!voiceText.trim()}><Mic /> Send voice note</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
