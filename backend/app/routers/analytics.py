"""Finance, dashboard, schedule and daily summary endpoints.

CONTRACT ONLY for most routes: response shapes are final; logic is owned by workstream C
(FR-FIN, FR-BI, FR-SCH-2/7, FR-SUM). Replace the TODO bodies; keep the signatures.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import schemas as S
from app.db import get_db
from app.deps import require_owner
from app.models import Order
from app.services import capacity
from app.services.common import get_business, local_now

router = APIRouter(prefix="/api", tags=["analytics"], dependencies=[Depends(require_owner)])


@router.get("/finance", response_model=S.FinanceOut)
def finance(granularity: Literal["day", "week", "month"] = "day", start: Optional[date] = None,
            end: Optional[date] = None, db: Session = Depends(get_db)):
    """FR-FIN-1/2. TODO(workstream C): revenue/cost/profit per period."""
    return S.FinanceOut(granularity=granularity, points=[], total_revenue_paisa=0, total_profit_paisa=0,
                        total_outstanding_paisa=0)


@router.get("/finance/debtors", response_model=list[S.DebtorOut])
def debtors(db: Session = Depends(get_db)):
    """FR-FIN-4. TODO(workstream C): who owes money, amounts and ages."""
    return []


@router.get("/finance/products", response_model=list[S.ProductProfitOut])
def product_profit(start: Optional[date] = None, end: Optional[date] = None, db: Session = Depends(get_db)):
    """FR-FIN-5 [C]. TODO(workstream C)."""
    return []


@router.get("/dashboard", response_model=S.DashboardOut)
def dashboard(start: Optional[date] = None, end: Optional[date] = None, db: Session = Depends(get_db)):
    """FR-BI-1..5, FR-BI-8. TODO(workstream C)."""
    biz = get_business(db)
    end = end or local_now(biz).date()
    start = start or end - timedelta(days=29)
    has_demo = db.scalar(select(Order.id).where(Order.is_demo.is_(True)).limit(1)) is not None or biz.is_demo
    return S.DashboardOut(start=start, end=end, revenue_profit=[], top_products=[], orders_by_hour=[0] * 24,
                          orders_by_weekday=[0] * 7, new_customers=0, repeat_customers=0,
                          average_order_value_paisa=0, total_orders=0, has_demo_data=has_demo)


@router.get("/dashboard/insights", response_model=S.InsightsOut)
def insights(db: Session = Depends(get_db)):
    """FR-BI-6. TODO(workstream C): compute aggregates, then app.aws.bedrock.get_bedrock().insights(aggs);
    fall back to a rules-based sentence when Bedrock is unavailable."""
    return S.InsightsOut(text="Insights will appear here once there is enough data.", generated_by="rules", aggregates={})


@router.get("/schedule/capacity", response_model=list[S.CapacityDay])
def capacity_days(start: Optional[date] = None, days: int = 14, db: Session = Depends(get_db)):
    """FR-SCH-3/4: booked vs capacity per day (ok / warning >= 80% / full)."""
    start = start or local_now(get_business(db)).date()
    return [S.CapacityDay(**capacity.day_status(db, start + timedelta(days=i))) for i in range(min(days, 60))]


@router.get("/schedule/production", response_model=list[S.ProductionGroup])
def production(day: Optional[date] = None, db: Session = Depends(get_db)):
    """FR-SCH-2. TODO(workstream C): group confirmed/in_production orders by product and time window."""
    return []


@router.get("/summary/preview", response_model=S.SummaryOut)
def summary_preview(db: Session = Depends(get_db)):
    """FR-SUM-1. TODO(workstream C): build the evening summary text."""
    return S.SummaryOut(text="Daily summary not implemented yet.", sent=False)


@router.post("/summary/send-now", response_model=S.SummaryOut)
def summary_send_now(db: Session = Depends(get_db)):
    """FR-SUM-2. TODO(workstream C): build + send via services.notifications.send_to_owner_channel(kind='summary')."""
    return S.SummaryOut(text="Daily summary not implemented yet.", sent=False)
