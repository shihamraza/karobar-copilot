"""FR-DEMO-1: seeded chat threads in English, Roman Urdu and Urdu script; inbox markers present."""
from app.seed.seed import reset_demo


def test_seeded_threads(client):
    out = reset_demo("home_bakery", 3)
    assert out["threads"] == 5
    convs = client.get("/api/conversations").json()
    assert len(convs) == 5
    assert any(c["has_open_escalation"] for c in convs) and any(c["bot_paused"] for c in convs)
    langs = set()
    for c in convs:
        for m in client.get(f"/api/conversations/{c['id']}?mark_read=false").json()["messages"]:
            langs.add(m["detected_language"])
    assert {"en", "ur_roman", "ur_script"} <= langs
    assert client.get("/api/escalations").json()[0]["reason"] == "photo_request"
