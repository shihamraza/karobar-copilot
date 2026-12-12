import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Cloud, Database, KeyRound, MessageCircle, RotateCcw, Send, ShieldCheck } from "lucide-react";

import { PageHeader, Paper, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { DEMO_PINS } from "@/lib/auth";
import { BUSINESSES, type BizType } from "@/lib/demo-data";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/settings")({
  head: () => ({ meta: [{ title: "Settings — Karobar Copilot" }] }),
  component: SettingsPage,
});

const field = "h-9 w-full rounded-md border border-input bg-card px-3 text-sm";
const API_URL = (import.meta.env["VITE_API_URL"] as string | undefined) ?? "http://localhost:8000";

const SERVICES = [
  { name: "Amazon Bedrock", use: "Order parsing, reply drafting, weekly insights, payment screenshots", fallback: "Rule-based parser" },
  { name: "Amazon S3", use: "Voice notes, photos and menu images", fallback: "Kept in memory" },
  { name: "Whisper (local / Groq)", use: "Urdu and English voice notes → text", fallback: "Typed mock transcript" },
  { name: "On-device camera (MediaPipe)", use: "In-browser person detection for table timers — nothing leaves the device", fallback: "Manual table toggle" },
  { name: "WhatsApp (Meta Cloud API)", use: "Customer chat and owner pings", fallback: "Chat simulator and message log" },
  { name: "Instagram", use: "Adapter stub, no live integration", fallback: "Not connected" },
];

