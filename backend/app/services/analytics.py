"""Finance, dashboard, insights, production schedule and daily summary (FR-FIN, FR-BI, FR-SCH-2,
FR-SUM). Owner: workstream C. Pure-ish computation used by routers/analytics.py and jobs/extra.py.

Conventions (shared with the rest of the app):
- Money is integer paisa; revenue = Order.total_paisa, cost = Order.cost_paisa, profit = the two
  subtracted. Only committed orders count (confirmed..delivered); `new` drafts and `cancelled`
  orders are excluded (REVENUE_STATUSES).
- Orders are bucketed by their business-local `created_at` date, matching how history.py lays
  out the seeded 60 days, so every view agrees on which day an order belongs to.
"""
from __future__ import annotations

from collections import OrderedDict, defaultdict
from datetime import date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.aws.bedrock import get_bedrock
from app.models import Business, Customer, Order, OrderItem, Product
from app.services import inventory, orders as order_svc
from app.services.common import get_business, local_now, rupees, to_local, to_utc_naive, tz

REVENUE_STATUSES = order_svc.STOCK_DEDUCTED  # confirmed, in_production, ready, out_for_delivery, delivered
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


# --------------------------------------------------------------------------- range helpers
def _range_bounds_utc(biz: Business, start: date, end: date) -> tuple[datetime, datetime]:
    """[start 00:00, end+1 00:00) in local time, as naive-UTC bounds for created_at."""
    zone = tz(biz)
    lo = to_utc_naive(datetime(start.year, start.month, start.day, tzinfo=zone), biz)
    hi = to_utc_naive(datetime(end.year, end.month, end.day, tzinfo=zone) + timedelta(days=1), biz)
    return lo, hi


def _committed_in_range(db: Session, biz: Business, start: date, end: date) -> list[Order]:
    lo, hi = _range_bounds_utc(biz, start, end)
    stmt = (select(Order).where(Order.status.in_(REVENUE_STATUSES), Order.created_at >= lo,
                                Order.created_at < hi).options(selectinload(Order.items)))
    return list(db.scalars(stmt))


def _period_key(d: date, granularity: str) -> str:
    if granularity == "week":
        y, w, _ = d.isocalendar()
        return f"{y}-W{w:02d}"
    if granularity == "month":
        return f"{d.year}-{d.month:02d}"
    return d.isoformat()


def _default_range(biz: Business, start: date | None, end: date | None, span_days: int = 59) -> tuple[date, date]:
    end = end or local_now(biz).date()
    start = start or end - timedelta(days=span_days)
    return start, end


# --------------------------------------------------------------------------- finance (FR-FIN-1/2)
def finance(db: Session, granularity: str = "day", start: date | None = None, end: date | None = None) -> dict:
    biz = get_business(db)
    start, end = _default_range(biz, start, end)

    buckets: "OrderedDict[str, dict]" = OrderedDict()
    d = start
    while d <= end:  # zero-fill every period so charts have no gaps
        buckets.setdefault(_period_key(d, granularity), {"revenue_paisa": 0, "cost_paisa": 0, "orders": 0})
        d += timedelta(days=1)

    for o in _committed_in_range(db, biz, start, end):
        key = _period_key(to_local(o.created_at, biz).date(), granularity)
        b = buckets.setdefault(key, {"revenue_paisa": 0, "cost_paisa": 0, "orders": 0})
        b["revenue_paisa"] += o.total_paisa
        b["cost_paisa"] += o.cost_paisa
        b["orders"] += 1

    points = [{"period": k, "revenue_paisa": v["revenue_paisa"], "cost_paisa": v["cost_paisa"],
               "profit_paisa": v["revenue_paisa"] - v["cost_paisa"], "orders": v["orders"]}
              for k, v in buckets.items()]
    total_rev = sum(p["revenue_paisa"] for p in points)
    total_profit = sum(p["profit_paisa"] for p in points)
    total_out = db.scalar(select(func.coalesce(func.sum(Customer.outstanding_balance_paisa), 0))) or 0
    return {"granularity": granularity, "points": points, "total_revenue_paisa": total_rev,
            "total_profit_paisa": total_profit, "total_outstanding_paisa": int(total_out)}


# --------------------------------------------------------------------------- debtors (FR-FIN-4)
def debtors(db: Session) -> list[dict]:
    biz = get_business(db)
    today = local_now(biz).date()
    out = []
    for c in db.scalars(select(Customer).where(Customer.outstanding_balance_paisa > 0)):
        rows = db.scalars(select(Order).where(Order.customer_id == c.id, Order.status.in_(REVENUE_STATUSES)))
        unpaid = [o for o in rows if (o.total_paisa - o.amount_paid_paisa) > 0
                  and (o.payment_status != "cod" or o.status == "delivered")]
        if not unpaid:
            continue
        oldest = min(to_local(o.created_at, biz).date() for o in unpaid)
        out.append({"customer_id": c.id, "customer_name": c.name, "amount_paisa": c.outstanding_balance_paisa,
                    "oldest_unpaid_days": (today - oldest).days, "order_ids": sorted(o.id for o in unpaid)})
    out.sort(key=lambda r: r["amount_paisa"], reverse=True)
    return out


