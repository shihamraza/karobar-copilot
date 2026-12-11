# Claude Code prompt: Karobar Copilot frontend v2 (workstream B)

Paste everything below the line into Claude Code from the repo root, or save it as `docs/PROMPT-frontend-v2.md` and say "Follow docs/PROMPT-frontend-v2.md".

---

You are my senior frontend engineer on Karobar Copilot (AWSome Build Hackathon 1.0). I am Person B. Submission closes **Sat 12 Dec 2026, 9:00 AM PKT**; feature freeze is **5:30 AM**. Work in the priority order below, commit after every numbered task, keep `npm run dev` working at all times, and stop adding features at 5:30 AM to polish, test and record.

Read first, in this order: `docs/SRS.md` (source of truth), `docs/API.md`, `docs/openapi.json`, `frontend/README.md`, `frontend/src/lib/store.tsx`, `frontend/src/lib/api.ts`, `frontend/src/routes/app.tsx`. Then state your plan in about ten lines and start. Ask me at most two questions. Log routine decisions in `DECISIONS.md` and update `docs/TRACEABILITY.md` at the end of each priority block.

## Where the frontend is now

- Vite + React 19 + TS + Tailwind v4 + shadcn/ui + TanStack Router/Query + @dnd-kit + motion. Warm "owner's ledger" style (kraft sidebar, paper cards, sticky-note board, Playfair / DM Sans / Caveat, Noto Nastaliq Urdu). Keep this style for everything new.
- Every screen in UI-2 exists, plus `/login` (PIN), `/staff` (waiter / counter screen), `/app/schedule`, `/app/debug`.
- **All data comes from an in-browser mock store** (`src/lib/store.tsx`) and a frontend copy of the rule-based bot (`src/lib/bot.ts`). Each store action is commented with its endpoint. `src/lib/api.ts` is a typed client that nothing calls yet.

## Known pitfalls to fix (do not skip)

1. **Not connected to the backend.** SI-6 says the frontend uses only the REST API. Today the frontend runs its own bot, so judges never see the real parser, Bedrock, capacity service or approval gating. This is the single biggest risk.
2. **Two sources of truth for the bot.** Once wired, delete the use of `src/lib/bot.ts` in the UI (keep it only as the offline fallback described below).
3. **Hard-coded dates and greetings.** `DEMO_NOW` is pinned to Fri 11 Dec 18:30, and "Friday, 11 December 2026 / Good evening, Ayesha" is literal text. Table timers use the real clock while deadlines use the fake clock, so "late" and "due soon" disagree. Use the server clock (backend `GET /api/health` time or `Date.now()`), compute greetings from the hour, and format every time in `settings.timezone` (the timezone setting currently does nothing).
4. **No cross-device sync.** State lives in one tab's sessionStorage, so the staff screen on a phone and the owner dashboard on a laptop never see each other (breaks AC-9 and the delivery demo). Fixed by the API plus 2-second polling (NFR-PERF-2).
5. **Security is cosmetic.** PINs are checked in the browser and the role sits in sessionStorage. Use `POST /api/auth/login` tokens; send `Authorization: Bearer`; on 401 go to `/login`.
6. **Settings that do nothing:** timezone, dashboard language (Roman Urdu notifications), reply-language switches, slot capacity in the bot. Either wire them to `PATCH /api/settings` and use them, or remove them.
7. **No loading or error states in practice** (UI-5), because nothing loads. With the API: skeletons on first load, inline retry on error, a top banner "Backend offline: showing demo data" when `/api/health` fails, and toasts on 409 (illegal move) and 422 (validation).
8. **Hard to go back** (owner feedback). Sheets and dialogs are not in the URL, so browser/phone back leaves the page instead of closing them; nested screens have no back control.
9. **Customer records polluted:** the staff screen creates a customer per table/walk-in name. Use one "Walk-in" customer per business (backend) and store the table in `pack_fields`.
10. **Bot gaps in the frontend copy:** change/cancel after production does not escalate (FR-BOT-18); unknown items sometimes ask "what would you like" instead of escalating. These disappear once the backend bot is used.
11. **Money units:** API money is integer **paisa**. One shared `formatRs(paisa)` helper; never divide in components.
12. **Accessibility:** drag-and-drop needs the existing button fallback on every card (keep it); check contrast of muted text on kraft; every icon button has `aria-label`; focus returns to the trigger when a sheet closes.

