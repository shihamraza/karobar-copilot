
# Karobar Copilot: Software Requirements Specification (SRS)

AWSome Build Hackathon 1.0 · Version 1.0 draft · 11 Dec 2026 · Format follows IEEE 830 / ISO 29148 conventions

Priority key: [M] must have for the demo spine · [S] should have · [C] could have (stretch). The words "shall" and "must" mark mandatory behaviour at the stated priority.


## 1. Introduction


### 1.1 Purpose

This document specifies the functional and non-functional requirements of Karobar Copilot, an AI operations assistant for small and medium businesses (SMBs) in Pakistan. It is the reference for the three-person development team, the Claude Code build prompts, and the hackathon judges.


### 1.2 Scope

Karobar Copilot takes customer orders from chat channels (WhatsApp, a built-in chat simulator, and an Instagram stub), understands English, Urdu script and Roman Urdu, and turns them into structured orders. It tracks orders, customers, deadlines and payments, manages stock, capacity and profit, presents a business-intelligence dashboard, and notifies the owner only when human attention is needed. It is general-purpose, with optional packs for home bakeries and restaurants. The restaurant pack includes an optional CCTV-based table-tracking module.

In scope: order intake bot, order tracking, owner approval queue, inventory, finance, capacity and scheduling, dashboard, daily summary, seed data, business packs, optional CCTV table module.

Out of scope: real Instagram integration, payment gateways, real delivery-company integration, multi-tenant SaaS billing, accounting (tax, payroll, rent), real customer data, multi-user role management beyond a single owner login.


### 1.3 Definitions, acronyms and abbreviations

- SMB: small and medium business.
- Roman Urdu: Urdu written in Latin script (for example "ek extra raita").
- Owner: the business owner or manager who uses the dashboard.
- Customer: a person ordering via a chat channel.
- Bot: the AI conversation agent.
- Escalation: a case where the bot hands a question to the owner.
- Approval: an owner decision on a risky drafted action.
- Pack: a set of optional features enabled by business type.
- Mock mode: a run mode where AWS and messaging calls are replaced by deterministic local stand-ins.
- COD: cash on delivery. Udhaar: sale on credit.
- Spine: the minimum end-to-end flow that must work: chat order, board, escalation, approval, dashboard.

### 1.4 References

- AWSome Build Hackathon 1.0 theme document (tracks, rules, judging criteria).
- Amazon Bedrock, Transcribe, S3 and Rekognition documentation.
- Twilio WhatsApp sandbox and Meta WhatsApp Cloud API documentation.

### 1.5 Document overview

Section 2 describes the product context. Section 3 lists functional requirements by feature area. Section 4 covers external interfaces and data. Section 5 covers non-functional requirements. Section 6 covers constraints, assumptions and risks. Section 7 gives acceptance criteria and traceability. Appendices hold the state model and sample inputs.


## 2. Overall description


### 2.1 Product perspective

A new, self-contained web application with a backend service, a web dashboard, and channel adapters. It integrates with AWS services (Bedrock, S3, Transcribe, Rekognition) and a messaging provider (Twilio or Meta). It runs fully offline in mock mode for development and for a demo that cannot rely on connectivity.


### 2.2 Problem statement and users

Pakistani SMB owners take orders over WhatsApp and Instagram, often from menu photos or voice notes, and track them from memory. Orders get lost, deadlines are missed, stock runs out unnoticed and profit is unknown. They have little time, little money, and no IT staff.

User classes

- Owner (primary): reviews dashboard, handles escalations, approves risky actions, manages catalog and stock. Moderate digital skill, mobile-first.
- Customer (secondary): interacts only through chat, in English, Urdu or Roman Urdu.
- Staff or waiter (optional pack): uses a simple screen to mark tables attended and enter dine-in orders.
- Rider (external): receives a WhatsApp message from the owner; has no system access.
- Judge or evaluator: sees the demo, README and repository.

