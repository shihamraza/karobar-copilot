// Single owner PIN and a staff PIN for the waiter screen (FR-SEC-1, FR-SEC-2).
// Mock mode checks the demo PINs locally; with the backend, POST /api/auth/login returns the token kept here.
export type Role = "owner" | "staff";
export type Session = { role: Role; token: string; name?: string };
const KEY = "kc-session";
let memory: Session | null = null;
export const DEMO_PINS: Record<Role, string> = { owner: "1234", staff: "0000" };

export function session(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : memory;
  } catch {
    return memory;
  }
}
const announce = () => { try { window.dispatchEvent(new Event("kc-auth")); } catch { /* ignore */ } };
/** Real backend login: POST /api/auth/login, keep the bearer token. */
export function saveSession(role: Role, token: string) {
  memory = { role, token };
  try { window.sessionStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* ignore */ }
  announce();
}
export function login(pin: string, role: Role): boolean {
  if (pin !== DEMO_PINS[role]) return false;
  memory = { role, token: `demo-${role}` };
  announce();
  try { window.sessionStorage.setItem(KEY, JSON.stringify({ role, token: `demo-${role}` })); } catch { /* storage blocked: stay in memory */ }
  return true;
}
export function logout() {
  memory = null;
  announce();
  try { window.sessionStorage.removeItem(KEY); } catch { /* ignore */ }
}

/** The staff member on this device (picked after the staff PIN). */
export function setStaffName(name: string) {
  const cur = session();
  if (!cur) return;
  memory = { ...cur, name };
  try { window.sessionStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* ignore */ }
}
