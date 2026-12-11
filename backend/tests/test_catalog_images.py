"""Outbound catalog photos (FR-BOT-11 hybrid, DECISIONS): a generic "show me your menu/products"
request is answered by the bot sending the catalog photos it has, as image messages. A specific
or custom photo request still escalates to the owner (AC-3). Workstream: feature/outbound-catalog.
"""
from __future__ import annotations


def _img_replies(chat):
    return [m for m in (chat.last["replies"] or []) if m.get("media_url")]


def test_show_catalog_sends_product_photos(bakery, client, chat):
    chat.say("Assalam o alaikum")
    chat.say("English")
    text = chat.say("show me pictures of your whole menu")

    imgs = _img_replies(chat)
    # the bakery preset seeds 4 cake/cupcake photos; each goes out as its own image message
    assert len(imgs) == 4, chat.last["replies"]
    assert all(m["media_url"].startswith("/static/catalog/") for m in imgs)
    # captions carry the product name + price, not an empty image
    assert any("Chocolate Cake" in m["text"] for m in imgs)
    # it is a direct reply, NOT an escalation
    assert client.get("/api/escalations").json() == []
    assert "owner" not in text.lower()


def test_specific_photo_request_still_escalates(bakery, client, chat):
    chat.say("Assalam o alaikum")
    chat.say("English")
    text = chat.say("send me a pic of a chocolate cake")

    assert _img_replies(chat) == []  # the bot does not auto-send a specific/custom photo
    assert "owner" in text.lower()
    esc = client.get("/api/escalations").json()
    assert esc and esc[0]["reason"] == "photo_request"


def test_catalog_falls_back_to_text_when_no_photos(restaurant, client, chat):
    # the restaurant preset has no product photos on file -> graceful text menu, no escalation
    chat.say("Assalam o alaikum")
    chat.say("English")
    text = chat.say("show me pictures of your menu")

    assert _img_replies(chat) == []
    assert "menu" in text.lower()
    assert client.get("/api/escalations").json() == []


def test_catalog_photo_mid_order_then_continues(bakery, client, chat):
    chat.say("Assalam o alaikum")
    chat.say("English")
    chat.say("I want 1 kg chocolate cake")  # starts collecting
    text = chat.say("wait, show me your full menu with pictures first")

    assert _img_replies(chat)  # photos were sent
    # ...and the bot still carries the order forward instead of dropping it
    assert client.get("/api/escalations").json() == []
    assert text  # an ongoing-order prompt follows the photos


def test_photo_uri_api_roundtrip_and_static_served(client, bakery):
    prods = client.get("/api/products").json()
    choc = next(p for p in prods if p["name"] == "Chocolate Cake")
    assert choc["photo_uri"] == "/static/catalog/chocolate-cake.svg"

    asset = client.get(choc["photo_uri"])
    assert asset.status_code == 200 and "svg" in asset.headers["content-type"]

    # owner can set/replace a product photo through the catalog API
    r = client.patch(f"/api/products/{choc['id']}", json={"photo_uri": "/static/catalog/cupcake.svg"})
    assert r.status_code == 200 and r.json()["photo_uri"] == "/static/catalog/cupcake.svg"
