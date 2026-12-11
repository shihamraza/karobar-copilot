"""init_db adds columns that newer models have but an older database lacks (no data loss)."""
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from app import db as dbmod
from app.models import Business


def test_missing_column_is_added_and_rows_kept(tmp_path, monkeypatch):
    eng = create_engine(f"sqlite:///{(tmp_path / 'old.db').as_posix()}")
    monkeypatch.setattr(dbmod, "engine", eng)
    dbmod.init_db()
    with Session(eng) as s:
        s.add(Business(name="Old Demo"))
        s.commit()
    with eng.begin() as c:  # simulate an old database: product table without photo_uri
        c.execute(text("ALTER TABLE product DROP COLUMN photo_uri"))
    assert "photo_uri" not in {x["name"] for x in inspect(eng).get_columns("product")}
    dbmod.init_db()
    assert "photo_uri" in {x["name"] for x in inspect(eng).get_columns("product")}
    with eng.begin() as c:
        assert c.execute(text("SELECT name FROM business")).scalar() == "Old Demo"
