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


def test_workspace_tools():
    if os.getenv("ISOLATED_TEST_DB") != "yes":
        import pytest
        pytest.skip("Only run on isolated disposable databases")
    headers = {"Authorization": "Bearer " + os.environ["ANALYTICS_KEY"]}
    with TestClient(app, headers=headers) as client:
        for kind in ["Flag", "Experiment", "Survey", "Rule"]:
            config = dict(kind=kind, name="smoke", percent=100, enabled=True, value="Visit")
            assert client.post("/tools", json=config).status_code == 200
        assignment = client.post("/evaluate", json={"user":"demo"}).json()
        assert assignment == {"Flag":{"smoke":True},"Experiment":{"smoke":"B"},"Survey":{"smoke":"Visit"}}
        event = dict(event="Visit", user="demo", time=time.time_ns()//1000000)
        assert client.post("/events", json=[event]).status_code == 201
        alert = client.get("/tools").json()["alerts"][0]
        assert client.post(f"/seen/{alert['id']}").status_code == 200
        assert client.get("/tools").json()["alerts"][0]["seen"]
        query = "SELECT name, count(*) FROM yb_events GROUP BY name LIMIT 50"
        assert client.post("/query", json={"sql":query}).json()[0]["name"] == "Visit"
        assert client.post("/query", json={"sql":"SELECT * FROM yb_tools"}).status_code == 400


def test_health():
    with TestClient(app) as client:
        assert client.get("/health/live").json() == {"status":"live"}
        assert client.get("/health/ready").json() == {"status":"ready"}
        assert client.get("/health/workers").status_code == 401
        assert "no-store" in client.get("/events").headers["cache-control"]
