"""Write the API contract to docs/openapi.json (SI-6).  python -m app.export_openapi"""
import json

from app.config import ROOT
from app.main import app

if __name__ == "__main__":
    out = ROOT / "docs" / "openapi.json"
    out.write_text(json.dumps(app.openapi(), indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"wrote {out} ({len(app.openapi()['paths'])} paths)")
