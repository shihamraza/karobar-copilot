// postinstall: copy the MediaPipe Tasks Vision WASM runtime into public/models/ so the detector loads
// from our own server and never from a CDN (CLAUDE.md rule 2: works with no network).
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const src = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const dest = join(root, "public", "models", "mediapipe-wasm");
if (!existsSync(src)) {
  console.warn("[cctv] @mediapipe/tasks-vision not installed; skipping WASM copy");
} else {
  mkdirSync(dest, { recursive: true });
  // The classic (non-ES-module) loader is what FilesetResolver.forVisionTasks() asks for by default.
  for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) copyFileSync(join(src, f), join(dest, f));
  console.log(`[cctv] MediaPipe WASM copied to ${dest}`);
}
