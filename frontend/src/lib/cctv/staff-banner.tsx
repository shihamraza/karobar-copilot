// Waiter-screen alert for the live camera (FR-RST-6/7). Loaded by routes/staff.tsx through
// import.meta.glob, so deleting src/lib/cctv/ removes it without touching the staff screen (NFR-MAIN-4).
// Pinging staff is an internal notification: no approval needed (CLAUDE.md rule 1 covers customer messages).
import { useEffect, useRef, useState } from "react";
import { BellRing, Timer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { mmss, useNow } from "@/lib/floor";
import { useStore } from "@/lib/store";

import { openBus, type CctvMsg, type LiveTable } from "./bus";
import { chime, unlockAudio } from "./sound";

const STALE_MS = 12_000;

export default function CctvStaffBanner({ name, lang }: { name: string; lang: "en" | "ru" }) {
  const store = useStore();
  const { s, biz } = store;
  const now = useNow();
  const [feed, setFeed] = useState<{ tables: LiveTable[]; at: number } | null>(null);
  const bus = useRef<ReturnType<typeof openBus> | null>(null);
  const pings = useRef(new Map<number, number>());
  const sentAttend = useRef(new Set<string>());
  const storeRef = useRef(store);
  storeRef.current = store;

  useEffect(() => {
    const b = openBus((m: CctvMsg) => {
      if (m.type === "tables") setFeed({ tables: m.tables, at: Date.now() });
      if (m.type === "stopped") setFeed(null);
    });
    bus.current = b;
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => { b.close(); bus.current = null; window.removeEventListener("pointerdown", unlock); };
  }, []);

  // Mirror the camera's tables into this screen's store, so the floor tab agrees with the banner.
  useEffect(() => {
    if (!feed) return;
    const st = storeRef.current;
    // A second window or a phone starts on the default business; follow the camera to the restaurant.
    if (st.biz !== "restaurant") { st.setBiz("restaurant"); return; }
    for (const lt of feed.tables) {
      const local = st.s.tables.find((t) => t.id === lt.tableId);
      if (!local) continue;
      if (lt.seatedAt !== null && local.seatedAt === null) st.seatTable(lt.tableId);
      else if (lt.phase === "empty" && local.seatedAt !== null && pings.current.has(lt.tableId)) st.clearTable(lt.tableId);
      else if (lt.attendedBy && local.seatedAt !== null && !local.attendedBy) st.attendTable(lt.tableId, lt.attendedBy);
      if (lt.seatedAt !== null) { if (!pings.current.has(lt.tableId)) pings.current.set(lt.tableId, 0); }
    }
    // Chime and buzz when a table gets a new staff ping (first one and the gentle 30 s repeats).
    let ring = false;
    for (const lt of feed.tables) {
      const before = pings.current.get(lt.tableId) ?? 0;
      if (lt.staffPings > before && !lt.attendedBy) ring = true;
      if (lt.seatedAt !== null || pings.current.has(lt.tableId)) pings.current.set(lt.tableId, lt.staffPings);
    }
    if (ring) chime();
  }, [feed, biz]);

  // A tap on the floor tab's own "I'm on it" button also goes back to the camera.
  useEffect(() => {
    if (!feed) return;
    for (const lt of feed.tables) {
      const local = s.tables.find((t) => t.id === lt.tableId);
      const key = `${lt.tableId}:${lt.seatedAt}`;
      if (lt.seatedAt !== null && !lt.attendedBy && local?.attendedBy && !sentAttend.current.has(key)) {
        sentAttend.current.add(key);
        bus.current?.post({ type: "attend", tableId: lt.tableId, waiter: local.attendedBy });
      }
    }
  }, [s.tables, feed]);

  if (!name || !feed || now - feed.at > STALE_MS) return null;
  const waiting = feed.tables.filter((t) => t.seatedAt !== null && !t.attendedBy && t.staffPings > 0 && t.phase !== "empty");
  if (!waiting.length) return null;

  const onIt = (lt: LiveTable) => {
    unlockAudio();
    const key = `${lt.tableId}:${lt.seatedAt}`;
    sentAttend.current.add(key);
    const local = s.tables.find((t) => t.id === lt.tableId);
    if (local && local.seatedAt !== null && !local.attendedBy) store.attendTable(lt.tableId, name);
    bus.current?.post({ type: "attend", tableId: lt.tableId, waiter: name });
    setFeed((f) => (f ? { ...f, tables: f.tables.map((t) => (t.tableId === lt.tableId ? { ...t, attendedBy: name } : t)) } : f));
  };

  return (
    <div role="alert" aria-live="assertive" className="mx-auto mt-3 grid max-w-6xl gap-2 px-4 sm:px-6">
      {waiting.map((lt) => {
        const secs = Math.max(0, Math.floor((now - (lt.seatedAt ?? now)) / 1000));
        const text = lang === "ru"
          ? `Table ${lt.tableId} pe ${lt.guests} mehman, ${mmss(secs)} se intezar · abhi koi nahi`
          : `Table ${lt.tableId} · ${lt.guests} guest${lt.guests === 1 ? "" : "s"} · waiting ${mmss(secs)} · nobody yet`;
        return (
          <div key={lt.tableId} data-testid={`cctv-ping-${lt.tableId}`} className="flex flex-wrap items-center gap-3 rounded-md border-2 border-primary bg-primary px-4 py-3 text-primary-foreground shadow-[var(--shadow-lift)]">
            <BellRing className="size-6 shrink-0 animate-pulse" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-base font-semibold tabular-nums sm:text-lg">{text}</p>
            <Button size="lg" variant="secondary" className="h-12 w-full text-base sm:w-auto" onClick={() => onIt(lt)}><Timer /> {lang === "ru" ? "Main aa raha hoon" : "I'm on it"}</Button>
          </div>
        );
      })}
    </div>
  );
}
