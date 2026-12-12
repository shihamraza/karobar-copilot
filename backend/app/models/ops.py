"""Delivery bookings (mock courier) and manual production-schedule items.

Both tables are created by init_db()'s create_all() on startup, like every other table (no separate
migration tool: see db.py). Money in paisa, times naive UTC, business_id + is_demo on every row.
"""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, utcnow
from app.models.core import TenantMixin


class Delivery(TenantMixin, Base):
    """A courier booking for one delivery order. Booking spends money, so it starts as
    awaiting_approval and is booked only when its approval (type delivery_booking) is approved."""

    __tablename__ = "delivery"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    approval_id: Mapped[Optional[int]] = mapped_column(ForeignKey("approval.id"), nullable=True)
    provider: Mapped[str] = mapped_column(String(30), default="demo_courier")
    # awaiting_approval | booked | rider_assigned | on_the_way | delivered | failed | cancelled
    status: Mapped[str] = mapped_column(String(20), default="awaiting_approval", index=True)
    token: Mapped[str] = mapped_column(String(40), index=True)  # public tracking link
    address: Mapped[str] = mapped_column(Text, default="")
    rider_name: Mapped[str] = mapped_column(String(80), default="")
    rider_phone: Mapped[str] = mapped_column(String(30), default="")
    rider_vehicle: Mapped[str] = mapped_column(String(60), default="")
    fee_paisa: Mapped[int] = mapped_column(Integer, default=0)
    cod_paisa: Mapped[int] = mapped_column(Integer, default=0)
    distance_km: Mapped[float] = mapped_column(Float, default=0)
    eta_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    simulate_failure: Mapped[bool] = mapped_column(Boolean, default=False)
    # True: the mock courier moves it along by itself after approval. Seeded rows stay where they are.
    auto_advance: Mapped[bool] = mapped_column(Boolean, default=True)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    booked_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    assigned_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    picked_up_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    failed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    cancelled_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class ProductionItem(TenantMixin, Base):
    """A manual line on the bakery production schedule (things to bake that aren't an order yet)."""

    __tablename__ = "production_item"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[Optional[int]] = mapped_column(ForeignKey("product.id"), nullable=True)
    name: Mapped[str] = mapped_column(String(120))
    qty: Mapped[float] = mapped_column(Float, default=1)
    due_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    slot: Mapped[str] = mapped_column(String(40), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
