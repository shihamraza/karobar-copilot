"""API contract (SI-6). Exported to docs/openapi.json. Change only with the team's agreement.

Money fields are integer paisa (`*_paisa`); divide by 100 for PKR display.
Datetimes are UTC ISO-8601 with offset; display them in Business.timezone.
"""
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Annotated, Any, Literal, Optional

from pydantic import model_validator, AfterValidator, BaseModel, ConfigDict, Field


def _as_utc(v: Optional[datetime]) -> Optional[datetime]:
    if v is not None and v.tzinfo is None:
        return v.replace(tzinfo=timezone.utc)
    return v


UTCDateTime = Annotated[datetime, AfterValidator(_as_utc)]

OrderStatus = Literal["new", "confirmed", "in_production", "ready", "out_for_delivery", "delivered", "cancelled"]
Fulfilment = Literal["delivery", "pickup", "dine_in"]
PaymentStatus = Literal["unpaid", "advance_paid", "paid", "cod"]
Channel = Literal["simulator", "whatsapp", "instagram", "walk_in", "waiter"]
BusinessType = Literal["general", "home_bakery", "restaurant"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --------------------------------------------------------------------------- auth
class LoginIn(BaseModel):
    pin: str = Field(min_length=3, max_length=12)
    role: Literal["owner", "staff"] = "owner"


class TokenOut(BaseModel):
    token: str
    role: str


# --------------------------------------------------------------------------- business / settings
class BusinessOut(ORM):
    id: int
    name: str
    type: BusinessType
    currency: str
    timezone: str
    supported_languages: list[str]
    default_language: str
    owner_language: str
    capacity_per_day: int
    capacity_per_slot: Optional[int]
    slot_minutes: int
    opening_hour: int
    closing_hour: int
    enabled_modules: list[str]
    auto_send_status_updates: bool
    advance_percent: int
    payment_instructions: str
    delivery_fee_paisa: int
    owner_contact: str
    rider_contact: str
    summary_time: str
    is_demo: bool


class BusinessUpdate(BaseModel):
    name: Optional[str] = None
    type: Optional[BusinessType] = None
    timezone: Optional[str] = None
    supported_languages: Optional[list[str]] = None
    default_language: Optional[str] = None
    owner_language: Optional[Literal["en", "ur_roman"]] = None
    capacity_per_day: Optional[int] = Field(default=None, ge=0)
    capacity_per_slot: Optional[int] = Field(default=None, ge=0)
    slot_minutes: Optional[int] = Field(default=None, ge=5)
    opening_hour: Optional[int] = Field(default=None, ge=0, le=23)
    closing_hour: Optional[int] = Field(default=None, ge=1, le=24)
    enabled_modules: Optional[list[str]] = None
    auto_send_status_updates: Optional[bool] = None
    advance_percent: Optional[int] = Field(default=None, ge=0, le=100)
    payment_instructions: Optional[str] = None
    delivery_fee_paisa: Optional[int] = Field(default=None, ge=0)
    owner_contact: Optional[str] = None
    rider_contact: Optional[str] = None
    summary_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")


# --------------------------------------------------------------------------- catalog
class Aliases(BaseModel):
    en: list[str] = []
    ur: list[str] = []  # Urdu script
    roman: list[str] = []  # Roman Urdu


class Variant(BaseModel):
    name: str
    price_delta_paisa: int = 0
    aliases: list[str] = []


class ProductIn(BaseModel):
    name: str
    aliases: Aliases = Aliases()
    category: str = ""
    price_paisa: int = Field(ge=0)
    cost_price_paisa: int = Field(default=0, ge=0)
    unit: str = "piece"
    variants: list[Variant] = []
    active: bool = True
    description: str = ""
    photo_uri: Optional[str] = None


class CatalogDraftOut(BaseModel):
    """FR-CAT-5: catalog drafted from a menu photo. Nothing is saved: the owner edits these and
    sends the ones to keep to POST /api/catalog/draft/save."""
    items: list[ProductIn]
    generated_by: Literal["bedrock", "mock", "failed"]
    source_uri: str
    note: str = ""


class CatalogDraftSaveIn(BaseModel):
    items: list[ProductIn] = Field(min_length=1, max_length=80)


class CatalogDraftSaveOut(BaseModel):
    created: list["ProductOut"]
    skipped: list[str]  # names that already exist (case-insensitive)


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    aliases: Optional[Aliases] = None
    category: Optional[str] = None
    price_paisa: Optional[int] = Field(default=None, ge=0)
    cost_price_paisa: Optional[int] = Field(default=None, ge=0)
    unit: Optional[str] = None
    variants: Optional[list[Variant]] = None
    active: Optional[bool] = None
    description: Optional[str] = None
    photo_uri: Optional[str] = None


class ProductOut(ORM):
    id: int
    name: str
    aliases: Aliases
    category: str
    price_paisa: int
    cost_price_paisa: int
    recipe_cost_paisa: Optional[int] = None
    unit: str
    variants: list[Variant]
    active: bool
    description: str
    photo_uri: Optional[str] = None
    is_demo: bool


# --------------------------------------------------------------------------- inventory
class InventoryItemIn(BaseModel):
    name: str
    quantity: float = 0
    unit: str = "kg"
    low_stock_threshold: float = 0
    reorder_quantity: float = 0
    cost_per_unit_paisa: int = 0


class InventoryItemUpdate(BaseModel):
    name: Optional[str] = None
    unit: Optional[str] = None
    low_stock_threshold: Optional[float] = None
    reorder_quantity: Optional[float] = None
    cost_per_unit_paisa: Optional[int] = None


class InventoryItemOut(ORM):
    id: int
    name: str
    quantity: float
    unit: str
    low_stock_threshold: float
    reorder_quantity: float
    cost_per_unit_paisa: int
    is_low: bool = False
    is_demo: bool


class StockAdjustIn(BaseModel):
    change: float
    reason: Literal["restock", "waste", "correction"]
    note: str = ""


class StockLogOut(ORM):
    id: int
    item_id: int
    change: float
    reason: str
    order_id: Optional[int]
    note: str
    at: UTCDateTime


class RecipeLineIn(BaseModel):
    product_id: int
    item_id: int
    qty_per_unit: float = Field(gt=0)


class RecipeLineOut(ORM):
    id: int
    product_id: int
    item_id: int
    qty_per_unit: float


class ShoppingListEntry(BaseModel):
    item_id: int
    name: str
    quantity: float
    unit: str
    suggested_quantity: float


class ShoppingListOut(BaseModel):
    items: list[ShoppingListEntry]
    whatsapp_text: str


class StockShortage(BaseModel):
    item_id: int
    name: str
    required: float
    available: float
    unit: str


# --------------------------------------------------------------------------- customers
class CustomerOut(ORM):
    id: int
    name: str
    phone_or_handle: str
    channel: str
    language_preference: str
    preferred_script: str
    notes: str
    outstanding_balance_paisa: int
    first_seen: UTCDateTime
    last_seen: UTCDateTime
    is_demo: bool
    order_count: int = 0
    total_spent_paisa: int = 0
    tags: list[str] = []  # repeat | vip | owes


class CustomerUpdate(BaseModel):
    name: Optional[str] = None
    notes: Optional[str] = None
    language_preference: Optional[Literal["en", "ur", "unset"]] = None
    preferred_script: Optional[Literal["latin", "urdu"]] = None


class CustomerCreate(BaseModel):
    name: str
    phone_or_handle: str
    channel: Channel = "simulator"
    language_preference: Literal["en", "ur", "unset"] = "unset"
    preferred_script: Literal["latin", "urdu"] = "latin"


# --------------------------------------------------------------------------- orders
class OrderItemIn(BaseModel):
    product_id: int
    variant: Optional[str] = None
    qty: float = Field(gt=0)
    notes: str = ""


class OrderItemOut(ORM):
    id: int
    product_id: int
    product_name: str = ""
    variant: Optional[str]
    qty: float
    notes: str
    unit_price_paisa: int
    unit_cost_paisa: int


class OrderEventOut(ORM):
    id: int
    from_status: Optional[str]
    to_status: str
    actor: str
    note: str
    at: UTCDateTime


class OrderCreate(BaseModel):
    """Manual order entry by the owner or waiter (FR-ORD-9, FR-PACK-3)."""

    customer_id: Optional[int] = None
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    source_channel: Channel = "walk_in"
    fulfilment: Fulfilment = "pickup"
    address: str = ""
    table_number: Optional[str] = None
    deadline: Optional[datetime] = None
    items: list[OrderItemIn] = Field(min_length=1)
    notes: str = ""
    pack_fields: dict[str, Any] = {}
    payment_status: PaymentStatus = "unpaid"
    amount_paid_paisa: int = 0
    confirm: bool = True  # owner-entered orders are confirmed immediately


class OrderUpdate(BaseModel):
    fulfilment: Optional[Fulfilment] = None
    address: Optional[str] = None
    table_number: Optional[str] = None
    deadline: Optional[datetime] = None
    notes: Optional[str] = None
    pack_fields: Optional[dict[str, Any]] = None
    items: Optional[list[OrderItemIn]] = None


class StatusChangeIn(BaseModel):
    to_status: OrderStatus
    note: str = ""


class PaymentUpdateIn(BaseModel):
    payment_status: PaymentStatus
    amount_paid_paisa: Optional[int] = Field(default=None, ge=0)


class OrderOut(ORM):
    id: int
    customer_id: int
    customer_name: str = ""
    conversation_id: Optional[int]
    source_channel: str
    status: OrderStatus
    fulfilment: Optional[str]
    address: str
    table_number: Optional[str]
    deadline: Optional[UTCDateTime]
    payment_status: PaymentStatus
    amount_paid_paisa: int
    total_paisa: int
    cost_paisa: int
    delivery_fee_paisa: int
    notes: str
    pack_fields: dict[str, Any]
    created_at: UTCDateTime
    confirmed_at: Optional[UTCDateTime]
    items: list[OrderItemOut] = []
    items_summary: str = ""
    is_overdue: bool = False
    is_due_soon: bool = False
    allowed_transitions: list[str] = []
    is_demo: bool


class OrderDetail(OrderOut):
    events: list[OrderEventOut] = []
    customer: Optional[CustomerOut] = None
    customer_order_history: list["OrderOut"] = []


class CustomerDetail(CustomerOut):
    orders: list[OrderOut] = []


# --------------------------------------------------------------------------- conversations
class MessageOut(ORM):
    id: int
    conversation_id: int
    direction: Literal["in", "out"]
    sender: str
    text: str
    media_url: Optional[str]
    transcript: Optional[str]
    detected_language: Optional[str]
    intent: Optional[str]
    extracted: Optional[dict[str, Any]]
    confidence: Optional[float]
    parser: Optional[str]
    quick_replies: Optional[list[str]]
    delivery_status: str
    media_kind: Optional[Literal["audio", "image", "file"]] = None
    media_view_url: Optional[str] = None  # signed link a browser <img>/<audio> can open (no login header)

    @model_validator(mode="after")
    def _media_links(self):
        if self.media_url and not self.media_view_url:
            from app.services.media_links import kind_of, view_url

            self.media_kind = kind_of(self.media_url, self.transcript)
            self.media_view_url = view_url(self.media_url)
        return self
    at: UTCDateTime


class ConversationOut(ORM):
    id: int
    customer_id: int
    customer_name: str = ""
    customer_handle: str = ""
    channel: str
    bot_paused: bool
    language_state: str
    language_preference: str = "unset"
    unread_count: int
    last_message_at: UTCDateTime
    last_message_text: str = ""
    has_open_escalation: bool = False
    stage: str = "idle"
    is_demo: bool


class ConversationDetail(ConversationOut):
    messages: list[MessageOut] = []
    state: dict[str, Any] = {}


class OwnerReplyIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class PauseIn(BaseModel):
    paused: bool


# --------------------------------------------------------------------------- simulator
class SimulatorSendIn(BaseModel):
    """Send a message as a customer (FR-CH-1). Use customer_id for a seeded customer, or
    phone_or_handle (+ optional name) to simulate a brand-new customer."""

    customer_id: Optional[int] = None
    phone_or_handle: Optional[str] = None
    name: Optional[str] = None
    text: str = Field(default="", max_length=2000)
    media_url: Optional[str] = None


class SimulatorSendOut(BaseModel):
    conversation_id: int
    customer_id: int
    inbound: MessageOut
    replies: list[MessageOut]


class SimulatorCustomer(BaseModel):
    id: int
    name: str
    phone_or_handle: str
    language_preference: str
    conversation_id: Optional[int]


# --------------------------------------------------------------------------- escalations / approvals / notifications
class EscalationOut(ORM):
    id: int
    conversation_id: int
    customer_id: int
    customer_name: str = ""
    order_id: Optional[int]
    message_id: Optional[int]
    reason: str
    summary: str
    status: Literal["open", "resolved"]
    created_at: UTCDateTime
    resolved_at: Optional[UTCDateTime]


class ApprovalOut(ORM):
    id: int
    type: str
    title: str
    drafted_payload: dict[str, Any]
    context: dict[str, Any]
    order_id: Optional[int]
    status: Literal["pending", "approved", "rejected", "failed"]
    created_at: UTCDateTime
    decided_at: Optional[UTCDateTime]
    decided_by: Optional[str]
    note: str
    execution_result: Optional[dict[str, Any]]

    @model_validator(mode="after")
    def _screenshot_link(self):  # FR-PAY-1: let the dashboard show the payment screenshot
        shot = (self.context or {}).get("screenshot")
        if shot and "screenshot_view_url" not in self.context:
            from app.services.media_links import view_url

            self.context = {**self.context, "screenshot_view_url": view_url(shot)}
        return self


class ApproveIn(BaseModel):
    """Approve, or Edit-then-approve when `edited_text` is given (FR-APP-4)."""

    edited_text: Optional[str] = Field(default=None, max_length=2000)
    note: str = ""


class RejectIn(BaseModel):
    note: str = ""


class NotificationOut(ORM):
    id: int
    type: str
    title: str
    body: str
    link: str
    read: bool
    owner_pinged: bool
    created_at: UTCDateTime


class UnreadCountOut(BaseModel):
    notifications: int
    approvals_pending: int
    escalations_open: int
    conversations_unread: int


class OwnerMessageOut(ORM):
    id: int
    to: str
    kind: str
    text: str
    channel: str
    status: str
    at: UTCDateTime


# --------------------------------------------------------------------------- finance / dashboard (workstream C fills logic)
class FinancePoint(BaseModel):
    period: str  # "2026-12-11" | "2026-W50" | "2026-12"
    revenue_paisa: int
    cost_paisa: int
    profit_paisa: int
    orders: int


class FinanceOut(BaseModel):
    granularity: Literal["day", "week", "month"]
    points: list[FinancePoint]
    total_revenue_paisa: int
    total_profit_paisa: int
    total_outstanding_paisa: int


class DebtorOut(BaseModel):
    customer_id: int
    customer_name: str
    amount_paisa: int
    oldest_unpaid_days: int
    order_ids: list[int]


class ProductProfitOut(BaseModel):
    product_id: int
    name: str
    qty: float
    revenue_paisa: int
    profit_paisa: int


class TopProduct(BaseModel):
    product_id: int
    name: str
    qty: float
    revenue_paisa: int


class DashboardOut(BaseModel):
    start: date
    end: date
    revenue_profit: list[FinancePoint]
    top_products: list[TopProduct]
    orders_by_hour: list[int]  # 24 entries, business timezone
    orders_by_weekday: list[int]  # 7 entries, Monday=0
    new_customers: int
    repeat_customers: int
    average_order_value_paisa: int
    total_orders: int
    has_demo_data: bool


class SeasonalWeek(BaseModel):
    week: str
    start: date
    orders: int
    revenue_paisa: int


class WeekdayPattern(BaseModel):
    weekday: str
    avg_orders: float
    vs_average_pct: float


class SpikeDay(BaseModel):
    date: date
    orders: int
    times_normal: float


class SeasonalOut(BaseModel):
    """FR-BI-7: seasonal demand where the data supports it (enough_data=false otherwise, with a note)."""
    enough_data: bool
    days_of_data: int
    note: str
    weekly: list[SeasonalWeek]
    weekday_pattern: list[WeekdayPattern]
    spike_days: list[SpikeDay]


class InsightsOut(BaseModel):
    text: str
    generated_by: Literal["bedrock", "mock", "rules"]
    aggregates: dict[str, Any]


class CapacityDay(BaseModel):
    date: date
    booked: int
    capacity: int
    percent: float
    level: Literal["ok", "warning", "full"]


class AtRiskOrder(BaseModel):
    """FR-SCH-7: an order whose deadline cannot be met given capacity."""
    order_id: int
    deadline: datetime
    reason: str


class ProductionGroup(BaseModel):
    product_id: int
    product_name: str
    window_end: UTCDateTime
    qty: float
    unit: str
    order_ids: list[int]
    label: str  # "12 cakes by 4:00 PM"


class SummaryOut(BaseModel):
    text: str
    sent: bool


class DemoResetIn(BaseModel):
    preset: Literal["home_bakery", "restaurant", "general"] = "home_bakery"
    days: int = Field(default=60, ge=0, le=120)


class HealthOut(BaseModel):
    status: str
    aws_mock: bool
    whatsapp_enabled: bool
    whatsapp_mock: bool
    bedrock_available: bool
    business_type: Optional[str]
    version: str


class MediaUploadOut(BaseModel):
    """Result of POST /api/media: a stored S3 (or mock-local) URI to attach as media_url."""
    uri: str
    content_type: str


OrderDetail.model_rebuild()
CustomerDetail.model_rebuild()
CatalogDraftSaveOut.model_rebuild()
