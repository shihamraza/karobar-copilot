"""Core data model (SRS 4.5, DR-1..DR-6).

Conventions shared by all workstreams:
- Money is integer paisa (1 PKR = 100 paisa), columns end in `_paisa` (DR-2).
- Timestamps are naive UTC (DR-3); the API serialises them with a `Z`/+00:00 offset.
- Every table carries business_id (NFR-SCAL-1) and is_demo (DR-1).
- JSON columns use SQLAlchemy's generic JSON type (works on SQLite and Postgres, DR-5).
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, utcnow


class TenantMixin:
    business_id: Mapped[int] = mapped_column(ForeignKey("business.id"), index=True, default=1)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)


# --------------------------------------------------------------------------- business
class Business(Base):
    __tablename__ = "business"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    type: Mapped[str] = mapped_column(String(20), default="general")  # general|home_bakery|restaurant
    currency: Mapped[str] = mapped_column(String(3), default="PKR")
    timezone: Mapped[str] = mapped_column(String(40), default="Asia/Karachi")
    supported_languages: Mapped[list] = mapped_column(JSON, default=lambda: ["en", "ur"])
    default_language: Mapped[str] = mapped_column(String(5), default="en")
    owner_language: Mapped[str] = mapped_column(String(10), default="en")  # en | ur_roman
    capacity_per_day: Mapped[int] = mapped_column(Integer, default=30)  # orders per day
    capacity_per_slot: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    slot_minutes: Mapped[int] = mapped_column(Integer, default=60)
    opening_hour: Mapped[int] = mapped_column(Integer, default=10)
    closing_hour: Mapped[int] = mapped_column(Integer, default=23)
    enabled_modules: Mapped[list] = mapped_column(JSON, default=list)  # e.g. ["cctv"]
    auto_send_status_updates: Mapped[bool] = mapped_column(Boolean, default=False)
    advance_percent: Mapped[int] = mapped_column(Integer, default=0)  # bakery pack: e.g. 50
    payment_instructions: Mapped[str] = mapped_column(Text, default="")
    delivery_fee_paisa: Mapped[int] = mapped_column(Integer, default=0)
    owner_contact: Mapped[str] = mapped_column(String(40), default="")
    rider_contact: Mapped[str] = mapped_column(String(40), default="")
    summary_time: Mapped[str] = mapped_column(String(5), default="21:00")  # HH:MM local
    low_stock_ping: Mapped[bool] = mapped_column(Boolean, default=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)


# --------------------------------------------------------------------------- customers
class Customer(TenantMixin, Base):
    __tablename__ = "customer"
    __table_args__ = (UniqueConstraint("business_id", "channel", "phone_or_handle"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), default="")
    phone_or_handle: Mapped[str] = mapped_column(String(80))
    channel: Mapped[str] = mapped_column(String(20), default="simulator")  # simulator|whatsapp|instagram|walk_in
    language_preference: Mapped[str] = mapped_column(String(5), default="unset")  # en|ur|unset
    preferred_script: Mapped[str] = mapped_column(String(6), default="latin")  # latin|urdu
    notes: Mapped[str] = mapped_column(Text, default="")
    outstanding_balance_paisa: Mapped[int] = mapped_column(Integer, default=0)
    first_seen: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    last_seen: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    orders: Mapped[list["Order"]] = relationship(back_populates="customer")


# --------------------------------------------------------------------------- catalog
class Product(TenantMixin, Base):
    __tablename__ = "product"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    # {"en": [...], "ur": [... Urdu script ...], "roman": [... Roman Urdu ...]}
    aliases: Mapped[dict] = mapped_column(JSON, default=dict)
    category: Mapped[str] = mapped_column(String(60), default="")
    price_paisa: Mapped[int] = mapped_column(Integer, default=0)
    cost_price_paisa: Mapped[int] = mapped_column(Integer, default=0)
    unit: Mapped[str] = mapped_column(String(20), default="piece")  # piece|kg|litre|plate|dozen
    # [{"name": "half", "price_delta_paisa": -50000, "aliases": ["aadhi", "آدھی"]}]
    variants: Mapped[list] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    description: Mapped[str] = mapped_column(Text, default="")
    # Catalog photo the bot sends when a customer asks to see the menu (S3/mock URI, like POST /api/media)
    photo_uri: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class InventoryItem(TenantMixin, Base):
    __tablename__ = "inventory_item"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    quantity: Mapped[float] = mapped_column(Float, default=0)
    unit: Mapped[str] = mapped_column(String(20), default="kg")
    low_stock_threshold: Mapped[float] = mapped_column(Float, default=0)
    reorder_quantity: Mapped[float] = mapped_column(Float, default=0)
    cost_per_unit_paisa: Mapped[int] = mapped_column(Integer, default=0)


class StockLog(TenantMixin, Base):
    __tablename__ = "stock_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    item_id: Mapped[int] = mapped_column(ForeignKey("inventory_item.id"), index=True)
    change: Mapped[float] = mapped_column(Float)
    reason: Mapped[str] = mapped_column(String(20))  # order|restock|waste|correction|cancel
    order_id: Mapped[Optional[int]] = mapped_column(ForeignKey("orders.id"), nullable=True)
    note: Mapped[str] = mapped_column(Text, default="")
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class RecipeLine(TenantMixin, Base):
    __tablename__ = "recipe_line"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("product.id"), index=True)
    item_id: Mapped[int] = mapped_column(ForeignKey("inventory_item.id"))
    qty_per_unit: Mapped[float] = mapped_column(Float)


# --------------------------------------------------------------------------- orders
class Order(TenantMixin, Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customer.id"), index=True)
    conversation_id: Mapped[Optional[int]] = mapped_column(ForeignKey("conversation.id"), nullable=True)
    source_channel: Mapped[str] = mapped_column(String(20), default="simulator")
    status: Mapped[str] = mapped_column(String(20), default="new", index=True)
    fulfilment: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)  # delivery|pickup|dine_in
    address: Mapped[str] = mapped_column(Text, default="")
    table_number: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    deadline: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True, index=True)
    payment_status: Mapped[str] = mapped_column(String(15), default="unpaid")  # unpaid|advance_paid|paid|cod
    amount_paid_paisa: Mapped[int] = mapped_column(Integer, default=0)
    total_paisa: Mapped[int] = mapped_column(Integer, default=0)
    cost_paisa: Mapped[int] = mapped_column(Integer, default=0)
    delivery_fee_paisa: Mapped[int] = mapped_column(Integer, default=0)
    notes: Mapped[str] = mapped_column(Text, default="")
    pack_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    confirmed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    customer: Mapped[Customer] = relationship(back_populates="orders")
    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order", cascade="all, delete-orphan", order_by="OrderItem.id"
    )
    events: Mapped[list["OrderEvent"]] = relationship(
        back_populates="order", cascade="all, delete-orphan", order_by="OrderEvent.id"
    )


class OrderItem(TenantMixin, Base):
    __tablename__ = "order_item"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("product.id"))
    variant: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    qty: Mapped[float] = mapped_column(Float, default=1)
    notes: Mapped[str] = mapped_column(Text, default="")
    unit_price_paisa: Mapped[int] = mapped_column(Integer, default=0)
    unit_cost_paisa: Mapped[int] = mapped_column(Integer, default=0)

    order: Mapped[Order] = relationship(back_populates="items")
    product: Mapped[Product] = relationship()


class OrderEvent(TenantMixin, Base):
    __tablename__ = "order_event"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    from_status: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    to_status: Mapped[str] = mapped_column(String(20))
    actor: Mapped[str] = mapped_column(String(10))  # bot|owner|system|customer
    note: Mapped[str] = mapped_column(Text, default="")
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    order: Mapped[Order] = relationship(back_populates="events")


# --------------------------------------------------------------------------- conversations
class Conversation(TenantMixin, Base):
    __tablename__ = "conversation"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customer.id"), index=True)
    channel: Mapped[str] = mapped_column(String(20), default="simulator")
    bot_paused: Mapped[bool] = mapped_column(Boolean, default=False)
    # awaiting_choice | set   (FR-BOT-19)
    language_state: Mapped[str] = mapped_column(String(20), default="unknown")
    # Bot dialogue state: {"stage": ..., "draft_order_id": ..., "asking": ..., ...}
    state: Mapped[dict] = mapped_column(JSON, default=dict)
    unread_count: Mapped[int] = mapped_column(Integer, default=0)
    last_message_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    customer: Mapped[Customer] = relationship()
    messages: Mapped[list["Message"]] = relationship(
        back_populates="conversation", order_by="Message.id", cascade="all, delete-orphan"
    )


class Message(TenantMixin, Base):
    __tablename__ = "message"
    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[int] = mapped_column(ForeignKey("conversation.id"), index=True)
    direction: Mapped[str] = mapped_column(String(3))  # in|out
    sender: Mapped[str] = mapped_column(String(10), default="customer")  # customer|bot|owner|system
    text: Mapped[str] = mapped_column(Text, default="")
    media_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    transcript: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    detected_language: Mapped[Optional[str]] = mapped_column(String(12), nullable=True)  # en|ur_roman|ur_script|mixed
    intent: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    extracted: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    parser: Mapped[Optional[str]] = mapped_column(String(12), nullable=True)  # rules|bedrock
    quick_replies: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    provider_message_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True, unique=True)
    delivery_status: Mapped[str] = mapped_column(String(12), default="sent")  # sent|logged|failed
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    conversation: Mapped[Conversation] = relationship(back_populates="messages")


# --------------------------------------------------------------------------- owner side
class Escalation(TenantMixin, Base):
    __tablename__ = "escalation"
    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[int] = mapped_column(ForeignKey("conversation.id"), index=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customer.id"))
    order_id: Mapped[Optional[int]] = mapped_column(ForeignKey("orders.id"), nullable=True)
    message_id: Mapped[Optional[int]] = mapped_column(ForeignKey("message.id"), nullable=True)
    # photo_request|discount_request|complaint|refund_request|unknown_item|low_confidence|unanswerable|order_change|other
    reason: Mapped[str] = mapped_column(String(30))
    summary: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(10), default="open")  # open|resolved
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class Approval(TenantMixin, Base):
    __tablename__ = "approval"
    id: Mapped[int] = mapped_column(primary_key=True)
    # customer_message|status_update|rider_assignment|discount|refund|cancellation|spend
    type: Mapped[str] = mapped_column(String(30))
    title: Mapped[str] = mapped_column(String(200), default="")
    # {"channel": ..., "to": ..., "customer_id": ..., "conversation_id": ..., "order_id": ..., "text": ...}
    drafted_payload: Mapped[dict] = mapped_column(JSON, default=dict)
    context: Mapped[dict] = mapped_column(JSON, default=dict)
    order_id: Mapped[Optional[int]] = mapped_column(ForeignKey("orders.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(12), default="pending")  # pending|approved|rejected|failed
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    decided_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    decided_by: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    note: Mapped[str] = mapped_column(Text, default="")
    execution_result: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Notification(TenantMixin, Base):
    __tablename__ = "notification"
    id: Mapped[int] = mapped_column(primary_key=True)
    # new_order|escalation|approval|low_stock|capacity|due_soon|daily_summary|unattended_table|info
    type: Mapped[str] = mapped_column(String(30))
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text, default="")
    link: Mapped[str] = mapped_column(String(200), default="")  # e.g. /orders/12, /approvals/3
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    owner_pinged: Mapped[bool] = mapped_column(Boolean, default=False)
    dedupe_key: Mapped[Optional[str]] = mapped_column(String(120), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class OwnerMessageLog(TenantMixin, Base):
    """Everything sent through the owner channel (FR-CH-6); in mock mode this is the 'WhatsApp'."""

    __tablename__ = "owner_message_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    to: Mapped[str] = mapped_column(String(40))
    kind: Mapped[str] = mapped_column(String(20), default="ping")  # ping|rider|summary
    text: Mapped[str] = mapped_column(Text)
    channel: Mapped[str] = mapped_column(String(20), default="mock")
    status: Mapped[str] = mapped_column(String(12), default="logged")
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class AuditLog(TenantMixin, Base):
    """Decision log for approvals and bot actions (FR-APP-5, NFR-OBS-2)."""

    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    actor: Mapped[str] = mapped_column(String(10))
    action: Mapped[str] = mapped_column(String(60))
    detail: Mapped[Any] = mapped_column(JSON, default=dict)
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