## Priority 0 (must finish first, target 4:00 AM): wire the spine to the API

Use TanStack Query. One `queryKeys` file. `refetchInterval: 2000` on board, inbox, thread, approvals, notifications and `/api/counts` (sidebar badges). Mutations invalidate the matching keys. Keep the mock store as an **offline fallback**: `VITE_DATA_SOURCE=api|mock` (default `api`; auto-fall back to mock with the banner if `/api/health` fails at startup). `npm run build:demo` keeps forcing mock so the hosted demo still works.

Wire, in this order, and click through AC-1 to AC-5 after each:
1. Login (`/api/auth/login`, owner and staff roles).
2. Chat simulator → `GET /api/simulator/customers`, `POST /api/simulator/send` (new customer: `phone_or_handle` + `name`), render `replies[].quick_replies` as buttons, voice → `POST /api/simulator/voice`. The "What Copilot understood" panel reads the stored message fields (`detected_language`, `intent`, `confidence`, `parser`, `extracted`). Show `parser` ("rules" vs "bedrock") as a badge so judges see AWS use.
3. Order board → `GET /api/orders`, `POST /api/orders/{id}/status` (use `allowed_transitions` for buttons and drop targets; 409 → toast and snap back), detail `GET /api/orders/{id}`, `PATCH`, `/payment`, `/assign-rider`, `/notify-customer`, `POST /api/orders` for manual orders.
4. Approvals + escalations + notifications + `/api/owner-messages` (the "Sent on WhatsApp" tab).
5. Inbox / thread (`/api/conversations…`, reply, pause, draft-message, reset-state).
6. Inventory, shopping list, shortages, logs, adjust; customers; products and recipes; settings; `POST /api/demo/reset`; `GET /api/debug/decisions`.
7. Dashboard / finance / schedule / summary (`/api/dashboard`, `/insights`, `/finance`, `/debtors`, `/finance/products`, `/schedule/capacity`, `/schedule/production`, `/summary/preview`, `/summary/send-now`). If C has not filled an endpoint yet, render its empty state with "Waiting for history data" rather than fake numbers, and keep the Demo data badge (FR-BI-8 uses `has_demo_data`).

If an endpoint is missing or returns the wrong shape, do not invent data: write the exact request/response you need into `docs/FRONTEND-NEEDS.md` and tell me, so Person A or C can add it.

## Priority 1: navigation and back buttons (target 4:30 AM)

- **Order detail becomes a route**: `/app/orders/$orderId` (the board opens it; sharing and back work). Customer detail: `/app/customers/$customerId`. Approval detail can stay inline.
- **Every sheet and dialog that matters is in the URL** (search param such as `?order=MG-2051`), so browser and Android back close it first.
- A **header back button** on every screen below the top level (order detail, customer detail, schedule day, staff sub-tabs, settings sections), using `router.history.back()` when there is history inside the app and a sensible parent route otherwise (never leave the app). Show a **breadcrumb** on desktop ("Order board › MG-2051").
- Staff screen: back arrow on Take order / Ready / My shift returns to Floor; phone back does the same.
- Keep filters and search in the URL so going back restores them.
- Add `Esc` to close, `g` then `o/i/a/s` shortcuts (orders, inbox, approvals, simulator) and a **⌘K command palette** (cmdk is installed) that searches orders, customers, products and screens. The header search currently only searches orders; route it through the palette.
- **Undo toast** for status moves, payment changes and stock adjustments (5 seconds), using the reverse API call.

## Priority 2: delivery booking with a live rider map (owner request)

SRS 1.2 lists real delivery-company integration as out of scope, so build it **behind a provider interface with a mock courier**, like the ChannelAdapter, and say so in the UI ("Mock courier · live integration later"). Never name or imitate a real courier brand; call the mock "Demo Courier".

