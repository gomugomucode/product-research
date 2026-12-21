import os
from datetime import date, timedelta
from decimal import Decimal
import pytest
from fastapi.testclient import TestClient
from main import app
from intelligence import access
from insights import parse_csv, summarize


def test_invalid_csv():
    for amount in ["-3","NaN","2.001","Infinity"]:
        with pytest.raises(ValueError):
            parse_csv("day,metric,amount\n2024-01-01,revenue,"+amount)
    with pytest.raises(ValueError):
        parse_csv("day,metric,amount\n2024-01-01,sales,1\n2024-01-01,sales,2")


def test_forecast_and_profit():
    rows=[dict(day=date(2024,1,1)+timedelta(days=i),metric=m,amount=Decimal(n))
          for i in range(7) for m,n in [("revenue",100+i),("expenses",50),("investment",100)]]
    report=summarize(rows)
    assert report["profit"]==371
    assert report["forecast"]==107
    assert report["roi"]==53


@pytest.mark.skipif(os.getenv("ISOLATED_TEST_DB")!="yes",reason="Disposable database only")
def test_scope_and_import():
    headers={"Authorization":"Bearer "+os.environ["ANALYTICS_KEY"]}
    with TestClient(app) as client:
        assert client.get("/bi/projects").status_code==401
        from test_accounts import provision
        for org in ["alpha","beta"]:
            provision(client,org)
            assert client.post("/bi/projects",
                json={"org":org,"slug":"app","currency":"NPR"}).status_code==200
        app.dependency_overrides[access]=lambda: {"admin":True,"org":"alpha","project":None,"role":"owner"}
        try:
            for org,status in [("alpha",200),("beta",403)]:
                for value in [45,67]:
                    body={"text":f"day,metric,amount\n2024-01-01,revenue,{value}"}
                    assert client.post(f"/bi/{org}/app/import",json=body).status_code==status
            report=client.get("/bi/alpha/app/report?start=2024-01-01&end=2024-01-07").json()
            assert report["totals"]["revenue"]==67
            assert client.get("/events").status_code==401
        finally:
            app.dependency_overrides.clear()
