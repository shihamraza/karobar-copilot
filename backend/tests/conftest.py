import os
import sys
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="karobar-test-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_tmp / 'test.db').as_posix()}"
os.environ["AUTH_DISABLED"] = "true"
os.environ["SCHEDULER_ENABLED"] = "false"
os.environ["AWS_MOCK"] = "true"
os.environ["WHATSAPP_MOCK"] = "true"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.seed.seed import reset_demo  # noqa: E402


@pytest.fixture
def bakery():
    reset_demo("home_bakery", 0)
    yield


@pytest.fixture
def restaurant():
    reset_demo("restaurant", 0)
    yield


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def db():
    s = SessionLocal()
    yield s
    s.close()


class Chat:
    """Talk to the bot through the simulator API like a customer."""

    def __init__(self, client, handle="+920000009001", name="Test Demo"):
        self.c, self.handle, self.name = client, handle, name
        self.last = None

    def say(self, text: str) -> str:
        r = self.c.post("/api/simulator/send", json={"phone_or_handle": self.handle, "name": self.name, "text": text})
        assert r.status_code == 200, r.text
        self.last = r.json()
        return "\n".join(m["text"] for m in self.last["replies"])


@pytest.fixture
def chat(client):
    return Chat(client)
