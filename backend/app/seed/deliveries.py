"""Demo delivery bookings (one or more per status) linked to real seeded delivery orders.

Seeded rows have auto_advance=False so they stay in their status for the demo; bookings made live
through "Send for delivery" are moved along by the mock courier. Called from seed.reset_demo().
"""
from __future__ import annotations

import secrets
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import utcnow
from app.models import Approval, Order
from app.models.ops import Delivery
from app.services import deliveries as svc
from app.services.common import get_business, rupees

ADDRESSES = ["House 12, DHA Phase 5", "Flat 3B, Gulberg III", "45-C Model Town", "Street 9, Johar Town",
             "Plot 77, Bahria Town", "21 Garden Town", "6 Cantt Road", "Block 4, Clifton"]
# (status, order status it needs, minutes ago it was created)
PLAN = [("awaiting_approval", "ready", 6), ("booked", "ready", 9), ("rider_assigned", "ready", 14),
        ("on_the_way", "out_for_delivery", 22), ("on_the_way", "out_for_delivery", 31),
        ("delivered", "delivered", 95), ("delivered", "delivered", 180), ("failed", "ready", 40)]


def generate(db: Session) -> int:
    biz = get_business(db)
    now = utcnow()
    open_ = list(db.scalars(select(Order).where(Order.status.in_(("confirmed", "in_production", "ready", "out_for_delivery")))
                            .order_by(Order.deadline)))
    done = list(db.scalars(select(Order).where(Order.status == "delivered").order_by(Order.deadline.desc()).limit(10)))
    used: set[int] = set()
    made = 0
    for i, (status, order_status, ago) in enumerate(PLAN):
        pool = done if order_status == "delivered" else open_
        order = next((o for o in pool if o.id not in used and o.fulfilment == "delivery"), None) \
            or next((o for o in pool if o.id not in used), None)
        if order is None:
            continue
        used.add(order.id)
        # The demo deliveries must point at delivery orders: make the order one if the seed picked another kind.
        order.fulfilment = "delivery"
        order.table_number = None
        if not order.address:
            order.address = ADDRESSES[i % len(ADDRESSES)]
        order.delivery_fee_paisa = order.delivery_fee_paisa or biz.delivery_fee_paisa
        order.status = order_status
        created = now - timedelta(minutes=ago)
        fee, km, eta = svc.quote(order, biz)
        name, phone, vehicle = svc.RIDERS[i % len(svc.RIDERS)]
        d = Delivery(order_id=order.id, business_id=biz.id, is_demo=True, token=secrets.token_hex(12), status=status,
                     address=order.address, fee_paisa=fee, distance_km=km, auto_advance=False, created_at=created,
                     cod_paisa=max(0, order.total_paisa - order.amount_paid_paisa) if order.payment_status != "paid" else 0)
        if status != "awaiting_approval":
            d.booked_at = created + timedelta(minutes=1)
        if status in ("rider_assigned", "on_the_way", "delivered"):
            d.rider_name, d.rider_phone, d.rider_vehicle = name, phone, vehicle
            d.assigned_at = created + timedelta(minutes=2)
        if status in ("on_the_way", "delivered"):
            d.picked_up_at = created + timedelta(minutes=8)
        if status == "delivered":
            d.delivered_at = created + timedelta(minutes=8 + eta)
        if status == "failed":
            d.failed_at, d.note = created + timedelta(minutes=2), "No rider found"
        if status in ("booked", "rider_assigned", "on_the_way"):
            d.eta_at = now + timedelta(minutes=max(5, eta - ago // 2))
        db.add(d)
        db.flush()
        if status == "awaiting_approval":
            a = Approval(type="delivery_booking", title=f"Book delivery for order #{order.id}", order_id=order.id,
                         business_id=biz.id, is_demo=True, created_at=created,
                         drafted_payload={"delivery_id": d.id, "to": "Demo Courier", "customer_id": order.customer_id,
                                          "text": f"Book Demo Courier for order #{order.id} to {order.address}: {km} km, fee {rupees(fee)}."},
                         context={"order_id": order.id, "delivery_id": d.id, "fee_paisa": fee})
            db.add(a)
            db.flush()
            d.approval_id = a.id
        made += 1
    return made
