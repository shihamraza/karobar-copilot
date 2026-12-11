"""Live AWS smoke test (run once real credentials are in .env):

    cd backend && .venv\\Scripts\\python -m app.aws.check

Checks Bedrock with one demo message (parse) and one insights call, and S3 with a tiny upload.
Prints what worked; never crashes. Needs AWS_MOCK=false, BEDROCK_MODEL_ID and credentials.
"""
from __future__ import annotations

import time

from app.aws.bedrock import get_bedrock
from app.config import get_settings

CATALOG = [
    {"id": 1, "name": "Chocolate Cake", "unit": "kg", "variants": [], "aliases": ["choclate cake", "چاکلیٹ کیک"]},
    {"id": 2, "name": "Aloo Samosa", "unit": "piece", "variants": [], "aliases": ["samosay", "سموسے"]},
    {"id": 3, "name": "Chai", "unit": "cup", "variants": [], "aliases": ["chaye", "چائے"]},
]


def main() -> None:
    s = get_settings()
    print(f"AWS_MOCK={s.aws_mock} region={s.aws_region} model={s.bedrock_model_id or '(empty)'} bucket={s.s3_bucket or '(none)'}")
    br = get_bedrock()
    if not br.available:
        print("Bedrock: NOT available (AWS_MOCK=true, empty BEDROCK_MODEL_ID, or no credentials). The bot uses rules.")
    else:
        t0 = time.time()
        out = br.parse_message("bhai kal shaam 5 baje tak 1 kg chocolate cake aur 12 samosay chahiye",
                               CATALOG, "2026-12-12T10:00")
        dt = time.time() - t0
        if out:
            print(f"Bedrock parse OK in {dt:.1f}s: intent={out.intent} items={[(i.product_id, i.qty) for i in out.items]} "
                  f"deadline={out.deadline_local} confidence={out.confidence}")
        else:
            print(f"Bedrock parse FAILED in {dt:.1f}s: {br.last_error}")
        ins = br.insights({"revenue_this_week_pkr": 84000, "revenue_last_week_pkr": 71000, "top_product": "Chocolate Cake"})
        print("Bedrock insights OK:" if ins else f"Bedrock insights FAILED: {br.last_error}", ins or "")
    if not s.aws_mock and s.s3_bucket:
        from app.aws import s3

        uri = s3.put_bytes(b"karobar check", "checks", "txt", "text/plain")
        print("S3 upload:", "OK " + uri if uri.startswith("s3://") else "FAILED (stored locally: " + uri + ")")
        if uri.startswith("s3://"):
            s3.delete(uri)


if __name__ == "__main__":
    main()
