import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Eye, EyeOff, MousePointerClick, Play, Square, Trash2, Video, Webcam } from "lucide-react";
import { toast } from "sonner";

import { EmptyNote, Meter, PageHeader, Paper, Stamp } from "@/components/paper";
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
const QUICK = { w: 22, h: 28 };
const canCamera = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
const EVENT_TEXT: Record<WatchEvent["kind"], string> = {
  arriving: "someone at the table", occupied: "occupied, timer started", staff_ping: "waiter screen pinged", owner_alert: "owner alerted",
  attended: "attended", leaving: "zone emptying", back: "guests back", closed: "session closed",
};

function CameraPage() {
  const store = useStore();
  const { s, biz, seatTable, clearTable, attendTable, setZone, pingOwner, updateSettings } = store;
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
  const [problem, setProblem] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [tableId, setTableId] = useState(2);
  const [quick, setQuick] = useState(false);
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
    if (changed) { setWatch(next); publish(next); }
  }, [s.tables, running, publish]);

  // The occupancy check: every cctv_interval_s (NFR-PERF-5), count confirmed tracks per zone (FR-RST-5…9).
  useEffect(() => {
    if (!running) return;
    const check = () => {
      const nowMs = Date.now();
      const counts = countPerZone(tracker.current.confirmed().map((t) => t.box), zonesRef.current);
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
        if (e.kind === "staff_ping") toast(`Waiter screen pinged: Table ${e.tableId}`, { description: `${e.guests} guest${e.guests === 1 ? "" : "s"} waiting ${mmss(e.waitedS ?? 0)}, nobody yet` });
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
    setRunning(false); setStarting(false); setStartedAt(null); setFps(0);
    bus.current?.post({ type: "stopped" });
    if (reason) toast(reason);
  }, []);

  // Stop the camera when the page is left or hidden for good.
  useEffect(() => {
    const off = () => stopAll();
    window.addEventListener("pagehide", off);
    return () => { window.removeEventListener("pagehide", off); stopAll(); };
  }, [stopAll]);
  useEffect(() => { if (running && source === "live" && startedAt && now - startedAt > AUTO_STOP_S * 1000) stopAll("Camera stopped after 5 minutes"); }, [now, running, source, startedAt, stopAll]);

  const begin = async (src: Source) => {
    setProblem(null); setStarting(true);
    try {
      // The camera owns its zoned tables from now on: start them empty (old seeded timers would ping at once).
      for (const z of zonesRef.current) clearTable(z.tableId);
      const ws: Record<number, TableWatch> = {};
      for (const z of zonesRef.current) ws[z.tableId] = fresh(z.tableId);
      watchRef.current = ws; setWatch(ws); setLog([]);
      const v = video.current;
      if (src === "live") {
        if (!canCamera()) throw new Error("This browser has no camera access here (it needs https or localhost).");
        let ms: MediaStream;
        try { ms = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
        catch (e) { throw new Error(e instanceof DOMException && e.name === "NotAllowedError" ? "The camera was blocked. Allow it in the address bar, or use a fallback." : "No camera was found or it is in use by another app."); }
        stream.current = ms;
        if (v) { v.src = ""; v.srcObject = ms; await v.play(); }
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

  const toggleDemo = (on: boolean) => {
    setCfg({ demoTimings: on });
    updateSettings({ attendThresholdMin: on ? DEMO_RULES.ownerAfterS / 60 : 3 });
  };

  // ---- zone editor (FR-RST-3): drag to draw, drag a zone to move, corner to resize; Quick zone = one click.
  const pt = (e: React.PointerEvent) => {
    const r = frame.current!.getBoundingClientRect();
    return { x: Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)), y: Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)) };
  };
  const onDown = (e: React.PointerEvent) => {
    const p = pt(e);
    const target = (e.target as HTMLElement).dataset;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    if (quick) {
      const z = { tableId, x: Math.max(0, Math.min(100 - QUICK.w, p.x - QUICK.w / 2)), y: Math.max(0, Math.min(100 - QUICK.h, p.y - QUICK.h / 2)), w: QUICK.w, h: QUICK.h };
      setZone(z); setQuick(false);
      if (running) { const w = { ...watchRef.current, [tableId]: fresh(tableId) }; clearTable(tableId); watchRef.current = w; setWatch(w); }
      toast(`Zone placed for Table ${tableId}`, { description: "Drag it to adjust, or drag its corner to resize." });
      return;
    }
    const z = s.zones.find((x) => x.tableId === Number(target["zone"]));
    if (z && target["handle"]) { setDrag({ mode: "resize", id: z.tableId, sx: p.x, sy: p.y, z }); return; }
    if (z) { setDrag({ mode: "move", id: z.tableId, sx: p.x, sy: p.y, z }); return; }
    setDrag({ mode: "draw", id: tableId, sx: p.x, sy: p.y, z: { tableId, x: p.x, y: p.y, w: 0, h: 0 } });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = pt(e), dx = p.x - drag.sx, dy = p.y - drag.sy;
    const z = drag.mode === "move" ? { ...drag.z, x: Math.max(0, Math.min(100 - drag.z.w, drag.z.x + dx)), y: Math.max(0, Math.min(100 - drag.z.h, drag.z.y + dy)) }
      : drag.mode === "resize" ? { ...drag.z, w: Math.max(4, drag.z.w + dx), h: Math.max(4, drag.z.h + dy) }
      : { tableId: drag.id, x: Math.min(p.x, drag.sx), y: Math.min(p.y, drag.sy), w: Math.abs(dx), h: Math.abs(dy) };
    setDrag({ ...drag, z });
  };
  const onUp = () => {
    if (!drag) return;
    if (!(drag.mode === "draw" && drag.z.w < 3 && drag.z.h < 3)) setZone(drag.z);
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
  const zoneTone = (w: TableWatch | undefined) =>
    !w || w.phase === "empty" ? "border-sage bg-sage/10 text-sage"
      : w.phase === "arriving" ? "border-mustard bg-mustard/15 text-mustard"
        : w.attendedBy ? "border-espresso bg-espresso/15 text-paper"
          : cn("border-primary bg-primary/15 text-primary-foreground", w.staffPings > 0 && "animate-pulse");

  return (
    <>
      <PageHeader kicker="Restaurant pack · optional module" title="Camera table monitoring" sub="People are detected on this laptop and counted inside each table zone. A table is occupied only after several checks in a row, its timer starts, the waiter screen is pinged if nobody comes, and a waiter's tap stops it. No faces, no identities, nothing recorded.">
        {running
          ? <Button size="lg" variant="destructive" onClick={() => stopAll()}><Square /> Stop camera</Button>
          : source === "live"
            ? <Button size="lg" disabled={starting} onClick={() => setConsent(true)}><Webcam /> {starting ? "Starting…" : "Start camera"}</Button>
            : <Button size="lg" disabled={starting || (source === "video" && !videoUrl)} onClick={() => void begin(source)}><Play /> {source === "video" ? "Start staged video" : "Run scripted demo"}</Button>}
      </PageHeader>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Paper title="Frame" icon={<Camera />} action={
          <div className="flex flex-wrap items-center justify-end gap-1.5 text-[11px] font-semibold">
            {isLive ? <span data-testid="live-pill" className="flex items-center gap-1.5 rounded-full bg-destructive px-2 py-0.5 uppercase tracking-wider text-white"><span className="size-1.5 animate-pulse rounded-full bg-white" />LIVE · not recorded · {mmss(leftS)}</span> : null}
            {running ? <span className="rounded-full border border-border px-2 py-0.5 tabular-nums">{fps} fps</span> : null}
            <span className="rounded-full border border-border px-2 py-0.5">Detector: {engineLabel}</span>
            {source !== "scripted" ? <button type="button" aria-pressed={privacy} onClick={() => setPrivacy(!privacy)} className={cn("flex items-center gap-1 rounded-full border px-2 py-0.5", privacy ? "border-sage bg-sage/15" : "border-border")}>{privacy ? <EyeOff className="size-3" /> : <Eye className="size-3" />} Privacy view {privacy ? "on" : "off"}</button> : null}
          </div>
        }>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <div className="flex rounded-full border border-border bg-muted p-0.5" role="group" aria-label="Camera source">
              <button type="button" disabled={running} aria-pressed={source === "live"} onClick={() => setSource("live")} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1 disabled:opacity-60", source === "live" ? "bg-card shadow-xs" : "text-muted-foreground")}><Webcam className="size-3.5" /> Live camera</button>
              <label className={cn("flex items-center gap-1.5 rounded-full px-3 py-1", running ? "pointer-events-none opacity-60" : "cursor-pointer", source === "video" ? "bg-card shadow-xs" : "text-muted-foreground")}><Video className="size-3.5" /> Staged video<input type="file" accept="video/*" className="sr-only" disabled={running} onChange={(e) => { const f = e.target.files?.[0]; if (f) { if (videoUrl) URL.revokeObjectURL(videoUrl); setVideoUrl(URL.createObjectURL(f)); setSource("video"); } }} /></label>
              <button type="button" disabled={running} aria-pressed={source === "scripted"} onClick={() => setSource("scripted")} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1 disabled:opacity-60", source === "scripted" ? "bg-card shadow-xs" : "text-muted-foreground")}><Play className="size-3.5" /> Scripted demo</button>
            </div>
            {source !== "scripted" && !running ? (
              <label className="flex items-center gap-1.5">Detector
                <select value={engine} onChange={(e) => setEngine(e.target.value as Engine)} className="h-8 rounded-md border border-input bg-card px-2">
                  <option value="browser">On this laptop (MediaPipe)</option>
                  <option value="rekognition" disabled={!rekognitionOk}>Amazon Rekognition{rekognitionOk ? "" : " (backend in mock mode)"}</option>
                  {engine === "fake" ? <option value="fake">Scripted (test)</option> : null}
                </select>
              </label>
            ) : null}
            <label className="flex items-center gap-1.5">Zone for <select value={tableId} onChange={(e) => setTableId(Number(e.target.value))} className="h-8 rounded-md border border-input bg-card px-2">{s.tables.map((t) => <option key={t.id} value={t.id}>Table {t.id}</option>)}</select></label>
            <Button size="sm" variant={quick ? "default" : "outline"} aria-pressed={quick} onClick={() => setQuick(!quick)}><MousePointerClick /> {quick ? "Click the table…" : "Quick zone"}</Button>
          </div>

          <div ref={frame} role="application" aria-label="Camera frame. Drag to draw a table zone; drag a zone to move it; drag its corner to resize. With Quick zone on, click a table once." className={cn("relative aspect-video w-full touch-none select-none overflow-hidden rounded-md border border-border bg-espresso", quick ? "cursor-cell" : "cursor-crosshair")} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
            {source === "scripted" ? (
              <div className="absolute inset-0" aria-hidden="true">
                <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-kraft-deep/50 to-transparent" />
                {[{ x: 8, y: 60, w: 18 }, { x: 34, y: 62, w: 14 }, { x: 57, y: 58, w: 20 }].map((t, i) => <div key={i} className="absolute rounded-md bg-kraft/70" style={{ left: `${t.x}%`, top: `${t.y}%`, width: `${t.w}%`, height: "14%" }} />)}
              </div>
            ) : null}
            {/* The video element is only a source for the canvas; it's never shown directly (privacy view). */}
            <video ref={video} src={source === "video" ? videoUrl ?? undefined : undefined} className="pointer-events-none absolute inset-0 size-full opacity-0" muted loop playsInline aria-hidden="true" />
            <canvas ref={canvas} width={CANVAS_W} height={CANVAS_H} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
            {!running && source !== "scripted" ? (
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center text-sm text-paper/80">
                <p className="max-w-sm px-4">{source === "live" ? "Camera is off. Click Start camera; you'll be asked for consent first." : videoUrl ? "Staged video loaded. Click Start staged video." : "Choose a staged video of team members."}</p>
              </div>
            ) : null}
            <span className="absolute left-3 top-3 rounded-sm bg-primary px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary-foreground">Staged / live demo, not real customers</span>
            {zones.map((z) => {
              const w = watch[z.tableId];
              const secs = w && w.seatedAt !== null ? (w.attendedBy ? w.attendedAfterS ?? 0 : waitedS(w, now)) : null;
              const state = !running || !w ? "not watched" : w.phase === "arriving" ? `arriving ${w.k}/${rules.n}` : w.phase === "leaving" ? `leaving ${w.k}/${rules.n}` : w.phase === "empty" ? "empty" : w.attendedBy ? `attended by ${w.attendedBy}` : "occupied";
              return (
                <div key={z.tableId} data-zone={z.tableId} data-testid={`zone-${z.tableId}`} data-phase={w?.phase ?? "none"} className={cn("absolute cursor-move border-2 border-dashed", zoneTone(running ? w : undefined))} style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, height: `${z.h}%` }}>
                  <span data-zone={z.tableId} className="absolute -bottom-5 left-0 whitespace-nowrap rounded-sm bg-espresso/85 px-1 py-px text-[8px] font-bold text-paper sm:-bottom-6 sm:px-1.5 sm:py-0.5 sm:text-[11px]">
                    T{z.tableId} · {state}{w && w.phase !== "empty" && w.phase !== "arriving" ? ` · ${w.guests} guest${w.guests === 1 ? "" : "s"}` : ""}{secs !== null ? ` · ${mmss(secs)}` : ""}
                  </span>
                  <span data-zone={z.tableId} data-handle="1" className="absolute -bottom-1.5 -right-1.5 size-3 cursor-se-resize rounded-sm bg-mustard" />
                </div>
              );
            })}
            {drag?.mode === "draw" ? <div className="pointer-events-none absolute border-2 border-dashed border-paper" style={{ left: `${drag.z.x}%`, top: `${drag.z.y}%`, width: `${drag.z.w}%`, height: `${drag.z.h}%` }} /> : null}
          </div>
          {problem ? (
            <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-primary">{problem}</span>
              <Button size="sm" variant="outline" onClick={() => { setProblem(null); setSource("video"); }}><Video /> Use a staged video</Button>
              <Button size="sm" variant="outline" onClick={() => { setProblem(null); void begin("scripted"); }}><Play /> Run the scripted demo</Button>
            </div>
          ) : null}
          <p className="mt-2 text-xs text-muted-foreground">Person detection only: no face recognition, no identification, and no telling staff from customers by appearance (FR-RST-11). Track numbers are anonymous and reset when the camera stops. Frames are analysed in memory and dropped; nothing is recorded, saved or uploaded{engine === "rekognition" ? " (the Rekognition engine sends a frame every few seconds and the backend does not keep it)" : ""}.</p>
        </Paper>

        <div className="grid content-start gap-4">
          <Paper title="Tables">
            <ul className="space-y-2">
              {s.tables.map((t) => {
                const w = watch[t.id];
                const zoned = s.zones.some((z) => z.tableId === t.id && z.w > 0);
                const secs = t.seatedAt === null ? null : Math.max(0, Math.floor((now - t.seatedAt) / 1000));
                const late = secs !== null && !t.attendedBy && secs > thresholdS;
                return (
                  <li key={t.id} data-testid={`table-card-${t.id}`} className={cn("flex items-center justify-between gap-2 rounded-md border p-2 text-sm", late ? "border-primary bg-primary/8" : "border-border")}>
                    <span className="min-w-0">
                      <b>T{t.id}</b>{running && w && w.phase !== "empty" ? <span className="text-muted-foreground"> · {w.guests} guest{w.guests === 1 ? "" : "s"}</span> : null} · {secs === null ? (running && w?.phase === "arriving" ? `arriving ${w.k}/${rules.n}` : "free") : t.attendedBy ? `attended by ${t.attendedBy} in ${mmss(t.attendedAfterSecs ?? 0)}` : <span className={cn("tabular-nums", late && "font-semibold text-primary")}>waiting {mmss(secs)}</span>}
                      {zoned ? <span className="ml-1 text-[10px] font-semibold uppercase text-sage">camera</span> : null}
                    </span>
                    <span className="flex gap-1">
                      {secs !== null && !t.attendedBy ? STAFF.slice(0, 2).map((st) => <Button key={st.name} size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => attendTable(t.id, st.name)}>{st.name}</Button>) : null}
                      {zoned ? <Button size="sm" variant="ghost" className="h-7 px-2" aria-label={`Delete zone for table ${t.id}`} onClick={() => removeZone(t.id)}><Trash2 className="size-3.5" /></Button> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">Waiters tap “I'm on it” on the <Link to="/staff" className="text-primary underline">waiter screen</Link> (another window, or a phone on the same Wi-Fi); the buttons here are for the demo.</p>
          </Paper>
          <Paper title="Rules">
            <div className="grid gap-3 text-sm">
              <label className="flex items-center justify-between gap-2"><span><span className="block font-medium">Demo timings</span><span className="text-xs text-muted-foreground">Ping staff at 0:20, owner at 0:45</span></span><Switch checked={cfg.demoTimings} onCheckedChange={toggleDemo} aria-label="Demo timings" /></label>
              <label className="flex items-center justify-between gap-2">Check every<select value={cfg.intervalS} onChange={(e) => setCfg({ intervalS: Number(e.target.value) })} className="h-8 rounded-md border border-input bg-card px-2">{[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} seconds</option>)}</select></label>
              <label className="flex items-center justify-between gap-2">Occupied / empty after<select value={cfg.debounceN} onChange={(e) => setCfg({ debounceN: Number(e.target.value) })} className="h-8 rounded-md border border-input bg-card px-2">{[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} checks in a row</option>)}</select></label>
              <label className="flex items-center justify-between gap-2">Ping waiters after<select disabled={cfg.demoTimings} value={cfg.demoTimings ? DEMO_RULES.staffPingAfterS : cfg.staffPingAfterS} onChange={(e) => setCfg({ staffPingAfterS: Number(e.target.value) })} className="h-8 rounded-md border border-input bg-card px-2 disabled:opacity-60">{[[20, "20 seconds"], [30, "30 seconds"], [60, "1 minute"], [120, "2 minutes"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label className="flex items-center justify-between gap-2">Alert owner after<select disabled={cfg.demoTimings} value={s.settings.attendThresholdMin} onChange={(e) => updateSettings({ attendThresholdMin: Number(e.target.value) })} className="h-8 rounded-md border border-input bg-card px-2 disabled:opacity-60"><option value={0.5}>30 seconds</option><option value={0.75}>45 seconds (demo)</option><option value={1}>1 minute</option><option value={3}>3 minutes</option><option value={5}>5 minutes</option></select></label>
            </div>
          </Paper>
          <Paper title="What the camera saw">
            {log.length ? (
              <ol className="max-h-56 space-y-1 overflow-auto text-xs" data-testid="cctv-log">
                {log.map((e, i) => <li key={`${e.at}-${i}`} className="flex gap-2"><span className="shrink-0 tabular-nums text-muted-foreground">{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span><span><b>T{e.tableId}</b> {EVENT_TEXT[e.kind]}{e.kind === "attended" ? ` by ${e.waiter} in ${mmss(e.waitedS ?? 0)}` : e.waitedS !== undefined && e.kind !== "closed" ? ` at ${mmss(e.waitedS)}` : ""}{["occupied", "staff_ping"].includes(e.kind) ? ` · ${e.guests} guest${e.guests === 1 ? "" : "s"}` : ""}</span></li>)}
              </ol>
            ) : <p className="text-xs text-muted-foreground">Events appear here while the camera runs: only times, table numbers and counts.</p>}
          </Paper>
          <Paper title="Time to attend">
            <ul className="space-y-2.5" data-testid="attend-stats">{stats.map((w) => <li key={w.name}><p className="flex justify-between text-sm"><span>{w.name} <span className="text-xs text-muted-foreground">· {w.attended}{w.today ? ` (${w.today} today)` : ""}</span></span><span className="tabular-nums">{mmss(w.avg)}</span></p><Meter value={w.avg} max={300} className="mt-1" /></li>)}</ul>
          </Paper>
        </div>
      </div>
      {!s.zones.some((z) => z.w > 0) ? <p className="mt-3 text-sm text-muted-foreground"><Stamp tone="ink">Tip</Stamp> Use Quick zone and click a table, or drag a rectangle over it.</p> : null}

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
