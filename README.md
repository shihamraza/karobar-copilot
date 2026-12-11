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

## Layout
- `backend/app/bot`: conversation engine
- `nlp`: language, intent, numbers, times, extraction, templates
- `channels`: simulator, WhatsApp, Instagram stub
- `aws`: Bedrock, S3, Transcribe, Rekognition, each with a mock
- `services`: orders, approvals, escalations, inventory, capacity, notifications
- `routers`: REST API
- `seed`: demo data
- `jobs`: scheduled jobs
- `frontend/`: owner dashboard (workstream B)
  - Optional live camera (restaurant CCTV module): `frontend/src/lib/cctv/` + `routes/app.camera.tsx`. Person detection runs in the browser; the EfficientDet-Lite0 model (~7 MB, Apache-2.0) is committed at `frontend/public/models/`, and `npm install` copies MediaPipe's WASM next to it, so it works offline. Nothing is recorded or uploaded.
- `docs/`: `SRS.md`, `TRACEABILITY.md`, `API.md`, `openapi.json`

## AWS services and why
- **Amazon Bedrock** (Converse API): order extraction to schema-validated JSON, and dashboard insights. If Bedrock is unavailable or returns bad output, the bot falls back to the rule-based parser.
- **Amazon S3**: voice notes, photos and menu images.
- **Amazon Transcribe** (stretch): Urdu and English voice notes.
- **Amazon Rekognition** (optional CCTV module): person detection only, with no face recognition.

Real vs mocked: see `docs/TRACEABILITY.md`. Credits: `CREDITS.md`. Decisions: `DECISIONS.md`.
