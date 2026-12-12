"""Delivery bookings with a mock courier ("Demo Courier"). SRS 1.2 keeps real courier integration out of
scope, so this is the provider seam: request -> (approval) -> book -> rider assigned -> on the way ->
delivered, or failed ("no rider found") with retry / cancel.

Booking spends money, so request() only drafts a delivery_booking approval (CLAUDE.md rule 1);
book() runs from approvals._execute when the owner approves. The mock courier is time-driven:
advance() moves a booked delivery along by the seconds since booking, the same timeline the
in-browser demo store uses, and moves the order to out_for_delivery and delivered as it goes.
"""
from __future__ import annotations

import secrets
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import utcnow
from app.models import Customer, Order
from app.models.ops import Delivery
from app.services import orders as order_svc
from app.services.common import audit, get_business, rupees
from app.services.notifications import notify

ACTIVE = ("awaiting_approval", "booked", "rider_assigned", "on_the_way")
# Seconds after booking (demo timeline: the whole run takes about a minute on stage).
T_ASSIGNED, T_PICKED_UP, T_DELIVERED, T_FAIL = 4, 18, 58, 8
RIDERS = [("Rider Usman (demo)", "+920000000771", "Motorbike · LEA-0000"),
          ("Rider Kamran (demo)", "+920000000772", "Motorbike · LEB-0000"),
          ("Rider Ali (demo)", "+920000000773", "Motorbike · LEC-0000")]


class DeliveryError(ValueError):
    pass


def quote(order: Order, biz) -> tuple[int, float, int]:
    """(fee_paisa, km, eta_minutes). Deterministic stand-in for a courier quote."""
    km = round(2.5 + (sum(map(ord, order.address or "x")) % 90) / 10, 1)
    fee_rupees = int(round((150 + km * 30) / 10) * 10)
    return fee_rupees * 100, km, int(10 + km * 3)


def active_for(db: Session, order_id: int) -> Delivery | None:
    return db.scalar(select(Delivery).where(Delivery.order_id == order_id, Delivery.status.in_(ACTIVE)))


def request(db: Session, order: Order, simulate_failure: bool = False) -> Delivery:
    from app.services import approvals as appr

    if order.fulfilment != "delivery":
        raise DeliveryError("Only delivery orders can be sent for delivery")
    if order.status not in ("confirmed", "in_production", "ready"):
        raise DeliveryError(f"Order #{order.id} is {order.status}; send it once it is confirmed, baking or ready")
    if active_for(db, order.id):
        raise DeliveryError(f"Order #{order.id} already has an active delivery booking")
    biz = get_business(db)
    fee, km, eta = quote(order, biz)
    d = Delivery(order_id=order.id, business_id=biz.id, is_demo=order.is_demo, token=secrets.token_hex(12),
                 address=order.address, fee_paisa=fee, distance_km=km, cod_paisa=max(0, order.total_paisa - order.amount_paid_paisa),
                 eta_at=utcnow() + timedelta(minutes=eta), simulate_failure=simulate_failure)
    db.add(d)
    db.flush()
    _draft_approval(db, d, order)
    audit(db, "owner", "delivery_requested", {"delivery_id": d.id, "order_id": order.id})
    return d


def _draft_approval(db: Session, d: Delivery, order: Order) -> None:
    from app.services import approvals as appr

    cust = db.get(Customer, order.customer_id)
    text = (f"Book Demo Courier for order #{order.id} to {d.address or 'the customer'}: {d.distance_km} km, "
            f"fee {rupees(d.fee_paisa)}" + (f", rider collects {rupees(d.cod_paisa)}" if d.cod_paisa else ", prepaid") + ".")
    a = appr.create_approval(db, "delivery_booking", f"Book delivery for order #{order.id}",
                             {"delivery_id": d.id, "text": text, "to": "Demo Courier", "customer_id": cust.id if cust else None},
                             {"order_id": order.id, "delivery_id": d.id, "fee_paisa": d.fee_paisa}, order_id=order.id)
    d.approval_id = a.id


