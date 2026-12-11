# Frontend ↔ backend: conflicts to resolve when wiring (B, with A and C)

The frontend (`frontend/`) merged cleanly: **no git conflicts** with `main` at 18d1b92. Everything below is a *shape* or *behaviour* mismatch between the frontend's in-browser demo store and the real API. None of it breaks the build; each must be handled when a screen is switched from the mock store to `src/lib/api.ts`. The API contract wins; the frontend adapts (CLAUDE.md: don't change the contract silently).

## Data shape mismatches

| # | Area | Frontend mock today | Backend API | Fix (owner) |
|---|---|---|---|---|
| 1 | Money | Rupees (`total: 2800`) | Integer paisa (`total_paisa: 280000`) | One `formatRs(paisa)` helper; convert at the API boundary (B) |
| 2 | IDs | Strings like `MG-2051`, `c1` | Integer `id`; display code? | Show `#id`, or ask A for a display code field (B → A) |
| 3 | Order fields | `payment`, `amountPaid`, `channel`, `deadline` always set | `payment_status`, `amount_paid_paisa`, `source_channel`, `deadline` nullable, `items_summary`, `is_overdue`, `is_due_soon`, `allowed_transitions` | Map in an adapter; use `allowed_transitions` for buttons and drop targets instead of the frontend `nextStatus` (B) |
| 4 | Bakery pack fields | Keys `"Flavour"`, `"Size"`, `"Message on cake"`, `"Reference photo"`, `"Slot"` | `pack_fields.flavour`, `size`, `message_on_cake`, `reference_photo` (no slot key) | Label map in the UI; ask A whether slot lives in `pack_fields` (B → A) |
| 5 | Dine-in table | `pack.Table`, `pack.Waiter` | `table_number` on the order; no waiter field | Use `table_number`; waiter goes to the CCTV `attended_by` record, or ask A for a field (B → A/C) |
| 6 | Customer language | `lang: "en" \| "roman" \| "urdu"` | `language_preference: en \| ur \| unset` + `preferred_script: latin \| urdu` | Derive: ur+latin = Roman Urdu, ur+urdu = Urdu script (B) |
| 7 | Customer tags | VIP/repeat computed in the browser | `tags[]` (`repeat`, `vip`, `owes`), `order_count`, `total_spent_paisa` | Use server tags (B) |
| 8 | Messages | `dir: in \| bot \| owner`, `meta{…}` | `direction: in \| out`, `sender`, `detected_language`, `intent`, `confidence`, `parser`, `extracted` (object), `quick_replies`, **`media_url`**, `delivery_status` | Adapter; show `parser` badge (rules vs Bedrock); **render images** from `media_url` (catalog photos now sent by the bot) (B) |
| 9 | Approvals | `body`, `to`, `type` in a fixed list | `drafted_payload{}`, `context{}`, `type: str`, status can be **`failed`**, `execution_result` | Render `failed` state with the error; read text/recipient from `drafted_payload` (B) |
| 10 | Settings | `capacity[biz]`, `slotCapacity`, `attendThresholdMin`, `ownerLang` | `capacity_per_day`, `capacity_per_slot`, `slot_minutes`, `opening_hour`, `closing_hour`, `owner_language`, `enabled_modules`, … | Map fields; drop the frontend-only ones or ask A (threshold belongs to C's CCTV settings) |
| 11 | Business switch | Three businesses live side by side; sidebar switcher | One business per database; preset chosen by `POST /api/demo/reset {preset}` | Switcher calls demo reset with a confirm dialog, or hide it in API mode (B) |
| 12 | Times | Pinned demo clock `DEMO_NOW` (Fri 11 Dec 18:30) | Real UTC times with offsets | Remove `DEMO_NOW` in API mode; format in `settings.timezone` (B) |

## Behaviour that now exists twice (frontend mock vs new backend logic)

| # | Feature | Frontend | Backend (added 12 Dec) | Decision |
|---|---|---|---|---|
| 13 | Stock shortages (FR-INV-8) | Counts stock needed by **new** (unconfirmed) orders | `GET /api/inventory/shortages`: what **confirmed** orders need beyond stock on hand | Use the backend definition (B) |
| 14 | At-risk orders (FR-SCH-7) | Computed on the Schedule page | `GET /api/schedule/at-risk` | Use the endpoint (B) |
| 15 | Menu photo → catalog (FR-CAT-5) | Fixed sample draft | `POST /api/catalog/draft-from-photo` (Bedrock vision, verified live) + `POST /api/catalog/draft/save` | Wire the upload dialog to these (B) |
| 16 | Capacity "next free slot" | Frontend picks the next day with room | Bot uses `services.capacity.next_available` | Backend only (B removes the frontend copy) |
| 17 | The chat bot itself | `src/lib/bot.ts` rule parser | `bot/engine.py` + Bedrock (Nova Lite) | Backend only; keep `bot.ts` just for the offline demo build (B) |
| 18 | Daily summary text | Built in the browser | `GET /api/summary/preview`, `POST /api/summary/send-now` | Backend only (B) |

## Missing on one side

| # | Item | Gap | Owner |
|---|---|---|---|
| 19 | Reservations (FR-SCH-6) | Backend has `POST/GET /api/reservations` (409 → `detail.next_available`); **no UI yet** | B: reservation form on the restaurant pack page and a "Reservation" card style on the board |
| 20 | Seasonal demand (FR-BI-7) | Backend `GET /api/dashboard/seasonal`; no chart yet | B |
| 21 | Image messages | Bot sends catalog photos (`media_url`); chat bubbles are text-only | B |
| 22 | Staff screen data | Frontend tracks table seat/attend times locally; no backend tables until `routers/cctv.py` exists | C (CCTV router) then B |
| 23 | Voice notes | Frontend mock transcript; backend code ready but **Transcribe not activated** on the AWS account | C (activate) |
| 24 | Login | Frontend checks demo PINs locally | Use `POST /api/auth/login` and send the bearer token; staff role from the token (B) |

`frontend/src/lib/api.ts` now includes the 12 Dec endpoints (at-risk, seasonal, catalog draft, reservations).
