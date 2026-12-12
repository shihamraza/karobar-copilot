"""Products, recipes (FR-CAT-1, FR-CAT-2) and inventory (FR-INV-1..8). Inventory logic: workstream C."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import schemas as S
from app.db import get_db
from app.deps import require_owner, require_staff
from app.models import InventoryItem, Product, RecipeLine, StockLog
from app.serializers import product_out
from app.services import inventory
from app.services.common import get_business

router = APIRouter(prefix="/api", tags=["catalog"])


# ------------------------------------------------------------------ products
@router.get("/products", response_model=list[S.ProductOut], dependencies=[Depends(require_staff)])
def list_products(include_inactive: bool = False, db: Session = Depends(get_db)):
    stmt = select(Product).order_by(Product.category, Product.name)
    if not include_inactive:
        stmt = stmt.where(Product.active.is_(True))
    return [product_out(p, db) for p in db.scalars(stmt)]


@router.post("/products", response_model=S.ProductOut, dependencies=[Depends(require_owner)])
def create_product(body: S.ProductIn, db: Session = Depends(get_db)):
    p = Product(**body.model_dump(), business_id=get_business(db).id)
    db.add(p)
    db.commit()
    return product_out(p, db)


@router.patch("/products/{product_id}", response_model=S.ProductOut, dependencies=[Depends(require_owner)])
def update_product(product_id: int, body: S.ProductUpdate, db: Session = Depends(get_db)):
    p = db.get(Product, product_id)
    if p is None:
        raise HTTPException(404, "Product not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(p, k, v)
    db.commit()
    return product_out(p, db)


@router.get("/products/{product_id}/recipe", response_model=list[S.RecipeLineOut], dependencies=[Depends(require_owner)])
def get_recipe(product_id: int, db: Session = Depends(get_db)):
    return list(db.scalars(select(RecipeLine).where(RecipeLine.product_id == product_id)))


@router.post("/recipes", response_model=S.RecipeLineOut, dependencies=[Depends(require_owner)])
def add_recipe_line(body: S.RecipeLineIn, db: Session = Depends(get_db)):
    ln = RecipeLine(**body.model_dump(), business_id=get_business(db).id)
    db.add(ln)
    db.commit()
    return ln


@router.delete("/recipes/{line_id}", dependencies=[Depends(require_owner)])
def delete_recipe_line(line_id: int, db: Session = Depends(get_db)):
    ln = db.get(RecipeLine, line_id)
    if ln:
        db.delete(ln)
        db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ inventory
def _item_out(i: InventoryItem) -> S.InventoryItemOut:
    return S.InventoryItemOut.model_validate(i).model_copy(
        update={"is_low": i.low_stock_threshold > 0 and i.quantity <= i.low_stock_threshold})


@router.get("/inventory", response_model=list[S.InventoryItemOut], dependencies=[Depends(require_owner)])
def list_inventory(db: Session = Depends(get_db)):
    return [_item_out(i) for i in db.scalars(select(InventoryItem).order_by(InventoryItem.name))]


@router.post("/inventory", response_model=S.InventoryItemOut, dependencies=[Depends(require_owner)])
def create_item(body: S.InventoryItemIn, db: Session = Depends(get_db)):
    i = InventoryItem(**body.model_dump(), business_id=get_business(db).id)
    db.add(i)
    db.commit()
    return _item_out(i)


@router.patch("/inventory/{item_id}", response_model=S.InventoryItemOut, dependencies=[Depends(require_owner)])
def update_item(item_id: int, body: S.InventoryItemUpdate, db: Session = Depends(get_db)):
    i = db.get(InventoryItem, item_id)
    if i is None:
        raise HTTPException(404, "Item not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(i, k, v)
    db.commit()
    return _item_out(i)


@router.post("/inventory/{item_id}/adjust", response_model=S.InventoryItemOut, dependencies=[Depends(require_owner)])
def adjust_item(item_id: int, body: S.StockAdjustIn, db: Session = Depends(get_db)):
    """Manual restock / waste / correction, logged with reason (FR-INV-4)."""
    i = db.get(InventoryItem, item_id)
    if i is None:
        raise HTTPException(404, "Item not found")
    inventory.adjust(db, i, body.change, body.reason, body.note)
    db.commit()
    return _item_out(i)


@router.get("/inventory/logs", response_model=list[S.StockLogOut], dependencies=[Depends(require_owner)])
def stock_logs(item_id: int | None = None, limit: int = 200, db: Session = Depends(get_db)):
    stmt = select(StockLog).order_by(StockLog.id.desc()).limit(min(limit, 1000))
    if item_id:
        stmt = stmt.where(StockLog.item_id == item_id)
    return list(db.scalars(stmt))


@router.get("/inventory/shopping-list", response_model=S.ShoppingListOut, dependencies=[Depends(require_owner)])
def get_shopping_list(db: Session = Depends(get_db)):
    """Low-stock items with suggested quantities + WhatsApp-ready text. Never buys (FR-INV-6, FR-INV-7)."""
    rows, text = inventory.shopping_list(db)
    return S.ShoppingListOut(items=[S.ShoppingListEntry(**r) for r in rows], whatsapp_text=text)


@router.get("/inventory/shortages", response_model=list[S.StockShortage], dependencies=[Depends(require_owner)])
def shortages(db: Session = Depends(get_db)):
    """FR-INV-8: items that confirmed (not yet made) orders need more of than is on hand."""
    return [S.StockShortage(**r) for r in inventory.shortages(db)]
