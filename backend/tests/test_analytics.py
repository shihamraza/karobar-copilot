"""Finance, dashboard, insights, production schedule and history-seed tests (workstream C).
Covers NFR-MAIN-2 (profit calculation) and the FR-FIN / FR-BI / FR-SCH-2 / FR-SUM logic.
"""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, select

from app.db import SessionLocal
from app.models import Customer, InventoryItem, Order, OrderItem, Product
from app.seed.seed import reset_demo
from app.services import analytics, orders as order_svc
from app.services.common import get_business, local_now, to_utc_naive, tz

COMMITTED = order_svc.STOCK_DEDUCTED


def _committed_revenue(db):
    return db.scalar(select(func.coalesce(func.sum(Order.total_paisa), 0)).where(Order.status.in_(COMMITTED))) or 0


def test_history_seed_shape_and_stock_preserved():
    reset_demo("home_bakery", 60)
    with SessionLocal() as db:
        assert db.scalar(select(func.count(Order.id))) > 100
        assert db.scalar(select(func.count(OrderItem.id))) > 0
        # at least one unpaid/udhaar balance was generated (FR-DEMO-5)
        assert db.scalar(select(func.count(Customer.id)).where(Customer.outstanding_balance_paisa > 0)) > 0
        # history must NOT drain the live starting stock (AC-2 relies on seeded cocoa)
        cocoa = db.scalars(select(InventoryItem).where(InventoryItem.name == "Cocoa powder")).first()
        assert cocoa.quantity == 0.35
        # every row is flagged demo (DR-1)
        assert db.scalar(select(func.count(Order.id)).where(Order.is_demo.is_(False))) == 0


def test_history_days_zero_is_clean():
    reset_demo("home_bakery", 0)
    with SessionLocal() as db:
        assert db.scalar(select(func.count(Order.id))) == 0


def test_finance_profit_consistency():
    reset_demo("home_bakery", 60)
    with SessionLocal() as db:
        fin = analytics.finance(db, "day")
        assert fin["points"], "expected daily points"
        for p in fin["points"]:
            assert p["profit_paisa"] == p["revenue_paisa"] - p["cost_paisa"]
        assert fin["total_revenue_paisa"] == sum(p["revenue_paisa"] for p in fin["points"])
        assert fin["total_profit_paisa"] == sum(p["profit_paisa"] for p in fin["points"])
        # totals are invariant to granularity over the same default range
        for gran in ("week", "month"):
            other = analytics.finance(db, gran)
            assert other["total_revenue_paisa"] == fin["total_revenue_paisa"]
            assert other["total_profit_paisa"] == fin["total_profit_paisa"]


def test_dashboard_invariants():
    reset_demo("home_bakery", 60)
    with SessionLocal() as db:
        d = analytics.dashboard(db)
        assert len(d["orders_by_hour"]) == 24 and len(d["orders_by_weekday"]) == 7
        assert sum(d["orders_by_hour"]) == d["total_orders"] == sum(d["orders_by_weekday"])
        assert d["has_demo_data"] is True
        assert d["new_customers"] + d["repeat_customers"] <= db.scalar(select(func.count(Customer.id)))
        if d["total_orders"]:
            total_rev = sum(p["revenue_paisa"] for p in d["revenue_profit"])
            assert d["average_order_value_paisa"] == total_rev // d["total_orders"]
        # top products are sorted by revenue, descending
        revs = [t["revenue_paisa"] for t in d["top_products"]]
        assert revs == sorted(revs, reverse=True)


def test_debtors_match_customer_balances():
    reset_demo("home_bakery", 60)
    with SessionLocal() as db:
        deb = analytics.debtors(db)
        amounts = [r["amount_paisa"] for r in deb]
        assert amounts == sorted(amounts, reverse=True)
        total_balance = db.scalar(select(func.coalesce(func.sum(Customer.outstanding_balance_paisa), 0)))
        assert sum(amounts) == total_balance
        for r in deb:
            c = db.get(Customer, r["customer_id"])
            assert r["amount_paisa"] == c.outstanding_balance_paisa
            assert r["order_ids"] and r["oldest_unpaid_days"] >= 0


def test_insights_fall_back_to_rules_in_mock_mode():
    reset_demo("home_bakery", 60)
    with SessionLocal() as db:
        ins = analytics.insights(db)
        assert ins["generated_by"] == "rules"  # AWS_MOCK=true -> Bedrock returns None
        assert ins["text"] and "Revenue" in ins["text"]
        assert ins["aggregates"]["window_days"] == 30


def test_production_schedule_groups_by_product_and_window():
    reset_demo("home_bakery", 0)
    with SessionLocal() as db:
        biz = get_business(db)
        cust = Customer(name="Prod Test", phone_or_handle="+920000009100", business_id=biz.id)
        db.add(cust)
        db.flush()
        deadline_local = local_now(biz).replace(hour=16, minute=0, second=0, microsecond=0)
        order = Order(customer_id=cust.id, status="new", fulfilment="pickup",
                      deadline=to_utc_naive(deadline_local, biz), business_id=biz.id)
        db.add(order)
        db.flush()
        cake = db.scalars(select(Product).where(Product.name == "Chocolate Cake")).first()
        order_svc.set_items(db, order, [{"product_id": cake.id, "qty": 2}])
        order_svc.change_status(db, order, "confirmed", "owner")
        db.commit()

        groups = analytics.production(db, deadline_local.date())
        g = next(x for x in groups if x["product_id"] == cake.id)
        assert g["qty"] == 2
        assert order.id in g["order_ids"]
        assert "by" in g["label"] and "PM" in g["label"]


def test_summary_text_mentions_today():
    reset_demo("home_bakery", 60)
    with SessionLocal() as db:
        text = analytics.summary_text(db)
        assert "Daily summary" in text
        assert "Revenue" in text and "Low stock" in text
