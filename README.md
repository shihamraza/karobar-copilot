# Karobar Copilot

**An AI operations assistant for small businesses in Pakistan.** Customers order on WhatsApp the way they already do: in English, Urdu script or Roman Urdu, by text, voice note or photo. Karobar Copilot turns those chats into confirmed orders, keeps the owner's books, and asks the owner before it does anything risky.

Built for **AWSome Build Hackathon 1.0** by a team of three. Requirements: [`docs/SRS.md`](docs/SRS.md) · Progress: [`docs/STATUS.md`](docs/STATUS.md) · Decisions: [`DECISIONS.md`](DECISIONS.md)

> **All data in this project is made up.** Names are fake, phone numbers are in the `+920000000…` range, every record is flagged `is_demo`, and the UI labels it as demo data.

---

## The problem

A home baker in Lahore or a karahi restaurant in Karachi takes dozens of orders a day over WhatsApp. Messages look like *"bhai kal shaam 5 baje tak 1 kg chocolate cake chahiye, upar Happy Birthday Sana likhna"*, or a 40-second voice note, or a screenshot of a JazzCash payment. The owner keeps it all in their head:

- orders get lost in the chat, and deadlines are missed;
- stock runs out without warning;
- nobody knows the real profit, or who still owes money (*udhaar*);
- fake payment screenshots go unnoticed;
- there is no money or staff for IT.

Off-the-shelf chatbots don't understand Roman Urdu, and fully automatic bots are risky: one wrong refund or rude message costs a customer.

## What Karobar Copilot does

**For the customer** (on WhatsApp, nothing to install):
1. The bot asks once whether they want **Urdu or English** and remembers the answer.
2. It understands **English, Urdu script and Roman Urdu**, including typos and texting shorthand ("2kg", "x2", "kal shaam 5 baje").
3. It asks only for the details that are missing, such as delivery or pickup, or the time.
4. It **reads the order back** with the price, time and advance due, and saves it only after the customer says yes.
5. **Voice notes** are transcribed (Whisper, Urdu and English) and handled like text.
6. **Payment screenshots** are read by AI and checked before the owner confirms them.

**For the owner** (web dashboard, works on a phone):
- **Order board**: sticky-note columns (New → Confirmed → In production → Ready → Delivered) with due-soon warnings.
- **Approvals**: every risky action waits for the owner's signature (see below).
- **Inbox**: every WhatsApp and simulator chat, with the bot's reasoning, and the option to take over a chat.
- **Inventory**: stock is deducted from recipes when an order is confirmed, with low-stock alerts and a shopping list.
- **Finance and insights**: revenue against profit, profit per product, who owes money, busy hours, and AI-written insights.
- **Schedule and capacity**: daily capacity, the production schedule, and orders at risk of missing their deadline. When a day is full, the bot offers the next free slot.
- **Deliveries**: courier booking through a mock courier, only after the owner approves.
- **Customers, calendar, daily summary** and an alert bell for escalations, approvals, low stock and capacity.

**Business packs:** the owner picks a business type at sign-up and gets only that type's tools.

| Type | Extra tools |
|---|---|
| Home bakery | Cake details (flavour, size, message), reference photos, pickup slots, advance payments, daily capacity |
| Restaurant | Floor and tables, reservations, waiter screen with table timers, optional camera that spots unattended tables |
| General store | Stock per item, delivery, credit (*udhaar*) tracking, counter screen |

## Safety: the owner stays in control

Karobar Copilot replies to a customer's own messages by itself, but **anything risky is drafted and waits in the Approvals queue** until the owner approves it. Risky actions are:

- messages the business starts itself (status updates, promotions);
- rider assignment and courier bookings;
- discounts, refunds, and cancellations on a customer's behalf;
- marking a payment as received.

The owner can edit the draft, approve it or reject it, and every decision is kept in a **decision ledger**. When the bot is unsure, for example with a request for a custom photo, a complaint or an unclear item, it **escalates to the owner** instead of guessing.

