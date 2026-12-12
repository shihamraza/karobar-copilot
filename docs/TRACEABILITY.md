# Traceability (SRS → code)

Status: **done** (built + exercised) · **partial** · **mocked** (works via mock in AWS_MOCK mode) · **contract** (API shape final, logic TODO) · **todo** · **skipped**
Owner: A = backend & bot · B = frontend · C = AWS, data, ops features

_Last updated: 12 Dec 2026 — all four workstream branches merged to `main`; 206 backend tests pass. Backend API is verified working (health, auth, conversations, messages all return over HTTP with CORS for :5173). B's frontend **screens are built**, but the **live API path is NOT yet verified end-to-end** — the app currently shows mock-store data in practice. "UI" below means the screen exists; it does not yet certify live wiring. WhatsApp messages do not appear because the local DB holds only simulator data (no WhatsApp conversations)._

## Channels (FR-CH)
| ID | Pri | Status | Owner | Where |
|---|---|---|---|---|
| FR-CH-1 | M | done (API) · UI built, live wiring unverified | A/B | `routers/conversations.py` (`/api/simulator/*`); UI `routes/app.simulator.tsx` |
| FR-CH-2 | M | done | A | `channels/base.py`, `channels/__init__.py` |
| FR-CH-3 | S | done: **live** via Meta Cloud API (test number, signature checks, real phone round-trip 12 Dec) | A | `channels/whatsapp.py`, `routers/webhooks.py` |
| FR-CH-4 | C | done: WhatsApp voice/photo fetched and stored in S3 | A | `channels/whatsapp.py::fetch_media` |
| FR-CH-5 | C | done (stub) | A | `channels/instagram.py` |
| FR-CH-6 | M | done (mock log; WhatsApp when configured) | A | `services/notifications.py`, `/api/owner-messages` |

## Conversation bot (FR-BOT)
| ID | Pri | Status | Owner | Where |
|---|---|---|---|---|
| FR-BOT-1 | M | done | A | `nlp/language.py::detect` |
| FR-BOT-2 | M | done | A | `nlp/intent.py` (+ Bedrock `BRParse.intent`) |
| FR-BOT-3 | M | done | A | `nlp/extract.py::parse_order` |
| FR-BOT-4 | M | done | A | `nlp/extract.py::Catalog`, aliases in `seed/catalogs.py` |
| FR-BOT-5 | M | done | A | `nlp/numbers.py` |
| FR-BOT-6 | M | done | A | `nlp/timeparse.py` |
| FR-BOT-7 | M | done | A | `bot/engine.py::_next_step` |
| FR-BOT-8 | M | done | A | `bot/engine.py::_read_back`, `_confirm_draft` |
| FR-BOT-9 | M | done | A | `nlp/templates.py` (en / Roman Urdu / Urdu script) |
| FR-BOT-10 | M | done | A | `bot/engine.py::_status_reply`, `_answer_question` |
| FR-BOT-11 | M | done | A | `bot/engine.py` (ESCALATING_INTENTS, unknown items, conf < 0.6, unanswerable). Hybrid photo split (DEC-28): specific/custom photo → escalate; generic "show me the menu" → `show_catalog` sends catalog photos (`_send_catalog`) |
| FR-BOT-12 | M | done | A | templates `escalated*` |
| FR-BOT-13 | M | done | A | `bot/engine.py::_confirm_draft` + `services/capacity.py` |
| FR-BOT-14 | S | done (API) · UI built, live wiring unverified | A/B | `/api/conversations/{id}/reply`, `/pause`; UI inbox owner reply + pause/resume (`routes/app.inbox.tsx`) |
| FR-BOT-15 | S | done (API) · UI built, live wiring unverified | A/B | `Message.detected_language/intent/extracted/confidence/parser`; UI collapsible "Why Copilot acted" panel (`routes/app.inbox.tsx`) |
| FR-BOT-16 | C | code done; mock offline (sidecar), live via Whisper (Urdu+English), replacing blocked Transcribe | A/C | `aws/transcribe.py` (STT_PROVIDER=local default / groq / aws), `/api/simulator/voice` |
| FR-BOT-17 | S | done | A | `aws/bedrock.py` (retry once → None) → rules; errors → escalation |
| FR-BOT-18 | S | done | A | `bot/engine.py::_propose_change`, cancel flow |
| FR-BOT-19 (new) | M | done | A | `bot/engine.py::_handle_text`, `nlp/language.py` |

