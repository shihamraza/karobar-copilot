// Back button, breadcrumb, ⌘K command palette and keyboard shortcuts for the owner ledger.
import { useLocation, useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, ClipboardCheck, LayoutDashboard, MessagesSquare, MonitorSmartphone, Package, Search, Settings, StickyNote, Users, Wallet, CalendarDays, CalendarClock, Bot } from "lucide-react";

import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { rs } from "@/lib/demo-data";
import { useStore } from "@/lib/store";

export const SECTIONS: { to: string; label: string; icon: React.ReactNode; key?: string }[] = [
  { to: "/app", label: "Overview", icon: <LayoutDashboard />, key: "h" },
  { to: "/app/simulator", label: "Chat simulator", icon: <MonitorSmartphone />, key: "s" },
  { to: "/app/inbox", label: "Inbox", icon: <MessagesSquare />, key: "i" },
  { to: "/app/orders", label: "Order board", icon: <StickyNote />, key: "o" },
  { to: "/app/deliveries", label: "Deliveries", icon: <StickyNote />, key: "d" },
  { to: "/app/calendar", label: "Calendar", icon: <CalendarDays />, key: "c" },
  { to: "/app/schedule", label: "Schedule & capacity", icon: <CalendarClock /> },
  { to: "/app/approvals", label: "Approvals", icon: <ClipboardCheck />, key: "a" },
  { to: "/app/customers", label: "Customers", icon: <Users /> },
  { to: "/app/inventory", label: "Inventory", icon: <Package /> },
  { to: "/app/catalog", label: "Products & recipes", icon: <BookOpen /> },
  { to: "/app/finance", label: "Finance & insights", icon: <Wallet />, key: "f" },
  { to: "/app/pack", label: "Business pack", icon: <Package /> },
  { to: "/app/camera", label: "Camera tables", icon: <Package /> },
  { to: "/app/settings", label: "Settings", icon: <Settings /> },
  { to: "/app/setup", label: "Get started (setup wizard)", icon: <Settings /> },
  { to: "/app/debug", label: "Bot decision log", icon: <Bot /> },
];

const sectionOf = (pathname: string) => SECTIONS.filter((s) => (s.to === "/app" ? pathname === "/app" || pathname === "/app/" : pathname.startsWith(s.to))).at(-1);

/** Header back arrow + breadcrumb. Back closes an open panel first (it's in the URL), then walks app history, never leaving the app. */
export function BackAndCrumbs() {
  const { pathname } = useLocation();
  const search = useSearch({ strict: false }) as { order?: string; customer?: string; c?: string };
  const router = useRouter();
  const navigate = useNavigate();
  const section = sectionOf(pathname);
  const detail = search.order ?? (search.customer ? `Customer` : undefined);
  const isHome = (pathname === "/app" || pathname === "/app/") && !detail;
  const back = () => {
    const idx = (window.history.state as { __TSR_index?: number } | null)?.__TSR_index ?? 0;
    if (idx > 0) router.history.back();
    else void navigate({ to: detail ? pathname : "/app", search: {} });
  };
  return (
    <div className="flex min-w-0 items-center gap-2">
      {!isHome ? (
        <button type="button" onClick={back} aria-label="Go back" title="Back (Alt + ←)" className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-card shadow-xs hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
          <ArrowLeft className="size-4" />
        </button>
      ) : null}
      <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm text-muted-foreground xl:flex">
        {!isHome ? <><button type="button" onClick={() => void navigate({ to: "/app" })} className="hover:text-foreground">Overview</button><span aria-hidden="true">›</span></> : null}
        <span className={detail ? "hover:text-foreground" : "font-semibold text-foreground"}>{section?.label ?? "Ledger"}</span>
        {detail ? <><span aria-hidden="true">›</span><span className="truncate font-semibold text-foreground">{detail}</span></> : null}
      </nav>
    </div>
  );
}

/** ⌘K / Ctrl+K palette over screens, orders, customers and products, plus "g then key" shortcuts. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { orders, customers, allProducts } = useStore();
  const pendingG = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); setOpen(true); return; }
      if (e.key === "g") { pendingG.current = Date.now(); return; }
      if (Date.now() - pendingG.current < 1200) {
        const hit = SECTIONS.find((s) => s.key === e.key.toLowerCase());
        pendingG.current = 0;
        if (hit) { e.preventDefault(); void navigate({ to: hit.to }); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  const go = (to: string, search?: Record<string, string>) => { setOpen(false); void navigate({ to, search: search ?? {} }); };
  const open_ = orders.filter((o) => o.status !== "delivered" && o.status !== "cancelled").slice(0, 40);
  const nameOf = (id: string) => customers.find((c) => c.id === id)?.name ?? "Customer";
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="relative flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-card pl-3 pr-2 text-left text-sm text-muted-foreground shadow-xs hover:bg-accent sm:max-w-sm" aria-label="Search orders, customers, products and screens">
        <Search className="size-4 shrink-0" />
        <span className="truncate">Search orders, customers, screens…</span>
        <kbd className="ml-auto hidden rounded border border-border px-1.5 text-[10px] font-semibold sm:inline">⌘K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Type an order number, customer, product or screen…" />
        <CommandList>
          <CommandEmpty>Nothing found.</CommandEmpty>
          <CommandGroup heading="Screens">
            {SECTIONS.map((s) => (
              <CommandItem key={s.to} value={`screen ${s.label}`} onSelect={() => go(s.to)} className="[&_svg]:size-4">
                {s.icon}{s.label}{s.key ? <CommandShortcut>g {s.key}</CommandShortcut> : null}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Open orders">
            {open_.map((o) => (
              <CommandItem key={o.id} value={`order ${o.id} ${nameOf(o.customerId)} ${o.items.map((i) => i.name).join(" ")}`} onSelect={() => go("/app/orders", { order: o.id })}>
                <span className="hand text-lg">{o.id}</span><span className="truncate">{nameOf(o.customerId)} · {o.items.map((i) => `${i.qty} ${i.name}`).join(", ")}</span><CommandShortcut>{rs(o.total)}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Customers">
            {customers.slice(0, 40).map((c) => <CommandItem key={c.id} value={`customer ${c.name} ${c.phone}`} onSelect={() => go("/app/customers", { customer: c.id })}><Users className="size-4" />{c.name}<CommandShortcut>{c.phone}</CommandShortcut></CommandItem>)}
          </CommandGroup>
          <CommandGroup heading="Products">
            {allProducts.slice(0, 40).map((p) => <CommandItem key={p.id} value={`product ${p.name} ${p.aliases.join(" ")}`} onSelect={() => go("/app/catalog")}><BookOpen className="size-4" />{p.name}<CommandShortcut>{rs(p.price)}</CommandShortcut></CommandItem>)}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
