import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, Camera, Check, ExternalLink, Maximize, Play, Square, Trash2, UserRound, Users, Video, Webcam } from "lucide-react";
import { toast } from "sonner";

import { EmptyNote, Meter, PageHeader, Paper } from "@/components/paper";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { openBus, type CctvMsg, type LiveTable } from "@/lib/cctv/bus";
import { createDetector, engineFromUrl, type Detector } from "@/lib/cctv/detector";
import { CANVAS_H, CANVAS_W, startLoop } from "@/lib/cctv/live";
import { DEMO_RULES, attend, countPerZone, fresh, step, waitedS, type TableWatch, type WatchEvent } from "@/lib/cctv/occupancy";
import { useCctvSettings } from "@/lib/cctv/settings";
import { Tracker } from "@/lib/cctv/tracker";
import type { Engine } from "@/lib/cctv/types";
import { useDataSource } from "@/lib/data-source";
import { mmss, staffStats, useLateTablePings, useNow } from "@/lib/floor";
import { STAFF } from "@/lib/demo-data";
import { useStore, type Zone } from "@/lib/store";
import { cn } from "@/lib/utils";

// Optional restaurant CCTV module (FR-RST-1…12). Removable: nothing in the core imports this page or
// src/lib/cctv/ (the staff screen finds its banner with import.meta.glob).
// Privacy (NFR-PRIV-2, CLAUDE.md rule 3): frames are analysed in memory and dropped. Nothing is recorded,
// stored or uploaded; only box coordinates, counts and table states leave this page.
export const Route = createFileRoute("/app/camera")({
  head: () => ({ meta: [{ title: "Camera tables — Karobar Copilot" }] }),
  component: CameraPage,
});

type Source = "live" | "video" | "scripted";
const AUTO_STOP_S = 5 * 60;
const QUICK = { w: 30, h: 40 };
const WHOLE = { x: 3, y: 11, w: 94, h: 86 };
// The seeded zones match the scripted demo's drawn tables, not a real camera view.
const SEED_ZONES = [{ tableId: 1, x: 6, y: 52 }, { tableId: 2, x: 33, y: 55 }, { tableId: 3, x: 55, y: 50 }];
const canCamera = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const EVENT_TEXT: Record<WatchEvent["kind"], string> = {
  arriving: "someone at the table", occupied: "occupied, timer started", staff_ping: "waiter screen pinged", owner_alert: "owner alerted",
  attended: "attended", leaving: "zone emptying", back: "guests back", closed: "session closed",
};

