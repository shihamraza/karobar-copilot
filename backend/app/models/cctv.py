"""Restaurant CCTV module tables (FR-RST). Isolated: nothing in the core imports this file
except app/models/__init__.py, so the module can be removed (NFR-MAIN-4)."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, utcnow
from app.models.core import TenantMixin


class Staff(TenantMixin, Base):
    __tablename__ = "staff"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    role: Mapped[str] = mapped_column(String(20), default="waiter")


class Table(TenantMixin, Base):
    __tablename__ = "restaurant_table"
    id: Mapped[int] = mapped_column(primary_key=True)
    label: Mapped[str] = mapped_column(String(20))
    # Normalised rectangle on the sample frame: {"x": 0..1, "y": 0..1, "w": 0..1, "h": 0..1}
    zone: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    occupied_streak: Mapped[int] = mapped_column(Integer, default=0)
    empty_streak: Mapped[int] = mapped_column(Integer, default=0)


class TableSession(TenantMixin, Base):
    __tablename__ = "table_session"
    id: Mapped[int] = mapped_column(primary_key=True)
    table_id: Mapped[int] = mapped_column(ForeignKey("restaurant_table.id"), index=True)
    occupied_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    attended_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    attended_by: Mapped[Optional[int]] = mapped_column(ForeignKey("staff.id"), nullable=True)
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    alerted: Mapped[bool] = mapped_column(default=False)
    status: Mapped[str] = mapped_column(String(12), default="waiting")  # waiting|attended|closed
    order_id: Mapped[Optional[int]] = mapped_column(ForeignKey("orders.id"), nullable=True)
