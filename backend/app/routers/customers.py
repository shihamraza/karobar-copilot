"""Customers (FR-CUS-1..5)."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app import schemas as S
from app.db import get_db
from app.deps import require_owner
from app.models import Customer, Order
from app.serializers import customer_out, order_out
from app.services.common import get_business

router = APIRouter(prefix="/api/customers", tags=["customers"], dependencies=[Depends(require_owner)])


@router.get("", response_model=list[S.CustomerOut])
def list_customers(q: Optional[str] = None, owes: bool = False, db: Session = Depends(get_db)):
    stmt = select(Customer).order_by(Customer.last_seen.desc()).limit(500)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(Customer.name.ilike(like), Customer.phone_or_handle.ilike(like)))
    if owes:  # FR-CUS-4
        stmt = stmt.where(Customer.outstanding_balance_paisa > 0)
    return [customer_out(c, db) for c in db.scalars(stmt)]


@router.post("", response_model=S.CustomerOut)
def create_customer(body: S.CustomerCreate, db: Session = Depends(get_db)):
    c = Customer(**body.model_dump(), business_id=get_business(db).id)
    db.add(c)
    db.commit()
    return customer_out(c, db)


@router.get("/{customer_id}", response_model=S.CustomerDetail)
def get_customer(customer_id: int, db: Session = Depends(get_db)):
    c = db.get(Customer, customer_id)
    if c is None:
        raise HTTPException(404, "Customer not found")
    orders = db.scalars(select(Order).where(Order.customer_id == c.id).order_by(Order.created_at.desc()).limit(100))
    return S.CustomerDetail(**customer_out(c, db).model_dump(), orders=[order_out(o) for o in orders])


@router.patch("/{customer_id}", response_model=S.CustomerOut)
def update_customer(customer_id: int, body: S.CustomerUpdate, db: Session = Depends(get_db)):
    c = db.get(Customer, customer_id)
    if c is None:
        raise HTTPException(404, "Customer not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    db.commit()
    return customer_out(c, db)
