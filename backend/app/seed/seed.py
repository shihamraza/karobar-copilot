"""Seed / reset demo data (FR-DEMO-1..5, DR-1).

    python -m app.seed.seed --preset home_bakery     # or restaurant
    python -m app.seed.seed --preset restaurant --days 60

Creates the business, catalog (with aliases), inventory, recipes and demo customers. If
workstream C's history generator exists (app/seed/history.py: `generate(db, preset, days)`),
it is called to add ~60 days of orders, payments and conversations.
Everything is flagged is_demo=True.
"""
from __future__ import annotations

import argparse
import logging

from sqlalchemy.orm import Session

from app.db import Base, SessionLocal, engine, init_db
from app.models import Business, Customer, InventoryItem, Product, RecipeLine
from app.seed.catalogs import BUSINESSES, CUSTOMERS, INVENTORY, PRODUCTS, R

log = logging.getLogger("karobar.seed")


def reset_database() -> None:
    import app.models  # noqa: F401

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)


def seed_core(db: Session, preset: str = "home_bakery") -> Business:
    cfg = BUSINESSES[preset]
    biz = Business(id=1, is_demo=True, currency="PKR", timezone="Asia/Karachi", **cfg)
    db.add(biz)
    db.flush()
    items: dict[str, InventoryItem] = {}
    for name, (qty, unit, low, reorder, cost) in INVENTORY[preset].items():
        it = InventoryItem(name=name, quantity=qty, unit=unit, low_stock_threshold=low, reorder_quantity=reorder,
                           cost_per_unit_paisa=cost * R, business_id=biz.id, is_demo=True)
        db.add(it)
        items[name] = it
    db.flush()
    for spec in PRODUCTS[preset]:
        p = Product(name=spec["name"], category=spec["category"], price_paisa=spec["price"] * R,
                    cost_price_paisa=int(spec["price"] * R * 0.55), unit=spec["unit"], aliases=spec["aliases"],
                    variants=spec.get("variants", []), photo_uri=spec.get("photo"), business_id=biz.id, is_demo=True)
        db.add(p)
        db.flush()
        for item_name, q in spec.get("recipe", {}).items():
            if item_name in items:
                db.add(RecipeLine(product_id=p.id, item_id=items[item_name].id, qty_per_unit=q,
                                  business_id=biz.id, is_demo=True))
    for c in CUSTOMERS:
        db.add(Customer(channel="simulator", business_id=biz.id, is_demo=True, **c))
    db.flush()
    return biz


def reset_clean(preset: str = "home_bakery", name: str | None = None) -> dict:
    """A clean sheet for a newly signed-up account: just the business row with the type's default
    settings (hours, capacity, languages). No products, stock, customers, orders or chats."""
    reset_database()
    with SessionLocal() as db:
        cfg = {**BUSINESSES[preset], "payment_instructions": ""}
        if name:
            cfg["name"] = name
        db.add(Business(id=1, is_demo=True, currency="PKR", timezone="Asia/Karachi", **cfg))
        db.commit()
    return {"preset": preset, "clean": True, "days": 0, "history": False, "threads": 0, "approvals": 0, "deliveries": 0}


def reset_demo(preset: str = "home_bakery", days: int = 60) -> dict:
    reset_database()
    with SessionLocal() as db:
        seed_core(db, preset)
        history = False
        try:
            from app.seed import history as hist  # workstream C

            hist.generate(db, preset, days)
            history = True
        except ImportError:
            pass
        threads = 0
        approvals = 0
        deliveries_made = 0
        if days > 0:  # demo chat threads for the inbox (workstream A)
            from app.seed import conversations

            threads = conversations.generate(db, preset)
            approvals = conversations.seed_pending_approval(db, preset)
            from app.seed import deliveries

            db.flush()
            deliveries_made = deliveries.generate(db)
        db.commit()
    return {"preset": preset, "days": days, "history": history, "threads": threads, "approvals": approvals, "deliveries": deliveries_made}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--preset", default="home_bakery", choices=list(BUSINESSES))
    ap.add_argument("--days", type=int, default=60)
    args = ap.parse_args()
    init_db()
    print(reset_demo(args.preset, args.days))


if __name__ == "__main__":
    main()