### 2.3 Operating environment

- Backend on Python 3.11+ (FastAPI) on a laptop, EC2 or Lambda; SQLite database (portable to Postgres).
- Frontend in modern browsers (Chrome, Safari, Edge, Firefox) on desktop and phone.
- Internet required only for real AWS and WhatsApp use; not required in mock mode.

### 2.4 Business packs

- General (always on): all core features.
- home_bakery: custom order fields, advance payments, slots, production schedule, capacity alerts.
- restaurant: waiter screen, dine-in orders, table timer, optional CCTV tracking, time-to-attend per waiter.

### 2.5 Design and implementation constraints

- At least one AWS service shall be used for a real purpose.
- Risky actions require human approval. All data is made up and labelled.
- The product must be built during the hackathon; reused code must be declared.
- Delivery by 9:00 AM Saturday 12 Dec 2026, with a repository link and a demo video.
- Team of three, roughly 18 hours of build time.

### 2.6 Assumptions and dependencies

- Bedrock model access and a WhatsApp number may not be available in time; mock mode must cover the full demo.
- Transcribe may not support Urdu in the chosen region; voice notes are therefore a stretch feature.
- CCTV footage is staged with teammates; no real restaurant footage is used.

## 3. Functional requirements


### 3.1 Channels (FR-CH)

- FR-CH-1 [M] The system shall provide a web chat simulator where a tester can act as any seeded customer, send text, and see bot replies in real time.
- FR-CH-2 [M] The system shall use a ChannelAdapter interface (receive message, send message, fetch media) so channels are interchangeable.
- FR-CH-3 [S] The system shall receive and send WhatsApp text messages through a webhook using Twilio sandbox or Meta Cloud API, selectable by configuration, and shall verify webhook signatures.
- FR-CH-4 [C] The system shall receive WhatsApp voice notes and fetch the media.
- FR-CH-5 [C] The system shall include an Instagram adapter stub with documented limitations and no live integration.
- FR-CH-6 [M] The system shall send owner notifications through the owner channel (WhatsApp when configured, logged output in mock mode).

### 3.2 Conversation bot (FR-BOT)

- FR-BOT-1 [M] The bot shall detect the language and script of each message (English, Urdu script, Roman Urdu, or mixed).
- FR-BOT-2 [M] The bot shall classify intent: new order, add to order, change order, cancel order, order status, product question, complaint, request for photo or media, other.
- FR-BOT-3 [M] For new orders the bot shall extract items, quantities, variants, extras, special instructions, fulfilment type, address and deadline into structured data.
- FR-BOT-4 [M] The bot shall match items against product aliases in English, Urdu and Roman Urdu.
- FR-BOT-5 [M] The bot shall interpret numbers in words and Urdu forms (for example ek, do, teen, aadha, derh) and fractional units (for example 1.5 litre).
- FR-BOT-6 [M] The bot shall resolve relative times (aaj raat, kal shaam 5 baje, parson) using the business timezone.
- FR-BOT-7 [M] The bot shall ask only for missing required information, one short question at a time.
- FR-BOT-8 [M] The bot shall read the parsed order back with total, deadline and payment instructions, and shall create a confirmed order only after the customer confirms.
- FR-BOT-9 [M] The bot shall reply in the customer's language and script.
- FR-BOT-10 [M] The bot shall answer order-status and product questions only from database facts and shall never invent prices, items, policies or availability.
- FR-BOT-11 [M] The bot shall escalate to the owner, instead of answering, when the customer asks for photos or media, requests a custom price or discount, complains, requests a refund, asks for an uncatalogued item, asks something not answerable from data, or when parsing confidence is below 0.6.
- FR-BOT-12 [M] On escalation the bot shall tell the customer the owner will reply shortly.
- FR-BOT-13 [M] The bot shall check capacity at confirmation and offer the next available slot or date when full.
- FR-BOT-14 [S] The owner shall be able to reply from the dashboard thread and pause or resume the bot per conversation.
- FR-BOT-15 [S] The system shall store, per message, the detected language, intent, extracted fields and confidence, and shall show them in a collapsible panel in the thread view.
- FR-BOT-16 [C] The bot shall transcribe voice notes (Urdu and English), show the transcript in the thread, and run the normal pipeline on it; on failure it shall ask for text.
- FR-BOT-17 [S] When an external service fails or times out, the bot shall fall back to the rule-based parser or to escalation, never to silence.
- FR-BOT-18 [S] The bot shall handle order changes and cancellations before the order enters production, and escalate them afterwards.

