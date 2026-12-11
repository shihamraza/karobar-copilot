# Frontend (workstream B)

Vite + React 19 + TypeScript + Tailwind v4 + shadcn/ui + TanStack Router/Query + @dnd-kit + motion.
Visual style: the warm "owner's ledger" design (kraft sidebar, paper cards, sticky-note order board, Playfair + DM Sans + Caveat, Noto Nastaliq Urdu for Urdu script).

## Run it

```bash
cd frontend
npm install        # .npmrc sets legacy-peer-deps
npm run dev        # http://localhost:5173  (backend CORS already allows :5173)
npm test           # vitest: order state rules, bot parsing, routing
npm run build      # type-check + production build to dist/
npm run build:demo # static demo with hash URLs and relative assets (any file host)
```

Login PINs in mock mode: **owner 1234**, **staff 0000** (staff get their own waiter / counter screen at `/staff` and can't open the owner ledger).

## Where the data comes from right now

Everything runs **offline in mock mode** (AC-10): `src/lib/store.tsx` is an in-browser store seeded from `src/lib/demo-data.ts`, and `src/lib/bot.ts` is a rule-based Roman Urdu / Urdu / English parser that mirrors the backend bot. State survives a page refresh (sessionStorage) and resets from Settings › Reset demo data.

Every store action is commented with the endpoint it maps to. `src/lib/api.ts` is a typed client for every route in `docs/API.md`. To go live, wrap those calls in TanStack Query hooks (poll every 2 s, `/api/counts` for badges) and swap each store action body for its API call. Remember: API money is **paisa** (divide by 100) and datetimes are UTC (show in Asia/Karachi).

## Screens → requirements

| Route | Screen | Covers |
|---|---|---|
| `/` | Landing (cover) | Pitch, packs, jump links |
| `/login` | PIN pad (owner / staff) | FR-SEC-1, FR-SEC-2 |
| `/app` | Overview: pulse hero, revenue vs profit, range picker, orders by hour/weekday, capacity, AOV, new vs repeat, udhaar, needs-attention, insights note, top products, send summary now | FR-BI-1…8, FR-SUM-2, FR-APP-7 |
| `/app/simulator` | **Main demo screen.** Act as any customer or create a new one, language quick replies, sample lines, 6-step demo script, voice note (mock Transcribe), live "what Copilot understood" panel, order draft with missing fields, what happened | FR-CH-1, FR-BOT-1…13, 16, 19, FR-CUS-1, AC-1, AC-3, AC-8 |
| `/app/inbox` | Conversations with unread / escalated / paused filters, owner reply, take over / resume bot, draft-for-approval, per-message "why Copilot acted", customer + open order + escalation panel | FR-BOT-14, 15, FR-APP-8, 9, NFR-PRIV-4, 5 |
| `/app/orders` | Sticky-note kanban (drag or button), list view, filters (status, date, channel, payment), search, detail drawer (items, pack fields, payment + amount, timeline, history, thread link), edit, assign rider, update customer, cancel (stock restored), new order | FR-ORD-1…13, FR-SCH-1, AC-5 |
| `/app/calendar` | Week and day views coloured by status | FR-ORD-8 |
| `/app/schedule` | Capacity band (80% warn / 100% full), 7-day load grid, production list grouped by product and time window, slots, "can't be met" flags, next opening | FR-SCH-1…7, AC-7 |
| `/app/approvals` | Drafts with approve / edit-then-approve / reject + note, escalations, decision ledger | FR-APP-2…6, AC-4 |
| Bell icon | In-app alerts with unread count, deep links, mark read; "Sent on WhatsApp" log of owner pings, summaries and approved messages | FR-APP-1, FR-APP-7, FR-CH-6 |
| `/app/customers` | Index cards (flip), VIP / repeat tags, owes-money filter, detail sheet with notes, history, payment-reminder draft | FR-CUS-1…5 |
| `/app/inventory` | Stock with low flags, restock, adjust (restock / waste / correction + note), stock log, shopping list copied as WhatsApp text, upcoming shortages | FR-INV-1…8, AC-2 |
| `/app/catalog` | Create / edit / deactivate products, aliases in three scripts, variants, recipe lines, menu photo → draft (mock Bedrock vision) | FR-CAT-1, 2, 5 |
| `/app/finance` | Revenue vs profit by day / week / month, who owes, profit per product, payments due | FR-FIN-1…6 |
| `/app/pack` | Bakery: production, slots, advances. Restaurant: table timers with staff tap, owner ping over threshold, waiter order pad (dine-in onto the board), time-to-attend, camera zone editor on staged footage | FR-PACK-1…4, FR-RST-1…12, UI-3, AC-9 |
| `/staff` | **Staff screen** (staff PIN, then pick your name). Restaurant: floor with live table timers, "I'm on it" tap, take order by table with menu tiles and half/full, add to an open table order, ready-to-serve and in-kitchen lists, my shift and time-to-attend board, call owner. Bakery / general: counter sales, ready for pickup, being prepared. Staff can't open the owner ledger | FR-SEC-2, FR-PACK-3, 4, FR-RST-6…10 |
| `/app/settings` | Business type and packs, currency, timezone, capacity per day / slot, auto-send, summary time + preview + send, contacts, languages, security, services and mock mode, reset demo data | FR-CAT-3, 4, 6, FR-SUM-3, FR-DEMO-4, SI-7 |
| `/app/debug` | Bot decision log (language, intent, confidence, extracted, reply) | NFR-OBS-2 |

Also: "Demo data" badge in the header on every screen (UI-4), loading skeleton, empty notes and error page (UI-5), `dir="auto"` + Nastaliq font for Urdu (NFR-USE-4), phone layout with a bottom tab bar (UI-1), keyboard-usable controls and labels (NFR-USE-5), reduced-motion support.

## Credits

Built during the hackathon from two Lovable-generated prototypes the team made: *everyday-essentials* (visual style, ledger components, store and bot) and *fintech-flow-blueprint* (screen list and flows: simulator, schedule, insights, stock tabs, dialogs). UI primitives from shadcn/ui (MIT). Add these to `CREDITS.md`.
