import { describe, expect, it } from "vitest";

import { DEFAULT_RULES, attend, countPerZone, fresh, fromTable, step, type Rules, type TableWatch, type WatchEvent } from "./occupancy";

const rules: Rules = { ...DEFAULT_RULES, n: 3, staffPingAfterS: 20, ownerAfterS: 45, repeatS: 30 };
const S = 1000;

/** Run checks every 2 s with the given counts; returns the final state and all events. */
function run(counts: number[], start: TableWatch = fresh(7), t0 = 0) {
  let w = start;
  const events: WatchEvent[] = [];
  counts.forEach((c, i) => { const r = step(w, c, t0 + i * 2 * S, rules); w = r.next; events.push(...r.events); });
  return { w, events, kinds: events.map((e) => e.kind) };
}

describe("occupancy", () => {
  it("counts box centres inside zones", () => {
    const m = countPerZone([{ x: 10, y: 10, w: 10, h: 10 }, { x: 50, y: 50, w: 10, h: 10 }], [{ tableId: 1, x: 0, y: 0, w: 30, h: 30 }, { tableId: 2, x: 80, y: 80, w: 10, h: 10 }]);
    expect(m.get(1)).toBe(1);
    expect(m.get(2)).toBe(0);
  });

  it("becomes occupied only after N checks in a row (FR-RST-5)", () => {
    const a = run([1, 1]);
    expect(a.w.phase).toBe("arriving");
    expect(a.w.k).toBe(2);
    expect(a.kinds).toEqual(["arriving"]);
    const b = run([1, 1, 3]);
    expect(b.w.phase).toBe("occupied");
    expect(b.w.guests).toBe(3);
    expect(b.w.seatedAt).toBe(4 * S);
    expect(b.kinds).toEqual(["arriving", "occupied"]);
  });

  it("a gap while arriving starts the count again", () => {
    const r = run([1, 1, 0, 1, 1]);
    expect(r.w.phase).toBe("arriving");
    expect(r.w.k).toBe(2);
  });

  it("pings staff at the ping time, repeats every 30 s, alerts the owner once (FR-RST-8)", () => {
    // occupied at t=4 s; then 30 more checks (60 s)
    const r = run([1, 1, 1, ...Array(30).fill(1)]);
    const pings = r.events.filter((e) => e.kind === "staff_ping");
    expect(pings.map((e) => e.waitedS)).toEqual([20, 50]);
    expect(r.events.filter((e) => e.kind === "owner_alert").map((e) => e.waitedS)).toEqual([46]);
  });

  it("a staff tap stops the timer and records the waiter (FR-RST-7)", () => {
    let { w } = run([1, 1, 1, 1, 1, 1]); // occupied at 4 s, now at 10 s
    const a = attend(w, "Rubina", 16 * S);
    w = a.next;
    expect(a.events[0]).toMatchObject({ kind: "attended", waiter: "Rubina", waitedS: 12 });
    expect(attend(w, "Asif", 20 * S).events).toEqual([]); // second tap ignored
    let pinged = false;
    for (let t = 18; t < 120; t += 2) { const r = step(w, 1, t * S, rules); w = r.next; if (r.events.length) pinged = true; }
    expect(pinged).toBe(false);
  });

  it("closes the session after N empty checks (FR-RST-9), and someone coming back cancels leaving", () => {
    const back = run([1, 1, 1, 2, 0, 0, 2]);
    expect(back.w.phase).toBe("occupied");
    expect(back.kinds).toEqual(["arriving", "occupied", "leaving", "back"]);
    const gone = run([1, 1, 1, 2, 0, 0, 0]);
    expect(gone.w.phase).toBe("empty");
    expect(gone.w.seatedAt).toBeNull();
    expect(gone.kinds.at(-1)).toBe("closed");
  });

  it("starts from a table already seated in the store", () => {
    const w = fromTable({ id: 1, seatedAt: 0, attendedBy: null, attendedAfterSecs: null });
    expect(w.phase).toBe("occupied");
    expect(run([0, 0, 0], w, 2 * S).w.phase).toBe("empty");
  });
});
