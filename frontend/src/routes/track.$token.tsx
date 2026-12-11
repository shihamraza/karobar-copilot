import { createFileRoute } from "@tanstack/react-router";

import { DeliveryMap } from "@/components/delivery-map";
import { Logo, Stamp } from "@/components/paper";
import { DeliveryTimeline } from "@/components/delivery-panel";
import { STATE_LABEL, stateOf, useDeliveries } from "@/lib/delivery";

// Public customer tracking page: no login, unguessable token, and nothing but this one order (FR-SEC-3).
export const Route = createFileRoute("/track/$token")({
  head: () => ({ meta: [{ title: "Track your order" }, { name: "robots", content: "noindex" }] }),
  component: TrackPage,
});

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function TrackPage() {
  const { token } = Route.useParams();
  const { byToken, now } = useDeliveries();
  const job = byToken(token);
  const st = job ? stateOf(job, now) : null;
  return (
    <main className="tex-cream min-h-screen px-4 py-6">
      <div className="mx-auto max-w-xl">
        <p className="flex items-center gap-2 font-display text-lg font-semibold"><Logo className="size-8" /> {job ? job.quote.from.replace(/ \(.*\)$/, "") : "Karobar Copilot"}</p>
        {!job || !st ? <p className="paper-card mt-6 p-6 text-sm text-muted-foreground">This tracking link isn't active. Ask the shop for a new one.</p> : (
          <div className="paper-card mt-4 space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="font-display text-2xl font-semibold">Order {job.orderId}</h1>
              <Stamp tone={st.state === "delivered" ? "sage" : "ink"}>{STATE_LABEL[st.state]}</Stamp>
            </div>
            <p className="hand text-xl">{job.items}</p>
            {st.state !== "awaiting_approval" && st.state !== "cancelled" ? <DeliveryTimeline job={job} now={now} /> : null}
            {st.state !== "delivered" && st.state !== "cancelled" && st.state !== "awaiting_approval" ? <p className="font-display text-3xl font-semibold tabular-nums">Arriving in {mmss(st.etaSec)}</p> : null}
            <DeliveryMap job={job} progress={st.progress} showRider={["picked_up", "en_route", "delivered"].includes(st.state)} />
            <p className="text-xs text-muted-foreground">Rider: {job.rider.name.replace(" (demo)", "")} · {job.rider.vehicle}. Demo data: no real rider or customer.</p>
          </div>
        )}
      </div>
    </main>
  );
}
