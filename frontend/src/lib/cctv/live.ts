// The live loop: draws the frame (pixelated by default) with person boxes on a canvas, and runs the
// detector at ~8 fps on a 640×360 copy, skipping a frame while the last detection is still running.
// Frames exist only in memory, on the canvas, for the current tick. Nothing is recorded or stored.
import type { Detector } from "./detector";
import { Tracker, type Track } from "./tracker";

export const CANVAS_W = 1280;
export const CANVAS_H = 720;
const TARGET_FPS = 8;
const PIXEL = 12; // privacy view: draw at 1/12 size, scale up without smoothing

type VideoWithRVFC = HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (h: number) => void };

export type LoopOpts = {
  video: HTMLVideoElement | null;
  canvas: HTMLCanvasElement;
  detector: Detector;
  tracker: Tracker;
  privacy: () => boolean;
  onFps: (fps: number) => void;
  onError: (e: unknown) => void;
};

export function startLoop(o: LoopOpts): () => void {
  const g = o.canvas.getContext("2d");
  if (!g) throw new Error("Canvas is not available in this browser.");
  o.canvas.width = CANVAS_W; o.canvas.height = CANVAS_H;
  const small = document.createElement("canvas");
  small.width = Math.round(CANVAS_W / PIXEL); small.height = Math.round(CANVAS_H / PIXEL);
  const sg = small.getContext("2d");
  const css = getComputedStyle(document.documentElement);
  const col = (v: string, fb: string) => css.getPropertyValue(v).trim() || fb;
  const C = { box: col("--paper", "#fff"), tag: col("--sage", "#4a8"), ink: col("--espresso", "#222"), low: col("--mustard", "#eb3") };

  let alive = true, busy = false, lastDet = 0, dets = 0, fpsAt = performance.now(), errors = 0;
  let vHandle = 0, rHandle = 0;
  const v = o.video as VideoWithRVFC | null;
  const useRVFC = !!v && typeof v.requestVideoFrameCallback === "function";

  const drawTracks = (tracks: Track[]) => {
    g.lineWidth = 3;
    g.font = "600 22px ui-sans-serif, system-ui, sans-serif";
    for (const t of tracks) {
      const x = (t.box.x / 100) * CANVAS_W, y = (t.box.y / 100) * CANVAS_H, w = (t.box.w / 100) * CANVAS_W, h = (t.box.h / 100) * CANVAS_H;
      g.globalAlpha = t.confirmed ? 1 : 0.55;
      g.setLineDash(t.confirmed ? [] : [8, 6]);
      g.strokeStyle = C.box;
      g.strokeRect(x, y, w, h);
      g.setLineDash([]);
      const label = `#${t.id}`;
      const tw = g.measureText(label).width + 14;
      const ty = y >= 36 ? y - 36 : y + 4; // inside the box when it touches the top edge
      const tx = Math.max(0, x - 1.5) + (y >= 36 ? 0 : 4);
      g.fillStyle = C.tag; g.fillRect(tx, ty, Math.max(tw, 60), 30);
      g.fillStyle = C.box; g.fillText(label, tx + 7, ty + 22);
      // confidence bar under the tag
      g.fillStyle = C.ink; g.fillRect(tx, ty + 30, Math.max(tw, 60), 5);
      g.fillStyle = t.box.score >= 0.6 ? C.box : C.low; g.fillRect(tx, ty + 30, Math.max(tw, 60) * Math.min(1, t.box.score), 5);
    }
    g.globalAlpha = 1;
  };

  const tick = () => {
    if (!alive) return;
    const now = performance.now();
    g.clearRect(0, 0, CANVAS_W, CANVAS_H);
    if (v && v.readyState >= 2 && v.videoWidth) {
      if (o.privacy() && sg) {
        sg.drawImage(v, 0, 0, small.width, small.height);
        g.imageSmoothingEnabled = false;
        g.drawImage(small, 0, 0, CANVAS_W, CANVAS_H);
        g.imageSmoothingEnabled = true;
      } else g.drawImage(v, 0, 0, CANVAS_W, CANVAS_H);
    }
    if (!busy && now - lastDet >= 1000 / TARGET_FPS) {
      busy = true; lastDet = now;
      o.detector.detect(v, now)
        .then((boxes) => { if (alive) { o.tracker.update(boxes, now); dets += 1; errors = 0; } })
        .catch((e) => { errors += 1; if (errors >= 3 && alive) o.onError(e); })
        .finally(() => { busy = false; });
    }
    drawTracks(o.tracker.list());
    if (now - fpsAt >= 1000) { o.onFps(Math.round((dets * 1000) / (now - fpsAt))); dets = 0; fpsAt = now; }
    schedule();
  };
  const schedule = () => {
    if (!alive) return;
    // requestVideoFrameCallback only fires while frames arrive; a paused video falls back to rAF.
    if (useRVFC && v && !v.paused) vHandle = v.requestVideoFrameCallback!(tick);
    else rHandle = requestAnimationFrame(tick);
  };
  schedule();
  return () => {
    alive = false;
    if (vHandle && v?.cancelVideoFrameCallback) try { v.cancelVideoFrameCallback(vHandle); } catch { /* ignore */ }
    cancelAnimationFrame(rHandle);
    g.clearRect(0, 0, CANVAS_W, CANVAS_H);
  };
}