### 3.3 Order management (FR-ORD)

- FR-ORD-1 [M] The system shall store orders with customer, channel, items, quantities, variants, notes, fulfilment type, address, deadline, payment status, amounts, total, cost and timestamps.
- FR-ORD-2 [M] The system shall support statuses new, confirmed, in_production, ready, out_for_delivery, delivered and cancelled, and shall enforce valid transitions (Appendix A).
- FR-ORD-3 [M] Every status change shall create an OrderEvent recording actor and time.
- FR-ORD-4 [M] The dashboard shall show a kanban board with drag-and-drop or button status changes.
- FR-ORD-5 [M] Order cards shall show customer, items summary, deadline, payment status and channel; overdue and due-soon orders shall be highlighted.
- FR-ORD-6 [M] An order detail view shall show full description, items, special instructions, pack-specific fields, customer history, message thread and event timeline.
- FR-ORD-7 [S] The board shall support filtering by status, date, channel and payment status, and searching by customer or item.
- FR-ORD-8 [S] The system shall provide a calendar view (day and week) of deadlines, colour-coded by status.
- FR-ORD-9 [S] The owner shall be able to create and edit orders manually in the dashboard.
- FR-ORD-10 [S] Status updates to customers shall be drafted from templates in the customer's language and sent through the approval queue unless auto-send for routine updates is enabled.
- FR-ORD-11 [S] The owner shall be able to press "Assign rider", which drafts a WhatsApp message with order and address details to the owner's configured rider contact and sends it only after approval.
- FR-ORD-12 [M] The system shall record payment status (unpaid, advance_paid, paid, cod) and amount paid per order.
- FR-ORD-13 [S] The owner shall be able to cancel an order, which restores stock and logs the event.

### 3.4 Customers (FR-CUS)

- FR-CUS-1 [M] The system shall create or match a customer record from channel identity on first contact.
- FR-CUS-2 [S] The customer detail view shall show contact, language, order history, total spent, outstanding balance, notes and last seen.
- FR-CUS-3 [S] The system shall compute tags such as repeat and VIP from order history.
- FR-CUS-4 [S] The system shall list customers with outstanding balances.
- FR-CUS-5 [S] The owner shall be able to add notes to a customer.

### 3.5 Notifications and approvals (FR-APP)

- FR-APP-1 [M] The system shall provide an in-app notification centre with unread count and links to the related order, escalation or approval.
- FR-APP-2 [M] The system shall create an Escalation record, with reason and summary, for every case in FR-BOT-11 and notify the owner.
- FR-APP-3 [M] The system shall provide an approval queue for risky actions: proactive customer messages, rider assignment, discounts or refunds, order cancellation on a customer's behalf, and any action that spends money.
- FR-APP-4 [M] Each approval shall show the drafted action and its context, and offer Approve, Edit then approve, and Reject.
- FR-APP-5 [M] Approved actions shall execute only after approval; rejected actions shall not execute; every decision shall be logged with time and note.
- FR-APP-6 [M] The bot shall not auto-execute anything covered by FR-APP-3. Direct replies to a customer's own message are allowed automatically.
- FR-APP-7 [S] The system shall send owner pings (through the owner channel) for new escalations, low stock, capacity reached, orders due soon and not ready, and (CCTV module) unattended tables.
- FR-APP-8 [S] Escalations shall be markable as resolved, and linked to the thread.
- FR-APP-9 [S] The owner inbox shall list conversations with unread, escalated and paused markers.

