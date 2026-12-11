"""Workstream C scheduled jobs: the evening daily summary (FR-SUM-1, FR-SUM-3).

scheduler.start() calls register(scheduler) if this module exists. The summary fires once a day
at Business.summary_time (HH:MM in the business timezone) and sends to the owner channel
(WhatsApp when configured, otherwise an OwnerMessageLog in mock mode).
"""
from __future__ import annotations

import logging

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from app.db import SessionLocal
from app.services import analytics
from app.services.common import get_business, local_now, tz
from app.services.notifications import notify, send_to_owner_channel

log = logging.getLogger("karobar.jobs.extra")


def send_daily_summary() -> None:
    with SessionLocal() as db:
        biz = get_business(db)
        text = analytics.summary_text(db)
        send_to_owner_channel(db, biz.owner_contact, text, kind="summary")
        notify(db, "daily_summary", "Daily summary", text, link="/dashboard", ping=False,
               dedupe_key=f"summary:{local_now(biz).date()}")
        db.commit()
    log.info("daily summary sent")


def register(scheduler: BackgroundScheduler) -> None:
    with SessionLocal() as db:
        biz = get_business(db)
        raw = (biz.summary_time or "21:00").split(":")
        zone = tz(biz)
    hour, minute = int(raw[0]), int(raw[1]) if len(raw) > 1 else 0
    scheduler.add_job(send_daily_summary, CronTrigger(hour=hour, minute=minute, timezone=zone),
                      id="daily_summary", max_instances=1, coalesce=True)
    log.info("registered daily summary at %02d:%02d %s", hour, minute, zone)
