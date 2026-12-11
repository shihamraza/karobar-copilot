// Chooses where screens get their data: the FastAPI backend (default) or the in-browser demo store.
// VITE_DATA_SOURCE=api|mock. In api mode, if /api/health doesn't answer at startup we fall back to the
// demo store and show a banner, so the demo never dies on stage (AC-10, NFR-REL-1). build:demo forces mock.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { health } from "./api";
import { ApiStoreProvider } from "./api-store";
import { session } from "./auth";
import { DEMO_NOW } from "./demo-data";
import { StoreProvider } from "./store";

type Health = { aws_mock: boolean; whatsapp_enabled: boolean; bedrock_available: boolean; business_type: string };
type Source = { mode: "api" | "mock"; fallback: boolean; health: Health | null; retry: () => void };
const Ctx = createContext<Source>({ mode: "mock", fallback: false, health: null, retry: () => undefined });
export const useDataSource = () => useContext(Ctx);

const wanted = (): "api" | "mock" => {
  if (import.meta.env.MODE === "demo") return "mock";
  return (import.meta.env["VITE_DATA_SOURCE"] as string | undefined) === "mock" ? "mock" : "api";
};

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ mode: "api" | "mock" | "checking"; fallback: boolean; health: Health | null }>({ mode: wanted() === "api" ? "checking" : "mock", fallback: false, health: null });
  const [authed, setAuthed] = useState(() => Boolean(session()));
  const check = () => {
    if (wanted() !== "api") return;
    health().then((h) => setState({ mode: "api", fallback: false, health: h })).catch(() => setState({ mode: "mock", fallback: true, health: null }));
  };
  useEffect(check, []);
  useEffect(() => {
    const on = () => setAuthed(Boolean(session()));
    window.addEventListener("kc-auth", on);
    return () => window.removeEventListener("kc-auth", on);
  }, []);
  // With the real backend, "now" is the real clock (the demo store pins it to Fri 11 Dec 18:30).
  useEffect(() => {
    if (state.mode !== "api") return;
    DEMO_NOW.setTime(Date.now());
    const t = setInterval(() => DEMO_NOW.setTime(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [state.mode]);

  if (state.mode === "checking") {
    return <div className="tex-cream grid min-h-screen place-items-center" aria-busy="true"><p className="hand animate-pulse text-3xl text-muted-foreground">Looking for the backend…</p></div>;
  }
  const value: Source = { mode: state.mode, fallback: state.fallback, health: state.health, retry: () => { setState((s) => ({ ...s, mode: "checking" })); check(); } };
  const body = state.mode === "api" ? (authed ? <ApiStoreProvider bizHint={state.health?.business_type}>{children}</ApiStoreProvider> : <StoreProvider>{children}</StoreProvider>) : <StoreProvider>{children}</StoreProvider>;
  return <Ctx.Provider value={value}>{body}</Ctx.Provider>;
}