### 3.6 Scheduling and capacity (FR-SCH)

- FR-SCH-1 [M] Open orders shall be prioritised by deadline in all list views.
- FR-SCH-2 [S] The system shall provide a production schedule view grouping confirmed and in-production orders by product and time window (for example "12 cakes by 4:00 PM").
- FR-SCH-3 [S] The business settings shall hold a daily capacity and optional per-slot capacity with slot length.
- FR-SCH-4 [S] The system shall warn the owner at 80% of capacity and alert at 100%.
- FR-SCH-5 [S] At full capacity the bot shall offer the next available slot or date.
- FR-SCH-6 [C] Reservation or slot booking shall use the same capacity mechanism, consuming a slot per booking.
- FR-SCH-7 [S] The system shall flag orders whose deadlines cannot be met given capacity.

### 3.7 Inventory (FR-INV)

- FR-INV-1 [S] The system shall maintain inventory items with quantity, unit, low-stock threshold and reorder quantity.
- FR-INV-2 [S] Products shall link to inventory items through recipe lines (quantity per unit).
- FR-INV-3 [S] Confirming an order shall deduct stock via recipe lines; cancelling shall restore it.
- FR-INV-4 [S] Manual adjustments (restock, waste, correction) shall be recorded in a stock log with reason and time.
- FR-INV-5 [S] The system shall show low-stock items and alert the owner when quantity reaches the threshold.
- FR-INV-6 [S] The system shall generate a shopping list of low-stock items with suggested quantities, copyable as plain text for WhatsApp.
- FR-INV-7 [S] The system shall never purchase anything automatically.
- FR-INV-8 [C] The system shall warn when upcoming confirmed orders require more stock than is available.

### 3.8 Finance (FR-FIN)

- FR-FIN-1 [S] The system shall compute revenue and profit (revenue minus cost, using recipe cost or product cost price) per day, week and month.
- FR-FIN-2 [S] The finance view shall toggle between day, week and month ranges and show revenue vs profit.
- FR-FIN-3 [S] The system shall track payments per order and outstanding balance per customer.
- FR-FIN-4 [S] The system shall list who owes money, with amounts and ages.
- FR-FIN-5 [C] The system shall show profit per product.
- FR-FIN-6 [S] Version 1 shall exclude tax, wages and rent.

### 3.9 Business-intelligence dashboard (FR-BI)

- FR-BI-1 [M] The dashboard shall show revenue vs profit over time.
- FR-BI-2 [M] The dashboard shall show top products by quantity and revenue.
- FR-BI-3 [S] The dashboard shall show orders by hour and by weekday.
- FR-BI-4 [S] The dashboard shall show new vs repeat customers and average order value.
- FR-BI-5 [S] The dashboard shall provide a date-range selector.
- FR-BI-6 [S] An insights box shall present a short summary of changes generated by Bedrock from computed aggregates; the model shall receive aggregates and shall not invent figures.
- FR-BI-7 [C] The dashboard shall show seasonal demand where the data supports it.
- FR-BI-8 [M] The dashboard shall display a visible "Demo data" badge when seeded data is present.

### 3.10 Daily summary (FR-SUM)

- FR-SUM-1 [S] A scheduled job shall send the owner an evening summary: today's orders, revenue, profit, pending deliveries, low-stock items, open escalations and tomorrow's deadlines.
- FR-SUM-2 [S] The owner shall be able to trigger the summary on demand.
- FR-SUM-3 [S] The send time shall be configurable.

### 3.11 Catalog and settings (FR-CAT)

