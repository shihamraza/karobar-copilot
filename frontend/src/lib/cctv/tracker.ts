// Anonymous person tracker for the live camera: greedy IoU matching, no library, no appearance features.
// Track numbers (#1, #2…) only say "the same box as a moment ago"; they never identify anyone and reset
// when the camera stops (FR-RST-11).
import { centre, type Box } from "./types";

export type Track = {
  id: number; box: Box; /** Velocity of the box in percent per update, for predicting through crossings. */ v: { x: number; y: number }; hits: number; misses: number; firstSeen: number; lastSeen: number;
  /** Confirmed after CONFIRM_HITS matches, so a one-frame false positive never counts. */
  confirmed: boolean;
};

export const IOU_MIN = 0.3;
export const CONFIRM_HITS = 3;
export const MAX_MISSES = 15; // ~2 s at 8 fps: someone briefly blocked keeps their number
const ALPHA = 0.5; // EMA smoothing of the box
// Fallback for fast movers: no overlap but the centre moved less than this (percent of the frame).
const NEAR = 12;

export function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}
const dist = (a: Box, b: Box) => { const p = centre(a), q = centre(b); return Math.hypot(p.cx - q.cx, p.cy - q.cy); };
const ema = (a: Box, b: Box): Box => ({
  x: a.x + ALPHA * (b.x - a.x), y: a.y + ALPHA * (b.y - a.y), w: a.w + ALPHA * (b.w - a.w), h: a.h + ALPHA * (b.h - a.h), score: b.score,
});

/** Where a track's box should be now, if it kept moving the same way. */
const predict = (t: Track): Box => ({ ...t.box, x: t.box.x + t.v.x * (t.misses + 1), y: t.box.y + t.v.y * (t.misses + 1) });

export class Tracker {
  private tracks: Track[] = [];
  private next = 1;

  /** Feed one frame's detections; returns all live tracks (confirmed or not). */
  update(boxes: Box[], now: number): Track[] {
    // Score every (track, box) pair: IoU first, centroid distance breaks ties and rescues fast movers.
    const pairs: { t: number; b: number; iou: number; d: number }[] = [];
    const preds = this.tracks.map(predict);
    this.tracks.forEach((_t, ti) => boxes.forEach((b, bi) => {
      const pb = preds[ti]!;
      const o = iou(pb, b), d = dist(pb, b);
      if (o >= IOU_MIN || d < NEAR) pairs.push({ t: ti, b: bi, iou: o, d });
    }));
    pairs.sort((p, q) => q.iou - p.iou || p.d - q.d);
    const usedT = new Set<number>(), usedB = new Set<number>();
    for (const p of pairs) {
      if (usedT.has(p.t) || usedB.has(p.b)) continue;
      usedT.add(p.t); usedB.add(p.b);
      const t = this.tracks[p.t]!;
      const b = boxes[p.b]!, pb = preds[p.t]!;
      const steps = t.misses + 1;
      t.v = { x: t.v.x + ALPHA * ((b.x - t.box.x) / steps - t.v.x), y: t.v.y + ALPHA * ((b.y - t.box.y) / steps - t.v.y) };
      t.box = ema(pb, b);
      t.hits += 1; t.misses = 0; t.lastSeen = now;
      if (t.hits >= CONFIRM_HITS) t.confirmed = true;
    }
    this.tracks.forEach((t, i) => { if (!usedT.has(i)) t.misses += 1; });
    this.tracks = this.tracks.filter((t) => t.misses <= MAX_MISSES);
    boxes.forEach((b, i) => {
      if (usedB.has(i)) return;
      this.tracks.push({ id: this.next++, box: { ...b }, v: { x: 0, y: 0 }, hits: 1, misses: 0, firstSeen: now, lastSeen: now, confirmed: false });
    });
    return this.list();
  }

  list(): Track[] { return this.tracks.map((t) => ({ ...t, box: { ...t.box }, v: { ...t.v } })); }
  /** Confirmed tracks seen recently: what occupancy counts. */
  confirmed(): Track[] { return this.list().filter((t) => t.confirmed); }
  reset() { this.tracks = []; this.next = 1; }
}
