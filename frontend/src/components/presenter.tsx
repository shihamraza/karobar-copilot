import { createPortal } from "react-dom";
// Presenter mode: walks the 3-minute demo script across screens with one short coach card per step.
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Presentation, RotateCcw, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Step = { to: string; title: string; say: string; ac?: string; restaurant?: boolean };
const STEPS: Step[] = [
  { to: "/app", title: "The owner's day", say: "One ledger: today's orders, revenue vs profit, capacity and only the things that need the owner. Everything here is demo data." },
  { to: "/app/simulator", title: "A customer orders in Roman Urdu", say: "Press “Send next line” through the script. The bot asks Urdu or English, asks only for the missing detail, reads the order back with the total, and saves it only after “ha”.", ac: "AC-1, FR-BOT-19" },
  { to: "/app/orders", title: "It lands on the board", say: "The confirmed order is a note on the board with its deadline. Move it along: each move is logged, and a customer update is drafted in their language.", ac: "AC-1, AC-5" },
  { to: "/app/inventory", title: "Stock dropped by itself", say: "Confirming deducted ingredients through the recipe. Anything under its threshold is flagged and added to a WhatsApp-ready shopping list. Nothing is bought automatically.", ac: "AC-2" },
  { to: "/app/inbox", title: "The bot knew when to stop", say: "“cake ki pic bhej dein” was escalated instead of answered. Open “Why Copilot acted”: language, intent, confidence and what it extracted.", ac: "AC-3" },
  { to: "/app/approvals", title: "Nothing risky leaves without the owner", say: "Rider messages, customer updates, discounts and delivery bookings wait here. Edit, approve or reject; every decision is logged.", ac: "AC-4" },
  { to: "/app/deliveries", title: "Delivery with a live rider", say: "From an order, “Send for delivery” → approve → the courier is booked, the rider moves on the map, and the order marks itself delivered. Mock courier for now." },
  { to: "/app/schedule", title: "Capacity", say: "At 80% the owner is warned; at 100% the bot offers the customer the next free slot instead of accepting.", ac: "AC-7" },
  { to: "/app/finance", title: "Money", say: "Revenue vs profit by day, week and month, who owes money, and profit per product. The weekly note is written from computed totals only.", ac: "AC-6" },
  { to: "/app/camera", title: "Restaurant: start the camera on a table", say: "Ask first, then Start camera: nothing is recorded, the view is pixelated, no faces. Quick zone the table with one click. Boxes and anonymous track numbers follow people.", ac: "FR-RST-2/3, NFR-PRIV-2", restaurant: true },
  { to: "/app/camera", title: "Occupied, then the staff ping", say: "The zone goes amber 1/3, 2/3, then occupied and the timer runs. At 0:20 (demo timings) the waiter's phone buzzes: “Table 2 · guests waiting · nobody yet”. At 0:45 the owner's bell gets the alert.", ac: "FR-RST-5/6/8", restaurant: true },
  { to: "/app/camera", title: "A teammate taps “I'm on it”", say: "On the phone's waiter screen. The timer freezes and the time to attend is recorded against that waiter. Take the order there; it lands on the board as dine-in.", ac: "AC-9, FR-RST-7", restaurant: true },
  { to: "/app/camera", title: "Average time to attend", say: "Stop camera. The per-waiter card shows the average time to attend, today's taps included. Only numbers were kept: no footage.", ac: "FR-RST-10", restaurant: true },
  { to: "/app/settings", title: "Runs offline, built on AWS", say: "Bedrock parses and writes insights, S3 stores media, and the camera watches tables on-device in the browser. Every cloud service has a mock, so this whole demo runs without a network.", ac: "AC-10" },
];
const KEY = "kc-presenter";

export function Presenter() {
  const navigate = useNavigate();
  const { biz, resetDemo } = useStore();
  const [step, setStep] = useState<number | null>(() => { try { const v = window.sessionStorage.getItem(KEY); return v === null ? null : Number(v); } catch { return null; } });
  useEffect(() => { try { if (step === null) window.sessionStorage.removeItem(KEY); else window.sessionStorage.setItem(KEY, String(step)); } catch { /* ignore */ } }, [step]);
  const go = (i: number) => { const s = STEPS[i]; if (!s) return; setStep(i); void navigate({ to: s.to }); };
  const cur = step === null ? null : STEPS[step];
  return (
    <>
      <button type="button" onClick={() => (step === null ? go(0) : setStep(null))} aria-pressed={step !== null} className={cn("hidden h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold shadow-xs lg:inline-flex", step !== null ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent")}>
        <Presentation className="size-4" /> {step !== null ? "Presenting" : "Present"}
      </button>
      {cur && step !== null ? createPortal(
        <aside role="dialog" aria-label="Presenter notes" style={{ position: "fixed" }} className="sticky tape bottom-20 left-4 z-40 w-[min(26rem,calc(100vw-2rem))] bg-note-yellow p-4 text-note-ink shadow-[var(--shadow-lift)] lg:bottom-6 lg:left-[17rem]">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em]">Step {step + 1} of {STEPS.length}{cur.ac ? ` · ${cur.ac}` : ""}</p>
            <button type="button" aria-label="Close presenter" onClick={() => setStep(null)} className="opacity-70 hover:opacity-100"><X className="size-4" /></button>
          </div>
          <h2 className="mt-1 font-display text-xl font-semibold">{cur.title}</h2>
          <p className="hand mt-1 text-xl leading-snug">{cur.say}</p>
          {cur.restaurant && biz !== "restaurant" ? <p className="mt-1 text-xs font-semibold">Switch to the restaurant demo in Settings to show this step.</p> : null}
          <div className="mt-3 flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={step === 0} onClick={() => go(step - 1)}><ChevronLeft /> Back</Button>
            {step < STEPS.length - 1 ? <Button size="sm" onClick={() => go(step + 1)}>Next <ChevronRight /></Button> : <Button size="sm" onClick={() => setStep(null)}>Finish</Button>}
            {step === 0 ? <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { if (window.confirm("Reset the demo data before presenting?")) resetDemo(); }}><RotateCcw /> Reset demo</Button> : null}
          </div>
        </aside>, document.body) : null}
    </>
  );
}
