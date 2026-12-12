"""Clean-sheet reset for new sign-ups: business row only, no demo data."""
from sqlalchemy import func, select

from app.db import SessionLocal
from app.models import Business, Customer, InventoryItem, Order, Product
from app.seed.seed import reset_clean


def test_clean_reset_leaves_an_empty_business_of_that_type():
    out = reset_clean("restaurant", "New Dhaba (Demo)")
    assert out["clean"] is True
    with SessionLocal() as db:
        biz = db.get(Business, 1)
        assert (biz.name, biz.type) == ("New Dhaba (Demo)", "restaurant")
        for model in (Product, InventoryItem, Customer, Order):
            assert db.scalar(select(func.count()).select_from(model)) == 0