Flow:
1. On an order that is `ready` (or `in_production`) with fulfilment `delivery`, the owner presses **Send for delivery**. The UI shows a quote card: pickup (business address), drop (order address), distance, ETA, delivery fee, COD amount to collect.
2. Because booking spends money (FR-APP-3, NFR-PRIV-3), this creates an **approval** of type `delivery_booking` with the quote. Nothing is booked until the owner approves. "Auto-book after approval" means: the moment the owner approves, the system books the courier with no further step.
3. On approval: provider `book()` → job with tracking id, then states `searching → rider_assigned → at_pickup → picked_up → en_route → delivered` (plus `failed` / `cancelled`). Order status follows automatically with actor `system`: `picked_up` → `out_for_delivery`, `delivered` → `delivered` (each writes an OrderEvent, FR-ORD-3).
4. The customer gets a status message with a **tracking link**, drafted in their language (FR-ORD-10 rules: approval queue unless auto-send is on).
5. If no rider is found within N seconds (mock: a "simulate failure" switch), fall back to the existing **Assign own rider** WhatsApp draft.
6. COD: show "Rider collects Rs X"; on delivered, mark payment `paid` and record `amount_paid` (with undo).

Screens:
- **Live tracking panel** in order detail and a full-screen `/app/deliveries` page listing active jobs: map, rider name and fake phone, vehicle, state timeline, ETA countdown, "Call rider" (shows number as text), "Cancel booking" (only before pickup; cancelling a paid booking is itself an approval).
- **Map**: must work offline (AC-10) and inside the sandboxed demo where remote tiles are blocked. Build an **SVG city map** (stylised roads, labelled areas) with the shop pin, the drop pin and the rider marker moving smoothly along a route polyline, heading arrow, and a trail. Geocode addresses from a **seeded lookup of demo areas** (DHA Phase 2, Gulberg III, Johar Town, Model Town, Bahria Town, Clifton…) to coordinates; for an unknown address, ask the owner to drop a pin on the map. Optional when online: a Leaflet + OpenStreetMap tile layer toggle, falling back to SVG when tiles fail.
- **Public customer tracking page** `/track/$token`: business name, order items, state, ETA and the map. It shows nothing else (FR-SEC-3), needs no login, and uses an unguessable token.
- Dashboard: "Out for delivery" card with live count; notification and owner ping on failure, late pickup, or delivered.

Backend needs (write to `docs/FRONTEND-NEEDS.md` for A/C; build the frontend against these shapes, mock-first): `POST /api/orders/{id}/delivery-quote`, `POST /api/orders/{id}/request-delivery` (creates the approval), approval execution calls `DeliveryProvider.book()`, `GET /api/deliveries?active=true`, `GET /api/deliveries/{id}` (`state`, `rider {name, phone, vehicle}`, `position {lat, lng, heading}`, `route [[lat,lng]…]`, `eta_seconds`, `fee_paisa`, `cod_paisa`, `events[]`), `POST /api/deliveries/{id}/cancel`, `GET /api/public/track/{token}`, `POST /api/webhooks/delivery` (signature-checked, idempotent). Mock provider advances the rider along the route on a timer (`DELIVERY_MOCK_SPEED`) so the demo takes about 60 seconds.

Add to the SRS as FR-DEL-1…8 [C] and note the scope change in `DECISIONS.md`.

## Priority 3: camera table monitoring for dine-in (FR-RST, owner request)

Settings › Restaurant: **"Track dine-in tables with the camera"** switch (FR-RST-1: only when business type is restaurant; hidden otherwise; removable module). When on, show a **Camera** page `/app/camera` and the camera state on Floor & tables and the staff Floor.

