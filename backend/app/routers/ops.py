"""Deliveries (mock courier booking, approval-gated) and manual production-schedule items."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_owner
from app.models import Customer, Order, Product
from app.models.ops import Delivery, ProductionItem
from app.services import deliveries as svc
from app.services import orders as order_svc
from app.services.common import get_business, to_utc_naive

router = APIRouter(prefix="/api", tags=["deliveries", "schedule"])


# ------------------------------------------------------------------ deliveries
class DeliveryOut(BaseModel):
    id: int
    order_id: int
    approval_id: Optional[int]
    provider: str
    status: str
    token: str
    customer_id: Optional[int]
    customer_name: str
    customer_phone: str
    items: str
    address: str
    rider_name: str
    rider_phone: str
    rider_vehicle: str
    fee_paisa: int
    cod_paisa: int
    distance_km: float
    eta_at: Optional[datetime]
    simulate_failure: bool
    auto_advance: bool
    note: str
    created_at: datetime
    booked_at: Optional[datetime]
    assigned_at: Optional[datetime]
    picked_up_at: Optional[datetime]
    delivered_at: Optional[datetime]
    failed_at: Optional[datetime]
    cancelled_at: Optional[datetime]


class DeliveryRequestIn(BaseModel):
    simulate_failure: bool = False


def _out(db: Session, d: Delivery) -> DeliveryOut:
    o = db.get(Order, d.order_id)
    c = db.get(Customer, o.customer_id) if o else None
    return DeliveryOut(
        **{k: getattr(d, k) for k in DeliveryOut.model_fields if hasattr(d, k)},
        customer_id=c.id if c else None, customer_name=c.name if c else "", customer_phone=c.phone_or_handle if c else "",
        items=order_svc.items_summary(o) if o else "",
    )


def _get(db: Session, delivery_id: int) -> Delivery:
    d = db.get(Delivery, delivery_id)
    if d is None:
        raise HTTPException(404, "Delivery not found")
    return d


@router.get("/deliveries", response_model=list[DeliveryOut], dependencies=[Depends(require_owner)])
def list_deliveries(status: Optional[str] = None, db: Session = Depends(get_db)):
    """All bookings, newest first. Reading also moves the mock courier along its timeline."""
    svc.advance_all(db)
    db.commit()
    stmt = select(Delivery).order_by(Delivery.created_at.desc(), Delivery.id.desc())
    if status:
        stmt = stmt.where(Delivery.status == status)
    return [_out(db, d) for d in db.scalars(stmt)]


@router.get("/deliveries/{delivery_id}", response_model=DeliveryOut, dependencies=[Depends(require_owner)])
def get_delivery(delivery_id: int, db: Session = Depends(get_db)):
    d = _get(db, delivery_id)
    if svc.advance(db, d):
        db.commit()
    return _out(db, d)


@router.post("/orders/{order_id}/delivery", response_model=DeliveryOut, dependencies=[Depends(require_owner)])
def request_delivery(order_id: int, body: DeliveryRequestIn, db: Session = Depends(get_db)):
    """"Send for delivery": drafts a delivery_booking approval. Nothing is booked until it is approved."""
    o = db.get(Order, order_id)
    if o is None:
        raise HTTPException(404, "Order not found")
    try:
        d = svc.request(db, o, body.simulate_failure)
    except svc.DeliveryError as e:
        raise HTTPException(409, str(e))
    db.commit()
    return _out(db, d)


def _act(db: Session, delivery_id: int, fn) -> DeliveryOut:
    d = _get(db, delivery_id)
    try:
        d = fn(db, d)
    except svc.DeliveryError as e:
        raise HTTPException(409, str(e))
    db.commit()
    return _out(db, d)


@router.post("/deliveries/{delivery_id}/retry", response_model=DeliveryOut, dependencies=[Depends(require_owner)])
def retry_delivery(delivery_id: int, db: Session = Depends(get_db)):
    """After "no rider found": a new booking request (waits for approval again)."""
    return _act(db, delivery_id, svc.retry)


@router.post("/deliveries/{delivery_id}/cancel", response_model=DeliveryOut, dependencies=[Depends(require_owner)])
def cancel_delivery(delivery_id: int, db: Session = Depends(get_db)):
    return _act(db, delivery_id, svc.cancel)


@router.post("/deliveries/{delivery_id}/mark-delivered", response_model=DeliveryOut, dependencies=[Depends(require_owner)])
def mark_delivered(delivery_id: int, db: Session = Depends(get_db)):
    return _act(db, delivery_id, svc.mark_delivered)


# ------------------------------------------------------------------ manual production items
class ScheduleItemIn(BaseModel):
    product_id: Optional[int] = None
    name: str = Field(default="", max_length=120)
    qty: float = Field(gt=0, le=10_000)
    due_at: Optional[datetime] = None
    slot: str = Field(default="", max_length=40)
    notes: str = ""


class ScheduleItemUpdate(BaseModel):
    product_id: Optional[int] = None
    name: Optional[str] = Field(default=None, max_length=120)
    qty: Optional[float] = Field(default=None, gt=0, le=10_000)
    due_at: Optional[datetime] = None
    slot: Optional[str] = Field(default=None, max_length=40)
    notes: Optional[str] = None


class ScheduleItemOut(BaseModel):
    id: int
    product_id: Optional[int]
    name: str
    qty: float
    due_at: Optional[datetime]
    slot: str
    notes: str
    manual: bool = True
    created_at: datetime

    model_config = {"from_attributes": True}


def _name_for(db: Session, product_id: Optional[int], name: str) -> str:
    if product_id:
        p = db.get(Product, product_id)
        if p is None:
            raise HTTPException(422, "Unknown product")
        return p.name
    if not name.strip():
        raise HTTPException(422, "Choose a product or type a name")
    return name.strip()


@router.get("/schedule/items", response_model=list[ScheduleItemOut], dependencies=[Depends(require_owner)])
def list_items(db: Session = Depends(get_db)):
    return list(db.scalars(select(ProductionItem).order_by(ProductionItem.due_at.is_(None), ProductionItem.due_at, ProductionItem.id)))


@router.post("/schedule/items", response_model=ScheduleItemOut, dependencies=[Depends(require_owner)])
def create_item(body: ScheduleItemIn, db: Session = Depends(get_db)):
    biz = get_business(db)
    it = ProductionItem(product_id=body.product_id, name=_name_for(db, body.product_id, body.name), qty=body.qty,
                        due_at=to_utc_naive(body.due_at, biz) if body.due_at else None, slot=body.slot, notes=body.notes,
                        business_id=biz.id)
    db.add(it)
    db.commit()
    return it


@router.patch("/schedule/items/{item_id}", response_model=ScheduleItemOut, dependencies=[Depends(require_owner)])
def update_item(item_id: int, body: ScheduleItemUpdate, db: Session = Depends(get_db)):
    it = db.get(ProductionItem, item_id)
    if it is None:
        raise HTTPException(404, "Schedule item not found")
    data = body.model_dump(exclude_unset=True)
    if "product_id" in data or "name" in data:
        it.product_id = data.get("product_id", it.product_id)
        it.name = _name_for(db, it.product_id, data.get("name") or it.name)
    for k in ("qty", "slot", "notes"):
        if k in data and data[k] is not None:
            setattr(it, k, data[k])
    if "due_at" in data:
        it.due_at = to_utc_naive(data["due_at"], get_business(db)) if data["due_at"] else None
    db.commit()
    return it


@router.delete("/schedule/items/{item_id}", dependencies=[Depends(require_owner)])
def delete_item(item_id: int, db: Session = Depends(get_db)):
    it = db.get(ProductionItem, item_id)
    if it:
        db.delete(it)
        db.commit()
    return {"ok": True}
