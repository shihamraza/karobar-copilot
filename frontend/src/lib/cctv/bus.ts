// Gets live table states from the camera page to waiter screens, and "I'm on it" taps back.
// Only numbers travel: table id, phase, guest count, times, waiter name. Never a frame.
//  (a) other windows on the same laptop: BroadcastChannel("kc-cctv"), no backend needed
//  (b) a phone on the same Wi-Fi while `npm run dev -- --host` runs: relayed by the Vite dev server's
//      websocket (plugin "kc-cctv-relay" in vite.config.ts). Absent in production builds.
// Until routers/cctv.py exists there is no cross-device path in api mode (see docs/FRONTEND-NEEDS.md).
import type { Phase } from "./occupancy";

export type LiveTable = {
  tableId: number; phase: Phase; k: number; guests: number; seatedAt: number | null;
  attendedBy: string | null; attendedAfterS: number | null; staffPings: number; lastPingAt: number | null;
};
type Body =
  | { type: "tables"; tables: LiveTable[]; n: number }
  | { type: "attend"; tableId: number; waiter: string }
  | { type: "stopped" };
export type CctvMsg = Body & { id: string; from: string; at: number };

const CHANNEL = "kc-cctv";
const EVENT = "kc:cctv";
const me = Math.random().toString(36).slice(2);

export function openBus(onMsg: (m: CctvMsg) => void) {
  const seen = new Set<string>();
  const handle = (m: unknown) => {
    const msg = m as CctvMsg | null;
    if (!msg || typeof msg !== "object" || !msg.id || msg.from === me || seen.has(msg.id)) return;
    seen.add(msg.id);
    if (seen.size > 500) seen.clear();
    onMsg(msg);
  };
  let bc: BroadcastChannel | null = null;
  try { bc = new BroadcastChannel(CHANNEL); bc.onmessage = (e) => handle(e.data); } catch { bc = null; }
  const hot = import.meta.hot;
  const onHot = (d: unknown) => handle(d);
  hot?.on(EVENT, onHot);
  return {
    post(body: Body) {
      const msg = { ...body, id: `${me}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, from: me, at: Date.now() } as CctvMsg;
      try { bc?.postMessage(msg); } catch { /* channel closed */ }
      try { hot?.send(EVENT, msg); } catch { /* dev relay unavailable */ }
    },
    close() {
      try { bc?.close(); } catch { /* ignore */ }
      hot?.off?.(EVENT, onHot);
    },
  };
}
