"""Order status model and pricing (FR-ORD-1..3, FR-ORD-12, FR-ORD-13, Appendix A).

All status changes go through `change_status`, which validates the transition server-side,
writes an OrderEvent, deducts stock on confirm and restores it on cancel, in one transaction.
"""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Order, OrderEvent, OrderItem, Product
from app.services import capacity, inventory
from app.services.common import audit, fmt_qty, get_business
from app.db import utcnow

TRANSITIONS: dict[str, set[str]] = {
    "new": {"confirmed", "cancelled"},
    "confirmed": {"in_production", "cancelled"},
    "in_production": {"ready", "cancelled"},
    "ready": {"out_for_delivery", "delivered"},
    "out_for_delivery": {"delivered"},
    "delivered": set(),
    "cancelled": set(),
}
OPEN_STATUSES = ("new", "confirmed", "in_production", "ready", "out_for_delivery")
STOCK_DEDUCTED = ("confirmed", "in_production", "ready", "out_for_delivery", "delivered")
DUE_SOON = timedelta(hours=2)


class TransitionError(ValueError):
    pass


def allowed_transitions(order: Order) -> list[str]:
    allowed = set(TRANSITIONS.get(order.status, set()))
    if order.status == "ready":
        allowed = {"out_for_delivery"} if order.fulfilment == "delivery" else {"delivered"}
    return sorted(allowed)


def change_status(db: Session, order: Order, to_status: str, actor: str, note: str = "") -> OrderEvent:
    if to_status not in allowed_transitions(order):
        raise TransitionError(f"Cannot move order #{order.id} from {order.status} to {to_status}")
    from_status = order.status
    if to_status == "confirmed":
        inventory.deduct_for_order(db, order)
        order.confirmed_at = utcnow()
    if to_status == "cancelled" and from_status in STOCK_DEDUCTED:
        inventory.restore_for_order(db, order)
    order.status = to_status
    ev = OrderEvent(order_id=order.id, from_status=from_status, to_status=to_status, actor=actor, note=note,
                    business_id=order.business_id, is_demo=order.is_demo)
    db.add(ev)
    audit(db, actor, "order_status", {"order_id": order.id, "from": from_status, "to": to_status})
    db.flush()
    if to_status == "confirmed":
        capacity.after_confirm_check(db, order.deadline)
    return ev


# --------------------------------------------------------------------------- pricing
def unit_price(product: Product, variant: str | None) -> int:
    price = product.price_paisa
    for v in product.variants or []:
        if variant and v.get("name") == variant:
            price += int(v.get("price_delta_paisa", 0))
    return max(price, 0)


def unit_cost(db: Session, product: Product, variant: str | None) -> int:
    rc = inventory.recipe_cost_paisa(db, product.id)
    base = rc if rc is not None else product.cost_price_paisa
    if variant and product.price_paisa:
        # scale cost with the variant's price ratio (e.g. half plate ~ half cost)
        return int(round(base * unit_price(product, variant) / product.price_paisa))
    return base


def set_items(db: Session, order: Order, items: list[dict]) -> None:
    """items: [{"product_id", "qty", "variant"?, "notes"?}]"""
    order.items.clear()
    db.flush()
    for it in items:
        p = db.get(Product, it["product_id"])
        if p is None:
            continue
        order.items.append(
            OrderItem(
                product_id=p.id, qty=float(it.get("qty") or 1), variant=it.get("variant"),
                notes=it.get("notes") or "", unit_price_paisa=unit_price(p, it.get("variant")),
                unit_cost_paisa=unit_cost(db, p, it.get("variant")),
                business_id=order.business_id, is_demo=order.is_demo,
            )
        )
    recompute_totals(order)


def recompute_totals(order: Order) -> None:
    sub = sum(int(round(i.unit_price_paisa * i.qty)) for i in order.items)
    order.cost_paisa = sum(int(round(i.unit_cost_paisa * i.qty)) for i in order.items)
    order.delivery_fee_paisa = order.delivery_fee_paisa if order.fulfilment == "delivery" else 0
    order.total_paisa = sub + (order.delivery_fee_paisa or 0)


def items_summary(order: Order) -> str:
    pf = order.pack_fields or {}
    if pf.get("reservation") and not order.items:  # FR-SCH-6: a booking has no items
        return f"Table reservation for {pf.get('party_size', '?')}"
    parts = []
    for i in order.items:
        name = i.product.name if i.product else f"#{i.product_id}"
        v = f" ({i.variant})" if i.variant else ""
        unit = f" {i.product.unit} " if i.product and i.product.unit in ("kg", "litre") else "× "
        parts.append(f"{fmt_qty(i.qty)}{unit}{name}{v}")
    return ", ".join(parts)


def open_orders_for_customer(db: Session, customer_id: int) -> list[Order]:
    return list(db.scalars(
        select(Order).where(Order.customer_id == customer_id, Order.status.in_(OPEN_STATUSES))
        .order_by(Order.created_at.desc())
    ))


def latest_active_order(db: Session, customer_id: int, include_new: bool = False) -> Order | None:
    for o in open_orders_for_customer(db, customer_id):
        if o.status != "new" or include_new:
            return o
    return None


def flags(order: Order) -> tuple[bool, bool]:
    """(is_overdue, is_due_soon) for open orders."""
    if not order.deadline or order.status in ("delivered", "cancelled"):
        return False, False
    now = utcnow()
    if order.deadline < now:
        return True, False
    return False, order.deadline - now <= DUE_SOON


def apply_payment(db: Session, order: Order, payment_status: str, amount_paid_paisa: int | None) -> None:
    order.payment_status = payment_status
    if amount_paid_paisa is not None:
        order.amount_paid_paisa = amount_paid_paisa
    elif payment_status == "paid":
        order.amount_paid_paisa = order.total_paisa
    recompute_customer_balance(db, order.customer_id)


def recompute_customer_balance(db: Session, customer_id: int) -> None:
    """Outstanding = sum(total - paid) over delivered or committed, non-cancelled orders (DR-4)."""
    from app.models import Customer

    c = db.get(Customer, customer_id)
    if not c:
        return
    rows = db.scalars(select(Order).where(Order.customer_id == customer_id, Order.status.in_(STOCK_DEDUCTED)))
    c.outstanding_balance_paisa = sum(max(o.total_paisa - o.amount_paid_paisa, 0) for o in rows
                                      if o.payment_status != "cod" or o.status == "delivered")


def business_delivery_fee(db: Session) -> int:
    return get_business(db).delivery_fee_paisa or 0
