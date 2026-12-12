"""Karobar Copilot API. Run: uvicorn app.main:app --reload (from /backend)."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import ROOT, get_settings
from app.db import init_db
from app.routers import admin, analytics, catalog, conversations, customers, orders, owner, reservations, webhooks, media, ops

s = get_settings()
logging.basicConfig(level=s.log_level, format="%(asctime)s %(levelname)s %(name)s %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    if not s.aws_mock and s.stt_provider == "local":  # load Whisper now, not on the first voice note
        import threading

        from app.aws import transcribe

        threading.Thread(target=transcribe.warm_up, daemon=True, name="whisper-warmup").start()
    if s.scheduler_enabled:
        from app.jobs import scheduler

        scheduler.start()
    yield
    if s.scheduler_enabled:
        from app.jobs import scheduler

        scheduler.stop()


app = FastAPI(
    title="Karobar Copilot API",
    version=admin.VERSION,
    description="AI operations assistant for Pakistani SMBs. Money fields are integer paisa; datetimes are UTC.",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=s.cors_list, allow_credentials=True, allow_methods=["*"],
                   allow_headers=["*"])

for r in (admin.router, orders.router, conversations.router, conversations.sim, owner.router, catalog.router,
          customers.router, analytics.router, webhooks.router, reservations.router, media.router, ops.router):
    app.include_router(r)

# Bundled demo catalog photos (placeholders), served so the bot's outbound catalog images
# (FR-BOT-11 hybrid) render offline in mock mode. Real deployments use owner uploads (POST /api/media).
_STATIC_DIR = ROOT / "backend" / "app" / "static"
if _STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=_STATIC_DIR.as_posix()), name="static")

# Optional restaurant CCTV module (FR-RST, NFR-MAIN-4): included only if present.
try:
    from app.routers import cctv  # noqa: F401  (workstream C)

    app.include_router(cctv.router)
except ImportError:
    pass
