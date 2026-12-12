import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ArrowRight, BadgeCheck, LineChart, MessageCircle, Sparkles } from "lucide-react";

import { Flip, Logo, Reveal, Words } from "@/components/paper";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Karobar Copilot — the warm ledger for small businesses" },
      { name: "description", content: "Chat orders in English, Urdu and Roman Urdu become tidy notes on your board, with stock, udhaar and profit kept for you." },
      { property: "og:title", content: "Karobar Copilot — the warm ledger for small businesses" },
      { property: "og:description", content: "Chat orders become tidy notes on your board, with stock, udhaar and profit kept for you." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const PACKS = [
  { name: "General", who: "Shops, tailors, florists, home sellers", back: "Order board, calendar, approvals, stock, udhaar, profit and a daily summary. Always on." },
  { name: "Home bakery", who: "Custom cakes and tea-time boxes", back: "Flavour, size and message on cake, 50% advances, pickup slots and a baking schedule." },
  { name: "Restaurant", who: "Dine-in, takeaway and delivery", back: "Waiter order pad, dine-in orders on the same board and a timer for every table." },
];
const WHY = [
  { to: "/app/simulator", icon: <MessageCircle />, bg: "bg-note-mint", before: "Scrolling chats to find who ordered what", title: "Chat in, order out", body: "Messages become structured orders the customer confirms.", example: "“2 suit pieces, Saturday tak” → order KC-4128", cta: "Try the chat simulator" },
  { to: "/app/approvals", icon: <BadgeCheck />, bg: "bg-note-yellow", before: "Discounts promised without you knowing", title: "You approve the risky bits", body: "Discounts, refunds and rider messages wait for your signature.", example: "Refund Rs 1,200 to Bilal? Approve · Decline", cta: "See the approval queue" },
  { to: "/app/finance", icon: <LineChart />, bg: "bg-note-blue", before: "Guessing profit at the end of the month", title: "Numbers you can trust", body: "Revenue, profit and udhaar from your own orders, never invented.", example: "This week: Rs 3.1 lakh in, 38% kept", cta: "Open finance & udhaar" },
] as const;
const JUMP = [
  { to: "/app/orders", label: "Order board" },
  { to: "/app/calendar", label: "Calendar" },
  { to: "/app/inventory", label: "Stock" },
  { to: "/app/customers", label: "Customers" },
  { to: "/app/schedule", label: "Schedule" },
  { to: "/app/catalog", label: "Catalog" },
] as const;
const TRADES = ["boutique.", "bakery.", "hardware store.", "salon.", "restaurant.", "pharmacy."];
const CONTENTS = ["Order board", "Chat simulator", "Approvals", "Calendar", "Inventory & shopping list", "Finance & udhaar", "Customers", "Daily summary"];

function Index() {
  const hero = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: hero, offset: ["start start", "end start"] });
  const up = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -160]);
  const down = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 120]);
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT((i) => (i + 1) % TRADES.length), 2200);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="text-foreground">
      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-5 py-4 sm:px-10">
        <span className="flex items-center gap-2.5 font-display text-lg font-semibold"><Logo /> Karobar Copilot</span>
        <div className="flex items-center gap-2"><Button asChild size="sm" variant="ghost"><Link to="/login">Log in</Link></Button><Button asChild size="sm"><Link to="/signup">Get started <ArrowRight /></Link></Button></div>
      </header>

      <section ref={hero} className="tex-kraft relative overflow-hidden px-5 pb-20 pt-28 sm:px-10 lg:min-h-screen lg:pt-32">
        <div className="mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <Reveal y={10}><p className="hand text-2xl text-primary">For shops, boutiques, bakeries, salons and more</p></Reveal>
            <h1 className="mt-3 font-display text-5xl font-semibold leading-[1.02] tracking-tight sm:text-6xl xl:text-7xl">
              <Words text="Every chat order for your" onView={false} />
              <span className="relative mt-1 block h-[1.1em] overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.span key={TRADES[t]} initial={{ y: reduce ? 0 : "100%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: reduce ? 0 : "-100%", opacity: 0 }} transition={{ duration: 0.45, ease: [0.2, 0.9, 0.3, 1] }} className="absolute inset-x-0 italic text-primary">
                    {TRADES[t]}
                  </motion.span>
                </AnimatePresence>
              </span>
              <Words text="kept in one ledger." onView={false} delay={0.4} />
            </h1>
            <Reveal delay={0.6}><p className="mt-6 max-w-xl text-lg text-foreground/80">Customers message on WhatsApp in English, اردو or Roman Urdu. Karobar Copilot turns each chat into a confirmed order, tracks stock, deadlines and udhaar, and only calls you when a decision needs you.</p></Reveal>
            <Reveal delay={0.75} className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link to="/signup">Create your free account <ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link to="/login">I already have an account</Link></Button>
            </Reveal>
            <Reveal delay={0.9}>
              <ul className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-dashed border-kraft-deep pt-6">
                {[["3", "languages understood"], ["24/7", "order intake"], ["1 tap", "owner approvals"]].map(([n, l]) => (
                  <li key={l} className="min-w-0"><p className="font-display text-3xl font-semibold">{n}</p><p className="text-sm text-muted-foreground">{l}</p></li>
                ))}
              </ul>
            </Reveal>
          </div>

          <motion.div style={{ y: up }} className="relative mx-auto w-full max-w-xl" aria-hidden="true">
            <div className="paper-card rotate-1 p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-dashed border-kraft-deep pb-3">
                <span className="text-xs font-bold uppercase tracking-[0.16em]">Incoming · WhatsApp</span>
                <span className="text-xs text-muted-foreground">just now</span>
              </div>
              <div className="mt-4 max-w-[85%] rounded-2xl rounded-tl-sm bg-note-mint px-4 py-3 text-sm shadow-sm">
                Salam! 3 kurtay chahiye, size M, jumme tak. Lawn wala blue print. COD ho jaye ga?
              </div>
              <div className="mt-3 ml-auto max-w-[80%] rounded-2xl rounded-tr-sm bg-note-blue px-4 py-3 text-sm shadow-sm">
                Ji bilkul! 3 × blue lawn kurta (M), Friday delivery, COD. Total Rs 10,500. Confirm karein?
              </div>
              <div className="mt-5 flex items-center gap-2 text-xs font-semibold text-primary"><Sparkles className="size-4" /> Pinned to your board as order KC-4127</div>
            </div>

            <div className="-mt-4 hidden grid-cols-3 gap-4 px-2 sm:grid">
              <div className="sticky tape -rotate-3 bg-note-yellow p-4">
                <p className="text-xs font-bold uppercase tracking-widest">Approval</p>
                <p className="hand text-xl leading-tight">10% off Ayesha's bulk order?</p>
              </div>
              <motion.div style={{ y: down }} className="sticky pin mt-6 rotate-2 bg-note-pink p-4">
                <p className="text-xs font-bold uppercase tracking-widest">Low stock</p>
                <p className="hand text-xl leading-tight">Cement bags: 6 left</p>
              </motion.div>
              <div className="sticky -rotate-1 bg-note-peach p-4">
                <p className="text-xs font-bold uppercase tracking-widest">Today</p>
                <p className="font-display text-xl font-semibold">Rs 61,400</p>
                <p className="hand text-lg">profit Rs 23,900</p>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="tex-paper px-5 py-24 sm:px-10 sm:py-32">
        <div className="mx-auto max-w-6xl">
          <p className="hand text-2xl text-primary">Why it matters</p>
          <h2 className="mt-2 max-w-4xl font-display text-4xl font-semibold leading-tight sm:text-6xl">
            <Words text="Orders get lost in chats. Stock runs out quietly." /> <Words text="Profit stays a guess." className="italic text-primary" delay={0.3} />
          </h2>
          <div className="mt-16 grid gap-8 md:grid-cols-3">
            {WHY.map((w, i) => (
              <Reveal key={w.title} delay={i * 0.12}>
                <Link to={w.to} className={`group block h-full rounded-sm outline-hidden focus-visible:ring-3 focus-visible:ring-ring ${["-rotate-1", "rotate-1", ""][i]}`}>
                  <div className={`sticky ${i === 0 ? "tape" : "pin"} flex h-full flex-col p-6 transition-transform duration-300 group-hover:-translate-y-2 group-hover:rotate-0 ${w.bg}`}>
                    <div className="flex items-center justify-between">
                      <span className="grid size-11 place-items-center rounded-full bg-card/70 text-primary [&_svg]:size-5">{w.icon}</span>
                      <span className="font-display text-4xl font-semibold opacity-25">0{i + 1}</span>
                    </div>
                    <p className="mt-5 text-sm text-foreground/60 line-through decoration-primary/60">{w.before}</p>
                    <h3 className="mt-1 font-display text-2xl font-semibold">{w.title}</h3>
                    <p className="mt-2 text-foreground/75">{w.body}</p>
                    <p className="hand mt-4 text-xl leading-snug">{w.example}</p>
                    <span className="mt-auto flex items-center gap-1.5 pt-6 text-sm font-semibold text-primary">{w.cta} <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" /></span>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
          <Reveal delay={0.3} className="mt-14 flex flex-wrap items-center gap-3">
            <span className="mr-1 text-sm text-muted-foreground">Jump straight in:</span>
            {JUMP.map((j) => (
              <Button key={j.to} asChild size="sm" variant="outline" className="rounded-full"><Link to={j.to}>{j.label}</Link></Button>
            ))}
          </Reveal>
        </div>
      </section>

      <section className="dark tex-espresso px-5 py-24 text-foreground sm:px-10 sm:py-32">
        <div className="mx-auto max-w-6xl">
          <p className="hand text-2xl text-primary">One ledger, three covers</p>
          <h2 className="mt-2 max-w-3xl font-display text-4xl font-semibold leading-tight sm:text-6xl"><Words text="Made for any trade, with extra pages for two." /></h2>
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {PACKS.map((p, i) => (
              <Reveal key={p.name} delay={i * 0.12}>
                <Flip label={`${p.name} pack, turn card`} className="h-64"
                  front={<span className="tex-kraft deckle flex h-full flex-col justify-between p-6 text-espresso shadow-[var(--shadow-lift)]"><span className="text-xs font-bold uppercase tracking-[0.16em]">Pack {i + 1}</span><span><span className="block font-display text-3xl font-semibold">{p.name}</span><span className="hand block text-2xl">{p.who}</span></span><span className="text-xs">Tap to turn over</span></span>}
                  back={<span className="sticky flex h-full items-center bg-note-yellow p-6"><span className="hand text-2xl leading-snug">{p.back}</span></span>}
                />
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="tex-cream px-5 py-24 sm:px-10 sm:py-32">
        <div className="mx-auto max-w-3xl">
          <p className="hand text-2xl text-primary">Contents</p>
          <h2 className="mt-2 font-display text-4xl font-semibold sm:text-5xl"><Words text="What's inside the binder" /></h2>
          <ol className="mt-10">
            {CONTENTS.map((c, i) => (
              <Reveal key={c} delay={i * 0.05} y={14}>
                <li className="flex items-baseline gap-3 border-b border-dashed border-kraft-deep py-3 font-display text-xl sm:text-2xl"><span>{c}</span><span className="flex-1" /><span className="hand text-2xl text-muted-foreground">p. {String((i + 1) * 4).padStart(2, "0")}</span></li>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      <section className="dark tex-espresso px-5 py-24 text-center text-foreground sm:px-10">
        <h2 className="mx-auto max-w-3xl font-display text-4xl font-semibold leading-tight sm:text-6xl"><Words text="Turn to the first page." /></h2>
        <Button asChild size="lg" className="mt-8"><Link to="/signup">Create your free account <ArrowRight /></Link></Button>
        <p className="mt-10 text-xs text-muted-foreground">Karobar Copilot · AWSome Build Hackathon 1.0 · all data shown is made up</p>
      </section>
    </div>
  );
}
