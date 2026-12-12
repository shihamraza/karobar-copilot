import { useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";

import { cn } from "@/lib/utils";
import type { BizType } from "@/lib/demo-data";
import { BUSINESSES } from "@/lib/demo-data";
import type { Status } from "@/lib/orders";

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8", className)} aria-hidden="true">
      <rect width="64" height="64" rx="14" className="fill-espresso" />
      <path d="M12 20c7-3 14-3 20 1v26c-6-4-13-4-20-1z" className="fill-paper" />
      <path d="M52 20c-7-3-14-3-20 1v26c6-4 13-4 20-1z" className="fill-secondary" />
      <path d="M40 17v16l4-3 4 3V18z" className="fill-primary" />
    </svg>
  );
}

export const STATUS_NOTE: Record<Status, string> = {
  new: "bg-note-yellow",
  confirmed: "bg-note-blue",
  in_production: "bg-note-peach",
  ready: "bg-note-mint",
  out_for_delivery: "bg-note-pink",
  delivered: "bg-secondary",
  cancelled: "bg-muted",
};
export function statusLabel(status: Status, biz: BizType): string {
  if (status === "in_production") return BUSINESSES[biz].making;
  if (status === "out_for_delivery") return "On the way";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function Stamp({ children, tone = "primary", className }: { children: ReactNode; tone?: "primary" | "sage" | "ink" | "mustard"; className?: string }) {
  const tones = { primary: "text-primary", sage: "text-sage", ink: "text-foreground", mustard: "text-kraft-deep" };
  return <span className={cn("stamp", tones[tone], className)}>{children}</span>;
}

export function PageHeader({ kicker, title, sub, children }: { kicker: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="hand text-lg leading-none text-primary/90">{kicker}</p>
        <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{title}</h1>
        {sub ? <p className="mt-1.5 hidden max-w-2xl text-sm text-muted-foreground md:block">{sub}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function Paper({ title, icon, action, className, children }: { title?: string; icon?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn("paper-card p-5", className)}>
      {title ? (
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex min-w-0 items-center gap-2 font-display text-lg font-semibold text-foreground">
            {icon ? <span className="shrink-0 text-primary [&_svg]:size-4">{icon}</span> : null}
            <span className="truncate">{title}</span>
          </h2>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function Figure({ label, value, hint, up }: { label: string; value: string; hint?: string; up?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 truncate font-display text-2xl font-semibold tabular-nums text-foreground sm:text-3xl">{value}</p>
      {hint ? <p className={cn("mt-1 text-xs", up === undefined ? "text-muted-foreground" : up ? "text-sage" : "text-primary")}>{up === undefined ? "" : up ? "↑ " : "↓ "}{hint}</p> : null}
    </div>
  );
}

/** Rounded-pillar bar chart. `alt` draws a second, inked bar inside the first (revenue vs profit). */
export function Bars({ data, height = 180, format = String, altLabel, highlight }: { highlight?: number; data: { label: string; value: number; alt?: number }[]; height?: number; format?: (n: number) => string; altLabel?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const every = Math.ceil(data.length / 8);
  return (
    <div className="flex items-end gap-1.5 sm:gap-2" style={{ height }} role="img" aria-label="Bar chart">
      {data.map((d, i) => {
        const last = i === (highlight ?? data.length - 1);
        return (
          <div key={d.label + i} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={`${d.label}: ${format(d.value)}${d.alt !== undefined ? ` · ${altLabel ?? "alt"} ${format(d.alt)}` : ""}`}>
            <div className="relative flex w-full max-w-7 flex-1 items-end">
              <div className={cn("relative w-full origin-bottom rounded-full transition-all duration-500 group-hover:brightness-95", last ? "bg-primary" : "bg-kraft/70")} style={{ height: `${Math.max(4, (d.value / max) * 100)}%` }}>
                {d.alt !== undefined ? <div className={cn("absolute inset-x-0 bottom-0 rounded-full", last ? "bg-espresso/45" : "bg-sage/70")} style={{ height: `${Math.max(6, (d.alt / d.value) * 100)}%` }} /> : null}
              </div>
            </div>
            <span className="h-3 text-[10px] leading-none text-muted-foreground">{i % every === 0 || last ? d.label : ""}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Meter({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = Math.min(100, Math.round((value / Math.max(max, 0.001)) * 100));
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all duration-500", pct >= 100 ? "bg-primary" : pct >= 80 ? "bg-mustard" : "bg-sage")} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Two-sided card. Click or press Enter to turn it over. */
export function Flip({ front, back, className, label }: { front: ReactNode; back: ReactNode; className?: string; label: string }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <button type="button" aria-label={label} aria-pressed={flipped} data-flipped={flipped} onClick={() => setFlipped((f) => !f)} className={cn("flip block w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring", className)}>
      <span className="flip-inner block">
        <span className="flip-face block" aria-hidden={flipped}>{front}</span>
        <span className="flip-face flip-back block" aria-hidden={!flipped}>{back}</span>
      </span>
    </button>
  );
}

export function Reveal({ children, delay = 0, className, y = 28 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} initial={reduce ? false : { opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-12% 0px" }} transition={{ duration: 0.8, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}

/** Headline that rises word by word out of a mask, the way a page is uncovered. */
export function Words({ text, className, delay = 0, onView = true }: { text: string; className?: string; delay?: number; onView?: boolean }) {
  const reduce = useReducedMotion();
  const words = text.split(" ");
  return (
    <span className={className} aria-label={text}>
      {words.map((w, i) => {
        const anim = { y: "0%", opacity: 1, rotate: 0 };
        return (
          <span key={i} aria-hidden="true" className="inline-block overflow-hidden pb-[0.18em] align-bottom">
            <motion.span
              className="inline-block"
              initial={reduce ? false : { y: "105%", opacity: 0, rotate: 4 }}
              {...(onView ? { whileInView: anim, viewport: { once: true, margin: "-10% 0px" } } : { animate: anim })}
              transition={{ duration: 0.9, delay: delay + i * 0.07, ease: [0.2, 0.8, 0.2, 1] }}
            >
              {w}
              {i < words.length - 1 ? "\u00A0" : ""}
            </motion.span>
          </span>
        );
      })}
    </span>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="hand rounded-md border border-dashed border-border px-4 py-6 text-center text-xl text-muted-foreground">{children}</p>;
}
