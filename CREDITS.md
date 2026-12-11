# Credits and reused open-source code

We built on these libraries and references. No code was copied wholesale; adapted ideas are noted per file.

| Name | Link | Licence | What we used | Files |
|---|---|---|---|---|
| FastAPI | https://github.com/fastapi/fastapi | MIT | Web framework | `backend/app/**` |
| SQLAlchemy | https://github.com/sqlalchemy/sqlalchemy | MIT | ORM | `backend/app/models/*` |
| Pydantic / pydantic-settings | https://github.com/pydantic/pydantic | MIT | Schemas, validation of model output | `backend/app/schemas/*`, `aws/bedrock.py` |
| APScheduler | https://github.com/agronholm/apscheduler | MIT | Scheduled jobs | `backend/app/jobs/scheduler.py` |
| httpx | https://github.com/encode/httpx | BSD-3 | WhatsApp HTTP clients | `channels/whatsapp.py` |
| boto3 | https://github.com/boto/boto3 | Apache-2.0 | AWS SDK | `backend/app/aws/*` |
| awsdocs/aws-doc-sdk-examples | https://github.com/awsdocs/aws-doc-sdk-examples | Apache-2.0 | Converse API call and error-handling pattern (adapted, not copied) | `aws/bedrock.py` |
| GurusGeek/urduflow | https://github.com/GurusGeek/urduflow | check repo | Reference for script routing and Roman Urdu spelling ideas; our word lists are our own | `nlp/normalize.py`, `nlp/language.py` |
| Zaid-maker/urdu-text-utils | https://github.com/Zaid-maker/urdu-text-utils | check repo | Reference for Roman Urdu spelling variants and Urdu digit conversion; lists re-written | `nlp/normalize.py`, `nlp/numbers.py` |
| Twilio / Meta WhatsApp docs | https://www.twilio.com/docs, https://developers.facebook.com/docs/whatsapp | n/a (docs) | Webhook signature algorithms and payload formats | `channels/whatsapp.py` |

### Frontend (B)

| Name | Link | Licence | What we used | Files |
|---|---|---|---|---|
| Lovable prototypes "everyday-essentials" and "fintech-flow-blueprint" | made by our team in Lovable | ours | Visual style (paper ledger, sticky notes) and page list; rewritten for the SRS | `frontend/src/**` |
| shadcn/ui | https://github.com/shadcn-ui/ui | MIT | UI primitives copied in via the CLI | `frontend/src/components/ui/*` |
| Radix UI | https://github.com/radix-ui/primitives | MIT | Accessible dialogs, menus, popovers | via shadcn/ui |
| TanStack Router / Query | https://github.com/TanStack | MIT | Routing, data fetching and polling | `frontend/src/routes/*`, `lib/api-store.tsx` |
| dnd-kit | https://github.com/clauderic/dnd-kit | MIT | Drag and drop on the order board | `routes/app.orders.tsx` |
| Motion | https://github.com/motiondivision/motion | MIT | Transitions | `frontend/src/**` |
| Sonner | https://github.com/emilkowalski/sonner | MIT | Toasts with undo | `frontend/src/**` |
| Lucide | https://github.com/lucide-icons/lucide | ISC | Icons | `frontend/src/**` |
| Recharts | https://github.com/recharts/recharts | MIT | Charts | `routes/app.index.tsx`, `app.finance.tsx` |
| Playwright | https://github.com/microsoft/playwright | Apache-2.0 | End-to-end tests | `frontend/e2e/*` |

| MediaPipe Tasks Vision (`@mediapipe/tasks-vision`) | https://github.com/google-ai-edge/mediapipe | Apache-2.0 | On-device person detection for the live camera; WASM runtime copied to `public/models/mediapipe-wasm/` at install | `src/lib/cctv/detector.ts`, `src/lib/cctv/copy-wasm.mjs` |
| EfficientDet-Lite0 (float16) object detection model | https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector | Apache-2.0 | Model file, unchanged, committed as `public/models/efficientdet_lite0_fp16.tflite` (~7 MB) | `src/lib/cctv/detector.ts` |

CCTV backend credits (C) are to be added by C.
