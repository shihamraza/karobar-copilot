"""ORM -> API schema helpers that add computed fields."""
from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import schemas as S
from app.models import Conversation, Customer, Escalation, Message, Order, Product
from app.services import inventory
from app.services import orders as order_svc


def order_out(o: Order, detail: bool = False, db: Session | None = None) -> S.OrderOut:
    overdue, due_soon = order_svc.flags(o)
    items = [
        S.OrderItemOut.model_validate(i).model_copy(update={"product_name": i.product.name if i.product else ""})
        for i in o.items
    ]
    base = dict(
        S.OrderOut.model_validate(o, from_attributes=True).model_dump(exclude={"items"}),
        customer_name=o.customer.name if o.customer else "",
        items=items,
        items_summary=order_svc.items_summary(o),
        is_overdue=overdue,
        is_due_soon=due_soon,
        allowed_transitions=order_svc.allowed_transitions(o),
    )
    if not detail:
        return S.OrderOut(**base)
    history = []
    if db is not None:
        history = [order_out(x) for x in db.scalars(
            select(Order).where(Order.customer_id == o.customer_id, Order.id != o.id).order_by(Order.created_at.desc()).limit(10))]
    return S.OrderDetail(
        **base,
        events=[S.OrderEventOut.model_validate(e) for e in o.events],
        customer=customer_out(o.customer, db) if o.customer else None,
        customer_order_history=history,
    )


def customer_out(c: Customer, db: Session | None = None) -> S.CustomerOut:
    count, spent = 0, 0
    if db is not None:
        row = db.execute(
            select(func.count(Order.id), func.coalesce(func.sum(Order.total_paisa), 0)).where(
                Order.customer_id == c.id, Order.status.in_(order_svc.STOCK_DEDUCTED))
        ).one()
        count, spent = int(row[0]), int(row[1])
    tags = []
    if count >= 2:
        tags.append("repeat")
    if count >= 5 or spent >= 20000_00:
        tags.append("vip")
    if c.outstanding_balance_paisa > 0:
        tags.append("owes")
    return S.CustomerOut.model_validate(c).model_copy(update={"order_count": count, "total_spent_paisa": spent, "tags": tags})


def product_out(p: Product, db: Session) -> S.ProductOut:
    return S.ProductOut.model_validate(p).model_copy(update={"recipe_cost_paisa": inventory.recipe_cost_paisa(db, p.id)})


def conversation_out(c: Conversation, db: Session, detail: bool = False) -> S.ConversationOut:
    last = db.scalar(select(Message).where(Message.conversation_id == c.id).order_by(Message.id.desc()).limit(1))
    esc = db.scalar(select(func.count(Escalation.id)).where(Escalation.conversation_id == c.id, Escalation.status == "open"))
    base = dict(
        S.ConversationOut.model_validate(c).model_dump(),
        customer_name=c.customer.name if c.customer else "",
        customer_handle=c.customer.phone_or_handle if c.customer else "",
        language_preference=c.customer.language_preference if c.customer else "unset",
        last_message_text=(last.text or last.transcript or "")[:140] if last else "",
        has_open_escalation=bool(esc),
        stage=(c.state or {}).get("stage", "idle"),
    )
    if not detail:
        return S.ConversationOut(**base)
    return S.ConversationDetail(**base, messages=[S.MessageOut.model_validate(m) for m in c.messages], state=c.state or {})
