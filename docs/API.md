# API handoff for B (frontend) and C (data/ops)

Full contract: `docs/openapi.json` (regenerate: `python -m app.export_openapi` from `/backend`).
Interactive docs while the server runs: http://localhost:8000/docs

## Conventions
- **Money:** integer **paisa** in every `*_paisa` field. Display `value / 100` as `Rs 1,234`.
- **Time:** API datetimes are UTC (`2026-12-12T12:00:00Z`). Show them in `settings.timezone` (Asia/Karachi). When you send a datetime, include an offset.
- **Auth:** `POST /api/auth/login {"pin":"1234","role":"owner"}` → `{token}`. Send `Authorization: Bearer <token>`. Staff (waiter) uses `role:"staff"` with STAFF_PIN. For local dev, `AUTH_DISABLED=true` in `.env` skips auth.
- **Live updates:** poll every 2 s (TanStack Query `refetchInterval: 2000`). Poll `/api/counts` for the sidebar badges.
- **Demo badge:** `GET /api/dashboard` → `has_demo_data`, and every record has `is_demo`.
- **Urdu text:** messages may be in Urdu script, so render with `dir="auto"`.
- **Media uploads:** `POST /api/media` (multipart `file`, image/* or audio/*, ≤10 MB) stores the file in S3 (a local folder in mock mode) and returns `{uri, content_type}`. Attach `uri` as `media_url` when sending a message, or as a reference-photo link on an order. Photos are stored only, not AI-read.

## Screens → endpoints (B)
| Screen | Endpoints |
|---|---|
| Login | `POST /api/auth/login` |
| Chat simulator | `GET /api/simulator/customers`, `POST /api/simulator/send {customer_id, text}` or `{phone_or_handle, name, text}` for a brand-new customer. The response contains `replies[]`; each reply has `quick_replies` to show as buttons. Voice: `POST /api/simulator/voice?customer_id=&transcript_hint=` |
| Inbox / thread | `GET /api/conversations`, `GET /api/conversations/{id}` (`messages[]` with `detected_language`, `intent`, `confidence`, `parser`, `extracted` for the collapsible panel), `POST …/reply {text}`, `POST …/pause {paused}`, `POST …/draft-message {text}` (goes to approvals) |
| Order board | `GET /api/orders?include_closed=false`, `POST /api/orders/{id}/status {to_status}`. Use `allowed_transitions` for buttons and drop targets; a 409 means the move isn't allowed. Cards: `items_summary`, `deadline`, `is_overdue`, `is_due_soon`, `payment_status`, `source_channel` |
| Order detail | `GET /api/orders/{id}` (events, customer, history; bakery `pack_fields`: `flavour`, `size`, `message_on_cake`, `reference_photo`), `PATCH /api/orders/{id}`, `POST …/payment`, `POST …/assign-rider`, `POST …/notify-customer` |
| Calendar | `GET /api/orders?date_from=&date_to=` |
| Approvals | `GET /api/approvals?status=pending`, `POST …/{id}/approve {edited_text?, note}`, `POST …/{id}/reject {note}` |
| Notifications | `GET /api/notifications`, `POST …/{id}/read`, `POST /api/notifications/read-all`, `GET /api/owner-messages` (what the owner/rider "received" in mock mode) |
| Escalations | `GET /api/escalations?status=open`, `POST …/{id}/resolve` |
| Customers | `GET /api/customers?q=&owes=`, `GET /api/customers/{id}`, `PATCH` |
| Deliveries (mock courier) | `GET /api/deliveries` (moves the mock courier along), `GET /api/deliveries/{id}`, `POST /api/orders/{id}/delivery {simulate_failure}` → booking `awaiting_approval` + a `delivery_booking` approval (booked only on approve; reject cancels), `POST /api/deliveries/{id}/retry` (after `failed`: new request, approval again), `/cancel`, `/mark-delivered`. Statuses: `awaiting_approval, booked, rider_assigned, on_the_way, delivered, failed, cancelled` |
| Production schedule (manual items) | `GET/POST /api/schedule/items`, `PATCH/DELETE /api/schedule/items/{id}` → `{id, product_id, name, qty, due_at, slot, notes, manual}` |
| Products / recipes | `GET/POST /api/products`, `PATCH /api/products/{id}`, `GET /api/products/{id}/recipe`, `POST /api/recipes`, `DELETE /api/recipes/{id}` |
| Inventory | `GET/POST /api/inventory`, `PATCH /api/inventory/{id}`, `POST …/{id}/adjust`, `GET /api/inventory/logs`, `GET /api/inventory/shopping-list`, `GET /api/inventory/shortages` (items confirmed orders need more of than is on hand) |
| Finance / dashboard | `GET /api/finance`, `/api/finance/debtors`, `/api/dashboard`, `/api/dashboard/insights`, `/api/dashboard/seasonal` (`enough_data`, `note`, `weekly[]`, `weekday_pattern[]`, `spike_days[]`) |
| Schedule | `GET /api/schedule/capacity`, `GET /api/schedule/production`, `GET /api/schedule/at-risk` (orders whose deadline can't be met given capacity: `order_id`, `deadline`, `reason`) |
| Reservations (restaurant) | `POST /api/reservations {customer_name, customer_phone?, party_size, when, table_number?, notes?}` (409 with `detail.next_available` when the slot is full), `GET /api/reservations?day=&days=`. They appear on the board as dine-in orders with `items_summary` "Table reservation for N" |
| Settings | `GET/PATCH /api/settings`, `POST /api/demo/reset {preset, days?, clean?, name?}` (`clean: true` = empty business of that type under `name`, used for new sign-ups; otherwise the preset's demo data) |
| Debug | `GET /api/debug/decisions` |

## Hooks for C
- **History seed:** create `backend/app/seed/history.py` with `generate(db, preset, days)`. `seed.reset_demo` calls it automatically. Flag every row `is_demo=True`. To create orders, use `services.orders.set_items` plus direct status, or `change_status` for events.
- **Scheduled jobs:** create `backend/app/jobs/extra.py` with `register(scheduler)` (daily summary at `Business.summary_time`, etc.).
- **Owner channel:** `services.notifications.send_to_owner_channel(db, to, text, kind="summary")`; for in-app alerts, `notify(db, type, title, body, link, dedupe_key=…)`.
- **Bedrock insights:** `from app.aws.bedrock import get_bedrock; get_bedrock().insights(aggregates_dict)`. It returns a list of bullets, or None in mock mode (fall back to text built from rules).
- **Stock:** `services.inventory` is yours to extend. The order flow calls `deduct_for_order` and `restore_for_order` inside the same transaction.
- **Capacity:** `services.capacity`; the bot uses `has_room` and `next_available`.
- **CCTV:** add `backend/app/routers/cctv.py` with `router`; `main.py` picks it up automatically if the file exists. Tables are in `models/cctv.py`, detection in `aws/rekognition.py`.
- Analytics routes in `routers/analytics.py` are placeholders with final response models; replace their bodies.

## Payment screenshot check (FR-PAY-1, added 12 Dec)
No new endpoint. When a customer sends an image while their latest confirmed order still owes payment, the bot replies "got your payment screenshot" and creates an approval with `type: "payment_verification"`:
- `drafted_payload`: `conversation_id`, `text` (thank-you sent on approve), `amount_paid_paisa`, `payment_status` (`advance_paid` | `paid`)
- `context`: `screenshot` (media URI), `extracted` (amount_rupees, transaction_id, paid_at, recipient_number, recipient_name, provider; null if unreadable), `checks[]` (`{check, ok: true|false|null, detail}` for receipt, amount, recipient, transaction_id, date), `verdict` (`looks_ok` | `incomplete` | `red_flags`), `advance_due_paisa`, `note`
- Approving records the payment on the order and thanks the customer. Rejecting changes nothing. **Frontend (B):** show the screenshot, the checks with ✅/⚠️/❔ and the note on the approval card.

## Viewing stored media (added 12 Dec)
Messages now include `media_kind` (`audio` | `image` | `file`) and `media_view_url`, a signed link valid for about 6 hours that a browser `<img>`/`<audio>` can open without the login header (`GET /api/media/view?uri=&exp=&sig=`; 403 if tampered or expired). Payment-verification approvals carry `context.screenshot_view_url` the same way.
