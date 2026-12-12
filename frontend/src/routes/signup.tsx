import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CakeSlice, Check, Loader2, Store, UtensilsCrossed } from "lucide-react";

import { Logo } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { openOwnerSession, provisionBusiness, saveAccount } from "@/lib/account";
import { useDataSource } from "@/lib/data-source";
import { useStore } from "@/lib/store";
import { findAccount, hashPassword } from "@/lib/account";
import type { BizType } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/signup")({
  head: () => ({ meta: [{ title: "Create your account — Karobar Copilot" }] }),
  component: SignupPage,
});

const TYPES: { id: BizType; title: string; blurb: string; features: string; icon: ReactNode; soon?: boolean }[] = [
  { id: "home_bakery", title: "Home bakery", blurb: "Custom cakes, tea-time boxes, advance payments", features: "Cake details, reference photos, pickup slots, daily capacity", icon: <CakeSlice /> },
  { id: "restaurant", title: "Restaurant", blurb: "Dine-in, takeaway and delivery", features: "Tables, reservations, kitchen screen, waiter alerts", icon: <UtensilsCrossed /> },
  { id: "general", title: "General store", blurb: "Kiryana, household and everyday goods", features: "Orders, stock per item, delivery, udhaar (credit) tracking", icon: <Store /> },
];

function SignupPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const store = useStore();
  const { mode } = useDataSource();
  const [step, setStep] = useState<1 | 2>(1);
  const [biz, setBiz] = useState<BizType | null>(null);
  const [f, setF] = useState({ username: "", businessName: "", email: "", password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setError(""); setF({ ...f, [k]: e.target.value }); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!biz) return;
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return setError("Enter a valid email address.");
    if (f.password.length < 8) return setError("Password needs at least 8 characters.");
    if (f.password !== f.confirm) return setError("Passwords don't match.");
    if (findAccount(f.email)) return setError("An account with this email already exists. Log in instead.");
    const account = { username: f.username.trim(), businessName: f.businessName.trim(), email: f.email.trim().toLowerCase(), biz, createdAt: new Date().toISOString(), passwordHash: await hashPassword(f.email, f.password) };
    setBusy(true);
    try {
      await openOwnerSession(mode);
      await provisionBusiness(mode, account);
      saveAccount(account);
      if (mode === "mock" && store.biz !== biz) store.setBiz(biz);
      qc.clear(); // drop the previous business's cached data so the dashboard never flashes it
      void navigate({ to: mode === "api" ? "/app/setup" : "/app" }); // a clean sheet starts with the setup wizard
    } catch {
      setError("Couldn't reach the server. Is the backend running?");
    } finally { setBusy(false); }
  };

  return (
    <main className="tex-kraft grid min-h-screen place-items-center px-4 py-10">
      <div className="paper-card deckle w-full max-w-xl p-7 shadow-[var(--shadow-lift)]">
        <Link to="/" className="flex items-center gap-2.5 font-display text-lg font-semibold"><Logo /> Karobar Copilot</Link>
        <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Step {step} of 2</p>
        <h1 className="font-display text-3xl font-semibold">{step === 1 ? "What kind of business do you run?" : "Create your account"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{step === 1 ? "We'll set up only the tools your business needs." : `Setting up a ${TYPES.find((t) => t.id === biz)?.title.toLowerCase()}.`}</p>

        {step === 1 ? (
          <>
            <div className="mt-5 grid gap-3" role="radiogroup" aria-label="Business type">
              {TYPES.map((t) => (
                <button key={t.id} type="button" role="radio" aria-checked={biz === t.id} disabled={t.soon} onClick={() => setBiz(t.id)}
                  className={cn("flex items-start gap-4 rounded-xl border bg-card p-4 text-left transition-colors", biz === t.id ? "border-primary ring-2 ring-primary/30" : "border-border hover:bg-accent", t.soon && "cursor-not-allowed opacity-55 hover:bg-card")}>
                  <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-muted text-primary [&_svg]:size-5">{t.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-lg font-semibold">{t.title}{t.soon ? <span className="ml-2 align-middle text-xs font-medium text-muted-foreground">Coming soon</span> : null}</span>
                    <span className="block text-sm text-muted-foreground">{t.blurb}</span>
                    {!t.soon ? <span className="mt-1 block text-xs text-foreground/75">{t.features}</span> : null}
                  </span>
                  {biz === t.id ? <Check className="mt-1 size-5 text-primary" /> : null}
                </button>
              ))}
            </div>
            <div className="mt-6 flex items-center justify-between">
              <Link to="/login" className="text-sm text-muted-foreground hover:text-foreground">Already have an account? <span className="font-medium text-primary">Log in</span></Link>
              <Button disabled={!biz} onClick={() => setStep(2)}>Continue <ArrowRight /></Button>
            </div>
          </>
        ) : (
          <form className="mt-5 grid gap-4" onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" id="username"><input id="username" required autoComplete="name" value={f.username} onChange={set("username")} className={INPUT} placeholder="Ayesha Khan" /></Field>
              <Field label="Business name" id="businessName"><input id="businessName" required value={f.businessName} onChange={set("businessName")} className={INPUT} placeholder={biz === "restaurant" ? "Karahi Corner" : biz === "general" ? "Noor General Store" : "Meetha Ghar Bakes"} /></Field>
            </div>
            <Field label="Email" id="email"><input id="email" type="email" required autoComplete="email" value={f.email} onChange={set("email")} className={INPUT} placeholder="you@example.com" /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Password" id="password"><input id="password" type="password" required autoComplete="new-password" value={f.password} onChange={set("password")} className={INPUT} placeholder="At least 8 characters" /></Field>
              <Field label="Confirm password" id="confirm"><input id="confirm" type="password" required autoComplete="new-password" value={f.confirm} onChange={set("confirm")} className={INPUT} /></Field>
            </div>
            {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
            <p className="text-xs text-muted-foreground">Demo version: your account stays in this browser. Your business starts empty; to see sample data, log in with a demo account.</p>
            <div className="flex items-center justify-between">
              <Button type="button" variant="ghost" onClick={() => setStep(1)}><ArrowLeft /> Back</Button>
              <Button type="submit" disabled={busy}>{busy ? <><Loader2 className="animate-spin" /> Setting up your ledger…</> : <>Create account <ArrowRight /></>}</Button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}

const INPUT = "h-11 w-full rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <label htmlFor={id} className="grid gap-1.5 text-sm font-medium">{label}{children}</label>;
}