# --------------------------------------------------------------------------- product profit (FR-FIN-5)
def product_profit(db: Session, start: date | None = None, end: date | None = None) -> list[dict]:
    biz = get_business(db)
    start, end = _default_range(biz, start, end)
    names = {p.id: p.name for p in db.scalars(select(Product))}
    agg: dict[int, dict] = defaultdict(lambda: {"qty": 0.0, "revenue_paisa": 0, "profit_paisa": 0})
    for o in _committed_in_range(db, biz, start, end):
        for it in o.items:
            a = agg[it.product_id]
            a["qty"] += it.qty
            a["revenue_paisa"] += int(round(it.unit_price_paisa * it.qty))
            a["profit_paisa"] += int(round((it.unit_price_paisa - it.unit_cost_paisa) * it.qty))
    out = [{"product_id": pid, "name": names.get(pid, f"#{pid}"), **a} for pid, a in agg.items()]
    out.sort(key=lambda r: r["profit_paisa"], reverse=True)
    return out


# --------------------------------------------------------------------------- dashboard (FR-BI-1..5,8)
def dashboard(db: Session, start: date | None = None, end: date | None = None) -> dict:
    biz = get_business(db)
    start, end = _default_range(biz, start, end)
    orders = _committed_in_range(db, biz, start, end)
    names = {p.id: (p.name, p.unit) for p in db.scalars(select(Product))}

    by_hour = [0] * 24
    by_weekday = [0] * 7
    prod_agg: dict[int, dict] = defaultdict(lambda: {"qty": 0.0, "revenue_paisa": 0})
    total_rev = 0
    for o in orders:
        local = to_local(o.created_at, biz)
        by_hour[local.hour] += 1
        by_weekday[local.weekday()] += 1
        total_rev += o.total_paisa
        for it in o.items:
            prod_agg[it.product_id]["qty"] += it.qty
            prod_agg[it.product_id]["revenue_paisa"] += int(round(it.unit_price_paisa * it.qty))

    top = sorted(prod_agg.items(), key=lambda kv: kv[1]["revenue_paisa"], reverse=True)[:8]
    top_products = [{"product_id": pid, "name": names.get(pid, ("?", ""))[0], "qty": v["qty"],
                     "revenue_paisa": v["revenue_paisa"]} for pid, v in top]

    # new vs repeat: a customer is "new" if their first-ever committed order falls in the range.
    firsts = dict(db.execute(select(Order.customer_id, func.min(Order.created_at))
                             .where(Order.status.in_(REVENUE_STATUSES)).group_by(Order.customer_id)).all())
    active = {o.customer_id for o in orders}
    new_customers = sum(1 for cid in active if cid in firsts and start <= to_local(firsts[cid], biz).date() <= end)
    repeat_customers = len(active) - new_customers

    total_orders = len(orders)
    aov = total_rev // total_orders if total_orders else 0
    has_demo = db.scalar(select(Order.id).where(Order.is_demo.is_(True)).limit(1)) is not None or biz.is_demo

    fin = finance(db, "day", start, end)
    return {"start": start, "end": end, "revenue_profit": fin["points"], "top_products": top_products,
            "orders_by_hour": by_hour, "orders_by_weekday": by_weekday, "new_customers": new_customers,
            "repeat_customers": repeat_customers, "average_order_value_paisa": aov,
            "total_orders": total_orders, "has_demo_data": bool(has_demo)}