- FR-CAT-1 [M] The owner shall be able to create, edit and deactivate products with name, aliases (English, Urdu, Roman Urdu), category, price, cost price, unit and variants.
- FR-CAT-2 [S] The owner shall be able to manage recipes linking products to inventory items.
- FR-CAT-3 [M] The owner shall configure business name, type, currency (PKR), timezone, capacity, language preferences and owner and rider contacts.
- FR-CAT-4 [S] The owner shall be able to enable or disable auto-send for routine status updates.
- FR-CAT-5 [C] The owner shall be able to upload a menu or price-list photo; a Bedrock vision-capable model drafts the catalog, which the owner reviews before saving.
- FR-CAT-6 [S] Enabling a business type shall switch on its pack and hide pack UI when off.
- FR-CAT-7 [S] Packs shall be configuration and optional modules, not separate applications.

### 3.12 Business pack requirements (FR-PACK)

- FR-PACK-1 [S] The home_bakery pack shall add custom order fields (flavour, size or weight, message on cake, reference photo link).
- FR-PACK-2 [S] The home_bakery pack shall support advance payment (for example 50%) and pickup or delivery slots.
- FR-PACK-3 [S] The restaurant pack shall provide a waiter screen to enter dine-in orders with table number, which land on the same board as chat orders.
- FR-PACK-4 [C] The restaurant pack shall report average time-to-attend per waiter (see FR-RST).

### 3.13 Seed and demo data (FR-DEMO)

- FR-DEMO-1 [M] A seed script shall generate about 60 days of synthetic orders, customers, products, recipes, stock movements, payments and conversations in English, Urdu and Roman Urdu.
- FR-DEMO-2 [M] The seed shall include a home-bakery preset and a restaurant preset.
- FR-DEMO-3 [M] All demo records shall be flagged is_demo and labelled in the UI; fake names and obviously fake phone numbers only.
- FR-DEMO-4 [S] The system shall provide a "reset demo data" action.
- FR-DEMO-5 [S] The seed shall include realistic patterns (weekend and evening peaks, a festival spike, unpaid balances).

### 3.14 Optional restaurant CCTV module (FR-RST)

- FR-RST-1 [C] The module shall be enabled only when business type is restaurant and the module flag is on, and shall be removable without breaking the core.
- FR-RST-2 [C] The input shall be a staged webcam or recorded video of team members, labelled "Staged footage, not real customers".
- FR-RST-3 [C] The owner shall define table zones as rectangles on a sample frame.
- FR-RST-4 [C] Every few seconds a frame shall go to Amazon Rekognition person detection (scripted or manual toggle in mock mode).
- FR-RST-5 [C] A table shall be marked occupied when a detected person's bounding-box centre is inside its zone for N consecutive checks (debounce).
- FR-RST-6 [C] On occupation a timer shall start and show on a table-status screen.
- FR-RST-7 [C] A staff tap on "Attended" shall stop the timer and record which staff member attended.
- FR-RST-8 [C] If the timer exceeds a configurable threshold (default 3 minutes), the owner shall be alerted.
- FR-RST-9 [C] When the zone empties for N checks, the table session shall close.
- FR-RST-10 [C] The system shall report average time-to-attend per waiter and per day.
- FR-RST-11 [C] The module shall not identify individuals or distinguish staff from customers by appearance.
- FR-RST-12 [C] Only the staged demo footage may be used; no real restaurant footage.

### 3.15 Access (FR-SEC)

- FR-SEC-1 [M] The dashboard shall be protected by a single owner login or PIN.
- FR-SEC-2 [S] The staff and waiter screen shall be reachable only to authenticated staff using a simple PIN.
- FR-SEC-3 [S] Customer-facing channels shall expose no dashboard data other than the customer's own order status.

## 4. External interface and data requirements


### 4.1 User interfaces

