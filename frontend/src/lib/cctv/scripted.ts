import type { Box } from "./types";

/**
 * Scripted demo (AC-9) and the `?detector=fake` engine for tests: a staged person walks in and sits at
 * table 2, a second guest joins table 1 later. `t` is seconds since the camera started.
 */
export function scripted(t: number): Box[] {
  const out: Box[] = [];
  if (t >= 4) out.push(t < 7 ? { x: 70 - (t - 4) * 9, y: 40, w: 8, h: 30, score: 0.93 } : { x: 37, y: 52, w: 8, h: 26, score: 0.96 });
  if (t >= 40) out.push({ x: 12, y: 55, w: 8, h: 25, score: 0.91 });
  return out;
}