# --------------------------------------------------------------------------- seasonal (FR-BI-7)
_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def seasonal(db: Session, days: int = 180) -> dict:
    """FR-BI-7 [C]: seasonal demand *where the data supports it*. Weekly totals, the weekday pattern
    vs the average day, and spike days (well above the usual level for that weekday, e.g. an Eid rush). Needs >= 28 days of
    history, otherwise `enough_data` is false and `note` says why. Figures are computed, never guessed."""
    biz = get_business(db)
    today = local_now(biz).date()
    orders = _committed_in_range(db, biz, today - timedelta(days=days - 1), today)
    per_day: dict[date, list[int]] = defaultdict(lambda: [0, 0])
    for o in orders:
        d = to_local(o.created_at, biz).date()
        per_day[d][0] += 1
        per_day[d][1] += o.total_paisa
    if not per_day:
        return {"enough_data": False, "days_of_data": 0, "note": "No orders yet.", "weekly": [],
                "weekday_pattern": [], "spike_days": []}
    first = min(per_day)
    span = (today - first).days + 1
    if span < 28:
        return {"enough_data": False, "days_of_data": span, "weekly": [], "weekday_pattern": [], "spike_days": [],
                "note": f"Only {span} days of orders; seasonal patterns need at least 4 weeks."}
    all_days = [first + timedelta(days=i) for i in range(span)]
    counts = [per_day[d][0] if d in per_day else 0 for d in all_days]
    mean = sum(counts) / len(counts)
    std = (sum((c - mean) ** 2 for c in counts) / len(counts)) ** 0.5
    weekly: OrderedDict[str, dict] = OrderedDict()
    for d in all_days:
        k = _period_key(d, "week")
        w = weekly.setdefault(k, {"week": k, "start": d, "orders": 0, "revenue_paisa": 0})
        if d in per_day:
            w["orders"] += per_day[d][0]
            w["revenue_paisa"] += per_day[d][1]
    wd_tot, wd_n = [0] * 7, [0] * 7
    for d, c in zip(all_days, counts):
        wd_tot[d.weekday()] += c
        wd_n[d.weekday()] += 1
    pattern = []
    for i in range(7):
        avg = wd_tot[i] / wd_n[i] if wd_n[i] else 0
        pattern.append({"weekday": _WEEKDAYS[i], "avg_orders": round(avg, 1),
                        "vs_average_pct": round((avg - mean) / mean * 100, 1) if mean else 0.0})
    # spikes vs the usual level for *that weekday* (weekends are normally busy, so they aren't spikes)
    wd_avg = [wd_tot[i] / wd_n[i] if wd_n[i] else 0 for i in range(7)]
    resid = [c - wd_avg[d.weekday()] for d, c in zip(all_days, counts)]
    r_std = (sum(r * r for r in resid) / len(resid)) ** 0.5
    spikes = [{"date": d, "orders": c, "times_normal": round(c / wd_avg[d.weekday()], 1)}
              for d, c, r in zip(all_days, counts, resid)
              if r_std and wd_avg[d.weekday()] and r > 2 * r_std and c >= 1.5 * wd_avg[d.weekday()]]
    busiest = max(pattern, key=lambda p: p["avg_orders"])
    note = f"{busiest['weekday']} is the busiest day ({busiest['vs_average_pct']:+.0f}% vs an average day)."
    if spikes:
        note += f" {len(spikes)} spike day(s), up to {max(x['times_normal'] for x in spikes)}x normal."
    return {"enough_data": True, "days_of_data": span, "note": note, "weekly": list(weekly.values()),
            "weekday_pattern": pattern, "spike_days": spikes}


# --------------------------------------------------------------------------- insights (FR-BI-6)
def _aggregates(db: Session, biz: Business) -> dict:
    today = local_now(biz).date()
    cur_start = today - timedelta(days=29)
    prev_end = cur_start - timedelta(days=1)
    prev_start = prev_end - timedelta(days=29)
    cur = _committed_in_range(db, biz, cur_start, today)
    prev = _committed_in_range(db, biz, prev_start, prev_end)

    rev_cur = sum(o.total_paisa for o in cur)
    rev_prev = sum(o.total_paisa for o in prev)
    profit_cur = sum(o.total_paisa - o.cost_paisa for o in cur)
    change_pct = round((rev_cur - rev_prev) / rev_prev * 100, 1) if rev_prev else None

    by_weekday = [0] * 7
    prod_rev: dict[int, int] = defaultdict(int)
    for o in cur:
        by_weekday[to_local(o.created_at, biz).weekday()] += 1
        for it in o.items:
            prod_rev[it.product_id] += int(round(it.unit_price_paisa * it.qty))
    top_pid = max(prod_rev, key=prod_rev.get) if prod_rev else None
    top_name = db.get(Product, top_pid).name if top_pid else None
    busiest = WEEKDAYS[by_weekday.index(max(by_weekday))] if any(by_weekday) else None

    debt = debtors(db)
    outstanding = db.scalar(select(func.coalesce(func.sum(Customer.outstanding_balance_paisa), 0))) or 0
    return {
        "window_days": 30, "orders_last_30": len(cur), "orders_prev_30": len(prev),
        "revenue_last_30_paisa": rev_cur, "revenue_prev_30_paisa": rev_prev,
        "profit_last_30_paisa": profit_cur, "revenue_change_pct": change_pct,
        "top_product": top_name, "busiest_weekday": busiest,
        "outstanding_paisa": int(outstanding), "debtor_count": len(debt),
    }


