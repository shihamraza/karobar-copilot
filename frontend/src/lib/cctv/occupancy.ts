// Table occupancy from person counts (FR-RST-5…9). Pure functions: the camera page calls step() once
// every cctv_interval_s (NFR-PERF-5) with the number of confirmed tracks whose box centre is inside
// each zone, and acts on the returned events (seat/clear the table, ping staff, log).
//
// empty → arriving (k/N) → occupied → [attended by a staff tap] → leaving (k/N) → empty
import { centreIn, type ZoneRect } from "./types";

export type Phase = "empty" | "arriving" | "occupied" | "leaving";
export type TableWatch = {
  tableId: number; phase: Phase; k: number; guests: number;
  seatedAt: number | null; attendedBy: string | null; attendedAfterS: number | null;
  staffPings: number; lastPingAt: number | null; ownerAlerted: boolean;
};
export type EventKind = "arriving" | "occupied" | "staff_ping" | "owner_alert" | "attended" | "leaving" | "back" | "closed";
export type WatchEvent = { at: number; tableId: number; kind: EventKind; guests: number; waiter?: string; waitedS?: number };
export type Rules = {
  /** cctv_debounce_n: checks in a row before occupied / empty. */
  n: number;
  /** New setting: ping the waiter screen after this long with nobody attending. */
  staffPingAfterS: number;
  /** attend_threshold_s (FR-RST-8): owner alert. */
  ownerAfterS: number;
  /** Gentle repeat of the staff ping until someone taps. */
  repeatS: number;
};

export const DEFAULT_RULES: Rules = { n: 3, staffPingAfterS: 60, ownerAfterS: 180, repeatS: 30 };
export const DEMO_RULES: Pick<Rules, "staffPingAfterS" | "ownerAfterS"> = { staffPingAfterS: 20, ownerAfterS: 45 };

export function fresh(tableId: number): TableWatch {
  return { tableId, phase: "empty", k: 0, guests: 0, seatedAt: null, attendedBy: null, attendedAfterS: null, staffPings: 0, lastPingAt: null, ownerAlerted: false };
}

/** Start watching a table that may already be seated in the store (so an empty zone can close it). */
export function fromTable(t: { id: number; seatedAt: number | null; attendedBy: string | null; attendedAfterSecs: number | null }): TableWatch {
  if (t.seatedAt === null) return fresh(t.id);
  return { ...fresh(t.id), phase: "occupied", guests: 1, seatedAt: t.seatedAt, attendedBy: t.attendedBy, attendedAfterS: t.attendedAfterSecs };
}

/** People per zone from track boxes (centre-in-zone, FR-RST-5). */
export function countPerZone(boxes: { x: number; y: number; w: number; h: number }[], zones: ZoneRect[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const z of zones) m.set(z.tableId, boxes.filter((b) => centreIn(b, z)).length);
  return m;
}

export const waitedS = (w: TableWatch, now: number) => (w.seatedAt === null ? 0 : Math.max(0, Math.floor((now - w.seatedAt) / 1000)));

/** One check for one table. */
export function step(prev: TableWatch, count: number, now: number, rules: Rules): { next: TableWatch; events: WatchEvent[] } {
  const ev: WatchEvent[] = [];
  const emit = (kind: EventKind, w: TableWatch, extra: Partial<WatchEvent> = {}) => ev.push({ at: now, tableId: w.tableId, kind, guests: w.guests, ...extra });
  let w: TableWatch = { ...prev };
  const n = Math.max(1, rules.n);

  switch (w.phase) {
    case "empty":
    case "arriving":
      if (count > 0) {
        w.k = w.phase === "empty" ? 1 : w.k + 1;
        w.guests = count;
        if (w.k >= n) {
          w = { ...fresh(w.tableId), phase: "occupied", guests: count, seatedAt: now };
          emit("occupied", w);
        } else {
          if (w.phase === "empty") { w.phase = "arriving"; emit("arriving", w); }
        }
      } else if (w.phase === "arriving") {
        w = fresh(w.tableId);
      }
      break;
    case "occupied":
      if (count > 0) { w.guests = count; w.k = 0; }
      else {
        w.phase = "leaving"; w.k = 1;
        emit("leaving", w);
        if (n <= 1) { emit("closed", w, { waitedS: waitedS(w, now) }); w = fresh(w.tableId); }
      }
      break;
    case "leaving":
      if (count > 0) { w.phase = "occupied"; w.k = 0; w.guests = count; emit("back", w); }
      else {
        w.k += 1;
        if (w.k >= n) { emit("closed", w, { waitedS: waitedS(w, now) }); w = fresh(w.tableId); }
      }
      break;
  }

  // Timers run while the table is seated and nobody has tapped (FR-RST-6, FR-RST-8).
  if (w.seatedAt !== null && !w.attendedBy) {
    const s = waitedS(w, now);
    if (s >= rules.staffPingAfterS && (w.lastPingAt === null || now - w.lastPingAt >= rules.repeatS * 1000)) {
      w.staffPings += 1; w.lastPingAt = now;
      emit("staff_ping", w, { waitedS: s });
    }
    if (s >= rules.ownerAfterS && !w.ownerAlerted) {
      w.ownerAlerted = true;
      emit("owner_alert", w, { waitedS: s });
    }
  }
  return { next: w, events: ev };
}

/** A staff tap on "I'm on it" (FR-RST-7): stops the timer and records who and how long. */
export function attend(prev: TableWatch, waiter: string, now: number): { next: TableWatch; events: WatchEvent[] } {
  if (prev.seatedAt === null || prev.attendedBy) return { next: prev, events: [] };
  const s = waitedS(prev, now);
  const next = { ...prev, attendedBy: waiter, attendedAfterS: s };
  return { next, events: [{ at: now, tableId: prev.tableId, kind: "attended", guests: prev.guests, waiter, waitedS: s }] };
}
