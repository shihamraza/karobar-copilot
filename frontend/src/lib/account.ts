/** Mock owner accounts (demo only). Sign-up and email/password login are simulated in the browser:
 * the account is kept in localStorage and the real backend session is opened with the demo owner PIN.
 * Swap for a real auth endpoint later; nothing here is sent anywhere except the PIN login. */
import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { DEMO_PINS, login, saveSession } from "@/lib/auth";
import type { BizType } from "@/lib/demo-data";

export type Account = { username: string; businessName: string; email: string; biz: BizType; createdAt: string; passwordHash?: string; demo?: boolean };

/** Ready-made demo accounts, one per business type, each opening that type's 60-day demo data.
 *  The password is public on purpose (shown on the login page for judges). */
export const DEMO_PASSWORD = "demo1234";
export const DEMO_ACCOUNTS: Account[] = [
  { username: "Ayesha Demo", businessName: "Meethi Bakery (Demo)", email: "bakery@demo.karobar", biz: "home_bakery", createdAt: "2026-12-01T00:00:00Z", demo: true },
  { username: "Kamran Demo", businessName: "Karahi Corner (Demo)", email: "restaurant@demo.karobar", biz: "restaurant", createdAt: "2026-12-01T00:00:00Z", demo: true },
  { username: "Noor Demo", businessName: "Noor General Store (Demo)", email: "store@demo.karobar", biz: "general", createdAt: "2026-12-01T00:00:00Z", demo: true },
];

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
const KEY = "karobar.account"; // the account currently signed in
const LIST_KEY = "karobar.accounts"; // every account signed up in this browser
const BACKEND_OWNER_PIN = "1234"; // demo backend owner PIN (backend .env default)

export function getAccount(): Account | null {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}

function signedUp(): Account[] {
  try {
    const list = JSON.parse(localStorage.getItem(LIST_KEY) || "[]") as Account[];
    const cur = getAccount(); // accounts made before the list existed
    return cur && !cur.demo && !list.some((a) => a.email === cur.email) ? [...list, cur] : list;
  } catch { return []; }
}

/** Finds an account by email: the demo accounts first, then ones signed up in this browser. */
export function findAccount(email: string): Account | undefined {
  const e = email.trim().toLowerCase();
  return DEMO_ACCOUNTS.find((a) => a.email === e) ?? signedUp().find((a) => a.email === e);
}

export async function checkPassword(a: Account, email: string, password: string): Promise<boolean> {
  if (a.demo) return password === DEMO_PASSWORD;
  if (!a.passwordHash) return password.length >= 8; // accounts made before passwords were checked
  return a.passwordHash === (await hashPassword(email, password));
}

const listeners = new Set<() => void>();
/** Signs this account in on this browser (and remembers a newly signed-up one). */
export function saveAccount(a: Account) {
  localStorage.setItem(KEY, JSON.stringify(a));
  if (!a.demo) localStorage.setItem(LIST_KEY, JSON.stringify([...signedUp().filter((x) => x.email !== a.email), a]));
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

/** Loads the account's business on the backend: a demo account gets its type's demo data;
 *  a new account gets a clean sheet (an empty business of its type, under its name). */
export async function provisionBusiness(mode: "api" | "mock", a: Account): Promise<void> {
  if (mode === "mock") return;
  if (a.demo) await api.resetDemo(a.biz);
  else await api.resetDemo(a.biz, { clean: true, name: a.businessName });
}

/** On login: if the backend is holding another business (type or name differ), load this account's.
 *  The backend keeps one business at a time, so switching accounts reloads. */
export async function syncBusiness(mode: "api" | "mock", a: Account): Promise<void> {
  if (mode === "mock") return;
  const s = (await api.settings()) as { type?: string; name?: string };
  if (s.type !== a.biz || s.name !== a.businessName) await provisionBusiness(mode, a);
}

/** The account's business name, if the account is for this business type. */
export function accountNameFor(biz: BizType): string | undefined {
  const a = getAccount();
  return a && a.biz === biz ? a.businessName : undefined;
}
