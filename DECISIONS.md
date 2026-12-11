# Decisions log

| # | Decision | Why |
|---|---|---|
| 1 | Money stored as integer paisa; fields end in `_paisa`. | DR-2; the suffix makes the unit obvious to all three workstreams. |
| 2 | DB timestamps naive UTC; API adds `+00:00`; bot formats in Business.timezone. | DR-3, SQLite has no tz type. |
| 3 | One business row (id=1); every table still has `business_id`. | NFR-SCAL-1 without multi-tenant overhead. |
| 4 | `reset_demo(preset)` wipes and re-seeds with one preset (home_bakery or restaurant). | Simple, reliable demo reset (FR-DEMO-4). |
| 5 | FR-BOT-19 language choice: ask once only when the first message is ambiguous (greeting-only or weak signal). A clear first message is inferred, with a soft note. If the question is ignored, the bot infers the language and keeps the first message. | Follows prompt §7.1. Demo: start with "Assalam o alaikum" to show the question. |
| 6 | Reply languages: `en`, `ur_roman`, `ur_script`; for Urdu the bot mirrors the script of the customer's latest message. | FR-BOT-9. |
| 7 | Internal intents added beyond the spec list: discount_request, refund_request, greeting, thanks, confirm_yes, confirm_no. | They drive escalation reasons and the confirm step; spec intents are unchanged. |
| 8 | Draft order kept in `Conversation.state.draft` while collecting. An Order row with status `new` is created at read-back and becomes `confirmed` only on "yes". | FR-BOT-8, NFR-AI-3; the board can show unconfirmed (`new`) orders. |
| 9 | A date with no time ("kal") defaults to 6:00 PM, shown in the read-back so the customer can correct it. | Fewer questions; confirm-before-save protects accuracy. |
| 10 | A customer's own cancel or change before production is handled by the bot (with a yes/no check). After production it is escalated. Owner-initiated cancellations or messages go through approvals. | FR-BOT-18 vs FR-APP-3: "on a customer's behalf" = not requested by the customer. |
| 11 | Unknown items are escalated (`unknown_item`); known items in the same message continue. | FR-BOT-11 without losing the rest of the order. |
| 12 | Owner replies from the thread send directly; proactive drafts (`draft-message`), status updates and rider messages go through approvals. | The owner acting personally is not a bot action. |
| 13 | Status updates on owner transitions are drafted as approvals unless `auto_send_status_updates` is on (routine statuses only). Walk-in and waiter orders get no customer message. | FR-ORD-10. |
| 14 | Bedrock is called only when `AWS_MOCK=false`. Output is validated with Pydantic and retried once with the error, then falls back to the rule parser. The rule parser also fills a missing deadline or address. | NFR-AI-4, FR-BOT-17. |
| 15 | The bot never calls an LLM to write replies; all replies are templates filled with DB values. | NFR-AI-2, NFR-SCAL-2 (cost), predictable demo. |
| 16 | Live updates via polling (2 s), no WebSocket. | NFR-PERF-2 with less risk overnight. |
| 17 | No `make` on Windows dev machines, so `dev.ps1` mirrors the Makefile targets. | NFR-MAIN-3. |
| 18 | WhatsApp adapters are written with httpx (no twilio SDK); signature checks are implemented by hand per provider docs. | Fewer dependencies; one adapter interface. |
| 19 | `CLAUDE.md` is a condensed version of the build prompt (rules and conventions); the SRS stays the source of truth. | Keeps teammates' Claude sessions focused. |
| 20 | Fake phone numbers use the `+920000000…` range. | FR-DEMO-3: obviously fake. |
| 21 | History seed sets order status directly and writes OrderEvents by hand instead of calling `change_status`. | Avoids draining today's live stock and firing thousands of low-stock/capacity notifications; keeps the live AC-2 demo (confirm → cocoa low) intact. |
| 22 | Analytics group orders by their business-local `created_at` date; only committed orders (confirmed..delivered) count as revenue; profit = total − cost. | One consistent period key across finance, dashboard, insights and summary (FR-FIN/FR-BI). `new`/`cancelled` excluded. |
| 23 | History generation is deterministic (fixed RNG seed `20261212`). | Reproducible demo and stable tests. |
| 24 | Insights call Bedrock only when `AWS_MOCK=false`; otherwise a rules sentence built from the same aggregates (`generated_by` says which). | FR-BI-6, NFR-REL-2; the model only ever sees computed aggregates, never invents figures. |
| 25 | Analytics logic lives in `services/analytics.py` (pure functions); `routers/analytics.py` only validates and serialises. | Testable without HTTP (NFR-MAIN-2); router contract unchanged. |
| 26 | Parsing is rules-first; Bedrock (Amazon Nova, no Claude access on the account) is called only when the rules are unsure (no items, unknown item, missing qty, confidence < 0.85, or an unreadable restatement). If Bedrock returns fewer items than the rules, the rules win. | Rules score 96–100% on our sets, are instant and free; keeps latency (NFR-PERF-1) and cost (NFR-SCAL-2) low while Bedrock still handles what rules can't. |
| 27 | Demo chat threads are static seeded messages (the bot is not run during seeding), created only when history days > 0. | Inbox needs data (FR-DEMO-1) without draining stock or firing notifications; tests seed 0 days and stay clean. |
| 28 | A closing message ("nothing", "bas", "bye", "kuch nahi", "Allah Hafiz") ends the session: polite goodbye, state reset, unconfirmed draft dropped, confirmed orders kept, no escalation. "Cancel" with nothing to cancel also closes the session. | Live WhatsApp test: "nothing" was escalated to the owner and "cancel the order" offered a new order. Customers expect the chat to end. |
