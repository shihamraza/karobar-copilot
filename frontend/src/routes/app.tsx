import { createFileRoute, Link, Outlet, redirect, useLocation, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  BarChart3, Bell, BookOpen, Bot, CalendarClock, CalendarDays, ChefHat, ChevronsUpDown, ClipboardCheck, CookingPot, Home, LayoutDashboard,
  LogOut, Menu, MessagesSquare, MonitorSmartphone, MoreHorizontal, Package, Search, Send, Settings, StickyNote, Store, Users, Wallet,
} from "lucide-react";

import { Logo, Stamp } from "@/components/paper";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { logout, session } from "@/lib/auth";
import { BUSINESSES, fmtDue, type BizType } from "@/lib/demo-data";
import { useDataSource } from "@/lib/data-source";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app")({
  beforeLoad: () => {
    const who = session();
    if (!who) throw redirect({ to: "/login" });
    // Staff PIN only opens the waiter / table screen (FR-SEC-2).
    if (who.role === "staff") throw redirect({ to: "/staff" });
  },
  head: () => ({ meta: [{ title: "Owner's ledger — Karobar Copilot" }, { name: "robots", content: "noindex" }] }),
  pendingComponent: LedgerSkeleton,
  component: AppLayout,
});

function LedgerSkeleton() {
  return (
    <div className="tex-cream min-h-screen p-8" aria-busy="true" aria-label="Loading the ledger">
      <div className="mx-auto max-w-5xl animate-pulse space-y-4">
        <div className="h-8 w-64 rounded bg-muted" />
        <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="paper-card h-40" />)}</div>
        <div className="paper-card h-64" />
      </div>
    </div>
  );
}

function AppLayout() {
  return <Shell />;
}

const BIZ_ICON: Record<BizType, ReactNode> = { general: <Store />, home_bakery: <ChefHat />, restaurant: <CookingPot /> };
type NavItem = { to: string; label: string; icon: ReactNode; badge: number; hot?: boolean };

function useNav(): { group: string; items: NavItem[] }[] {
  const { biz, approvals, escalations, threads, orders, inventory } = useStore();
  const pending = approvals.filter((a) => a.status === "pending").length + escalations.filter((e) => e.status === "open").length;
  const unread = threads.reduce((n, t) => n + t.unread, 0);
  const open = orders.filter((o) => o.status !== "delivered" && o.status !== "cancelled").length;
  const low = inventory.filter((i) => i.qty <= i.low).length;
  const groups: { group: string; items: NavItem[] }[] = [
    { group: "Today", items: [
      { to: "/app", label: "Overview", icon: <LayoutDashboard />, badge: 0 },
      { to: "/app/simulator", label: "Chat simulator", icon: <MonitorSmartphone />, badge: 0 },
      { to: "/app/inbox", label: "Inbox", icon: <MessagesSquare />, badge: unread },
      { to: "/app/orders", label: "Order board", icon: <StickyNote />, badge: open },
    ] },
    { group: "Plan", items: [
      { to: "/app/calendar", label: "Calendar", icon: <CalendarDays />, badge: 0 },
      { to: "/app/schedule", label: "Schedule & capacity", icon: <CalendarClock />, badge: 0 },
      { to: "/app/approvals", label: "Approvals", icon: <ClipboardCheck />, badge: pending, hot: true },
    ] },
    { group: "Books", items: [
      { to: "/app/customers", label: "Customers", icon: <Users />, badge: 0 },
      { to: "/app/inventory", label: "Inventory", icon: <Package />, badge: low, hot: true },
      { to: "/app/catalog", label: "Products & recipes", icon: <BookOpen />, badge: 0 },
      { to: "/app/finance", label: "Finance & insights", icon: <Wallet />, badge: 0 },
    ] },
  ];
  const system: NavItem[] = [];
  // Pack pages appear only when that pack is switched on (FR-CAT-6).
  if (biz !== "general") system.push({ to: "/app/pack", label: biz === "home_bakery" ? "Bakery pack" : "Floor & tables", icon: biz === "restaurant" ? <CookingPot /> : <ChefHat />, badge: 0 });
  system.push({ to: "/staff", label: biz === "restaurant" ? "Waiter screen" : "Counter screen", icon: <Users />, badge: 0 });
  system.push({ to: "/app/settings", label: "Settings", icon: <Settings />, badge: 0 }, { to: "/app/debug", label: "Bot decision log", icon: <Bot />, badge: 0 });
  groups.push({ group: "Pack & system", items: system });
  return groups;
}