## Orders (FR-ORD)
| ID | Pri | Status | Owner | Where |
|---|---|---|---|---|
| FR-ORD-1 | M | done | A | `models/core.py::Order/OrderItem` |
| FR-ORD-2 | M | done | A | `services/orders.py::TRANSITIONS, change_status` |
| FR-ORD-3 | M | done | A | `services/orders.py::change_status` (OrderEvent) |
| FR-ORD-4 | M | done (API) · UI built, live wiring unverified | B | `POST /api/orders/{id}/status`, `allowed_transitions`; UI drag-and-drop board (@dnd-kit, `routes/app.orders.tsx`) |
| FR-ORD-5 | M | done (API) · UI built, live wiring unverified | B | `serializers.py::order_out` (`is_overdue`, `is_due_soon`, `items_summary`); UI "Late"/"Due soon" stamps on cards |
| FR-ORD-6 | M | done (API) · UI built, live wiring unverified | B | `GET /api/orders/{id}` (OrderDetail); UI order detail view |
| FR-ORD-7 | S | done (API) · UI built, live wiring unverified | B | `GET /api/orders?status&channel&payment_status&q&date_from&date_to`; UI status/payment/date filters + search |
| FR-ORD-8 | S | done (API) · UI built, live wiring unverified | B | orders with `date_from/date_to`; UI `routes/app.calendar.tsx` |
| FR-ORD-9 | S | done (API) · UI built, live wiring unverified | A/B | `POST /api/orders`, `PATCH /api/orders/{id}`; UI manual create/edit |
| FR-ORD-10 | S | done | A | `services/approvals.py::draft_status_update` |
| FR-ORD-11 | S | done | A | `POST /api/orders/{id}/assign-rider` → approval |
| FR-ORD-12 | M | done | A | `POST /api/orders/{id}/payment` |
| FR-ORD-13 | S | done | A | cancel → `inventory.restore_for_order` |

## Customers (FR-CUS)
| ID | Pri | Status | Owner | Where |
|---|---|---|---|---|
| FR-CUS-1 | M | done | A | `bot/engine.py::handle_inbound` |
| FR-CUS-2 | S | done (API) · UI built, live wiring unverified | B | `GET /api/customers/{id}`; UI customer list/detail with balance, spent, owes filter, search (`routes/app.customers.tsx`) |
| FR-CUS-3 | S | done | A | `serializers.py::customer_out` (repeat, vip, owes) |
| FR-CUS-4 | S | done (API) | B | `GET /api/customers?owes=true` |
| FR-CUS-5 | S | done (API) | B | `PATCH /api/customers/{id}` |

## Notifications & approvals (FR-APP)
| ID | Pri | Status | Owner | Where |
|---|---|---|---|---|
| FR-APP-1 | M | done (API) · UI built, live wiring unverified | B | `/api/notifications`, `/api/counts`; UI notification centre with unread bell + links (`routes/app.tsx`) |
| FR-APP-2 | M | done | A | `services/escalations.py` |
| FR-APP-3 | M | done | A | `services/approvals.py` (RISKY_TYPES) |
| FR-APP-4 | M | done (API) · UI built, live wiring unverified | B | `/api/approvals/{id}/approve` (`edited_text`), `/reject`; UI Approve / edit-then-approve / Reject (`routes/app.approvals.tsx`) |
| FR-APP-5 | M | done | A | `approvals.approve/reject` + AuditLog |
| FR-APP-6 | M | done | A | engine has no path to risky executors; tests |
| FR-APP-7 | S | partial (escalation, low stock, capacity, due-soon done; CCTV todo) | A/C | `jobs/scheduler.py`, `services/*` |
| FR-APP-8 | S | done | A | `POST /api/escalations/{id}/resolve` (linked by conversation_id) |
| FR-APP-9 | S | done (API) · UI built, live wiring unverified | B | `GET /api/conversations` (unread_count, has_open_escalation, bot_paused); UI inbox all/unread/escalated/paused filters + markers |

