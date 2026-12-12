// Settings owned by the CCTV module (kept here so removing the module removes them too).
// Per device; only numbers and switches, never frames.
import { useEffect, useState } from "react";

export type CctvSettings = { intervalS: number; debounceN: number; staffPingAfterS: number; demoTimings: boolean };
const KEY = "kc-cctv-settings-v1";
export const DEFAULTS: CctvSettings = { intervalS: 2, debounceN: 3, staffPingAfterS: 60, demoTimings: false };

function load(): CctvSettings {
  try { const raw = window.localStorage.getItem(KEY); return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<CctvSettings>) } : DEFAULTS; } catch { return DEFAULTS; }
}

export function useCctvSettings(): [CctvSettings, (p: Partial<CctvSettings>) => void] {
  const [s, set] = useState<CctvSettings>(load);
  useEffect(() => { try { window.localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked */ } }, [s]);
  return [s, (p) => set((cur) => ({ ...cur, ...p }))];
}