function SettingsPage() {
  const { biz, setBiz, s, updateSettings, resetDemo, sendSummary, summaryText, mode } = useStore();
  const st = s.settings;
  const [preview, setPreview] = useState(false);
  return (
    <>
      <PageHeader kicker="Inside the front cover" title="Settings" sub="Business type decides which extra pages appear. Everything else works for any small business."><Button asChild variant="outline"><Link to="/app/setup">Setup wizard</Link></Button></PageHeader>
      <div className="grid gap-4 lg:grid-cols-2">
        <Paper title="Business type and packs" className="lg:col-span-2">
          <div className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(BUSINESSES) as BizType[]).map((b) => (
              <button key={b} type="button" aria-pressed={b === biz} onClick={() => setBiz(b)} className={cn("rounded-lg border p-4 text-left transition-colors", b === biz ? "border-primary bg-accent" : "border-border hover:bg-accent/60")}>
                <span className="flex items-center justify-between"><span className="font-display text-lg font-semibold">{BUSINESSES[b].kind}</span>{b === biz ? <Stamp tone="sage">On</Stamp> : null}</span>
                <span className="block text-sm text-muted-foreground">{BUSINESSES[b].name} · {BUSINESSES[b].blurb}</span>
                <span className="mt-2 block text-xs text-muted-foreground">{b === "general" ? "Core features only" : b === "home_bakery" ? "Adds cake fields, 50% advances, slots, baking schedule" : "Adds waiter pad, dine-in, table timers, optional camera"}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            <label className="grid gap-1.5"><span className="font-medium">Currency</span><input value="PKR (Rs)" readOnly className={cn(field, "bg-muted")} /></label>
            <label className="grid gap-1.5"><span className="font-medium">Timezone</span><select value={st.timezone} onChange={(e) => updateSettings({ timezone: e.target.value })} className={field}><option value="Asia/Karachi">Asia/Karachi (PKT)</option><option value="Asia/Dubai">Asia/Dubai</option><option value="Europe/London">Europe/London</option></select></label>
            <label className="grid gap-1.5"><span className="font-medium">Dashboard language</span><select value={st.ownerLang} onChange={(e) => updateSettings({ ownerLang: e.target.value as "en" | "roman" })} className={field}><option value="en">English</option><option value="roman">Roman Urdu (notifications)</option></select></label>
          </div>
        </Paper>

        <Paper title="Capacity">
          <div className="grid gap-4 text-sm">
            <label className="grid gap-1.5"><span className="font-medium">Orders per day</span><input type="number" min={1} max={500} value={st.capacity[biz]} onChange={(e) => updateSettings({ capacity: { ...st.capacity, [biz]: Math.max(1, Number(e.target.value)) } })} className={field} /><span className="text-xs text-muted-foreground">You're warned at 80% and alerted at 100%. When full, the bot offers the next free day.</span></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5"><span className="font-medium">Orders per slot</span><input type="number" min={1} max={50} value={st.slotCapacity} onChange={(e) => updateSettings({ slotCapacity: Math.max(1, Number(e.target.value)) })} className={field} /></label>
              <label className="grid gap-1.5"><span className="font-medium">Slot length</span><select value={st.slotMinutes} onChange={(e) => updateSettings({ slotMinutes: Number(e.target.value) })} className={field}><option value={60}>1 hour</option><option value={120}>2 hours</option><option value={180}>3 hours</option></select></label>
            </div>
            {biz === "restaurant" ? <label className="grid gap-1.5"><span className="font-medium">Alert when a table waits more than (minutes)</span><input type="number" min={1} max={30} value={st.attendThresholdMin} onChange={(e) => updateSettings({ attendThresholdMin: Math.max(1, Number(e.target.value)) })} className={field} /></label> : null}
          </div>
        </Paper>

        <Paper title="Messages and summary">
          <div className="grid gap-4 text-sm">
            <label className="flex items-center justify-between gap-4"><span><span className="block font-medium">Send routine status updates automatically</span><span className="text-xs text-muted-foreground">Off means every update waits in Approvals. Riders, discounts, refunds and cancellations always wait.</span></span><Switch checked={st.autoSend} onCheckedChange={(v) => updateSettings({ autoSend: v })} aria-label="Auto-send routine updates" /></label>
            <label className="grid gap-1.5"><span className="font-medium">Daily summary time</span><input type="time" value={st.summaryTime} onChange={(e) => updateSettings({ summaryTime: e.target.value })} className={field} /></label>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setPreview((p) => !p)}>{preview ? "Hide preview" : "Preview summary"}</Button>
              <Button size="sm" onClick={sendSummary}><Send /> Send summary now</Button>
            </div>
            {preview ? <pre className="hand whitespace-pre-wrap rounded-md bg-note-yellow p-3 text-lg leading-snug text-note-ink">{summaryText()}</pre> : null}
          </div>
        </Paper>

        <Paper title="Contacts and languages">
          <div className="grid gap-4 text-sm">
            <label className="grid gap-1.5"><span className="font-medium">Owner WhatsApp (gets pings and the summary)</span><input value={st.ownerContact} maxLength={20} onChange={(e) => updateSettings({ ownerContact: e.target.value })} className={field} /></label>
            <label className="grid gap-1.5"><span className="font-medium">Rider WhatsApp</span><input value={st.riderContact} maxLength={20} onChange={(e) => updateSettings({ riderContact: e.target.value })} className={field} /></label>
            <p className="font-medium">Languages the bot replies in</p>
            {(["en", "roman", "urdu"] as const).map((l) => <label key={l} className="flex items-center justify-between"><span>{l === "en" ? "English" : l === "roman" ? "Roman Urdu" : "Urdu script"}</span><Switch checked={st.languages[l]} onCheckedChange={(v) => updateSettings({ languages: { ...st.languages, [l]: v } })} aria-label={`Reply in ${l}`} /></label>)}
            <p className="text-xs text-muted-foreground">Customers choose Urdu or English on their first message and can switch any time. The bot understands all three either way.</p>
          </div>
        </Paper>

        <Paper title="Security">
          <div className="grid gap-3 text-sm">
            <p className="flex items-center gap-2"><KeyRound className="size-4 text-primary" /> Owner PIN protects the whole dashboard</p>
            <p className="flex items-center gap-2"><KeyRound className="size-4 text-primary" /> Staff PIN opens only the waiter and table screen</p>
            <p className="flex items-center gap-2"><ShieldCheck className="size-4 text-primary" /> Customers can only ask for their own order status</p>
            <p className="flex items-center gap-2"><ShieldCheck className="size-4 text-primary" /> Customer text is treated as data; it can't change rules or approvals</p>
            <p className="text-xs text-muted-foreground">Demo PINs: owner {DEMO_PINS.owner}, staff {DEMO_PINS.staff}. Real PINs come from the backend's .env.</p>
            {biz === "restaurant" ? <label className="flex items-center justify-between gap-4 border-t border-border pt-3"><span><span className="block font-medium">Camera table timers (optional)</span><span className="text-xs text-muted-foreground">Staged footage only. No face recognition or identification.</span></span><Switch checked={st.cctv} onCheckedChange={(v) => updateSettings({ cctv: v })} aria-label="Camera table timers" /></label> : null}
          </div>
        </Paper>

        <Paper title="Services and mock mode" icon={<Cloud />} className="lg:col-span-2">
          <p className="mb-3 text-sm text-muted-foreground">Every external service sits behind its own module. In mock mode each one has a local stand-in, so the full demo runs with no network.</p>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {SERVICES.map((sv) => (
              <li key={sv.name} className="rounded-md border border-border bg-paper p-3 text-sm">
                <p className="flex items-center justify-between gap-2 font-semibold">{sv.name}<Stamp tone="mustard">Mock</Stamp></p>
                <p className="text-xs text-muted-foreground">{sv.use}</p>
                <p className="mt-1 text-xs">Stand-in: {sv.fallback}</p>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4 text-sm">
            <span className="flex items-center gap-2"><Database className="size-4 text-primary" /> Backend API: <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{API_URL}</code></span>
            <span className="flex items-center gap-2"><MessageCircle className="size-4 text-primary" /> Data source: {mode === "api" ? "live backend" : "in-browser demo store"}</span>
            <AlertDialog>
              <AlertDialogTrigger asChild><Button variant="outline" className="ml-auto"><RotateCcw /> Reset demo data</Button></AlertDialogTrigger>
              <AlertDialogContent className="tex-paper">
                <AlertDialogHeader><AlertDialogTitle className="font-display text-2xl">Reset the demo ledger?</AlertDialogTitle><AlertDialogDescription>Orders, chats, stock and approvals go back to the seeded demo data. Everything you changed in this session is lost.</AlertDialogDescription></AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>Keep my changes</AlertDialogCancel><AlertDialogAction onClick={resetDemo}>Reset demo data</AlertDialogAction></AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </Paper>
      </div>
    </>
  );
}