def book(db: Session, d: Delivery) -> dict:
    """Runs only from an approved delivery_booking approval: the mock courier accepts the job."""
    if d.status != "awaiting_approval":
        return {"ok": False, "error": f"delivery is {d.status}"}
    now = utcnow()
    name, phone, vehicle = RIDERS[d.id % len(RIDERS)]
    d.status, d.booked_at = "booked", now
    d.rider_name, d.rider_phone, d.rider_vehicle = name, phone, vehicle
    d.eta_at = now + timedelta(seconds=T_DELIVERED)
    audit(db, "system", "delivery_booked", {"delivery_id": d.id, "provider": d.provider})
    return {"ok": True, "delivery_id": d.id, "status": d.status}


def _step_order_to(db: Session, order: Order, target: str) -> None:
    """Walk the order forward through the normal status flow (never skips change_status)."""
    path = ["confirmed", "in_production", "ready", "out_for_delivery", "delivered"]
    if order.status not in path or target not in path:
        return
    while path.index(order.status) < path.index(target):
        nxt = path[path.index(order.status) + 1]
        try:
            order_svc.change_status(db, order, nxt, "system", "Demo Courier")
        except order_svc.TransitionError:
            return


def advance(db: Session, d: Delivery) -> bool:
    """Move an auto-advancing booked delivery along its timeline. Returns True if anything changed."""
    if not d.auto_advance or d.booked_at is None or d.status not in ("booked", "rider_assigned", "on_the_way"):
        return False
    s = (utcnow() - d.booked_at).total_seconds()
    order = db.get(Order, d.order_id)
    changed = False
    if d.simulate_failure:
        if s >= T_FAIL:
            d.status, d.failed_at, d.note = "failed", utcnow(), "No rider found"
            notify(db, "info", f"No rider found for order #{d.order_id}", "Retry the booking or cancel it.",
                   link="/deliveries", dedupe_key=f"delivery-failed-{d.id}")
            return True
        return False
    if s >= T_ASSIGNED and d.assigned_at is None:
        d.assigned_at, d.status, changed = d.booked_at + timedelta(seconds=T_ASSIGNED), "rider_assigned", True
    if s >= T_PICKED_UP and d.picked_up_at is None:
        d.picked_up_at, d.status, changed = d.booked_at + timedelta(seconds=T_PICKED_UP), "on_the_way", True
        if order:
            _step_order_to(db, order, "out_for_delivery")
    if s >= T_DELIVERED:
        mark_delivered(db, d, actor="system")
        changed = True
    return changed


def mark_delivered(db: Session, d: Delivery, actor: str = "owner") -> Delivery:
    if d.status in ("delivered", "cancelled"):
        raise DeliveryError(f"delivery is already {d.status}")
    now = utcnow()
    d.status, d.delivered_at = "delivered", now
    d.picked_up_at = d.picked_up_at or now
    order = db.get(Order, d.order_id)
    if order:
        _step_order_to(db, order, "delivered")
        if d.cod_paisa and order.amount_paid_paisa < order.total_paisa:
            order_svc.apply_payment(db, order, "paid", order.total_paisa)
            order_svc.recompute_customer_balance(db, order.customer_id)
    audit(db, actor, "delivery_delivered", {"delivery_id": d.id})
    return d


def cancel(db: Session, d: Delivery, actor: str = "owner", note: str = "") -> Delivery:
    from app.models import Approval

    if d.status in ("delivered", "cancelled", "on_the_way"):
        raise DeliveryError(f"A delivery that is {d.status.replace('_', ' ')} can't be cancelled")
    if d.approval_id:
        a = db.get(Approval, d.approval_id)
        if a and a.status == "pending":
            a.status, a.decided_at, a.decided_by, a.note = "rejected", utcnow(), actor, "delivery cancelled"
    d.status, d.cancelled_at, d.note = "cancelled", utcnow(), note or d.note
    audit(db, actor, "delivery_cancelled", {"delivery_id": d.id})
    return d


def retry(db: Session, d: Delivery) -> Delivery:
    """After "no rider found": a fresh booking request, which again waits for approval (it spends money)."""
    if d.status != "failed":
        raise DeliveryError("Only a failed booking can be retried")
    order = db.get(Order, d.order_id)
    if order is None:
        raise DeliveryError("order not found")
    d.status, d.note = "cancelled", "retried"
    d.cancelled_at = utcnow()
    db.flush()
    return request(db, order, simulate_failure=False)


def advance_all(db: Session) -> None:
    for d in db.scalars(select(Delivery).where(Delivery.status.in_(("booked", "rider_assigned", "on_the_way")))):
        advance(db, d)
