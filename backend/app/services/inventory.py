"""Inventory: recipe-based stock deduction on confirm, restore on cancel (FR-INV-3), stock log
(FR-INV-4), low-stock alerts (FR-INV-5), shopping list (FR-INV-6). Never buys anything (FR-INV-7).

Owner: workstream C. Workstream A calls `deduct_for_order` / `restore_for_order` from the
order status flow (app/services/orders.py) inside the same DB transaction (NFR-REL-4).
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import InventoryItem, Order, RecipeLine, StockLog
from app.services.common import fmt_qty
from app.services.notifications import notify


def recipe_cost_paisa(db: Session, product_id: int) -> int | None:
    lines = db.scalars(select(RecipeLine).where(RecipeLine.product_id == product_id)).all()
    if not lines:
        return None
    total = 0.0
    for ln in lines:
        item = db.get(InventoryItem, ln.item_id)
        if item:
            total += ln.qty_per_unit * item.cost_per_unit_paisa
    return int(round(total))


def requirements_for_order(db: Session, order: Order) -> dict[int, float]:
    need: dict[int, float] = defaultdict(float)
    for oi in order.items:
        for ln in db.scalars(select(RecipeLine).where(RecipeLine.product_id == oi.product_id)):
            need[ln.item_id] += ln.qty_per_unit * oi.qty
    return dict(need)


def _apply(db: Session, order: Order, sign: int, reason: str) -> None:
    for item_id, qty in requirements_for_order(db, order).items():
        item = db.get(InventoryItem, item_id)
        if item is None:
            continue
        change = sign * qty
        item.quantity = round(item.quantity + change, 4)
        db.add(StockLog(item_id=item_id, change=change, reason=reason, order_id=order.id,
                        business_id=order.business_id, is_demo=order.is_demo))
    db.flush()


def deduct_for_order(db: Session, order: Order) -> None:
    _apply(db, order, -1, "order")
    check_low_stock(db)
    check_shortages(db)


def shortages(db: Session) -> list[dict]:
    """FR-INV-8: stock is deducted at confirmation, so confirmed orders not yet made already sit in
    `quantity`. An item is short when those orders need more than is physically on hand, i.e. its
    quantity went below zero. Returns required (by open orders) vs physically available."""
    from sqlalchemy import select as _select

    open_orders = db.scalars(_select(Order).where(Order.status.in_(("confirmed", "in_production"))))
    need: dict[int, float] = {}
    for o in open_orders:
        for item_id, q in requirements_for_order(db, o).items():
            need[item_id] = need.get(item_id, 0.0) + q
    out = []
    for item_id, req in need.items():
        item = db.get(InventoryItem, item_id)
        if item is None or item.quantity >= 0:
            continue
        physical = round(item.quantity + req, 4)
        out.append({"item_id": item.id, "name": item.name, "required": round(req, 4),
                    "available": max(physical, 0.0), "unit": item.unit})
    return sorted(out, key=lambda r: r["name"])


def check_shortages(db: Session) -> list[dict]:
    """Owner ping when confirmed orders need more stock than is on hand (deduplicated per item per day)."""
    from datetime import date as _date

    rows = shortages(db)
    for r in rows:
        short = round(r["required"] - r["available"], 3)
        notify(db, "low_stock", f"Not enough {r['name']} for confirmed orders",
               f"Open orders need {r['required']:g} {r['unit']}, only {r['available']:g} on hand (short {short:g}).",
               link="/inventory", dedupe_key=f"short:{r['item_id']}:{_date.today()}")
    return rows


def restore_for_order(db: Session, order: Order) -> None:
    _apply(db, order, +1, "cancel")


def adjust(db: Session, item: InventoryItem, change: float, reason: str, note: str = "") -> StockLog:
    item.quantity = round(item.quantity + change, 4)
    entry = StockLog(item_id=item.id, change=change, reason=reason, note=note, business_id=item.business_id)
    db.add(entry)
    db.flush()
    check_low_stock(db)
    return entry


def low_stock_items(db: Session) -> list[InventoryItem]:
    return [
        i for i in db.scalars(select(InventoryItem).order_by(InventoryItem.name))
        if i.low_stock_threshold > 0 and i.quantity <= i.low_stock_threshold
    ]


def check_low_stock(db: Session) -> list[InventoryItem]:
    low = low_stock_items(db)
    today = date.today().isoformat()
    for i in low:
        notify(
            db,
            "low_stock",
            f"Low stock: {i.name}",
            f"{fmt_qty(i.quantity)} {i.unit} left (threshold {fmt_qty(i.low_stock_threshold)}).",
            link="/inventory",
            dedupe_key=f"low_stock:{i.id}:{today}",
        )
    return low


def shopping_list(db: Session) -> tuple[list[dict], str]:
    rows = []
    for i in low_stock_items(db):
        suggested = i.reorder_quantity or max(i.low_stock_threshold * 2 - i.quantity, 0)
        rows.append({"item_id": i.id, "name": i.name, "quantity": i.quantity, "unit": i.unit,
                     "suggested_quantity": round(suggested, 2)})
    lines = ["🛒 Shopping list"] + [f"- {r['name']}: {fmt_qty(r['suggested_quantity'])} {r['unit']}" for r in rows]
    if not rows:
        lines.append("Nothing low on stock.")
    return rows, "\n".join(lines)
