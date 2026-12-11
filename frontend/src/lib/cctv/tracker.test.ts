import { describe, expect, it } from "vitest";

import { CONFIRM_HITS, MAX_MISSES, Tracker, iou } from "./tracker";
import type { Box } from "./types";

const box = (x: number, y = 40, w = 10, h = 30): Box => ({ x, y, w, h, score: 0.9 });

describe("tracker", () => {
  it("computes IoU", () => {
    expect(iou(box(0), box(0))).toBeCloseTo(1);
    expect(iou(box(0), box(50))).toBe(0);
    expect(iou(box(0), box(5))).toBeCloseTo(1 / 3);
  });

  it("confirms a track only after several hits", () => {
    const tr = new Tracker();
    for (let i = 0; i < CONFIRM_HITS - 1; i++) tr.update([box(20)], i);
    expect(tr.confirmed()).toHaveLength(0);
    tr.update([box(20)], 10);
    expect(tr.confirmed().map((t) => t.id)).toEqual([1]);
  });

  it("keeps IDs when two people walk past each other", () => {
    const tr = new Tracker();
    // A walks right from x=10, B walks left from x=70, 2% per frame; they cross around x=40.
    let ids: Record<string, number> = {};
    for (let f = 0; f <= 30; f++) {
      const a = box(10 + f * 2, 40), b = box(70 - f * 2, 45);
      const out = tr.update(f % 2 ? [b, a] : [a, b], f);
      if (f === 0) ids = { a: out[0]!.id, b: out[1]!.id };
    }
    const final = tr.list();
    const right = final.find((t) => t.box.x > 50)!; // A ended at x=70
    const left = final.find((t) => t.box.x < 30)!; // B ended at x=10
    expect(final).toHaveLength(2);
    expect(right.id).toBe(ids["a"]);
    expect(left.id).toBe(ids["b"]);
  });

  it("keeps the ID through a brief occlusion", () => {
    const tr = new Tracker();
    for (let f = 0; f < 5; f++) tr.update([box(30)], f);
    for (let f = 5; f < 5 + MAX_MISSES - 2; f++) tr.update([], f); // hidden for ~1.5 s
    const out = tr.update([box(31)], 30);
    expect(out).toHaveLength(1);
    expect(out[0]!.id).toBe(1);
  });

  it("drops a track after too many misses and gives a new person a new ID", () => {
    const tr = new Tracker();
    for (let f = 0; f < 5; f++) tr.update([box(30)], f);
    for (let f = 0; f <= MAX_MISSES; f++) tr.update([], 10 + f);
    expect(tr.list()).toHaveLength(0);
    const out = tr.update([box(30)], 100);
    expect(out[0]!.id).toBe(2);
  });

  it("gives a newcomer a new ID while the first keeps theirs", () => {
    const tr = new Tracker();
    for (let f = 0; f < 5; f++) tr.update([box(20)], f);
    const out = tr.update([box(20), box(70)], 6);
    expect(out.map((t) => t.id).sort()).toEqual([1, 2]);
  });

  it("reset() starts numbering again", () => {
    const tr = new Tracker();
    tr.update([box(20)], 0);
    tr.reset();
    expect(tr.update([box(60)], 1)[0]!.id).toBe(1);
  });
});
