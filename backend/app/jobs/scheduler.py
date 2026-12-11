"""Scheduled jobs (APScheduler): due-soon-not-ready check (A) and hooks for C's jobs
(daily summary FR-SUM-1, low-stock FR-INV-5, capacity FR-SCH-4)."""
from __future__ import annotations

import logging
from datetime import timedelta

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy import select

from app.db import SessionLocal, utcnow
from app.models import Order
from app.services import inventory
from app.services.notifications import notify

log = logging.getLogger("karobar.jobs")
_scheduler: BackgroundScheduler | None = None


def due_soon_not_ready() -> None:
    """FR-APP-7: ping once per order when the deadline is < 2 h away and it isn't ready."""
    with SessionLocal() as db:
        now = utcnow()
        stmt = select(Order).where(Order.status.in_(("confirmed", "in_production")), Order.deadline.is_not(None),
                                   Order.deadline <= now + timedelta(hours=2), Order.deadline >= now - timedelta(hours=6))
        for o in db.scalars(stmt):
            late = o.deadline < now
            notify(db, "due_soon", f"Order #{o.id} {'is overdue' if late else 'is due soon'} and not ready",
                   f"Status: {o.status}", link=f"/orders/{o.id}", dedupe_key=f"due_soon:{o.id}:{'late' if late else 'soon'}")
        db.commit()


def low_stock_check() -> None:
    with SessionLocal() as db:
        inventory.check_low_stock(db)
        db.commit()


def start() -> None:
    global _scheduler
    if _scheduler is not None:
        return
    _scheduler = BackgroundScheduler(timezone="UTC")
    _scheduler.add_job(due_soon_not_ready, "interval", minutes=5, id="due_soon", max_instances=1, coalesce=True)
    _scheduler.add_job(low_stock_check, "interval", minutes=15, id="low_stock", max_instances=1, coalesce=True)
    try:  # workstream C registers the daily summary and others here
        from app.jobs import extra

        extra.register(_scheduler)
    except ImportError:
        pass
    _scheduler.start()
    log.info("scheduler started")


def stop() -> None:
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None
