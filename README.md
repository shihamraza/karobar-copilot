# Karobar Copilot

AI operations assistant for Pakistani small businesses. Customers order over chat (WhatsApp or the built-in simulator) in **English, Urdu script or Roman Urdu**. The bot turns their messages into structured orders that the customer confirms before they are saved. The owner gets an order board, an approval queue for risky actions, inventory, finance and alerts only when a human is needed.

> **Team progress:** see [`docs/STATUS.md`](docs/STATUS.md) for what's done, what's left, and who is blocked on whom.

> **All data in this project is synthetic demo data** (fake names, `+920000000…` numbers), flagged `is_demo` and labelled in the UI.

## Quick start (mock mode, no AWS or WhatsApp needed)
```powershell
powershell -File dev.ps1 setup
powershell -File dev.ps1 seed          # or: seed-restaurant
powershell -File dev.ps1 dev           # API on http://localhost:8000/docs
powershell -File dev.ps1 test
```
Mac/Linux: `make setup && make seed && make dev`.

Frontend (second terminal): `cd frontend && npm install && npm run dev` → http://localhost:5173

**Fastest way to look around:** open http://localhost:5173/login and click a **demo account** (password `demo1234`). No backend? `npm run dev -- --mode demo` runs the frontend on its built-in demo store.

## Using the app
1. **Landing page** → **Get started** (or **Log in** if you already have an account).
2. **Sign up, step 1: choose your business type.** Home bakery, Restaurant or General store. The type decides which tools you get.
3. **Sign up, step 2: your details.** Your name, business name, email and password.
4. **Create account.** A new account starts with a **clean sheet**: an empty business of that type under the name you gave, opening on the setup wizard (add products, contacts, a test order). The dashboard shows **only that business type's tools**.
5. **Log in later** with email + password. **To see sample data, use a demo account** (one-click buttons on the login page, password `demo1234`): `bakery@demo.karobar` (Meethi Bakery), `restaurant@demo.karobar` (Karahi Corner), `store@demo.karobar` (Noor General Store), each with ~60 days of history. Waiters and counter staff use the **staff PIN** (`0000` by default) on the same page.
6. Customers order over **WhatsApp** (or the built-in **Chat simulator**); confirmed orders land on the **Order board**, risky actions wait in **Approvals**, and payment screenshots arrive as **Payment to verify** cards.

> **Demo version:** accounts are mocked. Accounts are kept in the browser they were created in, and the frontend opens the backend session with the demo owner PIN (`OWNER_PIN`, default `1234`). The backend holds **one business at a time**: logging in as a different account loads that account's business (demo data for a demo account, an empty business for a new one). Real accounts would replace `frontend/src/lib/account.ts`.

## Live WhatsApp (optional)
Set `WHATSAPP_MOCK=false`, `WHATSAPP_PROVIDER=meta` and the Meta keys in `.env`, expose port 8000 (e.g. a Cloudflare tunnel) and set Meta's callback to `https://<tunnel>/api/webhooks/whatsapp/meta` (verify token from `.env`). Text, voice notes (Whisper) and payment screenshots (Bedrock Nova vision → owner approval card) all go through the same bot as the simulator. Details: `docs/STATUS.md`.

## Layout
- `backend/app/bot`: conversation engine
- `nlp`: language, intent, numbers, times, extraction, templates
- `channels`: simulator, WhatsApp, Instagram stub
- `aws`: Bedrock, S3, transcription (Whisper / Transcribe), each with a mock
- `services`: orders, approvals, escalations, inventory, capacity, notifications
- `routers`: REST API
- `seed`: demo data (bakery, restaurant, general store presets; 60-day history)
- `jobs`: scheduled jobs
- `frontend/`: owner dashboard (workstream B)
  - Optional live camera (restaurant CCTV module): `frontend/src/lib/cctv/` + `routes/app.camera.tsx`. Person detection runs in the browser; the EfficientDet-Lite0 model (~7 MB, Apache-2.0) is committed at `frontend/public/models/`, and `npm install` copies MediaPipe's WASM next to it, so it works offline. Nothing is recorded or uploaded.
- `docs/`: `SRS.md`, `TRACEABILITY.md`, `API.md`, `openapi.json`

## AWS services and why
- **Amazon Bedrock** (Converse API): order extraction to schema-validated JSON, and dashboard insights. If Bedrock is unavailable or returns bad output, the bot falls back to the rule-based parser.
- **Amazon S3**: voice notes, photos and menu images.
- **Voice notes**: transcribed with **Whisper** (on-box by default, Urdu + English). Amazon Transcribe remains an English-only option (`STT_PROVIDER=aws`); see DECISIONS #30.
- **CCTV module** (optional, restaurants): person detection runs in the browser on the device camera; no face recognition, nothing recorded or uploaded.

Real vs mocked: see `docs/TRACEABILITY.md`. Credits: `CREDITS.md`. Decisions: `DECISIONS.md`.