- UI-1 [M] Responsive web UI usable on a phone-sized screen; English interface with correct display of Urdu script and right-to-left text in messages.
- UI-2 [M] Main screens: Inbox and thread view, Order board, Order detail, Calendar, Approvals and notifications, Customers, Products and recipes, Inventory and shopping list, Finance, Dashboard, Production schedule, Settings, Chat simulator.
- UI-3 [C] Restaurant pack screens: Waiter screen, Table status screen, Zone editor.
- UI-4 [M] Every screen with seeded data shall show a "Demo data" label.
- UI-5 [S] Clear loading, empty and error states on every screen.

### 4.2 Software interfaces

- SI-1 Amazon Bedrock (Converse API): order parsing, reply drafting, insights, optional catalog-from-photo. Model ID configurable by environment variable.
- SI-2 Amazon S3: storage of voice notes, photos and menu images.
- SI-3 Amazon Transcribe: voice-note transcription (stretch; verify Urdu language-code support in the chosen region).
- SI-4 Amazon Rekognition: person detection for the CCTV module only.
- SI-5 Messaging provider: Twilio WhatsApp sandbox or Meta WhatsApp Cloud API through a webhook and send API.
- SI-6 Internal REST API: documented with OpenAPI; the frontend uses only this API.
- SI-7 Each external service shall sit behind its own module with a mock implementation selectable by environment flag.

### 4.3 Hardware interfaces

- A webcam or recorded video file for the optional CCTV demo. No special hardware otherwise.

### 4.4 Communications interfaces

- HTTPS for all external traffic; webhooks authenticated by provider signature; WebSocket or polling for live thread and board updates.

### 4.5 Data requirements

Core entities (see the build prompt for attributes): Business, Customer, Product, InventoryItem, StockLog, RecipeLine, Order, OrderItem, OrderEvent, Conversation, Message, Escalation, Approval, Notification; CCTV module: Table, TableSession, Staff.

- DR-1 [M] Every record created by the seed script shall carry an is_demo flag.
- DR-2 [M] Money shall be stored as integer minor units or fixed-point decimals, in PKR.
- DR-3 [M] Timestamps shall be stored in UTC and displayed in the business timezone.
- DR-4 [S] Order totals, stock levels and customer balances shall be consistent: deriving them from line items and logs must reproduce the stored values.
- DR-5 [S] Schema shall avoid database-specific features so it can move from SQLite to Postgres.
- DR-6 [S] Voice notes and media shall be retained only for the demo period and be deletable.

## 5. Non-functional requirements


### 5.1 Performance (targets on a typical laptop, 60 days of seeded data)

- NFR-PERF-1 Bot reply latency: under 2 seconds in mock mode; under 8 seconds at the 95th percentile with Bedrock.
- NFR-PERF-2 Board, thread and approval views shall update within 2 seconds of a change.
- NFR-PERF-3 The dashboard shall load in under 3 seconds.
- NFR-PERF-4 The system shall support at least 20 concurrent conversations and 5 concurrent dashboard users without degradation.
- NFR-PERF-5 CCTV processing: one frame every 2 to 5 seconds per camera; occupancy updates within 10 seconds.

### 5.2 Reliability and availability

- NFR-REL-1 The app shall start and complete the demo script in mock mode with no network access.
- NFR-REL-2 Failure of Bedrock, S3, Transcribe, Rekognition or the messaging provider shall not crash the app; the system shall degrade to the fallback or to an escalation and log the error.
- NFR-REL-3 Webhook handling shall be idempotent so duplicate deliveries do not create duplicate orders.
- NFR-REL-4 Database writes that span several tables (order confirmation with stock deduction) shall be transactional.
- NFR-REL-5 Target uptime during the demo window: no unplanned restarts.

### 5.3 Accuracy of AI behaviour

- NFR-AI-1 On a test set of at least 30 realistic messages in English, Urdu and Roman Urdu, the parser shall extract items and quantities correctly in at least 85% of cases; a failed extraction shall trigger a clarifying question or escalation, never a silently wrong order.
- NFR-AI-2 The bot shall never state a price, item or policy that is not in the database.
- NFR-AI-3 Every parsed order shall be confirmed by the customer before saving.
- NFR-AI-4 Model prompts shall use structured JSON output with schema validation; invalid output shall be retried once and then fall back.

