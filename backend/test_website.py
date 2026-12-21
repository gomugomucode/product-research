import os
from datetime import date
import pytest
from fastapi.testclient import TestClient
from main import app
import website as web


def test_nonadditive():
    rows=[{"label":"2024-01-01","sessions":20,"active_users":10,"clicks":5,"impressions":100,"position":1},
          {"label":"2024-01-02","sessions":30,"active_users":10,"clicks":15,"impressions":900,"position":3}]
    result=web.aggregate(rows,date(2024,1,1),date(2024,1,3),"week")
    assert result["missing"]==1
    week=result["series"][0]
    assert week["sessions"]==50 and "active_users" not in week
    assert week["ctr"]==2 and week["position"]==2.8


@pytest.mark.skipif(os.getenv("ISOLATED_TEST_DB")!="yes",reason="Only on disposable PostgreSQL")
def test_web(monkeypatch):
    calls=[]
    def provider(source,target,start,end,dim):
        calls.append(dim)
        if dim=="day":
            return [{"label":"20240101","active_users":8},{"label":"20240102","active_users":8}]
        return [{"label":"202401" if dim=="week" else "total","active_users":11}]
    monkeypatch.setattr(web,"google_report",provider)
    monkeypatch.setenv("BI_SOURCES",'{"sample/site":{"ga4":"123"}}')
    with TestClient(app,headers={"Authorization":"Bearer "+os.environ["ANALYTICS_KEY"]}) as client:
        from test_accounts import provision
        provision(client,"sample")
        client.post("/bi/projects",json={"org":"sample","slug":"site","currency":"NPR"})
        path="/bi/sample/site/web?start=2024-01-01&end=2024-01-02&source=ga4&group=week"
        for _ in range(2):
            r=client.get(path)
            assert r.status_code==200
            assert r.json()["totals"]["active_users"]==11
            assert r.json()["series"][0]["active_users"]==11
        assert calls==["day","total","week"]
        assert client.post("/bi/sample/site/records",json={"kind":"research","title":"Seasonality",
            "url":"https://trends.google.com","notes":"Review"}).status_code==200
        assert client.get("/bi/sample/site/web-notes?start=2024-01-01&end=2024-01-02").json()["records"][0]["kind"]=="research"
