"""Products, recipes (FR-CAT-1, FR-CAT-2) and inventory (FR-INV-1..8). Inventory logic: workstream C."""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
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


_UNITS = {"piece", "kg", "plate", "cup", "litre", "dozen", "bottle", "box"}
_MOCK_DRAFT = [("Chicken Biryani", 450, "plate", "Rice", "chicken biryani"), ("Chicken Karahi (half)", 1300, "piece", "Karahi", "karahi"),
               ("Naan", 40, "piece", "Bread", "naan"), ("Chai", 80, "cup", "Drinks", "chaye")]


@router.post("/catalog/draft-from-photo", response_model=S.CatalogDraftOut, dependencies=[Depends(require_owner)])
async def draft_from_photo(file: UploadFile = File(...)):
    """FR-CAT-5 [C]: upload a menu/price-list photo (JPEG/PNG/WebP, <= 10 MB). It is stored in S3 and a
    Bedrock vision model drafts catalog items. Nothing is saved until the owner reviews and calls
    POST /api/catalog/draft/save. Mock mode returns a fixed sample draft (generated_by='mock')."""
    from app.aws import s3
    from app.aws.bedrock import get_bedrock

    ct = (file.content_type or "").lower().split(";")[0].strip()
    fmt = {"image/jpeg": "jpeg", "image/jpg": "jpeg", "image/png": "png", "image/webp": "webp"}.get(ct)
    if not fmt:
        raise HTTPException(415, "Upload a JPEG, PNG or WebP photo of the menu")
    data = await file.read()
    if not data:
        raise HTTPException(422, "Empty file")
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "File too large (max 10 MB)")
    uri = s3.put_bytes(data, "menus", "jpg" if fmt == "jpeg" else fmt, ct)
    br = get_bedrock()
    if not br.available:
        items = [S.ProductIn(name=n, price_paisa=p * 100, unit=u, category=c, aliases=S.Aliases(roman=[a]))
                 for n, p, u, c, a in _MOCK_DRAFT]
        return S.CatalogDraftOut(items=items, generated_by="mock", source_uri=uri,
                                 note="Mock mode: sample draft, not read from your photo.")
    out = br.draft_catalog(data, fmt)
    if out is None:
        return S.CatalogDraftOut(items=[], generated_by="failed", source_uri=uri,
                                 note="Couldn't read the menu. Try a sharper, well-lit photo, or add products by hand.")
    items = [S.ProductIn(name=i.name.strip(), price_paisa=int(round(i.price_rupees * 100)),
                         unit=i.unit.lower() if i.unit.lower() in _UNITS else "piece", category=i.category.strip(),
                         aliases=S.Aliases(roman=[i.roman_alias.strip().lower()] if i.roman_alias.strip() else []))
             for i in out.items]
    return S.CatalogDraftOut(items=items, generated_by="bedrock", source_uri=uri,
                             note=f"{len(items)} item(s) read from the photo. Check names and prices before saving.")


@router.post("/catalog/draft/save", response_model=S.CatalogDraftSaveOut, dependencies=[Depends(require_owner)])
def save_draft(body: S.CatalogDraftSaveIn, db: Session = Depends(get_db)):
    """FR-CAT-5: save the reviewed draft items as products; names that already exist are skipped."""
    biz = get_business(db)
    existing = {n.lower() for n in db.scalars(select(Product.name))}
    created, skipped = [], []
    for it in body.items:
        if it.name.strip().lower() in existing:
            skipped.append(it.name)
            continue
        p = Product(**it.model_dump(), business_id=biz.id)
        db.add(p)
        db.flush()
        existing.add(it.name.strip().lower())
        created.append(p)
    db.commit()
    return S.CatalogDraftSaveOut(created=[product_out(p, db) for p in created], skipped=skipped)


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