## Scheduling & capacity (FR-SCH)
| ID | Pri | Status | Owner | Where |
|---|---|---|---|---|
| FR-SCH-1 | M | done | A | `GET /api/orders` sorted by deadline |
| FR-SCH-2 | S | done | C | `services/analytics.py::production`, `GET /api/schedule/production` |
| FR-SCH-3 | S | done | A/C | Business.capacity_per_day / capacity_per_slot / slot_minutes |
| FR-SCH-4 | S | done | A/C | `capacity.after_confirm_check`, `GET /api/schedule/capacity` |
| FR-SCH-5 | S | done | A | `capacity.next_available` used by the bot |
| FR-SCH-6 | C | done | A | `routers/reservations.py` (`POST/GET /api/reservations`, consumes capacity) |
| FR-SCH-7 | S | done (API) · UI built, live wiring unverified | A/B | `capacity.at_risk`, `GET /api/schedule/at-risk`, "Overbooked" ping; UI at-risk / over-capacity list (`routes/app.schedule.tsx`) |

## Inventory (FR-INV) — owner C (A wrote the base)
| ID | Pri | Status | Where |
|---|---|---|---|
| FR-INV-1 | S | done | `models/core.py::InventoryItem`, `/api/inventory` |
| FR-INV-2 | S | done | RecipeLine, `/api/recipes` |
| FR-INV-3 | S | done | `services/inventory.py::deduct_for_order/restore_for_order` |
| FR-INV-4 | S | done | `/api/inventory/{id}/adjust`, `/api/inventory/logs` |
| FR-INV-5 | S | done | `inventory.check_low_stock` |
| FR-INV-6 | S | done | `/api/inventory/shopping-list` (whatsapp_text) |
| FR-INV-7 | S | done | no purchase code path; `spend` approvals only record |
| FR-INV-8 | C | done | `inventory.shortages`, `GET /api/inventory/shortages`, ping on confirm |

## Finance, dashboard, summary — owner C
| ID | Pri | Status | Where |
|---|---|---|---|
| FR-FIN-1, FR-FIN-2 | S | done | `services/analytics.py::finance`, `GET /api/finance` |
| FR-PAY-1 (added) | S | done | Payment screenshot → `services/payments.py` checks → `payment_verification` approval → `apply_payment` on approve; `tests/test_payments.py` |
| FR-FIN-3, FR-FIN-4 | S | done | `services/analytics.py::debtors`, `GET /api/finance/debtors` + customer balances |
| FR-FIN-5 | C | done | `services/analytics.py::product_profit`, `GET /api/finance/products` |
| FR-FIN-6 | S | done (by design) | no tax/wages/rent fields |
| FR-BI-1, FR-BI-2 | M | done (API) · UI built, live wiring unverified | `services/analytics.py::dashboard`, `GET /api/dashboard`; UI revenue-vs-profit chart + top products (`routes/app.index.tsx`) |
| FR-BI-3..5 | S | done (API) · UI built, live wiring unverified | `GET /api/dashboard` (orders_by_hour/weekday, new/repeat, AOV); UI by-hour/weekday + 7/14/30-day range selector |
| FR-BI-6 | S | done (rules fallback; Bedrock when `AWS_MOCK=false`) | `services/analytics.py::insights` |
| FR-BI-7 | C | done (API) | `analytics.seasonal`, `GET /api/dashboard/seasonal` (finds the seeded Eid rush) |
| FR-BI-8 | M | done (API) · UI built, live wiring unverified | `GET /api/dashboard` (`has_demo_data`); UI "demo data" label shown on the dashboard |
| FR-SUM-1 | S | done | `services/analytics.py::summary_text`, `GET /api/summary/preview` |
| FR-SUM-2 | S | done | `POST /api/summary/send-now` → owner channel + notification |
| FR-SUM-3 | S | done | `jobs/extra.py::register` (cron at Business.summary_time) |

