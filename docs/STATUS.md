# Team status: Karobar Copilot

**Deadline:** Sat 12 Dec 2026, 9:00 AM · **3 AM checkpoint:** all [M] acceptance scenarios must pass (otherwise CCTV is dropped)
**Last updated:** Fri 11 Dec, evening — C: history seed + analytics + daily summary done (102 tests)

> **Update your own section when you push.** Keep entries short. Per-requirement detail is in [`TRACEABILITY.md`](TRACEABILITY.md).

## At a glance

| Area | Owner | State |
|---|---|---|
| Backend skeleton, data model, API contract | A | ✅ Done |
| Chat bot (Urdu/English, parsing, confirm, escalations) | A | ✅ Done in mock mode |
| Orders, approvals, notifications API | A | ✅ Done |
| Inventory, capacity (base version) | A → C | ✅ Base done; C to extend |
| Tests | A, C | ✅ 102 passing |
| Frontend (all screens) | B | ⏳ Not started |
| 60-day demo history seed | C | ✅ Done (`seed/history.py`) |
| Finance, dashboard, insights, production schedule, daily summary | C | ✅ Done (`services/analytics.py`, `jobs/extra.py`) |
| AWS access (Bedrock, S3, Transcribe), WhatsApp number | C | ⏳ Unknown |
| CCTV module | C | 🔒 Only after the 3 AM checkpoint passes |

## Acceptance scenarios (SRS 7.1)

| ID | Scenario | Backend | UI | Blocked on |
|---|---|---|---|---|
| AC-1 [M] | Roman Urdu order: language question, missing detail, read-back, confirm | ✅ | ⏳ | B: simulator + board |
| AC-2 [M] | Confirm deducts stock; low-stock alert and shopping list | ✅ | ⏳ | B: inventory screen |
| AC-3 [M] | Photo request escalates; owner pinged | ✅ | ⏳ | B: notifications |
| AC-4 [M] | Drafted message waits in approval queue | ✅ | ⏳ | B: approvals screen |
| AC-5 [M] | Status moves record events and draft a customer update | ✅ | ⏳ | B: board |
| AC-6 [S] | Dashboard: revenue vs profit, top products, insights, Demo badge | ✅ | ⏳ | B: charts |
| AC-7 [S] | Capacity full: owner alert, bot offers next slot | ✅ | ⏳ | B |
| AC-8 [C] | Voice note transcribed and parsed | 🟡 mock only | ⏳ | C: Transcribe access |
| AC-9 [C] | CCTV table timer | ⏳ | ⏳ | C, after checkpoint |
| AC-10 [M] | Full demo offline in mock mode | ✅ backend | ⏳ | B |

## Try the backend in 2 minutes

```powershell
git clone https://github.com/shihamraza/karobar-copilot.git
cd karobar-copilot
powershell -File dev.ps1 setup
powershell -File dev.ps1 seed      # bakery preset; or: seed-restaurant
powershell -File dev.ps1 dev       # then open http://localhost:8000/docs
```

In `/docs`, call `POST /api/auth/login` with `{"pin": "1234"}`, click **Authorize** and paste the token. Then send these one at a time to `POST /api/simulator/send`, each as `{"phone_or_handle": "+920000009001", "name": "Test Demo", "text": "..."}`:

1. `Assalam o alaikum` → bot asks Urdu or English
2. `Urdu`
3. `bhai kal shaam 5 baje tak 1 kg chocolate cake chahiye, upar Happy Birthday Sana likhna` → asks delivery or pickup
4. `pickup` → reads back Rs 2,800, time, cake message, 50% advance
5. `ha` → order confirmed; check `GET /api/orders`, `GET /api/inventory` (cocoa low), `GET /api/notifications`
6. `cake ki pic bhej dein` → escalated; check `GET /api/escalations`

Run all tests: `powershell -File dev.ps1 test`

## Person A: backend and bot (Shiham)

