"""Finance, dashboard, schedule and daily summary endpoints.

CONTRACT ONLY for most routes: response shapes are final; logic is owned by workstream C
(FR-FIN, FR-BI, FR-SCH-2/7, FR-SUM). Replace the TODO bodies; keep the signatures.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app import schemas as S
from app.db import get_db
from app.deps import require_owner
from app.services import analytics, capacity
from app.services.common import get_business, local_now
from app.services.notifications import notify, send_to_owner_channel

router = APIRouter(prefix="/api", tags=["analytics"], dependencies=[Depends(require_owner)])


@router.get("/finance", response_model=S.FinanceOut)
def finance(granularity: Literal["day", "week", "month"] = "day", start: Optional[date] = None,
            end: Optional[date] = None, db: Session = Depends(get_db)):
    """FR-FIN-1/2: revenue/cost/profit per period and total outstanding."""
    return S.FinanceOut(**analytics.finance(db, granularity, start, end))


@router.get("/finance/debtors", response_model=list[S.DebtorOut])
def debtors(db: Session = Depends(get_db)):
    """FR-FIN-4: who owes money, amounts and ages, largest first."""
    return [S.DebtorOut(**r) for r in analytics.debtors(db)]


@router.get("/finance/products", response_model=list[S.ProductProfitOut])
def product_profit(start: Optional[date] = None, end: Optional[date] = None, db: Session = Depends(get_db)):
    """FR-FIN-5 [C]: profit per product over the range."""
    return [S.ProductProfitOut(**r) for r in analytics.product_profit(db, start, end)]


@router.get("/dashboard", response_model=S.DashboardOut)
def dashboard(start: Optional[date] = None, end: Optional[date] = None, db: Session = Depends(get_db)):
    """FR-BI-1..5, FR-BI-8: revenue vs profit, top products, orders by hour/weekday, new vs repeat."""
    return S.DashboardOut(**analytics.dashboard(db, start, end))


@router.get("/dashboard/seasonal", response_model=S.SeasonalOut)
def seasonal(days: int = 180, db: Session = Depends(get_db)):
    """FR-BI-7: weekly totals, weekday pattern and spike days (e.g. Eid), when there is >= 4 weeks of data."""
    return S.SeasonalOut(**analytics.seasonal(db, min(max(days, 28), 730)))


@router.get("/dashboard/insights", response_model=S.InsightsOut)
def insights(db: Session = Depends(get_db)):
    """FR-BI-6: aggregates -> Bedrock bullets, falling back to a rules sentence in mock mode."""
    return S.InsightsOut(**analytics.insights(db))


@router.get("/schedule/capacity", response_model=list[S.CapacityDay])
def capacity_days(start: Optional[date] = None, days: int = 14, db: Session = Depends(get_db)):
    """FR-SCH-3/4: booked vs capacity per day (ok / warning >= 80% / full)."""
    start = start or local_now(get_business(db)).date()
    return [S.CapacityDay(**capacity.day_status(db, start + timedelta(days=i))) for i in range(min(days, 60))]


@router.get("/schedule/at-risk", response_model=list[S.AtRiskOrder])
def at_risk(start: Optional[date] = None, days: int = 14, db: Session = Depends(get_db)):
    """FR-SCH-7: open orders on days/slots booked past capacity (their deadline can't be met)."""
    start = start or local_now(get_business(db)).date()
    return [S.AtRiskOrder(**r) for r in capacity.at_risk(db, start, min(days, 60))]


@router.get("/schedule/production", response_model=list[S.ProductionGroup])
def production(day: Optional[date] = None, db: Session = Depends(get_db)):
    """FR-SCH-2: confirmed/in_production orders grouped by product and time window."""
    return [S.ProductionGroup(**g) for g in analytics.production(db, day)]


@router.get("/summary/preview", response_model=S.SummaryOut)
def summary_preview(db: Session = Depends(get_db)):
    """FR-SUM-1: build the evening summary text without sending it."""
    return S.SummaryOut(text=analytics.summary_text(db), sent=False)


@router.post("/summary/send-now", response_model=S.SummaryOut)
def summary_send_now(db: Session = Depends(get_db)):
    """FR-SUM-2: build the summary, send it to the owner channel and record an in-app notification."""
    biz = get_business(db)
    text = analytics.summary_text(db)
    send_to_owner_channel(db, biz.owner_contact, text, kind="summary")
    notify(db, "daily_summary", "Daily summary", text, link="/dashboard", ping=False,
           dedupe_key=f"summary:{local_now(biz).date()}")
    db.commit()
    return S.SummaryOut(text=text, sent=True)