## Catalog, packs, demo data, access
| ID | Pri | Status | Owner | Where |
|---|---|---|---|---|
| FR-CAT-1 | M | done (API) · UI built, live wiring unverified | A/B | `/api/products`; UI products with aliases/price/cost (`routes/app.catalog.tsx`) |
| FR-CAT-2 | S | done (API) · UI built, live wiring unverified | B | `/api/recipes`; UI recipes (`routes/app.catalog.tsx`) |
| FR-CAT-3 | M | done (API) · UI built, live wiring unverified | B | `GET/PATCH /api/settings`; UI settings: name, timezone, capacity, currency, contacts (`routes/app.settings.tsx`) |
| FR-CAT-4 | S | done | A | Business.auto_send_status_updates |
| FR-CAT-5 | C | done (API); verified live with Nova Lite vision | A | `POST /api/catalog/draft-from-photo`, `/api/catalog/draft/save` |
| FR-CAT-6, FR-CAT-7 | S | partial (Business.type, enabled_modules; UI hiding = B) | B | |
| FR-PACK-1 | S | done: flavour, size/weight, message on cake, reference photo (photo sent during an order) | A | `Order.pack_fields` |
| FR-PACK-2 | S | done (advance %), slots via capacity | A | `_payment_line`, Business.advance_percent |
| FR-PACK-3 | S | done (API) · UI built, live wiring unverified | B | API `POST /api/orders` with table_number, staff PIN; UI waiter/counter screen (`routes/staff.tsx`) |
| FR-PACK-4 | C | todo | C | |
| FR-DEMO-1 | M | done | C | `seed/seed.py` + `seed/history.py::generate` (60-day orders, payments, events) |
| FR-DEMO-2 | M | done | A | `seed/catalogs.py` (home_bakery, restaurant) |
| FR-DEMO-3 | M | done (is_demo, fake +92000… numbers) | A | |
| FR-DEMO-4 | S | done | A | `POST /api/demo/reset` |
| FR-DEMO-5 | S | done | C | `seed/history.py` (weekend/evening peaks, Eid spike, udhaar balances) |
| FR-RST-1 | C | done (B): page and waiter banner show only for restaurant + `cctv` module; all code in `frontend/src/lib/cctv/` + `routes/app.camera.tsx`; staff screen finds the banner via `import.meta.glob`, MediaPipe loaded with dynamic `import()` | B | `src/lib/cctv/*`, `routes/app.camera.tsx` |
| FR-RST-2 | C | done (B): live laptop camera (consent dialog, LIVE · not recorded pill, auto-stop 5 min), staged video upload or scripted demo; label "Staged / live demo, not real customers" | B | `routes/app.camera.tsx` |
| FR-RST-3 | C | done (B): drag to draw / move / resize zones on the live view, plus Quick zone (one click) | B | `routes/app.camera.tsx` |
| FR-RST-4 | C | partial: on-device MediaPipe EfficientDet-Lite0 detector by default (DEC #33); Rekognition engine wired in the UI (`POST /api/cctv/frame` every `cctv_interval_s`, only when `aws_mock=false`) but **needs C's `routers/cctv.py`** | B/C | `src/lib/cctv/detector.ts` |
| FR-RST-5 | C | done (B): confirmed tracks' box centres per zone, N checks in a row (unit-tested) | B | `src/lib/cctv/occupancy.ts`, `tracker.ts` |
| FR-RST-6 | C | done (B): timer on zone, table card and waiter banner; staff ping at 60 s (20 s demo) with chime + vibration, repeats every 30 s | B | `occupancy.ts`, `staff-banner.tsx`, `sound.ts` |
| FR-RST-7 | C | done (B): "I'm on it" on the waiter screen (another window via BroadcastChannel, a phone via the dev-server relay) stops the timer and records the waiter | B | `bus.ts`, `staff-banner.tsx` |
| FR-RST-8 | C | done (B): owner alert at `attend_threshold_s` (3 min, 45 s demo) via `useLateTablePings` → bell + mocked owner WhatsApp | B | `lib/floor.ts`, `routes/app.camera.tsx` |
| FR-RST-9 | C | done (B): session closes after N empty checks; someone coming back cancels it | B | `occupancy.ts` |
| FR-RST-10 | C | done in browser (B): per-waiter average from `staffStats` incl. today's taps; per-day from the backend needs `GET /api/cctv/stats` (C) | B/C | `lib/floor.ts` |
| FR-RST-11 | C | done (B): person boxes only; anonymous track numbers reset on stop; attendance is always a staff tap; no face, clothing, colour or badge features | B | `tracker.ts` |
| FR-RST-12 | C | done (B): consent dialog; nothing recorded, stored or uploaded (frames stay in memory, pixelated by default) | B | `live.ts`, `routes/app.camera.tsx` |
| FR-SEC-1 | M | done | A | `deps.py`, `POST /api/auth/login` |
| FR-SEC-2 | S | done | A | role `staff` (orders, products read) |
| FR-SEC-3 | S | done | A | bot answers only the customer's own orders |

## Interfaces & data
| ID | Status | Where |
|---|---|---|
| UI-1..5 | done (B): owner app, staff screen (EN / Roman Urdu labels), chat simulator, public tracking page, setup wizard, KOT/receipt, presenter mode, PWA manifest; 390px checked by e2e | `frontend/`, `frontend/e2e/` (`npm run test:e2e`) |
| SI-1 | **verified live** (Nova Lite); rules-first, Nova when unsure; fake-client tests; live check `python -m app.aws.check` | `aws/bedrock.py`, `tests/test_bedrock.py` |
| SI-2 | done (mock local folder; `POST /api/media` upload) | `aws/s3.py`, `routers/admin.py::upload_media` |
| SI-3 | mocked | `aws/transcribe.py` |
| SI-4 | mocked | `aws/rekognition.py` |
| SI-5 | done (Meta live; Twilio code untested: not available in PK) | `channels/whatsapp.py` |
| SI-6 | done | `docs/openapi.json` (`python -m app.export_openapi`) |
| SI-7 | done | `AWS_MOCK`, `WHATSAPP_MOCK` |
| DR-1 | done | TenantMixin.is_demo |
| DR-2 | done | integer paisa `*_paisa` |
| DR-3 | done | naive UTC in DB, `+00:00` in API, local in bot replies |
| DR-4 | partial | totals from items; balance recomputed from orders |
| DR-5 | done | generic SQLAlchemy types |
| DR-6 | partial | `aws/s3.py::delete` |

## Delivery (added, B frontend, mock courier)
| ID | Status | Where |
|---|---|---|
| Delivery booking | done in mock (quote → Approvals → Demo Courier → live map → delivered, COD marked paid, failure falls back to own rider). Real courier out of scope (SRS 1.2); endpoints listed in `docs/FRONTEND-NEEDS.md` | `frontend/src/lib/delivery.tsx`, `routes/app.deliveries.tsx`, `routes/track.$token.tsx` |

## Non-functional
| ID | Status | Notes |
|---|---|---|
| NFR-PERF-1 | done | mock replies ~20 ms |
| NFR-PERF-2 | contract | polling every 2 s (`/api/counts`, lists) |
| NFR-REL-1 / AC-10 | done (backend) | no network needed |
| NFR-REL-2 | done | every external call try/except → fallback/escalation |
| NFR-REL-3 | done | `Message.provider_message_id` unique + check |
| NFR-REL-4 | done | confirm + stock deduction in one session commit |
| NFR-AI-1 | done: 33/33 first set, 24/25 harder set, 12/12 intents | `tests/test_accuracy.py` |
| NFR-AI-2 | done | templates + DB values only |
| NFR-AI-3 | done | Order stays `new` until "yes" |
| NFR-AI-4 | done | Pydantic schema, retry once, fallback |
| NFR-SEC-1 | done | `.env.example`, `.gitignore` |
| NFR-SEC-2 | done | Twilio + Meta signature checks |
| NFR-SEC-3 | done | token auth on all dashboard routes; Pydantic validation |
| NFR-SEC-4 | done | rules parser is not instructable; Bedrock prompt treats text as data; no tools |
| NFR-SEC-6 | done | `mask_phone` in logs |
| NFR-OBS-1 | done | `conv=` in bot logs |
| NFR-OBS-2 | done | `GET /api/debug/decisions`, `Message.extracted.decision` |
| NFR-MAIN-4 | done | CCTV module optional import |

## Acceptance scenarios
| ID | Status |
|---|---|
| AC-1 | backend done (`tests/test_acceptance.py`; 206 tests pass); UI screen built, live end-to-end run NOT yet verified |
| AC-2 | backend done; UI screen built, live run not yet verified |
| AC-3 | backend done (preserved under the DEC-28 hybrid split: a specific/custom photo request still escalates; `tests/test_catalog_images.py`, `tests/test_acceptance.py::test_ac3_photo_request_escalates`); UI live run not yet verified |
| AC-4 | backend done; UI approval screen built, live run not yet verified |
| AC-5 | backend done; UI live run not yet verified |
| AC-6 | backend done (dashboard, finance, insights rules-fallback, Demo badge; `tests/test_analytics.py`); UI built, live run not yet verified |
| AC-7 | backend done (bot offers next slot; owner alert) |
| AC-8 | code done (Whisper, Urdu+English; local default = no key, or groq); mock offline via sidecar. `tests/test_transcribe.py` |
| AC-9 | done in browser (B): live or staged camera → occupied after N checks → staff ping → owner alert → waiter's tap stops the timer; the waiter takes the dine-in order on the staff screen and it joins the board. Backend persistence needs C's `routers/cctv.py`. `frontend/e2e/cctv.spec.ts` |
| AC-10 | backend done |
