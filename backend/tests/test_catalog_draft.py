"""FR-CAT-5: menu photo -> drafted catalog (Bedrock vision) -> owner reviews -> save."""
import json

from app.aws import bedrock as bmod

PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
       b"\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\xc9\xfe\x92\xef\x00\x00\x00\x00IEND\xaeB`\x82")


def _upload(client, data=PNG, ct="image/png"):
    return client.post("/api/catalog/draft-from-photo", files={"file": ("menu.png", data, ct)})


def test_mock_draft_saves_nothing_until_reviewed(bakery, client):
    before = len(client.get("/api/products").json())
    r = _upload(client)
    assert r.status_code == 200 and r.json()["generated_by"] == "mock" and r.json()["items"]
    assert len(client.get("/api/products").json()) == before  # draft only


def test_save_reviewed_items_skips_existing(bakery, client):
    have = {p["name"].lower() for p in client.get("/api/products").json()}
    items = _upload(client).json()["items"]
    items.append({"name": "Cupcake", "price_paisa": 25000})  # already on the bakery menu
    r = client.post("/api/catalog/draft/save", json={"items": items}).json()
    expect_skip = [i["name"] for i in items if i["name"].lower() in have]
    assert "Cupcake" in expect_skip and r["skipped"] == expect_skip
    assert len(r["created"]) == len(items) - len(expect_skip)
    names = {p["name"] for p in client.get("/api/products").json()}
    assert "Chicken Biryani" in names


def test_rejects_non_image(bakery, client):
    assert _upload(client, b"hello", "text/plain").status_code == 415


class FakeClient:
    def __init__(self, reply):
        self.reply, self.kw = reply, None

    def converse(self, **kw):
        self.kw = kw
        return {"output": {"message": {"content": [{"text": self.reply}]}}}


def test_bedrock_vision_request_and_mapping(bakery, client, monkeypatch):
    reply = json.dumps({"items": [{"name": "Zinger Burger", "price_rupees": 550, "unit": "piece", "category": "Burgers",
                                   "roman_alias": "zinger"}, {"name": "Fries", "price_rupees": 250.5, "unit": "box"},
                                  {"name": "Shake", "price_rupees": 300, "unit": "glass"}]})
    b = bmod.Bedrock()
    monkeypatch.setattr(b.s, "aws_mock", False)
    monkeypatch.setattr(b.s, "bedrock_model_id", "us.amazon.nova-lite-v1:0")
    b._client = FakeClient(reply)
    monkeypatch.setattr(bmod, "get_bedrock", lambda: b)
    r = _upload(client).json()
    assert r["generated_by"] == "bedrock"
    got = {(i["name"], i["price_paisa"], i["unit"]) for i in r["items"]}
    assert got == {("Zinger Burger", 55000, "piece"), ("Fries", 25050, "box"), ("Shake", 30000, "piece")}
    content = b._client.kw["messages"][0]["content"]
    assert content[0]["image"]["format"] == "png" and content[0]["image"]["source"]["bytes"] == PNG
