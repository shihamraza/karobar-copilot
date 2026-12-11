// Self-drawn SVG city map: works offline and inside the sandboxed demo where map tiles are blocked (AC-10).
import { AREAS, pointAlong, type Job, type Pt } from "@/lib/delivery";
import { cn } from "@/lib/utils";

const W = 1000, H = 640;
const path = (pts: Pt[]) => pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ");

export function DeliveryMap({ job, progress, showRider, className }: { job: Job; progress: number; showRider: boolean; className?: string }) {
  const { route, fromPt, toPt } = job.quote;
  const { pt, heading } = pointAlong(route, progress);
  // Trail: every route corner already passed, then the rider.
  const lens = route.slice(1).map((p, k) => Math.hypot(p[0] - route[k]![0], p[1] - route[k]![1]));
  const total = lens.reduce((a, b) => a + b, 0);
  const done: Pt[] = [route[0]!];
  let acc = 0;
  lens.forEach((l, k) => { acc += l; if (acc <= progress * total) done.push(route[k + 1]!); });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn("w-full rounded-lg border border-border bg-[oklch(0.95_0.025_90)]", className)} role="img" aria-label={`Map: rider ${showRider ? `${Math.round(progress * 100)}% of the way` : "not yet moving"} from the shop to ${job.quote.to}`}>
      <defs>
        <pattern id="blocks" width="80" height="80" patternUnits="userSpaceOnUse"><rect width="80" height="80" fill="oklch(0.93 0.03 85)" /><rect x="6" y="6" width="68" height="68" rx="6" fill="oklch(0.9 0.035 82)" /></pattern>
      </defs>
      <rect width={W} height={H} fill="url(#blocks)" />
      <path d="M0,330 C200,300 380,350 520,320 S820,260 1000,290" fill="none" stroke="oklch(0.83 0.06 230)" strokeWidth="22" opacity="0.8" />
      <rect x="560" y="420" width="140" height="90" rx="14" fill="oklch(0.86 0.07 150)" opacity="0.8" />
      {[160, 320, 480, 640, 800].map((x) => <line key={`v${x}`} x1={x} y1={0} x2={x} y2={H} stroke="oklch(0.99 0.01 90)" strokeWidth="10" />)}
      {[120, 240, 400, 520].map((y) => <line key={`h${y}`} x1={0} y1={y} x2={W} y2={y} stroke="oklch(0.99 0.01 90)" strokeWidth="10" />)}
      {AREAS.map((a) => <text key={a.name} x={a.pt[0]} y={a.pt[1] - 22} textAnchor="middle" fontSize="18" fontFamily="DM Sans, sans-serif" fill="oklch(0.45 0.035 55)">{a.name}</text>)}
      <path d={path(route)} fill="none" stroke="oklch(0.47 0.13 32)" strokeWidth="6" strokeDasharray="4 12" strokeLinecap="round" opacity="0.6" />
      {showRider ? <path d={path([...done, pt])} fill="none" stroke="oklch(0.47 0.13 32)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" /> : null}
      <g transform={`translate(${fromPt[0]},${fromPt[1]})`}><circle r="20" fill="oklch(0.255 0.034 48)" /><text y="6" textAnchor="middle" fontSize="18" fill="white" fontWeight="700">S</text><text y="44" textAnchor="middle" fontSize="16" fontWeight="600" fill="oklch(0.27 0.035 50)">Pickup</text></g>
      <g transform={`translate(${toPt[0]},${toPt[1]})`}><path d="M0,-34 C18,-34 22,-18 22,-12 C22,4 0,22 0,22 C0,22 -22,4 -22,-12 C-22,-18 -18,-34 0,-34Z" fill="oklch(0.47 0.13 32)" /><circle cy="-13" r="7" fill="white" /><text y="44" textAnchor="middle" fontSize="16" fontWeight="600" fill="oklch(0.27 0.035 50)">Drop</text></g>
      {showRider ? (
        <g transform={`translate(${pt[0]},${pt[1]})`} style={{ transition: "transform 0.5s linear" }}>
          <circle r="24" fill="oklch(0.78 0.125 82)" opacity="0.35"><animate attributeName="r" values="18;30;18" dur="1.6s" repeatCount="indefinite" /></circle>
          <g transform={`rotate(${heading})`}><circle r="15" fill="oklch(0.255 0.034 48)" stroke="white" strokeWidth="3" /><path d="M2,-6 L10,0 L2,6 Z" fill="white" /></g>
        </g>
      ) : null}
    </svg>
  );
}
