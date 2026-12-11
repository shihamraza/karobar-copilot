"""Orders API (FR-ORD-1..13, FR-SCH-1)."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app import schemas as S
from app.db import get_db
from app.deps import require_owner, require_staff
from app.models import Customer, Order, OrderEvent, OrderItem, Product
from app.serializers import order_out
from app.services import approvals as appr
from app.services import orders as order_svc
from app.services.common import get_business, to_utc_naive

router = APIRouter(prefix="/api/orders", tags=["orders"])


def _get(db: Session, order_id: int) -> Order:
    o = db.get(Order, order_id)
    if o is None:
        raise HTTPException(404, "Order not found")
    return o


@router.get("", response_model=list[S.OrderOut], dependencies=[Depends(require_staff)])
def list_orders(
    status: Optional[list[str]] = Query(default=None),
    channel: Optional[str] = None,
    payment_status: Optional[str] = None,
    q: Optional[str] = Query(default=None, description="search customer name/phone or item name"),
    date_from: Optional[datetime] = Query(default=None, description="deadline >= (UTC or with offset)"),
    date_to: Optional[datetime] = None,
    include_closed: bool = True,
    limit: int = Query(default=300, le=1000),
    db: Session = Depends(get_db),
):
    stmt = select(Order).join(Customer)
    if status:
        stmt = stmt.where(Order.status.in_(status))
    elif not include_closed:
        stmt = stmt.where(Order.status.in_(order_svc.OPEN_STATUSES))
    if channel:
        stmt = stmt.where(Order.source_channel == channel)
    if payment_status:
        stmt = stmt.where(Order.payment_status == payment_status)
    if date_from:
        stmt = stmt.where(Order.deadline >= to_utc_naive(date_from))
    if date_to:
        stmt = stmt.where(Order.deadline <= to_utc_naive(date_to))
    if q:
        like = f"%{q.lower()}%"
        sub = select(OrderItem.order_id).join(Product).where(Product.name.ilike(like))
        stmt = stmt.where(or_(Customer.name.ilike(like), Customer.phone_or_handle.ilike(like), Order.id.in_(sub)))
    # FR-SCH-1: open orders prioritised by deadline
    stmt = stmt.order_by(Order.deadline.is_(None), Order.deadline.asc(), Order.id.desc()).limit(limit)
    return [order_out(o) for o in db.scalars(stmt).unique()]


@router.get("/{order_id}", response_model=S.OrderDetail, dependencies=[Depends(require_staff)])
def get_order(order_id: int, db: Session = Depends(get_db)):
    return order_out(_get(db, order_id), detail=True, db=db)


@router.post("", response_model=S.OrderDetail, dependencies=[Depends(require_staff)])
def create_order(body: S.OrderCreate, db: Session = Depends(get_db)):
    """Manual order by owner, or dine-in order from the waiter screen (FR-ORD-9, FR-PACK-3)."""
    biz = get_business(db)
    cust = db.get(Customer, body.customer_id) if body.customer_id else None
    if cust is None:
        handle = body.customer_phone or f"walkin-{datetime.now().strftime('%Y%m%d%H%M%S%f')}"
        cust = db.scalar(select(Customer).where(Customer.phone_or_handle == handle))
        if cust is None:
            cust = Customer(name=body.customer_name or ("Table " + body.table_number if body.table_number else "Walk-in"),
                            phone_or_handle=handle, channel="walk_in", business_id=biz.id)
            db.add(cust)
            db.flush()
    o = Order(customer_id=cust.id, source_channel=body.source_channel, status="new", fulfilment=body.fulfilment,
              address=body.address, table_number=body.table_number,
              deadline=to_utc_naive(body.deadline, biz) if body.deadline else None, notes=body.notes,
              pack_fields=body.pack_fields, business_id=biz.id,
              delivery_fee_paisa=biz.delivery_fee_paisa if body.fulfilment == "delivery" else 0)
    db.add(o)
    db.flush()
    db.add(OrderEvent(order_id=o.id, from_status=None, to_status="new", actor="owner", note="created manually",
                      business_id=biz.id))
    order_svc.set_items(db, o, [i.model_dump() for i in body.items])
    db.flush()
    if body.confirm:
        order_svc.change_status(db, o, "confirmed", "owner", "entered by owner/staff")
    order_svc.apply_payment(db, o, body.payment_status, body.amount_paid_paisa)
    db.commit()
    return order_out(o, detail=True, db=db)


@router.patch("/{order_id}", response_model=S.OrderDetail, dependencies=[Depends(require_owner)])
def update_order(order_id: int, body: S.OrderUpdate, db: Session = Depends(get_db)):
    o = _get(db, order_id)
    biz = get_business(db)
    data = body.model_dump(exclude_unset=True)
    if "items" in data:
        if o.status not in ("new", "confirmed"):
            raise HTTPException(409, "Items can only change before production")
        if o.status == "confirmed":
            from app.services import inventory

            inventory.restore_for_order(db, o)
            order_svc.set_items(db, o, data.pop("items"))
            db.flush()
            inventory.deduct_for_order(db, o)
        else:
            order_svc.set_items(db, o, data.pop("items"))
    if "deadline" in data and data["deadline"] is not None:
        data["deadline"] = to_utc_naive(data["deadline"], biz)
    for k, v in data.items():
        setattr(o, k, v)
    o.delivery_fee_paisa = biz.delivery_fee_paisa if o.fulfilment == "delivery" else 0
    order_svc.recompute_totals(o)
    order_svc.recompute_customer_balance(db, o.customer_id)
    db.commit()
    return order_out(o, detail=True, db=db)


@router.post("/{order_id}/status", response_model=S.OrderDetail, dependencies=[Depends(require_staff)])
def change_status(order_id: int, body: S.StatusChangeIn, db: Session = Depends(get_db)):
    """Validated transition + event; drafts a customer update for approval (FR-ORD-10)."""
    o = _get(db, order_id)
    try:
        order_svc.change_status(db, o, body.to_status, "owner", body.note)
    except order_svc.TransitionError as e:
        raise HTTPException(409, str(e))
    if body.to_status != "confirmed":
        order_svc.recompute_customer_balance(db, o.customer_id)
    if o.source_channel not in ("walk_in", "waiter"):
        appr.draft_status_update(db, o)
    db.commit()
    return order_out(o, detail=True, db=db)


@router.post("/{order_id}/payment", response_model=S.OrderDetail, dependencies=[Depends(require_owner)])
def update_payment(order_id: int, body: S.PaymentUpdateIn, db: Session = Depends(get_db)):
    o = _get(db, order_id)
    order_svc.apply_payment(db, o, body.payment_status, body.amount_paid_paisa)
    db.commit()
    return order_out(o, detail=True, db=db)


@router.post("/{order_id}/assign-rider", response_model=S.ApprovalOut, dependencies=[Depends(require_owner)])
def assign_rider(order_id: int, db: Session = Depends(get_db)):
    """FR-ORD-11: drafts the rider WhatsApp; it is sent only when the approval is approved."""
    o = _get(db, order_id)
    a = appr.draft_rider_assignment(db, o)
    db.commit()
    return a


@router.post("/{order_id}/notify-customer", response_model=Optional[S.ApprovalOut], dependencies=[Depends(require_owner)])
def notify_customer(order_id: int, db: Session = Depends(get_db)):
    """Draft a status update for the customer now (goes to the approval queue)."""
    o = _get(db, order_id)
    a = appr.draft_status_update(db, o)
    db.commit()
    return a
