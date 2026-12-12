import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Delete, KeyRound, Loader2, Lock, LogIn } from "lucide-react";
import { z } from "zod";

import { Logo, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { DEMO_PINS, login, saveSession, type Role } from "@/lib/auth";
import { useDataSource } from "@/lib/data-source";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, checkPassword, findAccount, getAccount, openOwnerSession, saveAccount, syncBusiness } from "@/lib/account";
import { useStore } from "@/lib/store";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/login")({
  validateSearch: z.object({ role: z.enum(["owner", "staff"]).optional() }),
  head: () => ({ meta: [{ title: "Unlock the ledger — Karobar Copilot" }] }),
  component: LoginPage,
});

function LoginPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [role, setRole] = useState<Role>(search.role ?? "owner");
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const { mode } = useDataSource();
  const [busy, setBusy] = useState(false);
  const go = () => void navigate({ to: role === "owner" ? "/app" : "/staff" });
  const fail = () => { setError(true); setPin(""); };
  const submit = (value: string) => {
    if (mode === "mock") { if (login(value, role)) go(); else fail(); return; }
    setBusy(true);
    api.login(value, role).then((r) => { saveSession(role, r.token); go(); }).catch(fail).finally(() => setBusy(false));
  };
  const store = useStore();
  const qc = useQueryClient();
  const [email, setEmail] = useState(() => getAccount()?.email ?? "");
  const [password, setPassword] = useState("");
  const [ownerError, setOwnerError] = useState("");
  const ownerLogin = async (em: string, pw: string) => {
    const acct = findAccount(em);
    if (!acct || !(await checkPassword(acct, em, pw))) return setOwnerError("Email or password didn't match.");
    setBusy(true);
    try {
      await openOwnerSession(mode);
      await syncBusiness(mode, acct); // always open the account's own business type and name
      saveAccount(acct);
      if (mode === "mock" && store.biz !== acct.biz) store.setBiz(acct.biz);
      qc.clear();
      go();
    } catch { setOwnerError("Couldn't reach the server. Is the backend running?"); } finally { setBusy(false); }
  };
  const ownerSubmit = (e: React.FormEvent) => { e.preventDefault(); void ownerLogin(email, password); };
  const press = (d: string) => {
    setError(false);
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length === 4) submit(next);
  };
  return (
    <main className="tex-kraft grid min-h-screen place-items-center px-4 py-10">
      <div className="paper-card deckle w-full max-w-sm p-7 shadow-[var(--shadow-lift)]">
        <Link to="/" className="flex items-center gap-2.5 font-display text-lg font-semibold"><Logo /> Karobar Copilot</Link>
        <p className="hand mt-6 text-2xl text-primary">{role === "owner" ? "Welcome back" : "Waiter screen"}</p>
        <h1 className="font-display text-3xl font-semibold">{role === "owner" ? "Log in to your ledger" : "Unlock the ledger"}</h1>
        <div className="mt-4 flex rounded-full border border-border bg-muted p-0.5 text-sm" role="group" aria-label="Who is signing in">
          {(["owner", "staff"] as const).map((r) => (
            <button key={r} type="button" aria-pressed={role === r} onClick={() => { setRole(r); setPin(""); setError(false); }} className={cn("flex-1 rounded-full px-3 py-1.5 font-medium", role === r ? "bg-card shadow-xs" : "text-muted-foreground")}>{r === "owner" ? "Owner" : "Staff / waiter"}</button>
          ))}
        </div>
        {role === "owner" ? (
          <form className="mt-5 grid gap-4" onSubmit={ownerSubmit}>
            <label className="grid gap-1.5 text-sm font-medium" htmlFor="email">Email
              <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => { setOwnerError(""); setEmail(e.target.value); }} className="h-11 w-full rounded-md border border-input bg-card px-3 text-sm" placeholder="you@example.com" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium" htmlFor="password">Password
              <input id="password" type="password" required autoComplete="current-password" value={password} onChange={(e) => { setOwnerError(""); setPassword(e.target.value); }} className="h-11 w-full rounded-md border border-input bg-card px-3 text-sm" />
            </label>
            {ownerError ? <p className="text-sm text-destructive" role="alert">{ownerError}</p> : null}
            <Button type="submit" className="h-11" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <LogIn />} Log in</Button>
            <p className="text-center text-sm text-muted-foreground">New to Karobar Copilot? <Link to="/signup" className="font-medium text-primary">Create an account</Link></p>
            <div className="border-t border-border pt-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Or try a demo account <span className="normal-case tracking-normal">(60 days of sample data)</span></p>
              <div className="mt-2 grid gap-1.5">
                {DEMO_ACCOUNTS.map((a) => (
                  <button key={a.email} type="button" disabled={busy} onClick={() => { setEmail(a.email); setPassword(DEMO_PASSWORD); setOwnerError(""); void ownerLogin(a.email, DEMO_PASSWORD); }}
                    className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-60">
                    <span className="font-medium">{a.businessName}</span>
                    <span className="text-xs text-muted-foreground">{a.email}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Password for all three: <code>{DEMO_PASSWORD}</code></p>
            </div>
          </form>
        ) : (
        <form onSubmit={(e) => { e.preventDefault(); submit(pin); }}>
          <label className="mt-5 block text-sm font-medium" htmlFor="pin">4-digit PIN</label>
          <div className="mt-2 flex items-center gap-2">
            <Lock className="size-4 text-muted-foreground" />
            <input id="pin" inputMode="numeric" autoComplete="off" type="password" maxLength={4} value={pin} onChange={(e) => { setError(false); const v = e.target.value.replace(/\D/g, "").slice(0, 4); setPin(v); if (v.length === 4) submit(v); }} aria-invalid={error} aria-describedby="pin-hint" className={cn("h-12 w-full rounded-md border bg-card px-4 text-center font-display text-2xl tracking-[0.6em]", error ? "border-destructive" : "border-input")} />
          </div>
          {error ? <p className="mt-2 text-sm text-destructive" role="alert">That PIN didn't match. Try again.</p> : null}
          <div className="mt-4 grid grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} type="button" onClick={() => press(d)} className="h-12 rounded-md border border-border bg-paper font-display text-xl hover:bg-accent">{d}</button>)}
            <button type="button" aria-label="Delete last digit" onClick={() => setPin((p) => p.slice(0, -1))} className="grid h-12 place-items-center rounded-md border border-border bg-paper hover:bg-accent"><Delete className="size-5" /></button>
            <button type="button" onClick={() => press("0")} className="h-12 rounded-md border border-border bg-paper font-display text-xl hover:bg-accent">0</button>
            <Button type="submit" className="h-12" disabled={pin.length !== 4 || busy}><KeyRound /> Enter</Button>
          </div>
        </form>
        )}
        {role === "staff" ? <p id="pin-hint" className="mt-5 flex items-center gap-2 text-xs text-muted-foreground"><Stamp tone="mustard">Demo</Stamp> Staff PIN {mode === "api" ? "0000" : DEMO_PINS.staff}, set by the owner</p> : null}
      </div>
    </main>
  );
}