**Payment screenshot check:** Amazon Nova reads the amount, transaction ID, recipient number and time from the screenshot. Karobar Copilot then checks:
- whether the amount covers what's due;
- whether the money went to the business's number;
- whether the transaction ID was used before;
- whether the date is recent.

The owner sees "Checks passed" or "Red flags" next to the screenshot. The order is marked paid only when the owner clicks **Payment received**.

## How it works

```mermaid
flowchart LR
  C[Customer on WhatsApp] -->|text / voice / photo| M[Meta WhatsApp Cloud API]
  S[Chat simulator] --> API
  M -->|webhook| API[FastAPI backend]
  API --> BOT[Bot engine]
  BOT --> NLP[Rule-based parser<br/>Urdu / Roman Urdu / English]
  BOT -->|unsure| BR[Amazon Bedrock<br/>Nova Lite]
  BOT -->|voice note| W[Whisper speech-to-text]
  BOT -->|payment screenshot| BV[Nova vision check]
  API --> S3[(Amazon S3<br/>media)]
  API --> DB[(SQLite)]
  BOT -->|risky action| AP[Approval queue]
  AP -->|owner approves| M
  UI[Owner dashboard<br/>React] -->|REST, 2 s polling| API
```

- **Rules first, AI second.** A fast rule-based parser handles most messages. Amazon Bedrock (Nova Lite) is called only when the rules are unsure, and its JSON output is validated against a schema. If Bedrock fails or returns bad output, the bot falls back to the rules or to the owner.
- **Every order status change** goes through one function that enforces the allowed flow and records an event. Stock is deducted when an order is confirmed and restored when it is cancelled.
- **Money** is stored in integer paisa. Times are stored in UTC and shown in the business's timezone.

### AWS services

| Service | What we use it for |
|---|---|
| **Amazon Bedrock** (Converse API, Nova Lite) | Order extraction when the rules are unsure; reading payment screenshots (vision); dashboard insights |
| **Amazon S3** | WhatsApp voice notes, photos, payment screenshots and catalog images; the dashboard opens them through signed links |
| **Speech-to-text** | Whisper (runs on the server, Urdu and English). Amazon Transcribe is supported but English-only, so it isn't the default ([DECISIONS #30](DECISIONS.md)) |

Each external service has a **mock** (`AWS_MOCK=true`, `WHATSAPP_MOCK=true`, the defaults), so the whole product runs offline with no keys.

## Try it

### Run it (about 5 minutes, no AWS or WhatsApp needed)
Windows:
```powershell
powershell -File dev.ps1 setup     # Python venv + npm install
powershell -File dev.ps1 seed      # bakery demo data (or: seed-restaurant)
powershell -File dev.ps1 dev       # backend :8000 + frontend :5173
```
Mac/Linux: `make setup && make seed && make dev`

Then open **http://localhost:5173/login** and click a demo account:

| Demo account | Business | Password |
|---|---|---|
| `bakery@demo.karobar` | Meethi Bakery: home bakery | `demo1234` |
| `restaurant@demo.karobar` | Karahi Corner: restaurant | `demo1234` |
| `store@demo.karobar` | Noor General Store: general store | `demo1234` |

Each demo account has about 60 days of made-up history: orders, payments, chats and deliveries. Staff use PIN `0000` on the same page to reach the counter or waiter screen.

**Create your own account:** **Get started** on the landing page, choose a business type, then fill in your name, business name, email and password. A new account starts **empty**, and the setup wizard walks you through adding products and sending a test order.

No backend at all? `cd frontend && npm install && npm run dev -- --mode demo` runs the dashboard on its built-in demo store.

### A 3-minute walkthrough
1. Log in as **Meethi Bakery** and open **Chat simulator**. Click **New**, give the customer a name, and send:
   - `Assalam o alaikum` → the bot asks Urdu or English → `Urdu`
   - `bhai kal shaam 5 baje tak 1 kg chocolate cake chahiye, upar Happy Birthday Sana likhna` → the bot asks delivery or pickup
   - `pickup` → it reads back Rs 2,800, the time, the cake message and the 50% advance → `ha` → **order confirmed**