function CameraPage() {
  const store = useStore();
  const { s, biz, clearTable, attendTable, setZone, pingOwner, updateSettings } = store;
  const { health } = useDataSource();
  const now = useNow();
  const [cfg, setCfg] = useCctvSettings();
  const [source, setSource] = useState<Source>(() => (canCamera() ? "live" : "scripted"));
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [consent, setConsent] = useState(false);
  const [privacy, setPrivacy] = useState(true);
  const [engine, setEngine] = useState<Engine>(() => engineFromUrl() ?? "browser");
  const [fps, setFps] = useState(0);
  const [people, setPeople] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [tableId, setTableId] = useState(2);
  const [watch, setWatch] = useState<Record<number, TableWatch>>({});
  const [log, setLog] = useState<WatchEvent[]>([]);
  const [drag, setDrag] = useState<{ mode: "draw" | "move" | "resize"; id: number; sx: number; sy: number; z: Zone } | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const tracker = useRef(new Tracker());
  const detector = useRef<Detector | null>(null);
  const stopLoop = useRef<(() => void) | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const privacyRef = useRef(privacy);
  privacyRef.current = privacy;
  const watchRef = useRef(watch);
  watchRef.current = watch;
  const bus = useRef<ReturnType<typeof openBus> | null>(null);
  const live = useRef({ s, store });
  live.current = { s, store };

  const thresholdS = Math.round(s.settings.attendThresholdMin * 60);
  const rules = { n: cfg.debounceN, staffPingAfterS: cfg.demoTimings ? DEMO_RULES.staffPingAfterS : cfg.staffPingAfterS, ownerAfterS: thresholdS, repeatS: 30 };
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  useLateTablePings(s.tables, s.settings.attendThresholdMin, now, pingOwner); // FR-RST-8 → bell + owner WhatsApp (mock)

  const zones = s.zones.filter((z) => z.w > 0).map((z) => (drag && drag.mode !== "draw" && drag.id === z.tableId ? drag.z : z));
  const zonesRef = useRef(zones);
  zonesRef.current = zones;

  const record = (evs: WatchEvent[]) => { if (evs.length) setLog((l) => [...evs.slice().reverse(), ...l].slice(0, 60)); };
  const publish = useCallback((w: Record<number, TableWatch>) => {
    const tables: LiveTable[] = Object.values(w).map((t) => ({ tableId: t.tableId, phase: t.phase, k: t.k, guests: t.guests, seatedAt: t.seatedAt, attendedBy: t.attendedBy, attendedAfterS: t.attendedAfterS, staffPings: t.staffPings, lastPingAt: t.lastPingAt }));
    bus.current?.post({ type: "tables", tables, n: rulesRef.current.n });
  }, []);
  const resetWatch = (id: number) => {
    const w = { ...watchRef.current, [id]: fresh(id) };
    watchRef.current = w; setWatch(w);
  };

  // Waiter screens tap "I'm on it" → recorded here against that waiter (FR-RST-7, FR-RST-10).
  useEffect(() => {
    const b = openBus((m: CctvMsg) => {
      if (m.type !== "attend") return;
      const t = live.current.s.tables.find((x) => x.id === m.tableId);
      if (t && t.seatedAt !== null && !t.attendedBy) live.current.store.attendTable(m.tableId, m.waiter);
    });
    bus.current = b;
    return () => { b.post({ type: "stopped" }); b.close(); bus.current = null; };
  }, []);

  // A tap (here, on the waiter screen, or on the staff floor tab) lands in the store; mirror it into the watch.
  useEffect(() => {
    if (!running) return;
    const cur = watchRef.current;
    let changed = false;
    const next = { ...cur };
    for (const t of s.tables) {
      const w = cur[t.id];
      if (w && w.seatedAt !== null && !w.attendedBy && t.attendedBy) {
        const r = attend(w, t.attendedBy, Date.now());
        next[t.id] = r.next; record(r.events); changed = true;
      }
    }
    if (changed) { watchRef.current = next; setWatch(next); publish(next); }
  }, [s.tables, running, publish]);

  // The occupancy check: every cctv_interval_s (NFR-PERF-5), count confirmed tracks per zone (FR-RST-5…9).
  useEffect(() => {
    if (!running) return;
    const check = () => {
      const nowMs = Date.now();
      const confirmed = tracker.current.confirmed();
      setPeople(confirmed.length);
      const counts = countPerZone(confirmed.map((t) => t.box), zonesRef.current);
      const cur = watchRef.current;
      const next: Record<number, TableWatch> = {};
      const evs: WatchEvent[] = [];
      for (const z of zonesRef.current) {
        const r = step(cur[z.tableId] ?? fresh(z.tableId), counts.get(z.tableId) ?? 0, nowMs, rulesRef.current);
        next[z.tableId] = r.next;
        evs.push(...r.events);
      }
      for (const e of evs) {
        if (e.kind === "occupied") live.current.store.seatTable(e.tableId);
        if (e.kind === "closed") live.current.store.clearTable(e.tableId);
        if (e.kind === "staff_ping") toast(`Waiter screen pinged: Table ${e.tableId}`, { description: `${plural(e.guests, "guest")} waiting ${mmss(e.waitedS ?? 0)}, nobody yet` });
      }
      watchRef.current = next;
      setWatch(next);
      record(evs);
      publish(next);
    };
    check();
    const id = setInterval(check, cfg.intervalS * 1000);
    return () => clearInterval(id);
  }, [running, cfg.intervalS, publish]);

  const stopAll = useCallback((reason?: string) => {
    stopLoop.current?.(); stopLoop.current = null;
    detector.current?.close(); detector.current = null;
    stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null;
    if (video.current) { video.current.pause(); video.current.srcObject = null; }
    tracker.current.reset(); // track numbers are anonymous and start again next time
    setRunning(false); setStarting(false); setStartedAt(null); setFps(0); setPeople(0);
    bus.current?.post({ type: "stopped" });
    if (reason) toast(reason);
  }, []);

  // Stop the camera when the page is left.
  useEffect(() => {
    const off = () => stopAll();
    window.addEventListener("pagehide", off);
    return () => { window.removeEventListener("pagehide", off); stopAll(); };
  }, [stopAll]);
  useEffect(() => { if (running && source === "live" && startedAt && now - startedAt > AUTO_STOP_S * 1000) stopAll("Camera stopped after 5 minutes"); }, [now, running, source, startedAt, stopAll]);

  const begin = async (src: Source) => {
    setProblem(null); setStarting(true);
    try {
      let zs = zonesRef.current;
      // A real camera doesn't match the scripted demo's seeded zones: start with one zone over the whole view,
      // so someone sitting in front of the laptop counts straight away. The owner can draw smaller ones.
      const seeded = zs.length === SEED_ZONES.length && SEED_ZONES.every((d) => zs.some((z) => z.tableId === d.tableId && Math.abs(z.x - d.x) < 0.5 && Math.abs(z.y - d.y) < 0.5));
      if (src !== "scripted" && (seeded || zs.length === 0)) {
        for (const z of zs) setZone({ tableId: z.tableId, x: -100, y: -100, w: 0, h: 0 });
        const whole = { tableId, ...WHOLE };
        setZone(whole);
        zs = [whole];
        zonesRef.current = zs;
      }
      // The camera owns its zoned tables from now on: start them empty (old seeded timers would ping at once).
      for (const z of zs) clearTable(z.tableId);
      const ws: Record<number, TableWatch> = {};
      for (const z of zs) ws[z.tableId] = fresh(z.tableId);
      watchRef.current = ws; setWatch(ws); setLog([]);
      const v = video.current;
      if (src === "live") {
        if (!canCamera()) throw new Error("This browser has no camera access here (it needs https or localhost).");
        let ms: MediaStream;
        try { ms = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
        catch (e) { throw new Error(e instanceof DOMException && e.name === "NotAllowedError" ? "The camera was blocked. Allow it from the camera icon in the address bar, or use a fallback." : "No camera was found, or another app is using it."); }
        stream.current = ms;
        if (v) { v.removeAttribute("src"); v.srcObject = ms; await v.play(); }
      } else if (src === "video" && v) {
        await v.play().catch(() => undefined);
      }
      const eng: Engine = src === "scripted" ? "fake" : engine;
      try { detector.current = await createDetector(eng, { intervalS: cfg.intervalS }); }
      catch (e) { throw new Error(`The person detector didn't load (${e instanceof Error ? e.message.slice(0, 80) : "unknown error"}).`); }
      tracker.current.reset();
      stopLoop.current = startLoop({
        video: src === "scripted" ? null : v, canvas: canvas.current!, detector: detector.current, tracker: tracker.current,
        privacy: () => privacyRef.current, onFps: setFps,
        onError: (e) => { stopAll(); setProblem(`Detection stopped: ${e instanceof Error ? e.message : "unknown error"}`); },
      });
      setSource(src); setRunning(true); setStartedAt(Date.now());
    } catch (e) {
      stopAll();
      setProblem(e instanceof Error ? e.message : "The camera couldn't start.");
    } finally { setStarting(false); }
  };
  const start = () => (source === "live" ? setConsent(true) : void begin(source));

  const toggleDemo = (on: boolean) => {
    setCfg({ demoTimings: on });
    updateSettings({ attendThresholdMin: on ? DEMO_RULES.ownerAfterS / 60 : 3 });
  };
  const openWaiter = () => {
    // Same-tab window: it inherits this tab's demo session, so no second login.
    const w = window.open("/staff", "kc-waiter", "popup,width=430,height=860");
    if (!w) toast("The browser blocked the pop-up", { description: "Open the waiter screen from the sidebar in a new window instead." });
  };

  // ---- zone editor (FR-RST-3): click = drop a zone, drag = draw one, drag a zone to move, corner to resize.
  const placeZone = (z: Zone) => {
    setZone(z);
    if (running) { clearTable(z.tableId); resetWatch(z.tableId); }
  };
  const pt = (e: React.PointerEvent) => {
    const r = frame.current!.getBoundingClientRect();
    return { x: Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)), y: Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)) };
  };
  const onDown = (e: React.PointerEvent) => {
    const p = pt(e);
    const target = (e.target as HTMLElement).dataset;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const z = s.zones.find((x) => x.tableId === Number(target["zone"]));
    if (z && target["handle"]) { setDrag({ mode: "resize", id: z.tableId, sx: p.x, sy: p.y, z }); return; }
    if (z) { setDrag({ mode: "move", id: z.tableId, sx: p.x, sy: p.y, z }); return; }
    setDrag({ mode: "draw", id: tableId, sx: p.x, sy: p.y, z: { tableId, x: p.x, y: p.y, w: 0, h: 0 } });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = pt(e), dx = p.x - drag.sx, dy = p.y - drag.sy;
    const z = drag.mode === "move" ? { ...drag.z, x: Math.max(0, Math.min(100 - drag.z.w, drag.z.x + dx)), y: Math.max(0, Math.min(100 - drag.z.h, drag.z.y + dy)) }
      : drag.mode === "resize" ? { ...drag.z, w: Math.max(4, Math.min(100 - drag.z.x, drag.z.w + dx)), h: Math.max(4, Math.min(100 - drag.z.y, drag.z.h + dy)) }
      : { tableId: drag.id, x: Math.min(p.x, drag.sx), y: Math.min(p.y, drag.sy), w: Math.abs(dx), h: Math.abs(dy) };
    setDrag({ ...drag, z });
  };
  const onUp = () => {
    if (!drag) return;
    if (drag.mode === "draw" && drag.z.w < 3 && drag.z.h < 3) {
      // A click drops a default-sized zone centred on that spot.
      placeZone({ tableId: drag.id, x: Math.max(0, Math.min(100 - QUICK.w, drag.sx - QUICK.w / 2)), y: Math.max(0, Math.min(100 - QUICK.h, drag.sy - QUICK.h / 2)), w: QUICK.w, h: QUICK.h });
    } else if (drag.mode === "draw") placeZone(drag.z);
    else setZone(drag.z);
    setDrag(null);
  };
  const removeZone = (id: number) => {
    setZone({ tableId: id, x: -100, y: -100, w: 0, h: 0 });
    const w = { ...watchRef.current }; delete w[id]; watchRef.current = w; setWatch(w);
  };
  const stats = staffStats(s.attendLog);

  if (biz !== "restaurant" || !s.settings.cctv) {
    return (
      <>
        <PageHeader kicker="Restaurant pack · optional" title="Camera table monitoring" />
        <EmptyNote>{biz !== "restaurant" ? "This module is only for restaurants." : "The camera module is off."} Turn it on in <Link to="/app/settings" className="text-primary underline">Settings</Link>.</EmptyNote>
      </>
    );
  }

  const isLive = running && source === "live";
  const leftS = startedAt ? Math.max(0, AUTO_STOP_S - Math.floor((now - startedAt) / 1000)) : AUTO_STOP_S;
  const engineLabel = source === "scripted" || engine === "fake" ? "scripted" : engine === "rekognition" ? "Rekognition" : "on-device";
  const rekognitionOk = health?.aws_mock === false;
  const zoned = s.tables.filter((t) => zones.some((z) => z.tableId === t.id));
  // The table the steps talk about: the one with something happening, else the first zoned one.
  const order = ["occupied", "leaving", "arriving", "empty"];
  const focusW = Object.values(watch).filter((w) => zones.some((z) => z.tableId === w.tableId)).sort((a, b) => order.indexOf(a.phase) - order.indexOf(b.phase))[0];
  const focusId = focusW?.tableId ?? zoned[0]?.id ?? null;
  const zoneTone = (w: TableWatch | undefined) =>
    !w || w.phase === "empty" ? "border-sage bg-sage/5"
      : w.phase === "arriving" ? "border-mustard bg-mustard/15"
        : w.attendedBy ? "border-espresso bg-espresso/20"
          : cn("border-primary bg-primary/15", w.staffPings > 0 && "animate-pulse");
  const stateText = (w: TableWatch | undefined) => {
    if (!running || !w) return "not watching";
    if (w.phase === "empty") return "empty";
    if (w.phase === "arriving") return `someone here · ${w.k}/${rules.n}`;
    if (w.attendedBy) return `attended by ${w.attendedBy} in ${mmss(w.attendedAfterS ?? 0)}`;
    return `${plural(w.guests, "guest")} · waiting ${mmss(waitedS(w, now))}`;
  };

  // ---- the four steps, always visible above the frame
  const steps = [
    {
      n: 1, icon: <Webcam />, title: "Camera", done: running,
      body: running ? (isLive ? `Live · ${fps} fps · ${plural(people, "person")} seen` : `${source === "video" ? "Staged video" : "Scripted demo"} · ${plural(people, "person")} seen`) : "Off. Nothing is recorded.",
    },
    {
      n: 2, icon: <Maximize />, title: "Table zone", done: zoned.length > 0,
      body: zoned.length ? `${zoned.map((t) => `Table ${t.id}`).join(", ")} marked. Click or drag on the picture to change.` : "Click the table in the picture, or use the whole view.",
    },
    {
      n: 3, icon: <Users />, title: "Guests sit down", done: !!focusW && focusW.seatedAt !== null,
      body: !running ? `Occupied after ${rules.n} checks in a row (${rules.n * cfg.intervalS} s).` : !focusW || focusW.phase === "empty" ? "Sit inside the zone…" : focusW.phase === "arriving" ? `Table ${focusW.tableId}: someone here, check ${focusW.k} of ${rules.n}…` : `Table ${focusW.tableId} occupied · ${plural(focusW.guests, "guest")} · ${mmss(focusW.attendedBy ? focusW.attendedAfterS ?? 0 : waitedS(focusW, now))}`,
    },
    {
      n: 4, icon: <BellRing />, title: "Waiter attends", done: !!focusW?.attendedBy,
      body: focusW?.attendedBy ? `${focusW.attendedBy} attended in ${mmss(focusW.attendedAfterS ?? 0)}` : focusW && focusW.staffPings > 0 ? `Waiter screen pinged · owner alert at ${mmss(thresholdS)}` : `Waiter screen pinged at ${mmss(rules.staffPingAfterS)}, owner at ${mmss(thresholdS)}.`,
    },
  ];

  return (
    <>
      <PageHeader kicker="Restaurant pack · optional module" title="Camera table monitoring" sub="Counts people inside each table zone on this laptop. No faces, no identities, nothing recorded.">
        {running
          ? <Button size="lg" variant="destructive" onClick={() => stopAll()}><Square /> Stop camera</Button>
          : <Button size="lg" disabled={starting || (source === "video" && !videoUrl)} onClick={start}>{source === "live" ? <Webcam /> : <Play />} {starting ? "Starting…" : source === "live" ? "Start camera" : source === "video" ? "Start staged video" : "Run scripted demo"}</Button>}
        <Button size="lg" variant="outline" onClick={openWaiter}><ExternalLink /> Open waiter screen</Button>
      </PageHeader>

      <ol className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-label="Demo steps">
        {steps.map((st) => (
          <li key={st.n} className={cn("paper-card flex gap-3 p-3", st.done && "border-sage")}>
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold [&_svg]:size-4", st.done ? "bg-sage text-white" : "bg-muted text-muted-foreground")}>{st.done ? <Check /> : st.icon}</span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{st.n}. {st.title}</span>
              <span className="block text-xs text-muted-foreground tabular-nums" data-testid={`step-${st.n}`}>{st.body}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <Paper title="Camera" icon={<Camera />} action={
          <div className="flex flex-wrap items-center justify-end gap-1.5 text-[11px] font-semibold">
            {isLive ? <span data-testid="live-pill" className="flex items-center gap-1.5 rounded-full bg-destructive px-2 py-0.5 uppercase tracking-wider text-white"><span className="size-1.5 animate-pulse rounded-full bg-white" />LIVE · not recorded · {mmss(leftS)}</span> : null}
            {running ? <span className="rounded-full border border-border px-2 py-0.5 tabular-nums">{fps} fps</span> : null}
            <span className="rounded-full border border-border px-2 py-0.5">Detector: {engineLabel}</span>
          </div>
        }>
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-1.5">Source
              <select value={source} disabled={running} onChange={(e) => setSource(e.target.value as Source)} className="h-8 rounded-md border border-input bg-card px-2 disabled:opacity-60">
                <option value="live" disabled={!canCamera()}>Live camera</option>
                <option value="video">Staged video</option>
                <option value="scripted">Scripted demo</option>
              </select>
            </label>
            {source === "video" && !running ? <label className="flex cursor-pointer items-center gap-1.5 text-primary underline"><Video className="size-3.5" /> {videoUrl ? "Choose another video" : "Choose a video"}<input type="file" accept="video/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) { if (videoUrl) URL.revokeObjectURL(videoUrl); setVideoUrl(URL.createObjectURL(f)); } }} /></label> : null}
            {source !== "scripted" ? <label className="flex items-center gap-2"><Switch checked={privacy} onCheckedChange={setPrivacy} aria-label="Pixelate the picture" /> Pixelate</label> : null}
            <label className="flex items-center gap-2"><Switch checked={cfg.demoTimings} onCheckedChange={toggleDemo} aria-label="Demo timings" /> Demo timings <span className="text-xs text-muted-foreground">(ping 0:20, owner 0:45)</span></label>
          </div>

          <div ref={frame} role="application" aria-label="Camera picture. Click a table to mark it, or drag a box around it. Drag a zone to move it; drag its corner to resize." className="relative aspect-video w-full cursor-crosshair touch-none select-none overflow-hidden rounded-md border border-border bg-espresso" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
            {source === "scripted" ? (
              <div className="absolute inset-0" aria-hidden="true">
                <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-kraft-deep/50 to-transparent" />
                {[{ x: 8, y: 60, w: 18 }, { x: 34, y: 62, w: 14 }, { x: 57, y: 58, w: 20 }].map((t, i) => <div key={i} className="absolute rounded-md bg-kraft/70" style={{ left: `${t.x}%`, top: `${t.y}%`, width: `${t.w}%`, height: "14%" }} />)}
              </div>
            ) : null}
            {/* The video element is only a source for the canvas; it's never shown directly (privacy view). */}
            <video ref={video} src={source === "video" ? videoUrl ?? undefined : undefined} className="pointer-events-none absolute inset-0 size-full opacity-0" muted loop playsInline aria-hidden="true" />
            <canvas ref={canvas} width={CANVAS_W} height={CANVAS_H} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
            {!running ? (
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center text-paper">
                <div className="max-w-sm px-4">
                  <p className="font-display text-xl font-semibold">{source === "live" ? "Camera is off" : source === "video" ? (videoUrl ? "Staged video ready" : "No video chosen") : "Scripted demo"}</p>
                  <p className="mt-1 text-sm text-paper/75">{source === "live" ? "Press Start camera. You'll be asked first; nothing is recorded." : source === "video" ? (videoUrl ? "Press Start staged video." : "Choose a staged video of team members above.") : "A staged person walks in and sits at table 2."}</p>
                </div>
              </div>
            ) : null}
            <span className="absolute left-3 top-3 rounded-sm bg-primary px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary-foreground">Staged / live demo, not real customers</span>
            {zones.map((z) => {
              const w = running ? watch[z.tableId] : undefined;
              return (
                <div key={z.tableId} data-zone={z.tableId} data-testid={`zone-${z.tableId}`} data-phase={watch[z.tableId]?.phase ?? "none"} className={cn("absolute cursor-move border-[3px] border-dashed", zoneTone(w))} style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, height: `${z.h}%` }}>
                  <span data-zone={z.tableId} className="absolute bottom-1 left-1 max-w-[calc(100%-1.5rem)] truncate rounded-sm bg-espresso/90 px-1.5 py-0.5 text-[10px] font-bold text-paper sm:text-xs">
                    Table {z.tableId} · {stateText(watch[z.tableId])}
                  </span>
                  <span data-zone={z.tableId} data-handle="1" aria-label={`Resize table ${z.tableId} zone`} className="absolute -bottom-2 -right-2 size-4 cursor-se-resize rounded-sm border-2 border-espresso bg-mustard" />
                </div>
              );
            })}
            {drag?.mode === "draw" ? <div className="pointer-events-none absolute border-2 border-dashed border-paper" style={{ left: `${drag.z.x}%`, top: `${drag.z.y}%`, width: `${drag.z.w}%`, height: `${drag.z.h}%` }} /> : null}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-1.5">Mark
              <select value={tableId} onChange={(e) => setTableId(Number(e.target.value))} className="h-8 rounded-md border border-input bg-card px-2">{s.tables.map((t) => <option key={t.id} value={t.id}>Table {t.id}{zones.some((z) => z.tableId === t.id) ? " (marked)" : ""}</option>)}</select>
            </label>
            <span className="text-muted-foreground">click it in the picture, or</span>
            <Button size="sm" variant="outline" onClick={() => placeZone({ tableId, ...WHOLE })}><Maximize /> Use the whole view</Button>
            {zoned.length ? <span className="ml-auto flex flex-wrap gap-1">{zoned.map((t) => <Button key={t.id} size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => removeZone(t.id)} aria-label={`Remove the zone for table ${t.id}`}><Trash2 className="size-3.5" /> T{t.id}</Button>)}</span> : null}
          </div>
          {problem ? (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-primary bg-primary/8 p-2 text-sm">
              <span className="font-medium text-primary">{problem}</span>
              <Button size="sm" variant="outline" onClick={() => { setProblem(null); setSource("video"); }}><Video /> Use a staged video</Button>
              <Button size="sm" variant="outline" onClick={() => { setProblem(null); void begin("scripted"); }}><Play /> Run the scripted demo</Button>
            </div>
          ) : null}
          <p className="mt-3 text-xs text-muted-foreground">Person detection only: no face recognition, no identification, no telling staff from customers by appearance (FR-RST-11). Track numbers are anonymous and reset when the camera stops. Frames are analysed in memory and dropped; nothing is recorded, saved or uploaded{engine === "rekognition" ? " (the Rekognition engine sends a frame every few seconds; the backend doesn't keep it)" : ""}.</p>
        </Paper>

        <div className="grid content-start gap-4">
          <Paper title="Camera tables">
            {zoned.length ? (
              <ul className="space-y-2">
                {zoned.map((t) => {
                  const w = watch[t.id];
                  const secs = t.seatedAt === null ? null : Math.max(0, Math.floor((now - t.seatedAt) / 1000));
                  const late = secs !== null && !t.attendedBy && secs > thresholdS;
                  return (
                    <li key={t.id} data-testid={`table-card-${t.id}`} className={cn("rounded-md border p-3", late ? "border-primary bg-primary/8" : t.id === focusId && running ? "border-foreground/30" : "border-border")}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold">Table {t.id}</span>
                        <span className={cn("font-display text-2xl font-semibold tabular-nums", late && "text-primary")}>{secs === null ? "–" : mmss(t.attendedBy ? t.attendedAfterSecs ?? 0 : secs)}</span>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {secs === null ? (running && w?.phase === "arriving" ? `Someone here · check ${w.k} of ${rules.n}` : running ? "Empty" : "Not watching") : t.attendedBy ? `Attended by ${t.attendedBy} in ${mmss(t.attendedAfterSecs ?? 0)}` : `${w ? plural(w.guests, "guest") : "Seated"} · nobody yet${w && w.staffPings ? " · waiter pinged" : ""}${late ? " · owner alerted" : ""}`}
                      </p>
                      {secs !== null && !t.attendedBy ? (
                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          <span className="text-xs text-muted-foreground">Mark attended:</span>
                          {STAFF.map((st) => <Button key={st.name} size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => attendTable(t.id, st.name)}><UserRound className="size-3" /> {st.name}</Button>)}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-sm text-muted-foreground">No table marked yet. Click a table in the picture.</p>}
            <p className="mt-2 text-xs text-muted-foreground">Normally the waiter taps “I'm on it” on the waiter screen (another window, or a phone on the same Wi-Fi). The other tables are on <Link to="/app/pack" className="text-primary underline">Floor &amp; tables</Link>.</p>
          </Paper>
          <Paper title="Time to attend">
            <ul className="space-y-2.5" data-testid="attend-stats">{stats.map((w) => <li key={w.name}><p className="flex justify-between text-sm"><span>{w.name} <span className="text-xs text-muted-foreground">· {w.attended}{w.today ? ` (${w.today} today)` : ""}</span></span><span className="tabular-nums">{mmss(w.avg)}</span></p><Meter value={w.avg} max={300} className="mt-1" /></li>)}</ul>
          </Paper>
          <Paper title="What the camera saw">
            {log.length ? (
              <ol className="max-h-48 space-y-1 overflow-auto text-xs" data-testid="cctv-log">
                {log.map((e, i) => <li key={`${e.at}-${i}`} className="flex gap-2"><span className="shrink-0 tabular-nums text-muted-foreground">{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span><span><b>T{e.tableId}</b> {EVENT_TEXT[e.kind]}{e.kind === "attended" ? ` by ${e.waiter} in ${mmss(e.waitedS ?? 0)}` : e.waitedS !== undefined && e.kind !== "closed" ? ` at ${mmss(e.waitedS)}` : ""}{["occupied", "staff_ping"].includes(e.kind) ? ` · ${plural(e.guests, "guest")}` : ""}</span></li>)}
              </ol>
            ) : <p className="text-xs text-muted-foreground">Only times, table numbers and counts appear here.</p>}
          </Paper>
          <details className="paper-card p-4 text-sm">
            <summary className="cursor-pointer font-semibold">Advanced settings</summary>
            <div className="mt-3 grid gap-3">
              {source !== "scripted" ? (
                <label className="flex items-center justify-between gap-2">Detector
                  <select value={engine} disabled={running} onChange={(e) => setEngine(e.target.value as Engine)} className="h-8 max-w-44 rounded-md border border-input bg-card px-2">
                    <option value="browser">On this laptop</option>
                    <option value="rekognition" disabled={!rekognitionOk}>Amazon Rekognition{rekognitionOk ? "" : " (needs backend)"}</option>
                    {engine === "fake" ? <option value="fake">Scripted (test)</option> : null}
                  </select>
                </label>
              ) : null}
              <label className="flex items-center justify-between gap-2">Check every<select value={cfg.intervalS} onChange={(e) => setCfg({ intervalS: Number(e.target.value) })} className="h-8 rounded-md border border-input bg-card px-2">{[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} seconds</option>)}</select></label>
              <label className="flex items-center justify-between gap-2">Occupied / empty after<select value={cfg.debounceN} onChange={(e) => setCfg({ debounceN: Number(e.target.value) })} className="h-8 rounded-md border border-input bg-card px-2">{[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} checks</option>)}</select></label>
              <label className="flex items-center justify-between gap-2">Ping waiters after<select disabled={cfg.demoTimings} value={cfg.demoTimings ? DEMO_RULES.staffPingAfterS : cfg.staffPingAfterS} onChange={(e) => setCfg({ staffPingAfterS: Number(e.target.value) })} className="h-8 rounded-md border border-input bg-card px-2 disabled:opacity-60">{[[20, "20 seconds"], [30, "30 seconds"], [60, "1 minute"], [120, "2 minutes"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label className="flex items-center justify-between gap-2">Alert owner after<select disabled={cfg.demoTimings} value={s.settings.attendThresholdMin} onChange={(e) => updateSettings({ attendThresholdMin: Number(e.target.value) })} className="h-8 rounded-md border border-input bg-card px-2 disabled:opacity-60"><option value={0.5}>30 seconds</option><option value={0.75}>45 seconds</option><option value={1}>1 minute</option><option value={3}>3 minutes</option><option value={5}>5 minutes</option></select></label>
            </div>
          </details>
        </div>
      </div>

      {/* Consent first (NFR-PRIV-2): the camera starts only after this. */}
      <AlertDialog open={consent} onOpenChange={setConsent}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn on the camera?</AlertDialogTitle>
            <AlertDialogDescription>We'll use this laptop's camera on Table {tableId} for about a minute to show table tracking. Nothing is recorded or saved, and no faces are recognised. OK?</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <Button onClick={() => { setConsent(false); void begin("live"); }}><Webcam /> Start camera</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
