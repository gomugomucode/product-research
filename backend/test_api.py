import os
import time
import uuid
from fastapi.testclient import TestClient
from main import app, connect


def test_round_trip():
    visitor = uuid.uuid4().hex
    headers = {"Authorization": "Bearer " + os.environ["ANALYTICS_KEY"]}
    event = {"user": visitor, "event": "test", "time": time.time_ns() // 1000000}
    with TestClient(app) as client:
        try:
            assert client.get("/events").status_code == 401
            assert client.post("/events", headers=headers, json=[]).status_code == 422
            assert client.post("/events", headers=headers, json=[event]).status_code == 201
            assert event in client.get("/events", headers=headers).json()
        finally:
            with connect() as db:
                db.execute("DELETE FROM yb_events WHERE visitor = %s", (visitor,))
