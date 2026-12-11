"""Signed media links: dashboard can open stored voice notes/photos; tampered links are refused."""
from app.services.media_links import kind_of, view_url


def test_signed_link_serves_stored_file_and_rejects_tampering(client, tmp_path):
    f = tmp_path / "photo.png"
    f.write_bytes(b"\x89PNG demo")
    url = view_url(f.as_posix())
    r = client.get(url)
    assert r.status_code == 200 and r.content == b"\x89PNG demo" and r.headers["content-type"] == "image/png"
    assert client.get(url.replace("sig=", "sig=0")).status_code == 403


def test_kind_of():
    assert kind_of("s3://b/voice/abc", None) == "audio"
    assert kind_of("s3://b/x/abc", "hello") == "audio"
    assert kind_of("s3://b/photos/abc.jpg") == "image"
