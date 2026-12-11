"""FR-PACK-1: bakery order fields (flavour, size/weight, message on cake, reference photo link)."""
from app.channels.whatsapp import WhatsAppAdapter


def _photo(chat, url="photos/ref-cake.jpg", text=""):
    r = chat.c.post("/api/simulator/send", json={"phone_or_handle": chat.handle, "name": chat.name,
                                                 "text": text, "media_url": url})
    assert r.status_code == 200, r.text
    chat.last = r.json()
    return "\n".join(m["text"] for m in chat.last["replies"])


def _start(chat):
    chat.say("salam")
    chat.say("English")


def test_reference_photo_during_order_is_attached_not_escalated(bakery, chat, client):
    _start(chat)
    chat.say("2 kg red velvet cake tomorrow 5pm, write Happy Birthday Ali")
    r = _photo(chat)
    assert "reference photo" in r and "Delivery or pickup" in r  # attached, then the open question again
    r = chat.say("pickup")
    assert "Reference photo: attached" in r and "2 kg Red Velvet Cake" in r
    chat.say("yes")
    o = client.get("/api/orders").json()[0]
    assert o["pack_fields"]["reference_photo"] == "photos/ref-cake.jpg"
    assert o["pack_fields"]["flavour"] == "Red Velvet" and o["pack_fields"]["size"] == "2 kg"
    assert o["pack_fields"]["message_on_cake"].lower() == "happy birthday ali"
    assert client.get("/api/escalations").json() == []


def test_reference_photo_with_caption_also_reads_the_text(bakery, chat, client):
    _start(chat)
    chat.say("1 kg chocolate cake tomorrow 6pm")
    r = _photo(chat, text="pickup, make it like this")
    assert "reference photo" in r and "Your order" in r


def test_photo_at_readback_reshows_readback(bakery, chat):
    _start(chat)
    chat.say("1 kg chocolate cake tomorrow 6pm pickup")
    r = _photo(chat)
    assert "Reference photo: attached" in r and "yes" in r.lower()


def test_photo_outside_an_order_still_escalates(bakery, chat, client):
    _start(chat)
    _photo(chat)
    assert client.get("/api/escalations").json()


def test_cake_fields_saved_on_order(bakery, chat, client):
    _start(chat)
    chat.say("2 kg pineapple cake tomorrow 5pm pickup")
    pf = client.get("/api/orders").json()[0]["pack_fields"]
    assert pf["flavour"] == "Pineapple" and pf["size"] == "2 kg"


def test_restaurant_has_no_cake_fields(restaurant, chat, client):
    _start(chat)
    chat.say("2 chicken biryani pickup tomorrow 8pm")
    assert "flavour" not in client.get("/api/orders").json()[0]["pack_fields"]


def test_whatsapp_photo_caption_is_kept():
    body = {"entry": [{"changes": [{"value": {"contacts": [{"wa_id": "920000000001", "profile": {"name": "X"}}],
            "messages": [{"from": "920000000001", "id": "wamid.1", "type": "image",
                          "image": {"id": "MEDIA1", "caption": "like this please"}}]}}]}]}
    m = WhatsAppAdapter()._parse_meta(body)[0]
    assert m.text == "like this please" and m.media_url == "meta-media:MEDIA1"
