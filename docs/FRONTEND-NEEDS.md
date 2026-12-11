# What the frontend needs from the backend (B → A / C)

The frontend already works without these (it keeps this state in the browser), so nothing here blocks the demo. Each item moves browser-only state to the API so it survives refreshes and shows on every device.

## Delivery booking (FR-DEL-1…8 [C], owner request, mock courier)

Built in the frontend today: `frontend/src/lib/delivery.tsx` ("Demo Courier" behind a provider interface), approval step, SVG live map, public tracking page `/track/{token}`. On pickup and delivery it calls the real `POST /api/orders/{id}/status` and `POST /api/orders/{id}/payment`, so order history is correct. The booking itself, its approval and the rider position live in the browser (localStorage).

To move it to the backend:
- `POST /api/orders/{id}/delivery-quote` → `{distance_km, eta_min, fee_paisa, cod_paisa, pickup:{lat,lng,label}, drop:{lat,lng,label,known}}`
- `POST /api/orders/{id}/request-delivery` → creates an `Approval` of type `delivery_booking` with the quote (spends money, FR-APP-3)
- Approval execution calls `DeliveryProvider.book()` (mock provider advances on a timer, `DELIVERY_MOCK_SPEED`); system actor moves the order `ready → out_for_delivery` on pickup and `→ delivered` on drop
- `GET /api/deliveries?active=true`, `GET /api/deliveries/{id}` → `{state, rider{name,phone,vehicle}, position{lat,lng,heading}, route[[lat,lng]], eta_seconds, fee_paisa, cod_paisa, events[], tracking_token}`
- `POST /api/deliveries/{id}/cancel` (before pickup)
- `GET /api/public/track/{token}` (no auth; only that order's items, state, ETA, map)
- `POST /api/webhooks/delivery` (signature-checked, idempotent) for a real courier later
- States: `searching, rider_assigned, at_pickup, picked_up, en_route, delivered, failed, cancelled`

## Camera table monitoring (FR-RST, C after the checkpoint)

Frontend has the table-status screen, staff "I'm on it" taps, threshold alerts, zone editor, a scripted demo **and a live camera mode** (on-device person detection + tracking, DEC #33). Today table states reach waiter screens through BroadcastChannel (same laptop) and the Vite dev-server relay (phone on the same Wi-Fi with `npm run dev -- --host`); neither works across devices on a production build. With the router below, the camera page can POST table states and the waiter screen can poll them in api mode. Needs `backend/app/routers/cctv.py`:
- `GET/PUT /api/cctv/zones` → `[{table_id, x, y, w, h}]` in percent of the frame
- `POST /api/cctv/frame` (multipart JPEG) → Rekognition `DetectLabels` Person boxes → `{persons:[{x,y,w,h,confidence}], occupancy:[{table_id, state, consecutive}]}`; never store the frame
- `GET /api/cctv/tables` → `[{table_id, seats, seated_at, attended_by, attended_after_s}]`, `POST /api/cctv/tables/{id}/seat`, `/attend {staff}`, `/clear`
- `GET /api/cctv/stats?date=` → per-waiter average time-to-attend and count (FR-RST-10)
- Settings: `cctv_interval_s` (2–5), `cctv_debounce_n` (3), `attend_threshold_s` (180); module enabled via `enabled_modules: ["cctv"]` (already in `BusinessOut`)
- Staff tokens need read access to tables and orders (they already have orders and products)
- New setting the live camera uses: `staff_ping_after_s` (default 60, demo 20); today it lives in the browser (`kc-cctv-settings-v1`)
- `GET /api/health` already returns `aws_mock`; the UI offers the Rekognition engine only when it is `false`

## Smaller gaps found while wiring

- `GET /api/orders` caps at 300 rows sorted by oldest deadline, so the frontend asks for open orders plus orders closed in the last 3 days separately. A `sort=-deadline` option would simplify this.
- Staff tokens can't read `/api/settings`, so the staff screen takes the business type from `/api/health` (fine; just noting it).
- No owner-ping endpoint for "Call owner" on the staff screen; the frontend logs it locally. `POST /api/notifications {title, body}` (staff allowed) would make it real.
