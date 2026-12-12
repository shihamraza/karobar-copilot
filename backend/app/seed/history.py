"""60-day synthetic demo history (FR-DEMO-1, FR-DEMO-5). Owner: workstream C.

Called automatically by seed.reset_demo after the core catalog, inventory and customers are
seeded. Generates orders, order items, status events and payments with realistic patterns:
weekend and evening peaks, a festival (Eid) spike, and unpaid / udhaar balances that show up
as debtors. Deterministic (fixed RNG seed) so the demo is reproducible. Everything is is_demo.

Design notes
------------
- Historical orders set their status directly and write OrderEvents by hand instead of going
  through services.orders.change_status. This is deliberate: it keeps seeding from draining
  today's live stock or raising thousands of low-stock / capacity notifications. The live demo
  flow (confirm -> deduct stock -> low-stock alert, AC-2) is unaffected because seeded inventory
  stays at its starting level.
- `created_at` (business-local date) is the period key that routers/analytics.py groups on, so
  finance, dashboard and the daily summary all line up with the dates generated here.
- Prices and costs are precomputed once per (product, variant) via services.orders, so a few
  thousand order lines seed in well under a second with no per-row recipe-cost queries.
"""
from __future__ import annotations

import logging
import random
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Business, Customer, Order, OrderEvent, OrderItem, Product
from app.services import orders as order_svc
from app.services.common import get_business, to_utc_naive, tz

log = logging.getLogger("karobar.seed.history")

SEED = 20261212
# whatsapp dominates real SMB intake; a few come through the simulator / instagram stub.
CHANNELS = ["whatsapp", "whatsapp", "whatsapp", "simulator", "instagram"]
# canonical forward path; cancelled and pickup/dine-in paths are derived from it.
FORWARD = ["new", "confirmed", "in_production", "ready", "out_for_delivery", "delivered"]

ADDRESSES = [
    "DHA Phase 2, House 14, Lahore", "Gulberg III, Block B, House 7", "Bahria Town, Sector C, St 9",
    "Johar Town, Block H, House 221", "Model Town, Block A, House 33", "Clifton Block 5, Flat 3B, Karachi",
]


def _qty_for(unit: str, rng: random.Random) -> float:
    if unit == "kg":
        return rng.choice([0.5, 1, 1, 1, 1.5, 2])
    if unit in ("plate", "box", "dozen"):
        return rng.choice([1, 1, 2, 2, 3])
    if unit in ("piece", "cup", "bottle"):
        return rng.choice([1, 1, 2, 2, 3, 4, 6, 12])
    return 1


def _day_count(biz: Business, d: date, festival: set[date], rng: random.Random) -> int:
    cap = max(biz.capacity_per_day or 10, 4)
    if d in festival:
        mean = cap * 1.2          # festival rush can briefly exceed capacity (past days only)
    elif d.weekday() in (4, 5, 6):  # Fri / Sat / Sun peak
        mean = cap * 0.85
    else:
        mean = cap * 0.5
    return max(1, round(rng.gauss(mean, mean * 0.25)))


def _hour(biz: Business, rng: random.Random) -> int:
    hours = list(range(biz.opening_hour, max(biz.opening_hour + 1, biz.closing_hour)))
    weights = []
    for h in hours:
        w = 1
        if 12 <= h <= 14:   # lunch
            w += 3
        if 18 <= h <= 21:   # dinner / evening pickup peak
            w += 5
        weights.append(w)
    return rng.choices(hours, weights=weights, k=1)[0]


def _status_for(days_ago: int, rng: random.Random) -> str:
    if days_ago >= 2:
        return "cancelled" if rng.random() < 0.05 else "delivered"
    # today and yesterday: leave a live-looking board across the open statuses
    return rng.choices(
        ["new", "confirmed", "in_production", "ready", "out_for_delivery", "delivered", "cancelled"],
        weights=[1, 3, 3, 2, 1, 2, 1], k=1,
    )[0]


def _event_path(status: str, fulfilment: str) -> list[str]:
    if status == "cancelled":
        return ["new", "confirmed", "cancelled"]
    idx = FORWARD.index(status)
    path = FORWARD[: idx + 1]
    if fulfilment != "delivery":  # pickup / dine-in never go out for delivery
        path = [s for s in path if s != "out_for_delivery"]
    return path


def _payment(biz: Business, status: str, total: int, rng: random.Random) -> tuple[str, int]:
    if status == "new":
        return "unpaid", 0
    adv = biz.advance_percent or 0
    r = rng.random()
    if status == "delivered":
        if r < 0.75:
            return "paid", total
        if r < 0.90 and adv:
            return "advance_paid", round(total * adv / 100)
        return "unpaid", 0          # udhaar: delivered but unpaid -> debtor (FR-DEMO-5)
    if adv and r < 0.6:
        return "advance_paid", round(total * adv / 100)
    if r < 0.8:
        return "cod", 0
    return "unpaid", 0


def _price_cost(db: Session, products: list[Product]) -> dict[tuple[int, str | None], tuple[int, int]]:
    cache: dict[tuple[int, str | None], tuple[int, int]] = {}
    for p in products:
        for vn in [None] + [v.get("name") for v in (p.variants or [])]:
            cache[(p.id, vn)] = (order_svc.unit_price(p, vn), order_svc.unit_cost(db, p, vn))
    return cache