def _rules_insight(a: dict) -> str:
    lines = []
    if a["revenue_change_pct"] is not None:
        arrow = "up" if a["revenue_change_pct"] >= 0 else "down"
        lines.append(f"Revenue {rupees(a['revenue_last_30_paisa'])} in the last 30 days, "
                     f"{arrow} {abs(a['revenue_change_pct'])}% vs the previous 30.")
    else:
        lines.append(f"Revenue {rupees(a['revenue_last_30_paisa'])} in the last 30 days.")
    lines.append(f"Profit {rupees(a['profit_last_30_paisa'])} from {a['orders_last_30']} orders.")
    if a["top_product"]:
        lines.append(f"Top seller: {a['top_product']}.")
    if a["busiest_weekday"]:
        lines.append(f"Busiest day: {a['busiest_weekday']}.")
    if a["debtor_count"]:
        lines.append(f"Outstanding udhaar: {rupees(a['outstanding_paisa'])} across {a['debtor_count']} customers.")
    return " ".join(lines)


def insights(db: Session) -> dict:
    biz = get_business(db)
    aggs = _aggregates(db, biz)
    bullets = get_bedrock().insights(aggs)  # None in mock mode or on any failure (FR-BI-6, NFR-REL-2)
    if bullets:
        return {"text": " ".join(bullets), "generated_by": "bedrock", "aggregates": aggs}
    return {"text": _rules_insight(aggs), "generated_by": "rules", "aggregates": aggs}


# --------------------------------------------------------------------------- production schedule (FR-SCH-2)
def production(db: Session, day: date | None = None) -> list[dict]:
    biz = get_business(db)
    day = day or local_now(biz).date()
    lo, hi = _range_bounds_utc(biz, day, day)
    stmt = (select(Order).where(Order.status.in_(("confirmed", "in_production")), Order.deadline.is_not(None),
                                Order.deadline >= lo, Order.deadline < hi).options(selectinload(Order.items)))
    names = {p.id: (p.name, p.unit) for p in db.scalars(select(Product))}

    # group by (product, hour window of the deadline)
    groups: dict[tuple[int, datetime], dict] = {}
    for o in db.scalars(stmt):
        window = to_local(o.deadline, biz).replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
        for it in o.items:
            k = (it.product_id, window)
            g = groups.setdefault(k, {"qty": 0.0, "order_ids": set()})
            g["qty"] += it.qty
            g["order_ids"].add(o.id)

    out = []
    for (pid, window_local), g in sorted(groups.items(), key=lambda kv: (kv[0][1], kv[0][0])):
        name, unit = names.get(pid, (f"#{pid}", "piece"))
        qty = g["qty"]
        qty_str = str(int(qty)) if float(qty).is_integer() else f"{qty:g}"
        noun = name if unit in ("kg", "litre") else _pluralize(name, qty)
        out.append({"product_id": pid, "product_name": name,
                    "window_end": to_utc_naive(window_local, biz),
                    "qty": qty, "unit": unit, "order_ids": sorted(g["order_ids"]),
                    "label": f"{qty_str} {noun} by {window_local.strftime('%I:%M %p').lstrip('0')}"})  # %-I fails on Windows
    return out


def _pluralize(name: str, qty: float) -> str:
    if qty == 1:
        return name
    return name + ("es" if name.endswith(("s", "x", "z", "ch", "sh")) else "s")


# --------------------------------------------------------------------------- daily summary (FR-SUM-1)
def summary_text(db: Session) -> str:
    from app.models import Escalation  # local import: avoids a cycle

    biz = get_business(db)
    today = local_now(biz).date()
    tomorrow = today + timedelta(days=1)
    lo, hi = _range_bounds_utc(biz, today, today)

    todays = list(db.scalars(select(Order).where(Order.status.in_(REVENUE_STATUSES),
                                                  Order.created_at >= lo, Order.created_at < hi)))
    revenue = sum(o.total_paisa for o in todays)
    profit = sum(o.total_paisa - o.cost_paisa for o in todays)
    pending = db.scalar(select(func.count(Order.id)).where(
        Order.status.in_(("confirmed", "in_production", "ready", "out_for_delivery")))) or 0
    low = inventory.low_stock_items(db)
    open_esc = db.scalar(select(func.count(Escalation.id)).where(Escalation.status == "open")) or 0
    t_lo, t_hi = _range_bounds_utc(biz, tomorrow, tomorrow)
    tomorrow_due = db.scalar(select(func.count(Order.id)).where(
        Order.status.in_(("confirmed", "in_production", "ready")), Order.deadline >= t_lo,
        Order.deadline < t_hi)) or 0

    lines = [
        f"🧾 Daily summary — {today:%a %d %b}",
        f"Orders today: {len(todays)} · Revenue {rupees(revenue)} · Profit {rupees(profit)}",
        f"Pending (not delivered): {pending}",
        f"Open escalations: {open_esc}",
        f"Due tomorrow: {tomorrow_due}",
    ]
    if low:
        names = ", ".join(i.name for i in low)
        lines.append(f"Low stock: {names}")
    else:
        lines.append("Low stock: none")
    return "\n".join(lines)
