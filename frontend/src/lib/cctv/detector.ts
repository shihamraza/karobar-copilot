// Person detectors for the live camera (FR-RST-4). One interface, three engines:
//  - browser: MediaPipe Tasks Vision ObjectDetector + EfficientDet-Lite0, on-device, served from /models/
//  - rekognition: a 640-px JPEG every cctv_interval_s to POST /api/cctv/frame (Amazon Rekognition, never stored)
//  - fake: scripted boxes driven by time, for tests (?detector=fake)
// Frames are analysed in memory and dropped. Nothing here records, stores or logs a frame (NFR-PRIV-2).
import { API_URL } from "@/lib/api";
import { session } from "@/lib/auth";

import { scripted } from "./scripted";
import type { Box, Engine } from "./types";

export interface Detector {
  engine: Engine;
  /** People in the current frame, in percent of the frame. */
  detect(video: HTMLVideoElement | null, nowMs: number): Promise<Box[]>;
  close(): void;
}

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, "/");
export const MODEL_URL = `${BASE}models/efficientdet_lite0_fp16.tflite`;
export const WASM_URL = `${BASE}models/mediapipe-wasm`;

// A reusable 640×360 copy of the frame; detection runs on this, not on the full-size video.
function frameCopy(): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement("canvas");
  c.width = 640; c.height = 360;
  const g = c.getContext("2d", { willReadFrequently: false });
  if (!g) throw new Error("Canvas is not available in this browser.");
  return { c, g };
}

async function browserDetector(): Promise<Detector> {
  // Dynamic import keeps MediaPipe out of the core bundle (NFR-MAIN-4).
  const { FilesetResolver, ObjectDetector } = await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
  const make = (delegate: "GPU" | "CPU") => ObjectDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO", scoreThreshold: 0.4, maxResults: 10, categoryAllowlist: ["person"],
  });
  let od: Awaited<ReturnType<typeof make>>;
  try { od = await make("GPU"); } catch { od = await make("CPU"); }
  const { c, g } = frameCopy();
  let lastTs = 0;
  return {
    engine: "browser",
    async detect(video, nowMs) {
      if (!video || video.readyState < 2 || !video.videoWidth) return [];
      g.drawImage(video, 0, 0, c.width, c.height);
      const ts = Math.max(nowMs, lastTs + 1); // MediaPipe needs strictly increasing timestamps
      lastTs = ts;
      const r = od.detectForVideo(c, ts);
      const out: Box[] = [];
      for (const d of r.detections) {
        const cat = d.categories[0];
        const bb = d.boundingBox;
        if (!cat || cat.categoryName !== "person" || !bb) continue;
        out.push({ x: (bb.originX / c.width) * 100, y: (bb.originY / c.height) * 100, w: (bb.width / c.width) * 100, h: (bb.height / c.height) * 100, score: cat.score });
      }
      return out;
    },
    close() { try { od.close(); } catch { /* already closed */ } },
  };
}

function rekognitionDetector(intervalS: number): Detector {
  const c = document.createElement("canvas");
  let last: Box[] = [];
  let lastAt = 0;
  return {
    engine: "rekognition",
    async detect(video, nowMs) {
      // Between uploads the tracker carries the last boxes forward.
      if (!video || !video.videoWidth || nowMs - lastAt < intervalS * 1000) return last;
      lastAt = nowMs;
      c.width = 640; c.height = Math.round((640 * video.videoHeight) / video.videoWidth);
      c.getContext("2d")?.drawImage(video, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.7));
      if (!blob) return last;
      const fd = new FormData();
      fd.append("file", blob, "frame.jpg");
      const token = session()?.token;
      const res = await fetch(`${API_URL}/api/cctv/frame`, { method: "POST", body: fd, headers: token && !token.startsWith("demo-") ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error(`The backend camera endpoint answered ${res.status}.`);
      const j = (await res.json()) as { persons: { x: number; y: number; w: number; h: number; confidence: number }[] };
      last = j.persons.map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h, score: p.confidence }));
      return last;
    },
    close() { last = []; },
  };
}

function fakeDetector(): Detector {
  const start = performance.now();
  return {
    engine: "fake",
    async detect(_video, nowMs) { return scripted((nowMs - start) / 1000); },
    close() { /* nothing to free */ },
  };
}

export async function createDetector(engine: Engine, opts: { intervalS: number }): Promise<Detector> {
  if (engine === "fake") return fakeDetector();
  if (engine === "rekognition") return rekognitionDetector(opts.intervalS);
  return browserDetector();
}

/** `?detector=fake|rekognition|browser` overrides the engine (tests, debugging). */
export function engineFromUrl(): Engine | null {
  try {
    const v = new URLSearchParams(window.location.search).get("detector");
    return v === "fake" || v === "rekognition" || v === "browser" ? v : null;
  } catch { return null; }
}