Build exactly the SRS behaviour:
- **Source** (FR-RST-2, 12): choose *Staged demo video* (an uploaded or bundled MP4 of teammates), *Webcam*, or *Scripted demo* (no video; a timeline of fake detections so it works offline and in the sandbox, where the camera is blocked). Always show the label **"Staged footage, not real customers"**.
- **Zones** (FR-RST-3): draw, move, resize and delete table rectangles on a paused frame; name each with a table number. (A basic drawer exists in `app.pack.tsx`; move it here and add edit/delete.)
- **Sampling** (FR-RST-4, NFR-PERF-5, NFR-SCAL-3): every 2–5 seconds (setting) grab a frame from the `<video>` into a canvas, JPEG it, and `POST /api/cctv/frame` (backend calls Rekognition `DetectLabels` and returns Person boxes). In mock mode the backend or the scripted timeline returns boxes. Show the boxes over the video and a "last checked 2 s ago" indicator. Never store frames beyond the request.
- **Occupancy with debounce** (FR-RST-5, 9): a table becomes occupied when a person-box centre is inside its zone for **N consecutive checks** (setting, default 3) and closes after N empty checks. Show the per-zone counter ("2/3 checks") so judges see the debounce.
- **Timer and attendance** (FR-RST-6, 7): occupation starts the timer on the table-status screen and the staff Floor; a staff tap on **I'm on it** stops it and records the waiter. The camera never decides who attended (FR-RST-11: no face recognition, no identification, no staff-vs-customer classification).
- **Alert** (FR-RST-8): over the threshold (default 3 minutes) → in-app notification + owner ping, once per session.
- **Reports** (FR-RST-10): average time-to-attend per waiter and per day, and number of tables served; on Floor & tables and the staff My shift tab.
- **AC-9 demo button**: "Run the camera demo" plays the scripted timeline (person sits at table 2 → 3 checks → occupied → timer → threshold alert → waiter taps → dine-in order from the waiter screen lands on the board).

Backend needs for C (`docs/FRONTEND-NEEDS.md`): `routers/cctv.py` with `GET/PUT /api/cctv/zones`, `POST /api/cctv/frame` (multipart JPEG → `{persons:[{x,y,w,h,confidence}], occupancy:[{table_id, state, consecutive}]}`), `GET /api/cctv/sessions?date=`, `POST /api/cctv/sessions/{id}/attend {staff}`, `GET /api/cctv/stats`, settings fields `cctv_enabled`, `cctv_interval_s`, `cctv_debounce_n`, `attend_threshold_s`. Rekognition stays the detector (SI-4).

## Priority 4: other improvements (do as time allows, in this order)

1. **Guided demo mode for judges**: a "Presenter" button that walks the 3-minute script across screens with a small coach mark per step (simulator → board → stock → escalation → approval → dashboard → capacity → delivery → camera), and a one-click **Reset demo** before each run.
2. **Onboarding wizard** (NFR-USE-1: catalog and first order under 15 minutes): business type → name and contacts → add 3 products (or menu photo) → send a test order in the simulator.
3. **End-to-end tests** with Playwright for AC-1 to AC-10 against mock mode, plus the delivery and camera flows; run in CI with `npm run test:e2e`.
4. **Kitchen ticket (KOT) and receipt**: printable view per order and "Share receipt on WhatsApp" text (through approvals if proactive).
5. **Customer language in the owner UI**: show a small EN / RU / اردو chip on every order card and thread so the owner knows how to reply.
6. **PWA**: installable on the owner's phone, offline shell, and a "new order" sound/vibration toggle.
7. **Owner UI in Roman Urdu** option for labels (FR-CAT-3 language preferences), at least for the staff screen.
8. Empty, loading and error states reviewed on every screen at 390 px width.

## Rules

- SRS wins on conflicts, except the new delivery and camera details above, which extend it. Mark each new requirement ID in TRACEABILITY.md.
- Everything external sits behind a module with a mock (SI-7); the full demo must still run offline (AC-10, NFR-REL-1).
- Risky actions only after approval (FR-APP-3…6): delivery bookings, cancellations of paid bookings, proactive customer messages, refunds, discounts.
- All data is fake and labelled "Demo data"; fake names and numbers; staged footage only; no real courier brands.
- Do not add libraries for things already installed. If you add Leaflet, load tiles only when online and never in `build:demo`.
- Credit anything adapted in `CREDITS.md`.
- After each priority block, tell me: what works, what is mocked, which requirement IDs are now done, what to click in the demo, and what you need from A or C.