**Done**
- Data model for every SRS entity; API contract in [`openapi.json`](openapi.json), screen-to-endpoint map in [`API.md`](API.md)
- Bot: language choice and switching (FR-BOT-19), Roman Urdu and Urdu-script numbers and times, product matching with typos, asks only for missing details, read-back, confirm before saving, capacity check, escalations, customer cancel/change rules
- Order status flow with events; stock deducted on confirm, restored on cancel
- Approval queue: status updates, rider messages and proactive messages are sent only after approval (tested)
- WhatsApp webhook code (Twilio + Meta) with signature checks and duplicate protection
- Owner login PIN, staff PIN, bot decision log (`GET /api/debug/decisions`)

**Mocked or untested**
- Bedrock: code written, never run against real AWS (falls back to the rule parser)
- WhatsApp: never sent or received a real message
- Voice notes: mock transcript only

**Next**
1. Harden the parser on 10–15 unseen messages. **B or C: please write some the way real customers type and send them to Shiham.**
2. Live Bedrock test once C has access
3. Live WhatsApp test if C gets a Twilio sandbox
4. Fix backend bugs B finds while wiring screens

## Person B: frontend

**Done:** nothing yet

**Next**
1. Vite + React + Tailwind + shadcn shell, login, polling (`/api/counts` every 2 s)
2. Chat simulator page (main demo screen)
3. Order board (kanban), detail drawer
4. Approvals, notifications, inbox/thread with the language, intent and confidence panel
5. Inventory and shopping list, calendar, dashboard, customers, products, settings
6. "Demo data" badge everywhere; Urdu text with `dir="auto"`

Start from [`API.md`](API.md). For local dev, set `AUTH_DISABLED=true` in `.env` to skip login.

## Person C: AWS, data and ops

**Done**
- `seed/history.py::generate`: 60 days of orders, items, payments and status events with weekend/evening peaks, an Eid spike and udhaar balances. Deterministic; `is_demo`; does **not** drain live stock. `seed.reset_demo` calls it automatically.
- `services/analytics.py` + `routers/analytics.py`: finance (day/week/month), debtors, product profit, dashboard (revenue vs profit, top products, orders by hour/weekday, new vs repeat, AOV), insights (Bedrock with rules fallback), production schedule, daily-summary text. **AC-6 backend passes.**
- `jobs/extra.py::register`: daily summary cron at `Business.summary_time`.
- `tests/test_analytics.py` (8 tests). `docs/AWS_SETUP.md`: how to get real AWS access.

**Next**
1. AWS/WhatsApp are mock-only for now — no credentials. See [`AWS_SETUP.md`](AWS_SETUP.md) to go live later; the demo runs fully offline without it.
2. Stretch (not blocking the spine): `inventory/shortages` (FR-INV-8), capacity shortfall flag (FR-SCH-7), `FR-BI-7` seasonal.
3. After the 3 AM checkpoint: CCTV (`routers/cctv.py`) **or** README + demo script + video.

See "Hooks for C" in [`API.md`](API.md).

## Who is waiting on whom

- **B** is unblocked on C: history data + dashboard/finance/insights logic are done (`/api/dashboard`, `/api/finance`, `/api/finance/debtors`, `/api/schedule/production`, `/api/summary/preview`)
- **A waits on C** for AWS and WhatsApp credentials (live tests only; the demo works without them)
- **Everyone waits on B** for the demo itself: the backend has no screens yet

## 3 AM checkpoint checklist

- [ ] Fresh clone → `setup` → `seed` → `dev` works on one laptop with no network
- [ ] AC-1 to AC-5 and AC-10 clicked through in the UI
- [ ] AC-6 dashboard shows seeded data with the Demo badge
- [ ] AC-7 capacity alert shown
- [ ] All tests pass
- [ ] Decide: CCTV, or README + demo video

## Open risks

- Parser accuracy was measured only on messages A wrote; real judge messages may differ
- No frontend yet
- Bedrock and WhatsApp never tested live
