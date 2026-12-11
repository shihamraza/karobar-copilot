import { useEffect, useState } from "react";

import { STAFF } from "./demo-data";
import type { AttendLog } from "./store";

export const mmss = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;

/** Re-renders every second so table timers tick. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

/** FR-RST-10: average time to attend per waiter, seeded history plus this session's taps. */
export function staffStats(log: AttendLog[]) {
  return STAFF.map((w) => {
    const mine = log.filter((l) => l.waiter === w.name);
    const total = w.avgSecs * w.attended + mine.reduce((a, l) => a + l.secs, 0);
    const count = w.attended + mine.length;
    return { name: w.name, avg: Math.round(total / count), attended: count, today: mine.length };
  });
}

// One shared set so the owner floor page and the waiter screen never ping twice for the same wait.
const pinged = new Set<number>();
/** FR-RST-8: ping the owner once when a seated table waits past the threshold. */
export function useLateTablePings(
  tables: { id: number; seatedAt: number | null; attendedBy: string | null }[],
  thresholdMin: number,
  now: number,
  ping: (text: string) => void,
) {
  useEffect(() => {
    for (const t of tables) {
      if (t.seatedAt === null || t.attendedBy) { pinged.delete(t.id); continue; }
      if ((now - t.seatedAt) / 1000 > thresholdMin * 60 && !pinged.has(t.id)) {
        pinged.add(t.id);
        ping(`Table ${t.id} has waited over ${thresholdMin} minutes with no waiter.`);
      }
    }
  }, [now, tables, thresholdMin]); // eslint-disable-line react-hooks/exhaustive-deps
}
