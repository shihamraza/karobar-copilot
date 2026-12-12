// Waiter-facing live camera view (FR-RST-6/10). Read-only mirror of what the owner's camera sees,
// shown on the staff screen's Floor tab so a waiter on their own phone can "look at the CCTV".
// Loaded by routes/staff.tsx through import.meta.glob, so deleting src/lib/cctv/ removes it without
// touching the staff screen (NFR-MAIN-4). Only numbers travel over the bus — never a frame.
import { useEffect, useRef, useState } from "react";
import { Video, Users } from "lucide-react";

import { mmss, useNow } from "@/lib/floor";

import { openBus, type CctvMsg, type LiveTable } from "./bus";

const STALE_MS = 12_000;

const PHASE_LABEL: Record<LiveTable["phase"], string> = {
  empty: "Empty", arriving: "Someone arriving", occupied: "Occupied", leaving: "Emptying",
};

export default function CctvLiveTables({ lang = "en" }: { name?: string; lang?: "en" | "ru" }) {
  const now = useNow();
  const [feed, setFeed] = useState<{ tables: LiveTable[]; n: number; at: number } | null>(null);
  const bus = useRef<ReturnType<typeof openBus> | null>(null);

  useEffect(() => {
    const b = openBus((m: CctvMsg) => {
      if (m.type === "tables") setFeed({ tables: m.tables, n: m.n, at: Date.now() });
      if (m.type === "stopped") setFeed(null);
    });
    bus.current = b;
    return () => { b.close(); bus.current = null; };
  }, []);

  // Hide the panel entirely when no camera is live, so it adds nothing in the common case.
  if (!feed || now - feed.at > STALE_MS) return null;
  const watched = feed.tables.filter((t) => t.phase !== "empty" || t.seatedAt !== null);
  if (!watched.length) return null;

  const title = lang === "ru" ? "Camera live · tables" : "Camera · live tables";
  const sub = lang === "ru" ? "Jo camera dekh raha hai" : "What the camera is watching right now";

  return (
    <section aria-label="Live camera tables" className="mx-auto mt-3 max-w-6xl px-4 sm:px-6">
      <div className="paper-card p-3 sm:p-4">
        <div className="mb-2 flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-destructive px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
            <span className="size-1.5 animate-pulse rounded-full bg-white" /> Live
          </span>
          <Video className="size-4 text-primary" aria-hidden="true" />
          <span className="font-display text-base font-semibold">{title}</span>
          <span className="ml-auto text-xs text-muted-foreground">{sub}</span>
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {watched.map((t) => {
            const seated = t.seatedAt !== null;
            const secs = seated ? Math.max(0, Math.floor((now - (t.seatedAt ?? now)) / 1000)) : 0;
            const waiting = seated && !t.attendedBy;
            const tone = t.attendedBy ? "border-espresso bg-espresso/10"
              : waiting && t.staffPings > 0 ? "border-primary bg-primary/10 animate-pulse"
                : waiting ? "border-mustard bg-mustard/10"
                  : t.phase === "arriving" ? "border-mustard bg-mustard/5"
                    : "border-border";
            return (
              <li key={t.tableId} data-testid={`cctv-live-${t.tableId}`} className={`rounded-md border p-2.5 ${tone}`}>
                <div className="flex items-baseline justify-between gap-1">
                  <span className="font-semibold">Table {t.tableId}</span>
                  {seated ? <span className="flex items-center gap-0.5 text-xs text-muted-foreground"><Users className="size-3" />{t.guests || 1}</span> : null}
                </div>
                <p className="font-display text-xl font-semibold tabular-nums">
                  {t.attendedBy ? mmss(t.attendedAfterS ?? 0) : waiting ? mmss(secs) : "–"}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {t.attendedBy ? `${lang === "ru" ? "Dekh liya" : "Attended"} · ${t.attendedBy}`
                    : t.phase === "arriving" ? `${PHASE_LABEL.arriving} · ${t.k}/${feed.n}`
                      : waiting ? (lang === "ru" ? "Waiter ka intezar" : "Waiting for a waiter")
                        : PHASE_LABEL[t.phase]}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
