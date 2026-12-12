/** Mock owner accounts (demo only). Sign-up and email/password login are simulated in the browser:
 * the account is kept in localStorage and the real backend session is opened with the demo owner PIN.
 * Swap for a real auth endpoint later; nothing here is sent anywhere except the PIN login. */
import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { DEMO_PINS, login, saveSession } from "@/lib/auth";
import type { BizType } from "@/lib/demo-data";

export type Account = { username: string; businessName: string; email: string; biz: BizType; createdAt: string; passwordHash?: string };

/** Demo-only password check: keeps a salted SHA-256 hash in the browser, never the password itself. */
export async function hashPassword(email: string, password: string): Promise<string> {
  const text = `karobar-demo:${email.trim().toLowerCase()}:${password}`;
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  let h = 5381; // non-secure-context fallback (plain http on a LAN address): still never stores the password
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `djb2:${(h >>> 0).toString(16)}`;
}
const KEY = "karobar.account";
const BACKEND_OWNER_PIN = "1234"; // demo backend owner PIN (backend .env default)

export function getAccount(): Account | null {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}

const listeners = new Set<() => void>();
export function saveAccount(a: Account) {
  localStorage.setItem(KEY, JSON.stringify(a));
  listeners.forEach((f) => f());
}

/** Re-renders when the account changes, so a new sign-up's business name shows at once. */
export function useAccountKey(): string {
  return useSyncExternalStore(
    (f) => { listeners.add(f); return () => listeners.delete(f); },
    () => (typeof window === "undefined" ? "" : localStorage.getItem(KEY) ?? ""),
    () => "",
  );
}

/** Opens an owner session: backend token in API mode, demo store login in mock mode. */
export async function openOwnerSession(mode: "api" | "mock"): Promise<void> {
  if (mode === "mock") { if (!login(DEMO_PINS.owner, "owner")) throw new Error("demo login failed"); return; }
  const r = await api.login(BACKEND_OWNER_PIN, "owner");
  saveSession("owner", r.token);
}

/** After sign-up: load the chosen business type's demo data and apply the business name. */
export async function provisionBusiness(mode: "api" | "mock", a: Account): Promise<void> {
  if (mode === "mock") return;
  await api.resetDemo(a.biz);
  await api.updateSettings({ name: a.businessName, type: a.biz });
}

/** On login: make the backend business match the account (type and name). Reloads demo data only
 *  when the type differs, e.g. someone else signed up with another type on this server. */
export async function syncBusiness(mode: "api" | "mock", a: Account): Promise<void> {
  if (mode === "mock") return;
  const s = (await api.settings()) as { type?: string; name?: string };
  if (s.type !== a.biz) return provisionBusiness(mode, a);
  if (s.name !== a.businessName) await api.updateSettings({ name: a.businessName });
}

/** The account's business name, if the account is for this business type. */
export function accountNameFor(biz: BizType): string | undefined {
  const a = getAccount();
  return a && a.biz === biz ? a.businessName : undefined;
}
