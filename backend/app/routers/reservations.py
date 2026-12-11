"""Reservations / slot booking (FR-SCH-6 [C]).

A reservation is a confirmed dine-in booking with no items, so it uses the *same* capacity mechanism
as orders (it consumes a slot and a place in the day's count) and shows on the board and calendar.
Marked with pack_fields {"reservation": true, "party_size": n}. When the slot is full, the API refuses
with the next free time instead of overbooking.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import schemas as S
from app.db import get_db
from app.deps import require_staff
from app.models import Customer, Order, OrderEvent
from app.serializers import order_out
from app.services import capacity, orders as order_svc
from app.services.common import get_business, local_now, to_local, to_utc_naive, tz

router = APIRouter(prefix="/api/reservations", tags=["reservations"], dependencies=[Depends(require_staff)])


class ReservationIn(BaseModel):
    customer_name: str = Field(min_length=1, max_length=80)
    customer_phone: Optional[str] = None
    party_size: int = Field(ge=1, le=100)
    when: datetime  # business-local if no offset
    table_number: Optional[str] = None
    notes: str = ""


@router.post("", response_model=S.OrderDetail)
def create_reservation(body: ReservationIn, db: Session = Depends(get_db)):
    biz = get_business(db)
    when = to_utc_naive(body.when if body.when.tzinfo else body.when.replace(tzinfo=tz(biz)), biz)
    local = to_local(when, biz)
    if not (biz.opening_hour <= local.hour < biz.closing_hour):
        raise HTTPException(422, f"Outside opening hours ({biz.opening_hour}:00-{biz.closing_hour}:00)")
    if not capacity.has_room(db, when):
        nxt = capacity.next_available(db, when)
        raise HTTPException(409, {"message": "That slot is full",
                                  "next_available": to_local(nxt, biz).isoformat() if nxt else None})
    handle = body.customer_phone or f"walkin-{datetime.now().strftime('%Y%m%d%H%M%S%f')}"
    cust = db.scalar(select(Customer).where(Customer.phone_or_handle == handle))
    if cust is None:
        cust = Customer(name=body.customer_name, phone_or_handle=handle, channel="walk_in", business_id=biz.id)
        db.add(cust)
        db.flush()
    o = Order(customer_id=cust.id, source_channel="walk_in", status="new", fulfilment="dine_in",
              table_number=body.table_number, deadline=when, notes=body.notes, business_id=biz.id,
              pack_fields={"reservation": True, "party_size": body.party_size})
    db.add(o)
    db.flush()
    db.add(OrderEvent(order_id=o.id, from_status=None, to_status="new", actor="owner",
                      note=f"reservation for {body.party_size}", business_id=biz.id))
    order_svc.change_status(db, o, "confirmed", "owner", "reservation booked")  # consumes the slot
    db.commit()
    return order_out(o, detail=True, db=db)


@router.get("", response_model=list[S.OrderOut])
def list_reservations(day: Optional[date] = None, days: int = 1, db: Session = Depends(get_db)):
    """Reservations on `day` (default today, business-local) and the following `days - 1` days."""
    biz = get_business(db)
    start = day or local_now(biz).date()
    lo = to_utc_naive(datetime(start.year, start.month, start.day, tzinfo=tz(biz)), biz)
    hi = lo + timedelta(days=max(1, min(days, 60)))
    rows = db.scalars(select(Order).where(Order.fulfilment == "dine_in", Order.deadline >= lo, Order.deadline < hi,
                                          Order.status != "cancelled").order_by(Order.deadline))
    return [order_out(o) for o in rows if (o.pack_fields or {}).get("reservation")]
