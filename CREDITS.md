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

Frontend credits (B) and CCTV credits (C) are to be added by their owners.
