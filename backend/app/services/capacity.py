"""Capacity (FR-SCH-3..5, FR-BOT-13). Counts committed orders per local day and per slot.

Owner: workstream C (may refine). Used by the bot at confirmation time.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Business, Order
from app.services.common import get_business, to_local, to_utc_naive, tz
from app.services.notifications import notify

COMMITTED = ("confirmed", "in_production", "ready", "out_for_delivery", "delivered")


def _day_bounds_utc(biz: Business, d: date) -> tuple[datetime, datetime]:
    start = datetime(d.year, d.month, d.day, tzinfo=tz(biz))
    return to_utc_naive(start), to_utc_naive(start + timedelta(days=1))


def booked_on(db: Session, d: date, exclude_order_id: int | None = None) -> int:
    biz = get_business(db)
    a, b = _day_bounds_utc(biz, d)
    q = select(Order.id).where(Order.status.in_(COMMITTED), Order.deadline >= a, Order.deadline < b)
    ids = [i for i in db.scalars(q) if i != exclude_order_id]
    return len(ids)


def booked_in_slot(db: Session, deadline_utc: datetime, exclude_order_id: int | None = None) -> int:
    biz = get_business(db)
    local = to_local(deadline_utc, biz)
    slot_start = local.replace(minute=(local.minute // biz.slot_minutes) * biz.slot_minutes if biz.slot_minutes < 60 else 0,
                               second=0, microsecond=0)
    a, b = to_utc_naive(slot_start), to_utc_naive(slot_start + timedelta(minutes=biz.slot_minutes))
    q = select(Order.id).where(Order.status.in_(COMMITTED), Order.deadline >= a, Order.deadline < b)
    return len([i for i in db.scalars(q) if i != exclude_order_id])


def day_status(db: Session, d: date) -> dict:
    biz = get_business(db)
    booked = booked_on(db, d)
    cap = biz.capacity_per_day or 0
    pct = (booked / cap * 100) if cap else 0.0
    level = "full" if cap and booked >= cap else "warning" if pct >= 80 else "ok"
    return {"date": d, "booked": booked, "capacity": cap, "percent": round(pct, 1), "level": level}


def at_risk(db: Session, start: date, days: int = 14) -> list[dict]:
    """FR-SCH-7: orders whose deadline cannot be met given capacity. On a day (or slot) booked past
    capacity, the orders confirmed last beyond the limit are flagged; orders already ready or later
    are done and never flagged. Bot orders can't overbook (it offers the next slot), but manual and
    waiter orders can."""
    biz = get_business(db)
    open_st = ("confirmed", "in_production")
    flagged: dict[int, dict] = {}
    for i in range(days):
        d = start + timedelta(days=i)
        a, b = _day_bounds_utc(biz, d)
        rows = list(db.scalars(select(Order).where(Order.status.in_(COMMITTED), Order.deadline >= a, Order.deadline < b)
                               .order_by(Order.created_at, Order.id)))
        cap = biz.capacity_per_day or 0
        if cap and len(rows) > cap:
            for o in rows[cap:]:
                if o.status in open_st:
                    flagged[o.id] = {"order_id": o.id, "deadline": o.deadline,
                                     "reason": f"day over capacity ({len(rows)}/{cap} on {d:%a %d %b})"}
        if biz.capacity_per_slot:
            slots: dict[datetime, list[Order]] = {}
            for o in rows:
                local = to_local(o.deadline, biz)
                key = local.replace(minute=(local.minute // biz.slot_minutes) * biz.slot_minutes
                                    if biz.slot_minutes < 60 else 0, second=0, microsecond=0)
                slots.setdefault(key, []).append(o)
            for key, os_ in slots.items():
                if len(os_) > biz.capacity_per_slot:
                    for o in os_[biz.capacity_per_slot:]:
                        if o.status in open_st and o.id not in flagged:
                            flagged[o.id] = {"order_id": o.id, "deadline": o.deadline,
                                             "reason": f"slot over capacity ({len(os_)}/{biz.capacity_per_slot} at {key:%a %H:%M})"}
    return sorted(flagged.values(), key=lambda r: r["deadline"])


def has_room(db: Session, deadline_utc: datetime, exclude_order_id: int | None = None) -> bool:
    biz = get_business(db)
    d = to_local(deadline_utc, biz).date()
    if biz.capacity_per_day and booked_on(db, d, exclude_order_id) >= biz.capacity_per_day:
        return False
    if biz.capacity_per_slot and booked_in_slot(db, deadline_utc, exclude_order_id) >= biz.capacity_per_slot:
        return False
    return True


def next_available(db: Session, deadline_utc: datetime, exclude_order_id: int | None = None) -> datetime | None:
    """Next slot (same day, later) or the same time on a following day with room. UTC naive."""
    biz = get_business(db)
    step = timedelta(minutes=biz.slot_minutes or 60)
    cand = deadline_utc
    for _ in range(24 * 14):
        cand = cand + step
        local = to_local(cand, biz)
        if not (biz.opening_hour <= local.hour < biz.closing_hour):
            continue
        if has_room(db, cand, exclude_order_id):
            return cand
    return None


def after_confirm_check(db: Session, deadline_utc: datetime | None) -> None:
    """Warn at 80%, alert at 100% (FR-SCH-4)."""
    if not deadline_utc:
        return
    biz = get_business(db)
    st = day_status(db, to_local(deadline_utc, biz).date())
    if st["capacity"] and st["booked"] > st["capacity"]:
        notify(db, "capacity", f"Overbooked on {st['date']:%a %d %b}",
               f"{st['booked']}/{st['capacity']} orders: some deadlines can't be met. See Schedule.",
               link="/schedule", dedupe_key=f"cap_over:{st['date']}:{st['booked']}")
    elif st["level"] == "full":
        notify(db, "capacity", f"Capacity full for {st['date']:%a %d %b}",
               f"{st['booked']}/{st['capacity']} orders booked. The bot will offer the next free slot.",
               link="/schedule", dedupe_key=f"cap_full:{st['date']}")
    elif st["level"] == "warning":
        notify(db, "capacity", f"Capacity at {st['percent']:.0f}% for {st['date']:%a %d %b}",
               f"{st['booked']}/{st['capacity']} orders booked.", link="/schedule",
               dedupe_key=f"cap_warn:{st['date']}")