### 5.4 Security

- NFR-SEC-1 No secrets in the repository; configuration by environment variables with an .env.example.
- NFR-SEC-2 Webhook signature verification for WhatsApp.
- NFR-SEC-3 Authentication on all dashboard and staff routes; input validation on all endpoints; protection against injection and cross-site scripting.
- NFR-SEC-4 Prompt-injection resistance: message text from customers shall be treated as data and shall never change system rules, tool access or approval requirements.
- NFR-SEC-5 AWS credentials shall use least-privilege IAM permissions limited to the services used.
- NFR-SEC-6 Logs shall not contain full phone numbers or message bodies beyond what is needed for debugging.

### 5.5 Privacy and responsible design

- NFR-PRIV-1 All data is made up or anonymised and labelled as such. No real personal information.
- NFR-PRIV-2 CCTV footage is staged with consenting team members and labelled; the module does no face recognition or identification.
- NFR-PRIV-3 A human approves every risky action (spending money, proactive customer messages, rider assignment, refunds, cancellations).
- NFR-PRIV-4 The system shall be transparent: the owner can see why the bot acted (parsed fields, confidence, thread).
- NFR-PRIV-5 The owner can take over any conversation and pause the bot.

### 5.6 Usability and localization

- NFR-USE-1 A new owner shall be able to reach a working catalog and see their first order in under 15 minutes.
- NFR-USE-2 Common actions (change status, approve, mark paid) shall take at most 2 taps or clicks.
- NFR-USE-3 Messages to customers shall be short, polite and in the customer's language.
- NFR-USE-4 Urdu script and Roman Urdu shall display correctly; the system shall use UTF-8 end to end.
- NFR-USE-5 Basic accessibility: sufficient contrast, keyboard operability, labelled controls.

### 5.7 Maintainability and portability

- NFR-MAIN-1 Clear module boundaries (channels, aws, services, routers, jobs, models) and type hints.
- NFR-MAIN-2 Automated tests for Roman Urdu number and time parsing, alias matching, order state transitions, stock deduction and restore, capacity checks and profit calculation.
- NFR-MAIN-3 One-command setup and run (for example make setup, make dev).
- NFR-MAIN-4 The CCTV module shall be removable without code changes elsewhere.
- NFR-MAIN-5 DECISIONS.md and CREDITS.md shall be kept current.

### 5.8 Scalability and cost

- NFR-SCAL-1 Single-business deployment for the hackathon; the schema shall allow a business identifier on each record to support multi-tenant use later.
- NFR-SCAL-2 Low running cost: a small instance and pay-per-use AWS calls. Model calls shall be limited to parsing, reply drafting and summaries; routine status messages use templates.
- NFR-SCAL-3 Rekognition calls shall be rate-limited (for example one frame every few seconds) to control cost.

### 5.9 Observability

- NFR-OBS-1 Structured logging with request and conversation identifiers.
- NFR-OBS-2 A debug view or log of bot decisions for use during the demo.

## 6. Constraints, assumptions, dependencies and risks


### 6.1 Constraints

- Hackathon timeline and rules (build during the event, declare reused code, at least one AWS service, labelled made-up data, human approval for risky actions).
- Team of three; one overnight build window.
- Submission by 9:00 AM Saturday; late submissions are not judged.

### 6.2 Dependencies

- AWS account with Bedrock model access (may require approval).
- A WhatsApp sandbox or test number (optional for the demo).
- Transcribe Urdu support (stretch only).

### 6.3 Risks and mitigations

