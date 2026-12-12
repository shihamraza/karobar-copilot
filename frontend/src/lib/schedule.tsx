// Manual lines on the bakery production schedule ("Add to schedule"): things to bake that aren't an order.
// Demo mode keeps them in sessionStorage next to the demo store; with the backend they live in
// /api/schedule/items. Same shape either way, so the pack page doesn't care which.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { api } from "./api";
import { session } from "./auth";
import { useDataSource } from "./data-source";

export type ScheduleItem = { id: string; productId: string | null; name: string; qty: number; due: string | null; slot: string; notes: string; manual: true };
export type ScheduleInput = Omit<ScheduleItem, "id" | "manual">;

// Standard two-hour baking slots (the same labels orders carry in pack["Slot"]).
export const SLOTS = ["10:00 AM–12:00 PM", "12:00–2:00 PM", "2:00–4:00 PM", "4:00–6:00 PM", "6:00–8:00 PM", "8:00–10:00 PM"];

const KEY = "kc-schedule-v1";
const load = (): ScheduleItem[] => { try { return JSON.parse(window.sessionStorage.getItem(KEY) ?? "[]") as ScheduleItem[]; } catch { return []; } };
const save = (xs: ScheduleItem[]) => { try { window.sessionStorage.setItem(KEY, JSON.stringify(xs)); } catch { /* storage blocked */ } };

/* eslint-disable @typescript-eslint/no-explicit-any */
const fromApi = (x: any): ScheduleItem => ({
  id: String(x.id), productId: x.product_id ? String(x.product_id) : null, name: x.name, qty: x.qty,
  due: x.due_at ? (/[zZ]|[+-]\d\d:?\d\d$/.test(x.due_at) ? x.due_at : `${x.due_at}Z`) : null, slot: x.slot ?? "", notes: x.notes ?? "", manual: true,
});
const toApi = (x: Partial<ScheduleInput>) => ({
  ...(x.productId !== undefined ? { product_id: x.productId ? Number(x.productId) : null } : {}),
  ...(x.name !== undefined ? { name: x.name } : {}), ...(x.qty !== undefined ? { qty: x.qty } : {}),
  ...(x.due !== undefined ? { due_at: x.due } : {}), ...(x.slot !== undefined ? { slot: x.slot } : {}), ...(x.notes !== undefined ? { notes: x.notes } : {}),
});

export function useSchedule() {
  const { mode } = useDataSource();
  const server = mode === "api" && session()?.role === "owner";
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["schedule-items"], queryFn: api.scheduleItems, enabled: server, refetchInterval: 5000 });
  const [local, setLocal] = useState<ScheduleItem[]>(load);
  useEffect(() => {
    const reset = () => { save([]); setLocal([]); };
    window.addEventListener("kc-demo-reset", reset);
    return () => window.removeEventListener("kc-demo-reset", reset);
  }, []);
  const set = (fn: (xs: ScheduleItem[]) => ScheduleItem[]) => setLocal((xs) => { const next = fn(xs); save(next); return next; });
  const done = (p: Promise<unknown>, msg: string) => p.then(() => { toast.success(msg); return qc.invalidateQueries({ queryKey: ["schedule-items"] }); }).catch((e: Error) => toast.error(e.message));
  const items = server ? ((q.data ?? []) as any[]).map(fromApi) : local;
  return {
    items,
    add(x: ScheduleInput) {
      if (server) return void done(api.addScheduleItem(toApi(x)), "Added to the schedule");
      set((xs) => [...xs, { ...x, id: `m-${Date.now().toString(36)}`, manual: true }]);
      toast.success("Added to the schedule", { description: `${x.qty} × ${x.name}` });
    },
    update(id: string, x: Partial<ScheduleInput>) {
      if (server) return void done(api.updateScheduleItem(Number(id), toApi(x)), "Schedule item saved");
      set((xs) => xs.map((it) => (it.id === id ? { ...it, ...x } : it)));
      toast.success("Schedule item saved");
    },
    remove(id: string) {
      if (server) return void done(api.removeScheduleItem(Number(id)), "Removed from the schedule");
      set((xs) => xs.filter((it) => it.id !== id));
      toast("Removed from the schedule");
    },
  };
}