2. **Order board**: the new order is on the board. Drag it to **In production**, and a customer update is drafted.
3. **Approvals**: approve the draft, and it's sent to the customer. The decision goes into the ledger.
4. In the simulator, send `cake ki pic bhej dein` → it's **escalated** to the owner instead of guessed.
5. **Inventory**: cocoa dropped when the order was confirmed, and there's a low-stock alert.
6. **Finance**: revenue against profit, who owes money, and the insights.

### Live WhatsApp (optional)
Put the Meta Cloud API keys in `.env` (see [`.env.example`](.env.example)) and set `WHATSAPP_MOCK=false` and `WHATSAPP_PROVIDER=meta`. Then expose port 8000 (we used a Cloudflare tunnel) and set Meta's webhook to `https://<tunnel>/api/webhooks/whatsapp/meta`. Text, voice notes and payment screenshots then go through the same bot as the simulator. Webhook signatures are checked and duplicate deliveries are ignored.

## Quality

- **210 backend tests and 22 frontend tests.** Run them with `powershell -File dev.ps1 test`, or `cd frontend && npx vitest run`.
- **Parser accuracy** on hand-written test sets:
  - 33/33 orders on the first set;
  - 24/25 on a harder set with texting shorthand, "2kg", "x2" and sloppy Urdu script;
  - 12/12 intents.

  Both sets run in `tests/test_accuracy.py`.
- **Checked live:** Meta confirmed real WhatsApp messages as sent, delivered and read. Bedrock parsing and the payment-screenshot check were tested against real AWS. Voice notes were transcribed end to end.
- **Requirements:** every SRS requirement ID and its status is tracked in [`docs/TRACEABILITY.md`](docs/TRACEABILITY.md), and the API contract is in [`docs/openapi.json`](docs/openapi.json) and [`docs/API.md`](docs/API.md).

## What's real and what's mocked

| Real | Mocked or simplified for the demo |
|---|---|
| WhatsApp send and receive (Meta Cloud API), Bedrock, S3, Whisper | Owner accounts: kept in the browser, and the backend session uses a demo PIN |
| Bot, parser, approvals, stock, finance, schedule | Courier: a mock courier that moves through the delivery statuses |
| Payment-screenshot reading and checks | Instagram: a stub channel |
| | The backend holds **one business at a time**: switching accounts reloads that account's business |

## Tech stack

- **Backend:** Python 3.11+, FastAPI, SQLAlchemy 2, SQLite (portable to Postgres), Pydantic v2, APScheduler, boto3, httpx, faster-whisper.
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, TanStack Router and Query, @dnd-kit.
- **Optional camera module (restaurants):** person detection runs in the browser with MediaPipe EfficientDet-Lite0. There is no face recognition, and nothing is recorded or uploaded. It can be removed.

## Repository layout

```
backend/app/
  bot/         conversation engine (language choice, drafts, read-back, confirm, escalation)
  nlp/         language detection, intents, Urdu/Roman Urdu numbers and times, extraction, reply templates
  channels/    simulator, WhatsApp (Meta + Twilio), Instagram stub
  aws/         Bedrock, S3, speech-to-text: each with a mock
  services/    orders (status flow), approvals, payments, inventory, capacity, deliveries, analytics
  routers/     REST API (OpenAPI at http://localhost:8000/docs)
  seed/        demo data: bakery, restaurant, general store; 60-day history
backend/tests/ pytest suite
frontend/src/  owner dashboard: routes/ (one file per screen), lib/ (API client, stores, accounts)
docs/          SRS, traceability, API contract, status
```

## Team

| Workstream | Who | Area |
|---|---|---|
| A | Shiham Raza | Backend, bot, NLP, WhatsApp, approvals, payments |
| B | Anousha Rahim | Frontend: every dashboard screen, deliveries, schedule |
| C | SRHv2 (GitHub) | AWS, data and analytics, demo history, Whisper, camera module |

Open-source libraries we built on are listed in [`CREDITS.md`](CREDITS.md).