def generate(db: Session, preset: str, days: int = 60) -> dict:
    if days <= 0:  # days=0 is used by the test fixtures for a clean, order-free database
        return {"orders": 0, "days": 0}
    biz = get_business(db)
    zone = tz(biz)
    rng = random.Random(SEED)

    products = list(db.scalars(select(Product).where(Product.active.is_(True))))
    customers = list(db.scalars(select(Customer).order_by(Customer.id)))
    if not products or not customers:
        log.warning("history: no products or customers; skipping")
        return {"orders": 0}
    price_cost = _price_cost(db, products)

    # weight a few customers as regulars so repeat / VIP / debtor tags have something to show
    cust_weights = [max(1, len(customers) - i) for i in range(len(customers))]

    today = datetime.now(zone).date()
    now_utc = to_utc_naive(datetime.now(zone), biz)  # anchor the live board to the real clock
    festival = {today - timedelta(days=days * 2 // 5 + k) for k in range(3)}  # a 3-day Eid rush

    deliverable = biz.type != "restaurant"
    n_orders = 0
    first_seen: dict[int, datetime] = {}
    last_seen: dict[int, datetime] = {}

    for days_ago in range(days - 1, -1, -1):  # exactly `days` days ending today
        d = today - timedelta(days=days_ago)
        for _ in range(_day_count(biz, d, festival, rng)):
            cust = rng.choices(customers, weights=cust_weights, k=1)[0]
            hour = _hour(biz, rng)
            created_local = datetime(d.year, d.month, d.day, hour,
                                     rng.randint(0, 59), tzinfo=zone)
            lead = rng.choice([1, 2, 2, 3, 24])  # hours until the deadline
            deadline_local = created_local + timedelta(hours=lead)
            created_utc = to_utc_naive(created_local, biz)
            deadline_utc = to_utc_naive(deadline_local, biz)

            status = _status_for(days_ago, rng)
            # An order still on the board (not delivered/cancelled) must look UPCOMING whenever the
            # demo is run, not stuck in the seed day's past (which shows as LATE). Re-anchor open
            # orders around "now": created a little before, deadline a little after.
            open_status = status not in ("delivered", "cancelled")
            if open_status:
                created_utc = now_utc - timedelta(minutes=rng.randint(30, 6 * 60))
                deadline_utc = now_utc + timedelta(minutes=rng.randint(20, 8 * 60))
            if biz.type == "restaurant":
                fulfilment = rng.choices(["dine_in", "delivery", "pickup"], weights=[5, 2, 2], k=1)[0]
            else:
                fulfilment = rng.choices(["pickup", "delivery"], weights=[3, 2], k=1)[0]

            order = Order(
                customer_id=cust.id, source_channel=rng.choice(CHANNELS), status="new",
                fulfilment=fulfilment, created_at=created_utc, deadline=deadline_utc,
                business_id=biz.id, is_demo=True,
                delivery_fee_paisa=biz.delivery_fee_paisa if fulfilment == "delivery" else 0,
                address=rng.choice(ADDRESSES) if fulfilment == "delivery" else "",
                table_number=str(rng.randint(1, 12)) if fulfilment == "dine_in" else None,
            )
            db.add(order)
            db.flush()  # assign order.id for the item/event foreign keys

            for p in rng.sample(products, k=min(len(products), rng.choices([1, 2, 3], weights=[5, 3, 2], k=1)[0])):
                variant = None
                if p.variants and rng.random() < 0.6:
                    variant = rng.choice(p.variants).get("name")
                price, cost = price_cost[(p.id, variant)]
                order.items.append(OrderItem(
                    order_id=order.id, product_id=p.id, variant=variant, qty=_qty_for(p.unit, rng),
                    unit_price_paisa=price, unit_cost_paisa=cost, business_id=biz.id, is_demo=True,
                ))
            order_svc.recompute_totals(order)

            pay_status, paid = _payment(biz, status, order.total_paisa, rng)
            order.payment_status, order.amount_paid_paisa = pay_status, paid

            # status + hand-written event timeline (no change_status: see module docstring)
            # Reached statuses are spread created -> now for open orders (so no event sits in the
            # future), and created -> deadline for finished ones.
            path = _event_path(status, fulfilment)
            progress_end = now_utc if open_status else deadline_utc
            span = max((progress_end - created_utc).total_seconds(), 3600)
            for i, st in enumerate(path):
                at = created_utc + timedelta(seconds=span * i / max(len(path), 1))
                actor = "customer" if st in ("new", "cancelled") and i == len(path) - 1 else \
                        "bot" if st in ("new", "confirmed") else "owner"
                db.add(OrderEvent(order_id=order.id, from_status=path[i - 1] if i else None,
                                  to_status=st, actor=actor, at=at, business_id=biz.id, is_demo=True))
                if st == "confirmed":
                    order.confirmed_at = at
            order.status = path[-1]
            order.updated_at = progress_end

            first_seen[cust.id] = min(first_seen.get(cust.id, created_utc), created_utc)
            last_seen[cust.id] = max(last_seen.get(cust.id, created_utc), created_utc)
            n_orders += 1

    db.flush()
    for cust in customers:
        if cust.id in first_seen:
            cust.first_seen, cust.last_seen = first_seen[cust.id], last_seen[cust.id]
        order_svc.recompute_customer_balance(db, cust.id)
    db.flush()
    log.info("history: generated %d orders over %d days (festival %s)", n_orders, days,
             ", ".join(str(x) for x in sorted(festival)))
    return {"orders": n_orders, "days": days}
