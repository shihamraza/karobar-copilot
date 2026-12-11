import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Camera, Play, Square, Trash2, Video, Webcam } from "lucide-react";

import { EmptyNote, Meter, PageHeader, Paper, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { API_URL } from "@/lib/api";
import { session } from "@/lib/auth";
import { mmss, staffStats, useLateTablePings, useNow } from "@/lib/floor";
import { STAFF } from "@/lib/demo-data";
import { useStore, type Zone } from "@/lib/store";
import { cn } from "@/lib/utils";

// Optional restaurant CCTV module (FR-RST-1…12). Removable: nothing else imports this page.
export const Route = createFileRoute("/app/camera")({
  head: () => ({ meta: [{ title: "Camera tables — Karobar Copilot" }] }),
  component: CameraPage,
});

type Box = { x: number; y: number; w: number; h: number; confidence: number };
type Source = "scripted" | "video" | "webcam";
const centreIn = (b: Box, z: Zone) => { const cx = b.x + b.w / 2, cy = b.y + b.h / 2; return cx >= z.x && cx <= z.x + z.w && cy >= z.y && cy <= z.y + z.h; };

// Scripted demo (AC-9): a staged person walks in and sits at table 2, a second guest joins table 1 later.
function scripted(t: number): Box[] {
  const out: Box[] = [];
  if (t >= 4) out.push(t < 7 ? { x: 70 - (t - 4) * 9, y: 40, w: 8, h: 30, confidence: 0.93 } : { x: 37, y: 52, w: 8, h: 26, confidence: 0.96 });
  if (t >= 40) out.push({ x: 12, y: 55, w: 8, h: 25, confidence: 0.91 });
  return out;
}

function CameraPage() {
  const { s, biz, seatTable, clearTable, attendTable, setZone, pingOwner, updateSettings } = useStore();
  const now = useNow();
  const [source, setSource] = useState<Source>("scripted");
  const [running, setRunning] = useState(false);
  const [interval, setIntervalS] = useState(3);
  const [debounce, setDebounce] = useState(3);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [manual, setManual] = useState<Box[]>([]);
  const [counts, setCounts] = useState<Record<number, { inN: number; outN: number }>>({});
  const [lastCheck, setLastCheck] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [tableId, setTableId] = useState(2);
  const [drag, setDrag] = useState<{ mode: "draw" | "move" | "resize"; id: number; sx: number; sy: number; z: Zone } | null>(null);
  const start = useRef(0);
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  useLateTablePings(s.tables, s.settings.attendThresholdMin, now, pingOwner);

  // Webcam / staged video: grab a frame every few seconds and ask the backend (Amazon Rekognition) for people.
  const detect = async (): Promise<Box[]> => {
    if (source === "scripted") return scripted((Date.now() - start.current) / 1000);
    const v = video.current;
    if (!v || !v.videoWidth) return manual;
    try {
      const c = document.createElement("canvas");
      c.width = 640; c.height = Math.round((640 * v.videoHeight) / v.videoWidth);
      c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.7));
      if (!blob) return manual;
      const fd = new FormData(); fd.append("file", blob, "frame.jpg");
      const token = session()?.token;
      const res = await fetch(`${API_URL}/api/cctv/frame`, { method: "POST", body: fd, headers: token && !token.startsWith("demo-") ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error(String(res.status));
      const j = (await res.json()) as { persons: Box[] };
      setNote(null);
      return j.persons;
    } catch {
      setNote("The camera endpoint (Rekognition) isn't on the backend yet, so click the frame to place or remove a person by hand (mock mode).");
      return manual;
    }
  };

  useEffect(() => {
    if (!running) return;
    let alive = true;
    const tick = async () => {
      const found = await detect();
      if (!alive) return;
      setBoxes(found);
      setLastCheck(Date.now());
      setCounts((prev) => {
        const next: Record<number, { inN: number; outN: number }> = {};
        for (const z of s.zones) {
          const inside = found.some((b) => centreIn(b, z));
          const p = prev[z.tableId] ?? { inN: 0, outN: 0 };
          const c = inside ? { inN: p.inN + 1, outN: 0 } : { inN: 0, outN: p.outN + 1 };
          const t = s.tables.find((x) => x.id === z.tableId);
          // FR-RST-5 / 9: occupied after N consecutive checks with a person inside; closed after N empty checks.
          if (inside && c.inN === debounce && t && t.seatedAt === null) seatTable(z.tableId);
          if (!inside && c.outN === debounce && t && t.seatedAt !== null) clearTable(z.tableId);
          next[z.tableId] = c;
        }
        return next;
      });
    };
    void tick();
    const id = setInterval(() => void tick(), interval * 1000);
    return () => { alive = false; clearInterval(id); };
  }, [running, interval, debounce, source, s.zones, s.tables, manual]); // eslint-disable-line react-hooks/exhaustive-deps

  const runDemo = () => {
    for (const z of s.zones) clearTable(z.tableId);
    setCounts({}); setBoxes([]); setSource("scripted"); start.current = Date.now(); setRunning(true);
  };
  const useWebcam = async () => {
    setSource("webcam");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      if (video.current) { video.current.srcObject = stream; await video.current.play(); }
      setNote(null);
    } catch { setNote("The browser blocked the camera here. Use the scripted demo or upload a staged video."); }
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
      : drag.mode === "resize" ? { ...drag.z, w: Math.max(4, drag.z.w + dx), h: Math.max(4, drag.z.h + dy) }
      : { tableId: drag.id, x: Math.min(p.x, drag.sx), y: Math.min(p.y, drag.sy), w: Math.abs(dx), h: Math.abs(dy) };
    setDrag({ ...drag, z });
  };
  const onUp = (e: React.PointerEvent) => {
    if (!drag) return;
    if (drag.mode === "draw" && drag.z.w < 3 && drag.z.h < 3) {
      // A click (not a drag) in manual mode places or removes a person (mock detector, FR-RST-4).
      if (source !== "scripted") { const p = pt(e); const hit = manual.findIndex((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h); setManual(hit >= 0 ? manual.filter((_, i) => i !== hit) : [...manual, { x: p.x - 4, y: p.y - 13, w: 8, h: 26, confidence: 1 }]); }
    } else setZone(drag.z);
    setDrag(null);
  };
  const removeZone = (id: number) => setZone({ tableId: id, x: -100, y: -100, w: 0, h: 0 });
  const zones = s.zones.filter((z) => z.w > 0).map((z) => (drag && drag.mode !== "draw" && drag.id === z.tableId ? drag.z : z));
  const stats = staffStats(s.attendLog);

  if (biz !== "restaurant" || !s.settings.cctv) {
    return (
      <>
        <PageHeader kicker="Restaurant pack · optional" title="Camera table monitoring" />
        <EmptyNote>{biz !== "restaurant" ? "This module is only for restaurants." : "The camera module is off."} Turn it on in <Link to="/app/settings" className="text-primary underline">Settings</Link>.</EmptyNote>
      </>
    );
  }
  return (
    <>
      <PageHeader kicker="Restaurant pack · optional module" title="Camera table monitoring" sub="Amazon Rekognition counts people inside each table zone. A table is marked occupied only after several checks in a row, its timer starts, and a waiter's tap stops it. No faces, no identities.">
        <Button onClick={runDemo}><Play /> Run the camera demo</Button>
        {running ? <Button variant="outline" onClick={() => setRunning(false)}><Square /> Stop</Button> : <Button variant="outline" onClick={() => { start.current = Date.now(); setRunning(true); }}><Play /> Start checking</Button>}
      </PageHeader>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Paper title="Frame" icon={<Camera />} action={<span className="text-xs text-muted-foreground">{running ? `Checking every ${interval} s · last ${lastCheck ? Math.max(0, Math.round((now - lastCheck) / 1000)) : "–"} s ago` : "Paused"}</span>}>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <div className="flex rounded-full border border-border bg-muted p-0.5" role="group" aria-label="Camera source">
              <button type="button" aria-pressed={source === "scripted"} onClick={() => setSource("scripted")} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1", source === "scripted" ? "bg-card shadow-xs" : "text-muted-foreground")}><Play className="size-3.5" /> Scripted demo</button>
              <label className={cn("flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1", source === "video" ? "bg-card shadow-xs" : "text-muted-foreground")}><Video className="size-3.5" /> Staged video<input type="file" accept="video/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setVideoUrl(URL.createObjectURL(f)); setSource("video"); } }} /></label>
              <button type="button" aria-pressed={source === "webcam"} onClick={() => void useWebcam()} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1", source === "webcam" ? "bg-card shadow-xs" : "text-muted-foreground")}><Webcam className="size-3.5" /> Webcam</button>
            </div>
            <label className="flex items-center gap-1.5">Draw zone for <select value={tableId} onChange={(e) => setTableId(Number(e.target.value))} className="h-8 rounded-md border border-input bg-card px-2">{s.tables.map((t) => <option key={t.id} value={t.id}>Table {t.id}</option>)}</select></label>
          </div>
          <div ref={frame} role="application" aria-label="Camera frame. Drag to draw a table zone; drag a zone to move it; drag its corner to resize." className="relative aspect-video w-full cursor-crosshair touch-none select-none overflow-hidden rounded-md border border-border bg-espresso" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
            {source === "scripted" ? (
              <div className="absolute inset-0" aria-hidden="true">
                <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-kraft-deep/50 to-transparent" />
                {[{ x: 8, y: 60, w: 18 }, { x: 34, y: 62, w: 14 }, { x: 57, y: 58, w: 20 }].map((t, i) => <div key={i} className="absolute rounded-md bg-kraft/70" style={{ left: `${t.x}%`, top: `${t.y}%`, width: `${t.w}%`, height: "14%" }} />)}
              </div>
            ) : <video ref={video} src={videoUrl ?? undefined} className="absolute inset-0 size-full object-cover" muted loop playsInline autoPlay />}
            <span className="absolute left-3 top-3 rounded-sm bg-primary px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary-foreground">Staged footage, not real customers</span>
            {zones.map((z) => {
              const c = counts[z.tableId];
              const t = s.tables.find((x) => x.id === z.tableId);
              return (
                <div key={z.tableId} data-zone={z.tableId} className={cn("absolute cursor-move border-2", t?.seatedAt ? "border-primary bg-primary/15" : "border-mustard bg-mustard/10")} style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, height: `${z.h}%` }}>
                  <span data-zone={z.tableId} className="absolute -top-5 left-0 whitespace-nowrap text-xs font-bold text-mustard">T{z.tableId} · {c ? (c.inN ? `${Math.min(c.inN, debounce)}/${debounce} checks` : t?.seatedAt ? `empty ${Math.min(c.outN, debounce)}/${debounce}` : "free") : "free"}</span>
                  <span data-zone={z.tableId} data-handle="1" className="absolute -bottom-1.5 -right-1.5 size-3 cursor-se-resize rounded-sm bg-mustard" />
                </div>
              );
            })}
            {boxes.map((b, i) => <div key={i} className="pointer-events-none absolute border-2 border-sage" style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` }}><span className="absolute -top-4 left-0 text-[10px] font-bold text-sage">Person {Math.round(b.confidence * 100)}%</span></div>)}
            {source === "scripted" ? boxes.map((b, i) => <div key={`p${i}`} className="pointer-events-none absolute" style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` }} aria-hidden="true"><div className="mx-auto mt-1 size-[38%] rounded-full bg-paper/80" /><div className="mx-auto mt-0.5 h-[52%] w-[70%] rounded-t-full bg-paper/70" /></div>) : null}
            {drag?.mode === "draw" ? <div className="pointer-events-none absolute border-2 border-dashed border-paper" style={{ left: `${drag.z.x}%`, top: `${drag.z.y}%`, width: `${drag.z.w}%`, height: `${drag.z.h}%` }} /> : null}
          </div>
          {note ? <p className="mt-2 text-xs text-primary">{note}</p> : null}
          <p className="mt-2 text-xs text-muted-foreground">Person detection only: no face recognition, no identification, and no telling staff from customers (FR-RST-11). Frames are sent for detection and not kept.</p>
        </Paper>

        <div className="grid content-start gap-4">
          <Paper title="Rules">
            <div className="grid gap-3 text-sm">
              <label className="flex items-center justify-between gap-2">Check every<select value={interval} onChange={(e) => setIntervalS(Number(e.target.value))} className="h-8 rounded-md border border-input bg-card px-2">{[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} seconds</option>)}</select></label>
              <label className="flex items-center justify-between gap-2">Occupied / empty after<select value={debounce} onChange={(e) => setDebounce(Number(e.target.value))} className="h-8 rounded-md border border-input bg-card px-2">{[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} checks in a row</option>)}</select></label>
              <label className="flex items-center justify-between gap-2">Alert owner after<select value={s.settings.attendThresholdMin} onChange={(e) => updateSettings({ attendThresholdMin: Number(e.target.value) })} className="h-8 rounded-md border border-input bg-card px-2"><option value={0.5}>30 seconds (demo)</option><option value={1}>1 minute</option><option value={3}>3 minutes</option><option value={5}>5 minutes</option></select></label>
            </div>
          </Paper>
          <Paper title="Tables">
            <ul className="space-y-2">
              {s.tables.map((t) => {
                const secs = t.seatedAt === null ? null : Math.max(0, Math.floor((now - t.seatedAt) / 1000));
                const late = secs !== null && !t.attendedBy && secs > s.settings.attendThresholdMin * 60;
                return (
                  <li key={t.id} className={cn("flex items-center justify-between gap-2 rounded-md border p-2 text-sm", late ? "border-primary bg-primary/8" : "border-border")}>
                    <span><b>T{t.id}</b> · {secs === null ? "free" : t.attendedBy ? `attended by ${t.attendedBy}` : <span className={cn("tabular-nums", late && "font-semibold text-primary")}>waiting {mmss(secs)}</span>}</span>
                    <span className="flex gap-1">
                      {secs !== null && !t.attendedBy ? STAFF.slice(0, 2).map((w) => <Button key={w.name} size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => attendTable(t.id, w.name)}>{w.name}</Button>) : null}
                      {s.zones.some((z) => z.tableId === t.id && z.w > 0) ? <Button size="sm" variant="ghost" className="h-7 px-2" aria-label={`Delete zone for table ${t.id}`} onClick={() => removeZone(t.id)}><Trash2 className="size-3.5" /></Button> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">Waiters tap “I'm on it” on the <Link to="/staff" className="text-primary underline">staff screen</Link>; the buttons here are for the demo.</p>
          </Paper>
          <Paper title="Time to attend">
            <ul className="space-y-2.5">{stats.map((w) => <li key={w.name}><p className="flex justify-between text-sm"><span>{w.name} <span className="text-xs text-muted-foreground">· {w.attended}</span></span><span className="tabular-nums">{mmss(w.avg)}</span></p><Meter value={w.avg} max={300} className="mt-1" /></li>)}</ul>
          </Paper>
        </div>
      </div>
      {!s.zones.some((z) => z.w > 0) ? <p className="mt-3 text-sm text-muted-foreground"><Stamp tone="ink">Tip</Stamp> Draw a rectangle over each table on the frame first.</p> : null}
    </>
  );
}