const isActive = (pathname: string, to: string) => (to === "/app" ? pathname === "/app" || pathname === "/app/" : pathname.startsWith(to));

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const { biz, business, setBiz } = useStore();
  const nav = useNav();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <div className="flex h-full flex-col gap-5 p-4">
      <DropdownMenu>
        <DropdownMenuTrigger className="flex w-full items-center gap-3 rounded-lg border border-kraft-deep/60 bg-background/55 p-2.5 text-left shadow-sm transition-colors hover:bg-background/80 focus-visible:outline-2 focus-visible:outline-ring">
          <Logo className="size-9 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-[15px] font-semibold leading-tight">{business.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{business.kind} pack · Karobar Copilot</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel className="hand text-lg font-medium text-primary">Open another demo ledger</DropdownMenuLabel>
          {(Object.keys(BUSINESSES) as BizType[]).map((b) => (
            <DropdownMenuItem key={b} onSelect={() => setBiz(b)} className={cn("gap-3 py-2", b === biz && "bg-accent")}>
              <span className="text-primary [&_svg]:size-4">{BIZ_ICON[b]}</span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{BUSINESSES[b].name}</span>
                <span className="block truncate text-xs text-muted-foreground">{BUSINESSES[b].kind} · {BUSINESSES[b].blurb}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <nav className="-mr-4 flex-1 space-y-4 overflow-y-auto pr-0" aria-label="Ledger sections">
        {nav.map((g) => (
          <div key={g.group}>
            <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-foreground/60">{g.group}</p>
            <ul className="space-y-0.5">
              {g.items.map((it) => {
                const active = isActive(pathname, it.to);
                return (
                  <li key={it.to}>
                    <Link
                      to={it.to}
                      {...(onNavigate ? { onClick: onNavigate } : {})}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-l-md py-2 pl-2.5 pr-4 text-sm font-medium transition-all [&_svg]:size-4 [&_svg]:shrink-0",
                        active ? "bg-background text-foreground shadow-[-3px_2px_6px_-3px_oklch(0.27_0.035_50/40%)] [&_svg]:text-primary" : "text-foreground/80 hover:translate-x-0.5 hover:bg-background/40 hover:text-foreground",
                      )}
                    >
                      {it.icon}
                      <span className="min-w-0 flex-1 truncate">{it.label}</span>
                      {it.badge > 0 ? <span className={cn("rounded-full px-1.5 text-[11px] font-semibold tabular-nums", it.hot ? "bg-primary text-primary-foreground" : "bg-espresso/80 text-espresso-foreground")}>{it.badge}</span> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="space-y-2 border-t border-kraft-deep/50 pt-3">
        <Link to="/" className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-foreground/80 hover:bg-background/40 [&_svg]:size-4"><Home /> Back to the cover</Link>
        <div className="flex items-center gap-3 px-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-espresso font-display text-sm font-semibold text-espresso-foreground">AK</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">Ayesha Khan</span>
            <span className="block truncate text-xs text-muted-foreground">Owner · PIN login</span>
          </span>
          <button type="button" aria-label="Lock the ledger" onClick={() => { logout(); void navigate({ to: "/login" }); }} className="grid size-8 place-items-center rounded-md text-foreground/70 hover:bg-background/50 hover:text-foreground"><LogOut className="size-4" /></button>
        </div>
      </div>
    </div>
  );
}

function Notifications() {
  const { notices, unreadNotices, markNotice, markAllNotices, outbox } = useStore();
  const [tab, setTab] = useState<"alerts" | "sent">("alerts");
  const n = unreadNotices.length;
  return (
    <Popover>
      <PopoverTrigger aria-label={`Notifications, ${n} unread`} className="relative grid size-9 place-items-center rounded-full border border-border bg-card text-foreground shadow-xs hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
        <Bell className="size-4" />
        {n ? <span className="absolute -right-1 -top-1 grid min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">{n}</span> : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <p className="hand text-xl text-primary">Only when you're needed</p>
          {tab === "alerts" && n ? <button type="button" onClick={markAllNotices} className="text-xs font-semibold text-muted-foreground hover:text-foreground">Mark all read</button> : null}
        </div>
        <div className="flex gap-1 border-b border-border px-3 py-1.5 text-xs" role="tablist" aria-label="Notification type">
          <button type="button" role="tab" aria-selected={tab === "alerts"} onClick={() => setTab("alerts")} className={cn("rounded-full px-3 py-1 font-semibold", tab === "alerts" ? "bg-accent" : "text-muted-foreground")}>In-app alerts {n ? `(${n})` : ""}</button>
          <button type="button" role="tab" aria-selected={tab === "sent"} onClick={() => setTab("sent")} className={cn("rounded-full px-3 py-1 font-semibold", tab === "sent" ? "bg-accent" : "text-muted-foreground")}><Send className="mr-1 inline size-3" />Sent on WhatsApp</button>
        </div>
        <div className="max-h-[24rem] overflow-y-auto">
          {tab === "alerts" ? (
            notices.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground">All quiet. Nothing needs you right now.</p> : (
              <ul className="divide-y divide-border">
                {notices.map((l) => {
                  const unread = unreadNotices.some((u) => u.id === l.id);
                  return (
                    <li key={l.id}>
                      <Link to={l.to} search={l.search ?? {}} onClick={() => markNotice(l.id)} className={cn("flex gap-2.5 px-4 py-3 hover:bg-accent", !unread && "opacity-60")}>
                        <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", unread ? "bg-primary" : "bg-transparent")} aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold" dir="auto">{l.title}</span>
                          <span className="block truncate text-xs text-muted-foreground" dir="auto">{l.body}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )
          ) : (
            <ul className="divide-y divide-border">
              <li className="bg-muted/60 px-4 py-2 text-[11px] text-muted-foreground">Mock mode: messages are logged here instead of going to WhatsApp.</li>
              {outbox.map((m) => (
                <li key={m.id} className="px-4 py-3">
                  <p className="flex justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><span>{m.kind.replace("_", " ")} → {m.to}</span><span className="normal-case tracking-normal">{fmtDue(m.at).split(", ")[1]}</span></p>
                  <p className="mt-0.5 whitespace-pre-line text-sm" dir="auto">{m.text}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function MobileTabs() {
  const { pathname } = useLocation();
  const { approvals, escalations, threads } = useStore();
  const [more, setMore] = useState(false);
  const pending = approvals.filter((a) => a.status === "pending").length + escalations.filter((e) => e.status === "open").length;
  const unread = threads.reduce((n, t) => n + t.unread, 0);
  const tabs = [
    { to: "/app", label: "Today", icon: <LayoutDashboard />, badge: 0 },
    { to: "/app/inbox", label: "Inbox", icon: <MessagesSquare />, badge: unread },
    { to: "/app/orders", label: "Board", icon: <StickyNote />, badge: 0 },
    { to: "/app/approvals", label: "Approve", icon: <ClipboardCheck />, badge: pending },
  ];
  return (
    <nav aria-label="Quick sections" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-kraft-deep/60 tex-kraft pb-[env(safe-area-inset-bottom)] lg:hidden">
      {tabs.map((t) => (
        <Link key={t.to} to={t.to} aria-current={isActive(pathname, t.to) ? "page" : undefined} className={cn("relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium [&_svg]:size-5", isActive(pathname, t.to) ? "text-primary" : "text-foreground/75")}>
          {t.icon}{t.label}
          {t.badge ? <span className="absolute right-[22%] top-1 rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">{t.badge}</span> : null}
        </Link>
      ))}
      <Sheet open={more} onOpenChange={setMore}>
        <SheetTrigger className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-foreground/75 [&_svg]:size-5"><MoreHorizontal />More</SheetTrigger>
        <SheetContent side="left" className="w-72 border-kraft-deep p-0 tex-kraft">
          <SheetTitle className="sr-only">All sections</SheetTitle>
          <SidebarBody onNavigate={() => setMore(false)} />
        </SheetContent>
      </Sheet>
    </nav>
  );
}

function Shell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState("");
  return (
    <div className="min-h-screen tex-cream pb-16 text-foreground lg:pb-0 lg:pl-64">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-kraft-deep/60 tex-kraft shadow-[inset_-10px_0_18px_-12px_oklch(0.27_0.035_50/45%)] lg:block">
        <SidebarBody />
      </aside>
      <header className="[position:sticky] top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur-md sm:px-6">
        <Sheet open={menu} onOpenChange={setMenu}>
          <SheetTrigger aria-label="Open menu" className="grid size-9 shrink-0 place-items-center rounded-md border border-border bg-card lg:hidden"><Menu className="size-4" /></SheetTrigger>
          <SheetContent side="left" className="w-72 border-kraft-deep p-0 tex-kraft">
            <SheetTitle className="sr-only">Ledger sections</SheetTitle>
            <SidebarBody onNavigate={() => setMenu(false)} />
          </SheetContent>
        </Sheet>
        <form className="relative min-w-0 flex-1 sm:max-w-sm" onSubmit={(e) => { e.preventDefault(); void navigate({ to: "/app/orders", search: q ? { q } : {} }); }} role="search">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" placeholder="Search orders by customer, item or number…" className="h-9 w-full rounded-full border border-border bg-card pl-9 pr-3 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring" />
        </form>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          <SourcePill />
          <span className="rounded-sm border-[1.5px] border-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-primary" title="Everything shown is made-up demo data">Demo data</span>
          <Notifications />
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="Account" className="hidden size-9 place-items-center rounded-full bg-espresso font-display text-sm font-semibold text-espresso-foreground sm:grid">AK</DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Ayesha Khan · owner</DropdownMenuLabel>
              <DropdownMenuItem asChild><Link to="/app/settings"><Settings /> Settings</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link to="/app/finance"><BarChart3 /> Finance</Link></DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => { logout(); void navigate({ to: "/login" }); }}><LogOut /> Lock the ledger</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <OfflineBanner />
      <main id="main" className="mx-auto max-w-[1500px] overflow-x-clip px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div key={pathname} className="page-turn">
          <Outlet />
        </div>
      </main>
      <MobileTabs />
    </div>
  );
}

function SourcePill() {
  const { mode, health } = useDataSource();
  const label = mode === "api" ? `Live backend · ${health?.aws_mock ? "AWS mock" : "AWS live"}${health?.whatsapp_enabled ? " · WhatsApp on" : ""}` : "Demo data · in browser";
  return <span className="hidden items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-muted-foreground md:inline-flex" title={mode === "api" ? "Screens read the FastAPI backend every 2 seconds" : "No backend: everything runs in this browser tab"}><span className={cn("size-1.5 rounded-full", mode === "api" ? "bg-sage" : "bg-mustard")} /> {label}</span>;
}

function OfflineBanner() {
  const { fallback, retry } = useDataSource();
  if (!fallback) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 border-b border-mustard bg-note-yellow px-4 py-2 text-sm text-note-ink sm:px-6">
      <span className="font-semibold">Backend offline: showing demo data.</span>
      <span className="text-xs">Start it with <code>dev.ps1 dev</code> / <code>make dev</code>, then retry. Changes here stay in this tab.</span>
      <button type="button" onClick={retry} className="ml-auto rounded-md border border-note-ink/30 px-2 py-0.5 text-xs font-semibold hover:bg-paper/50">Retry</button>
    </div>
  );
}
