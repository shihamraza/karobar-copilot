# Team status: Karobar Copilot

**Deadline:** Sat 12 Dec 2026, 9:00 AM · **3 AM checkpoint:** all [M] acceptance scenarios must pass (otherwise CCTV is dropped)
**Last updated:** Sat 12 Dec, ~09:35 (A). Product complete for the demo: every screen reads the live API, 3 demo accounts + clean-sheet sign-up, live WhatsApp (text, voice notes, payment screenshots), 210 backend + 22 frontend tests passing. Demo data reset for the video (bakery demo loaded, no real numbers).

> **Update your own section when you push.** Keep entries short. Per-requirement detail is in [`TRACEABILITY.md`](TRACEABILITY.md).

## At a glance

| Area | Owner | State |
|---|---|---|
| Backend skeleton, data model, API contract | A | ✅ Done |
| Chat bot (Urdu/English, parsing, confirm, escalations) | A | ✅ Done in mock mode |
| Orders, approvals, notifications API | A | ✅ Done |
| Inventory, capacity (base version) | A → C | ✅ Base done; C to extend |
| Tests | A, B, C | ✅ 210 backend + 22 frontend passing |
| Outbound catalog photos (bot sends product images) | C | ✅ Merged to `main` (hybrid FR-BOT-11; Meta uploads photo bytes) |
| Frontend (all screens) | B, A | ✅ All screens read the live API; sign-up (mock accounts), 3 demo accounts, per-business-type pages; deliveries + production schedule (B, PR #4) |
| 60-day demo history seed | C | ✅ Done (`seed/history.py`) |
| Finance, dashboard, insights, production schedule, daily summary | C | ✅ Done (`services/analytics.py`, `jobs/extra.py`) |
| AWS access (Bedrock, S3, Transcribe), WhatsApp number | C | ✅ Bedrock (Nova Lite) + S3 verified live 11 Dec · ✅ WhatsApp live via **Meta Cloud API** 12 Dec (Twilio not available in Pakistan) · voice notes via **Whisper** (DEC #30), off Transcribe |
| CCTV module (optional) | C | ✅ In-browser person detection on the device camera (`/app/camera`, restaurants); removable, nothing recorded |

## Acceptance scenarios (SRS 7.1)

Clicked through in the UI on 12 Dec (A's full demo run + integration check).

| ID | Scenario | Backend | UI |
|---|---|---|---|
| AC-1 [M] | Roman Urdu order: language question, missing detail, read-back, confirm | ✅ | ✅ simulator + live WhatsApp |
| AC-2 [M] | Confirm deducts stock; low-stock alert and shopping list | ✅ | ✅ |
| AC-3 [M] | Photo request escalates; owner pinged (generic "menu dikhao" sends catalog photos) | ✅ | ✅ |
| AC-4 [M] | Drafted message waits in approval queue | ✅ | ✅ |
| AC-5 [M] | Status moves record events and draft a customer update | ✅ | ✅ |
| AC-6 [S] | Dashboard: revenue vs profit, top products, insights, Demo badge | ✅ | ✅ |
| AC-7 [S] | Capacity full: owner alert, bot offers next slot | ✅ | ✅ |
| AC-8 [C] | Voice note transcribed and parsed (Whisper, Urdu + English) | ✅ | ✅ plays with transcript |
| AC-9 [C] | CCTV table timer | ✅ in-browser (C) | ✅ `/app/camera` (not re-checked by A after PR #4) |
| AC-10 [M] | Full demo offline in mock mode | ✅ | ✅ (`AWS_MOCK`/`WHATSAPP_MOCK`; frontend falls back to its demo store) |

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

## Accounts and sign-up (12 Dec, A)
- **Demo accounts** (one-click on the login page, password `demo1234`): `bakery@demo.karobar` (Meethi Bakery), `restaurant@demo.karobar` (Karahi Corner), `store@demo.karobar` (Noor General Store). Each loads its type's 60-day demo data (`DEMO_ACCOUNTS` in `frontend/src/lib/account.ts`)
- **New accounts:** Landing → **Get started** → business type (home bakery / restaurant / general store) → name, business name, email, password → **clean sheet**: an empty business of that type under that name (`POST /api/demo/reset {preset, clean: true, name}`), opening on the setup wizard. Only that type's pages are shown
- **Login:** email + password (salted SHA-256 hash kept in the browser, never the password). Staff: PIN pad (`0000`)
- **Mocked:** accounts live in the browser (`karobar.account` = signed in, `karobar.accounts` = all signed up there); the backend session uses the demo owner PIN. Real auth would replace `account.ts`
- **One business at a time on the backend:** logging in as an account whose business (type + name) isn't the one loaded reloads it (demo data for a demo account, empty for a new one). A new account's own data is lost if another account logs in on the same server in between
- Timings: bakery demo ~1 s, general store ~3.5 s, restaurant ~4–6 s; new account ~1 s
- After pulling backend changes, **restart the backend**; wait ~30 s after a restart (Whisper loads in the background)
- Known: React duplicate-key warnings in the browser console (nothing visible on screen); the empty dashboard still shows "demo data" labels

## Recording the video
- Server holds the **bakery demo**, so `bakery@demo.karobar` opens instantly; restaurant/store demos take a few seconds the first time
- Show sign-up last (it replaces the server's data with an empty business), or log back into a demo account afterwards
- To show the "Urdu or English?" question, use a **New** customer in the simulator or a phone on WhatsApp (seeded customers already have a language)
- A WhatsApp message from a real phone shows that real number in the Inbox: keep it off camera, then reset (`POST /api/demo/reset {"preset":"home_bakery"}` or `dev.ps1 seed`)

## Person A: backend and bot (Shiham)

**Done**
- Data model for every SRS entity; API contract in [`openapi.json`](openapi.json), screen-to-endpoint map in [`API.md`](API.md)
- Bot: language choice and switching (FR-BOT-19), Roman Urdu and Urdu-script numbers and times, product matching with typos, asks only for missing details, read-back, confirm before saving, capacity check, escalations, customer cancel/change rules
- Order status flow with events; stock deducted on confirm, restored on cancel
- Approval queue: status updates, rider messages and proactive messages are sent only after approval (tested)
- WhatsApp webhook code (Twilio + Meta) with signature checks and duplicate protection
- Owner login PIN, staff PIN, bot decision log (`GET /api/debug/decisions`)
- Parser hardened on a second, harder set (texting shorthand, "2kg", "x2", sloppy Urdu script): **24/25**, plus 33/33 on the first set and 12/12 intents. Both sets run in `tests/test_accuracy.py`
- Bedrock is used as a backup: rules first, and Amazon Nova only when the rules are unsure. Tested with a fake client (fenced JSON, one retry, errors → rules). Live check: `python -m app.aws.check`
- Demo chat threads in English, Roman Urdu and Urdu script (inbox has an open photo escalation and a paused thread)
- Fixed on C's branch: production schedule crashed on Windows (`%-I`); bot now says "that time has already passed"
- **Live WhatsApp (FR-CH-3):** Meta Cloud API test number +1 555-141-4583, permanent system-user token, webhook signature checks on. Real messages from a Pakistani number were received, answered (incl. Bedrock), and Meta confirmed sent → delivered → read. Each webhook event is logged as one line (types, statuses, error codes; never message text)
- **[S]/[C] backend batch (12 Dec):** `GET /api/schedule/at-risk` (FR-SCH-7), bakery `pack_fields` flavour/size/reference photo (FR-PACK-1), `GET /api/inventory/shortages` (FR-INV-8), `GET /api/dashboard/seasonal` (FR-BI-7) (menu-photo draft FR-CAT-5 since removed, DEC #34), `POST/GET /api/reservations` using capacity (FR-SCH-6). WhatsApp voice/photos are stored in S3; photo captions kept
- **Payment screenshot check (FR-PAY-1, added):** customer sends a JazzCash/Easypaisa screenshot after confirming → Nova reads amount, TID, recipient, time (verified live on a demo receipt) → red flags (short amount, wrong number, reused TID, old date) → owner approval card; marked paid only on approve. B: render `context.checks` on the approval card (see API.md)
- **Voice notes (AC-8):** WhatsApp voice → S3 → local Whisper → normal bot pipeline; model preloads at startup (~5 s). Setup on the demo laptop: `pip install -r backend/requirements-local-stt.txt` (first run downloads the ~480 MB "small" model). Urdu speech not yet tested by A (no Urdu test voice on Windows): send a real Urdu voice note from a phone
- Bot ends the chat politely on "nothing", "bas", "bye", "kuch nahi", "Allah Hafiz" (en / Roman Urdu / Urdu script): goodbye, session reset, unconfirmed draft dropped, no owner escalation. "Cancel" with nothing to cancel also closes the session

**Mocked or untested**
- Bedrock: **verified live** (Nova Lite, us-east-1): parse 2–7 s, insights, S3 upload. Live bot handled "2 karahi (1 chicken half, 1 mutton full)", which rules miss, and sends vague items ("some bread") to the owner instead of guessing
- WhatsApp: live works; owner alerts can't be delivered yet because the demo owner number is fake (set a real number from the "To" list in Settings to receive them)
- Voice notes: **switched off AWS Transcribe to Whisper** (Transcribe was unactivated *and* has no Urdu). C made `STT_PROVIDER=local` the default (on-box Whisper, no key, Urdu+English) — verified end to end; `groq` is the hosted option. See DECISIONS #30

**Next**
1. Fix backend bugs B finds while wiring screens
2. Still welcome: real-style customer messages from B or C to add to the test set

**How live WhatsApp runs (for the demo)**
- `.env` (gitignored, on Shiham's laptop): `WHATSAPP_ENABLED=true`, `WHATSAPP_MOCK=false`, `WHATSAPP_PROVIDER=meta`, `META_ACCESS_TOKEN` (permanent), `META_PHONE_NUMBER_ID`, `META_APP_SECRET`
- Backend on port 8000 + a Cloudflare quick tunnel; Meta → WhatsApp → Configuration → callback `https://<tunnel>/api/webhooks/whatsapp/meta`, verify token `karobar-verify`, field **messages** subscribed
- **The tunnel link changes every time it restarts** → paste the new link into Meta. Start it shortly before the demo and leave it running
- Only numbers on Meta's "To" list (max 5, via *Manage phone number list*) can chat with the test number
- On this network `cloudflared` can't fetch its own link (times out); the working method is to request the quick tunnel with curl and run `cloudflared tunnel run` with those credentials. Ask Shiham/Claude to restart it

**Demo tip:** run "Reset demo data" on the morning of the demo so "today/kal" line up with the seeded history (today's bakery capacity is seeded as full, which is useful for the capacity demo).

## Person B: frontend

**Done** (Sat 12 Dec, ~02:30)
- `frontend/`: Vite + React 19 + TS + Tailwind v4 + shadcn/ui + TanStack Router/Query + @dnd-kit. Runs on :5173 (`cd frontend && npm install && npm run dev`)
- Every UI-2 screen plus login (now email + password via the sign-up flow; staff PIN 0000), chat simulator with demo script, inbox with bot-reasoning panel, sticky-note order board + list + detail, calendar, schedule & capacity, approvals with notes, notifications + "sent on WhatsApp" log, customers, inventory, products & recipes, finance, bot decision log, settings, bakery pack, restaurant floor, waiter / counter screen at `/staff`
- Screen → requirement map in `frontend/README.md`

**Since then** (12 Dec)
- Every screen reads the live API (`lib/api-store.tsx`, 2 s polling); the in-browser demo store remains the offline fallback (`--mode demo`)
- Deliveries with the mock courier (approval-gated booking) and the production schedule (PR #4)
- A added: voice note / image rendering, payment-check card, readability pass, sign-up + demo accounts

## Person C: AWS, data and ops

**Done**
- `seed/history.py::generate`: 60 days of orders, items, payments and status events with weekend/evening peaks, an Eid spike and udhaar balances. Deterministic; `is_demo`; does **not** drain live stock. `seed.reset_demo` calls it automatically.
- `services/analytics.py` + `routers/analytics.py`: finance (day/week/month), debtors, product profit, dashboard (revenue vs profit, top products, orders by hour/weekday, new vs repeat, AOV), insights (Bedrock with rules fallback), production schedule, daily-summary text. **AC-6 backend passes.**
- `jobs/extra.py::register`: daily summary cron at `Business.summary_time`.
- `tests/test_analytics.py` (8 tests). `docs/AWS_SETUP.md`: how to get real AWS access.
- **Voice notes now transcribe in Urdu + English** (DECISIONS #30): Whisper in `aws/transcribe.py`, replacing Amazon Transcribe (blocked on our account + no Urdu). Three engines via `STT_PROVIDER`: **`local`** (default, no key, on-box faster-whisper — `pip install -r requirements-local-stt.txt`, size the AWS host), `groq` (hosted, needs a key), `aws` (English-only). Mock mode still reads a sidecar `.txt` offline. Tests: `test_transcribe.py`. **Note:** pre-download the model on the host so it isn't fetched live.
- **Outbound catalog photos** (owner-approved feature, DECISIONS #29, merged to `main`): `Product.photo_uri`; `show_catalog` intent split in `nlp/intent.py` (generic "menu dikhao" → photos; specific/custom "cake ki pic" → still escalates, AC-3 intact); `engine::_send_catalog`; outbound media via `channels.send(..., media_url=...)` — **Meta uploads the photo bytes** (`s3.get_bytes` → `/media` → `media_id`), so no public URL needed. Demo photos served at `/static/catalog/*`. Tests: `test_catalog_images.py`, `test_whatsapp_media.py`. **Note for B:** out-direction messages can now carry `media_url` — render them as image bubbles. **Note:** real catalog photos must be JPEG/PNG (demo SVGs are mock-only placeholders).

**Next**
1. AWS/WhatsApp are mock-only for now — no credentials. See [`AWS_SETUP.md`](AWS_SETUP.md) to go live later; the demo runs fully offline without it.
2. ~~Stretch: FR-INV-8, FR-SCH-7, FR-BI-7~~ done by A on 12 Dec. Voice notes (AC-8) now use **Whisper** not Transcribe; `local` default needs no key — see DECISIONS #30
3. After the 3 AM checkpoint: CCTV (`routers/cctv.py`) **or** README + demo script + video.

See "Hooks for C" in [`API.md`](API.md).

## Who is waiting on whom

- Nobody: all [M] scenarios pass in the UI. Remaining work is the video and submission

## 3 AM checkpoint checklist

- [x] Fresh clone → `setup` → `seed` → `dev` works with no network (mock mode)
- [x] AC-1 to AC-5 and AC-10 clicked through in the UI
- [x] AC-6 dashboard shows seeded data with the Demo badge
- [x] AC-7 capacity alert shown
- [x] All tests pass
- [x] Decide: CCTV built (in-browser, optional) and README + demo

## Open risks

- Parser accuracy was measured only on messages A wrote; real judge messages may differ
- Live WhatsApp depends on Shiham's laptop + tunnel staying up; the simulator remains the safe demo path
- Catalog photos are SVG placeholders: Meta only accepts JPEG/PNG, so "menu dikhao" on **live** WhatsApp won't deliver pictures until real photos are added (simulator is fine)
- Showing a real phone on WhatsApp puts that number in the database: reset after recording
- Seeded demo customers already have a language set, so they skip "Urdu or English?"; use a **New** customer in the simulator (or a phone on WhatsApp) to show it. "Reset this chat" doesn't clear a seeded customer's old messages