- Bedrock access delayed: build in mock mode with a rule-based parser; swap in Bedrock when approved.
- WhatsApp setup fails: demo with the chat simulator.
- Roman Urdu parsing errors: confirm-before-save, a clarifying question or escalation on low confidence, and a test set of messy inputs.
- Scope too large: the spine is defined; everything marked [C] is cut first; CCTV is dropped if the spine is not done by 3 AM.
- Live demo failure: pre-seeded data, a reset button, and a recorded video as a backup.
- Voice transcription unsupported for Urdu: voice is a stretch; text path is primary.
- Merge conflicts across three people: contract-first schema, workstream branches, frequent merges.

## 7. Acceptance criteria and traceability


### 7.1 Demo acceptance scenarios

- AC-1 [M] A Roman Urdu order with a deadline is sent in the simulator; the bot asks for a missing detail, reads the order back, and the customer confirms; the order appears on the board with the correct items, price and deadline.
- AC-2 [M] Confirming the order deducts stock; a low-stock alert and shopping-list entry appear when the threshold is reached.
- AC-3 [M] The customer asks for a photo; the bot escalates, tells the customer the owner will reply, and the owner is notified.
- AC-4 [M] A drafted customer message or rider message waits in the approval queue and is sent only after approval.
- AC-5 [M] Moving the order through statuses records events and drafts a customer update for approval.
- AC-6 [S] The dashboard shows revenue vs profit and top products from seeded data, with an insights summary and a "Demo data" badge.
- AC-7 [S] Reaching capacity triggers an owner alert, and the bot offers the next slot.
- AC-8 [C] Voice note: a spoken order is transcribed and parsed as a normal order.
- AC-9 [C] CCTV: a staged person sits at a table, the timer starts, no attendance triggers an owner alert, and a waiter's tap stops the timer and joins the dine-in order to the board.
- AC-10 [M] The full demo runs in mock mode without network access.

### 7.2 Traceability to judging criteria

- Problem and impact (20%): Section 2.2, FR-BOT, FR-ORD, FR-INV, FR-FIN.
- Solution and innovation (20%): Roman Urdu understanding (FR-BOT-1 to 6), confirm-before-save, escalation, business packs, CCTV table tracking (FR-RST).
- Working demo (25%): AC-1 to AC-10, NFR-REL, FR-DEMO.
- Build quality and responsible design (10%): FR-APP, NFR-SEC, NFR-PRIV, NFR-MAIN, FR-DEMO-3.
- Presentation and Q&A (15%): the demo scenarios, README, architecture overview, this SRS.
- Use of AWS (10%): SI-1 to SI-4.

## Appendix A: Order status model

- new: order created from chat but not yet confirmed by the customer. Can move to confirmed or cancelled.
- confirmed: customer agreed; stock deducted. Can move to in_production, or cancelled.
- in_production: being prepared. Can move to ready, or cancelled by the owner.
- ready: finished. Can move to out_for_delivery (delivery) or delivered (pickup or dine-in).
- out_for_delivery: with the rider. Can move to delivered.
- delivered: terminal.
- cancelled: terminal; stock restored where applicable.

## Appendix B: Sample bot inputs the system shall handle

- "2 chicken karahi half, ek extra raita, 1.5 litre Coke"
- "bhai kal shaam 5 baje tak 1 kg chocolate cake chahiye, upar Happy Birthday Sana likhna"
- "assalam o alaikum, 12 samosay aur 2 chai aaj raat 8 tak, address DHA phase 2 house 14"
- "mera order kahan hai?" (order status)
- "cake ki pic bhej dein" (photo request; escalate)
- "thora discount mil sakta hai?" (discount; escalate)
- The same orders written in Urdu script, with typos, emojis or mixed languages.

## Appendix C: Requirement counts and priorities

Must-have requirements form the spine and are built first; should-have follow; could-have items (voice notes, catalog from photo, reservation booking, CCTV module, Instagram stub) are built only after the spine passes the demo script. At the 3 AM checkpoint the CCTV module is dropped if any [M] acceptance scenario still fails.

Additional options: customer may decide if they want to talk in urdu or english.
