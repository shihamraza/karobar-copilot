# Karobar Copilot — team instructions for Claude Code

AWSome Build Hackathon 1.0. Submission closes **Sat 12 Dec 2026, 9:00 AM**. Team of 3.
**Source of truth: `docs/SRS.md`** (requirement IDs FR-*, NFR-*, UI-*, SI-*, DR-*, AC-*; priorities [M]/[S]/[C]).
Added requirement: **FR-BOT-19 [M]**: the customer chooses Urdu or English (see `bot/engine.py`).

Each teammate starts their session with: "I am working on workstream A, B or C."
- **A, backend and bot:** `backend/app/{bot,nlp,channels,services/orders,approvals,escalations}`
- **B, frontend:** `frontend/` (Vite + React + TS + Tailwind + shadcn/ui + TanStack Query + @dnd-kit + a calendar lib)
- **C, AWS, data and ops:** `backend/app/seed/history.py`, `services/{inventory,capacity}.py`, `routers/analytics.py`, `jobs/extra.py`, CCTV module

## Non-negotiables
1. Risky actions never auto-execute. They go through `services/approvals.py` (proactive customer messages, rider assignment, discounts, refunds, cancellations on a customer's behalf, spending money). Direct replies to a customer's own message are fine.
2. Everything runs in mock mode with no network (`AWS_MOCK=true`, `WHATSAPP_MOCK=true`). Each external service has a mock (SI-7).
3. All data is made up and flagged `is_demo`; fake phone numbers in the `+920000000…` range. No real personal data or CCTV footage.
4. No secrets in the repo. Configuration lives in `.env` (see `.env.example`).
5. The CCTV module is built last, only if every [M] acceptance scenario passes, and must be removable.
6. Reused open-source code goes in `CREDITS.md`. Decisions go in `DECISIONS.md`. Requirement status goes in `docs/TRACEABILITY.md`.

## Contract
- API contract: `docs/openapi.json` plus `docs/API.md`. **Don't change it silently.** Tell the team, then regenerate with `python -m app.export_openapi`.
- Money in integer paisa (`*_paisa`). DB times are naive UTC; the API sends times with an offset; display in the business timezone.
- Order status flow (Appendix A) is enforced only in `services/orders.py::change_status`. Always go through it.

## Run
- Windows: `powershell -File dev.ps1 setup` → `dev.ps1 seed` → `dev.ps1 dev` → `dev.ps1 test`
- Mac/Linux: `make setup && make seed && make dev`
- API docs: http://localhost:8000/docs · default owner PIN `1234`

## Working style
Build in phases and keep the app runnable. Commit after each phase. Update `docs/TRACEABILITY.md`. Don't add features outside the SRS without asking. Spine first, styling later.
