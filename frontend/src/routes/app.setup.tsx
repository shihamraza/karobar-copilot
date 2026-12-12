import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check, ChefHat, CookingPot, MonitorSmartphone, Store, Timer } from "lucide-react";

import { PageHeader, Paper, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { BUSINESSES, type BizType } from "@/lib/demo-data";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

// Onboarding (NFR-USE-1): a new owner reaches a working catalog and a first order in under 15 minutes.
export const Route = createFileRoute("/app/setup")({
  head: () => ({ meta: [{ title: "Get started — Karobar Copilot" }] }),
  component: SetupPage,
});

const field = "h-10 w-full rounded-md border border-input bg-card px-3 text-sm";
const ICON: Record<BizType, React.ReactNode> = { general: <Store />, home_bakery: <ChefHat />, restaurant: <CookingPot /> };
type Row = { name: string; price: string; aliases: string };

function SetupPage() {
  const { biz, setBiz, s, updateSettings, saveProduct, allProducts } = useStore();
  const [step, setStep] = useState(0);
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(Date.now());
  const [owner, setOwner] = useState(s.settings.ownerContact);
  const [rider, setRider] = useState(s.settings.riderContact);
  const [cap, setCap] = useState(s.settings.capacity[biz]);
  const [rows, setRows] = useState<Row[]>([{ name: "", price: "", aliases: "" }, { name: "", price: "", aliases: "" }, { name: "", price: "", aliases: "" }]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const mins = Math.floor((now - started) / 60000), secs = Math.floor(((now - started) / 1000) % 60);
  const steps = ["Business type", "Contacts & capacity", "Your first products", "Send a test order"];
  const saveProducts = () => {
    for (const r of rows.filter((x) => x.name.trim() && Number(x.price) > 0)) {
      saveProduct({ name: r.name.trim(), price: Number(r.price), cost: Math.round(Number(r.price) * 0.5), category: "Menu", unit: "piece", variants: [], recipe: [], active: true, aliases: [r.name.trim().toLowerCase(), ...r.aliases.split(",").map((a) => a.trim().toLowerCase()).filter(Boolean)] });
    }
    setStep(3);
  };
  return (
    <>
      <PageHeader kicker="Get started" title="Set up your ledger" sub="Four short steps. Most owners are taking orders in under 15 minutes.">
        <span className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-sm tabular-nums"><Timer className="size-4 text-primary" /> {mins}:{String(secs).padStart(2, "0")} <span className="text-muted-foreground">/ 15:00</span></span>
      </PageHeader>
      <ol className="mb-5 grid gap-2 sm:grid-cols-4">
        {steps.map((t, i) => (
          <li key={t}><button type="button" onClick={() => setStep(i)} className={cn("flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm", i === step ? "border-primary bg-accent font-semibold" : "border-border bg-card")}>
            <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold", i < step ? "bg-sage text-paper" : i === step ? "bg-primary text-primary-foreground" : "bg-muted")}>{i < step ? <Check className="size-3.5" /> : i + 1}</span>{t}
          </button></li>
        ))}
      </ol>
      {step === 0 ? (
        <Paper title="What kind of business is it?">
          <div className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(BUSINESSES) as BizType[]).map((b) => (
              <button key={b} type="button" aria-pressed={b === biz} onClick={() => setBiz(b)} className={cn("rounded-lg border p-4 text-left", b === biz ? "border-primary bg-accent" : "border-border hover:bg-accent/60")}>
                <span className="text-primary [&_svg]:size-6">{ICON[b]}</span>
                <span className="mt-2 block font-display text-lg font-semibold">{BUSINESSES[b].kind}</span>
                <span className="block text-sm text-muted-foreground">{b === "general" ? "Any shop or service" : b === "home_bakery" ? "Cakes, advances, pickup slots" : "Dine-in, waiter screen, table timers"}</span>
              </button>
            ))}
          </div>
          <Button className="mt-4" onClick={() => setStep(1)}>Continue</Button>
        </Paper>
      ) : step === 1 ? (
        <Paper title="Who should Copilot contact?">
          <div className="grid max-w-lg gap-3 text-sm">
            <label className="grid gap-1.5"><span className="font-medium">Your WhatsApp (alerts and the daily summary)</span><input value={owner} onChange={(e) => setOwner(e.target.value)} maxLength={20} className={field} /></label>
            <label className="grid gap-1.5"><span className="font-medium">Rider's WhatsApp</span><input value={rider} onChange={(e) => setRider(e.target.value)} maxLength={20} className={field} /></label>
            <label className="grid gap-1.5"><span className="font-medium">How many orders can you handle a day?</span><input type="number" min={1} max={500} value={cap} onChange={(e) => setCap(Number(e.target.value))} className={field} /></label>
          </div>
          <Button className="mt-4" onClick={() => { updateSettings({ ownerContact: owner, riderContact: rider, capacity: { ...s.settings.capacity, [biz]: Math.max(1, cap) } }); setStep(2); }}>Save and continue</Button>
        </Paper>
      ) : step === 2 ? (
        <Paper title="Add a few things you sell">
          <p className="mb-3 text-sm text-muted-foreground">Add the names customers actually type, in any script: e.g. “karahi, کڑاہی”. You already have {allProducts.length} products; you can add more later in Products &amp; recipes.</p>
          <div className="grid gap-2">
            {rows.map((r, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1.2fr)_7rem_minmax(0,1.5fr)]">
                <input aria-label={`Product ${i + 1} name`} placeholder="Name, e.g. Chicken karahi" value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={field} />
                <input aria-label={`Product ${i + 1} price`} placeholder="Price Rs" type="number" min={0} value={r.price} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} className={field} />
                <input aria-label={`Product ${i + 1} other names`} dir="auto" placeholder="Other names, comma separated" value={r.aliases} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, aliases: e.target.value } : x)))} className={field} />
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <Button onClick={saveProducts}>Save products</Button>
            <Button variant="ghost" onClick={() => setStep(3)}>Skip</Button>
            <Button asChild variant="outline"><Link to="/app/catalog">Open Products &amp; recipes</Link></Button>
          </div>
        </Paper>
      ) : (
        <Paper title="Send yourself a test order">
          <p className="text-sm">Open the chat simulator and type the way a customer would, e.g. <span className="hand text-xl">“2 {allProducts[0]?.name.toLowerCase() ?? "items"} kal shaam 5 baje tak, pickup”</span>. When you say “ha”, the order appears on your board.</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button asChild><Link to="/app/simulator"><MonitorSmartphone /> Open the chat simulator</Link></Button>
            <Button asChild variant="outline"><Link to="/app/orders">Order board</Link></Button>
            <Stamp tone={mins < 15 ? "sage" : "primary"}>{mins < 15 ? `Done in ${mins}:${String(secs).padStart(2, "0")}` : "Over 15 minutes"}</Stamp>
          </div>
        </Paper>
      )}
    </>
  );
}
