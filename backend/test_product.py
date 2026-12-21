import os
import pytest
from fastapi.testclient import TestClient
from main import app
from intelligence import access
from product import Funnel,analyze_funnel


def test_funnel():
    rows=[dict(user=u,event=e,time=1700000000000+d*86400000) for u,e,d in
          [("a","A",0),("a","B",1),("b","B",0),("b","A",1),("a","A",9),("b","A",16)]]
    summary=analyze_funnel(Funnel(steps=["A","B"],rows=rows[::-1]))
    assert summary["counts"]==[2,1] and summary["sessions"]==6
    assert summary["eligible"]==2 and summary["returned"]==1


@pytest.mark.skipif(os.getenv("ISOLATED_TEST_DB")!="yes",reason="Disposable only")
def test_research():
    root="/bi/pilot/mobile/"
    with TestClient(app) as c:
        assert c.get(root+"product").status_code==401
        from test_accounts import provision
        provision(c,"pilot")
        assert c.post("/bi/projects",json=dict(org="pilot",slug="mobile",currency="USD")).status_code==200
        data={"text":"text,source,rating,day\nSlow,Review,1,2025-10-20"}
        assert c.post(root+"feedback-csv",json=data).json()["saved"]==1
        assert c.post(root+"feedback-csv",json=data).json()["duplicates"]==1
        assert c.post(root+"feedback-csv",json={"text":"text,rating\nFast,10"}).status_code==422
        assert c.post(root+"item",json=dict(kind="rival",title="Test",url="javascript:void(0)")).status_code==422
        assert c.post(root+"item",json=dict(kind="initiative",title="Fix latency",effort=0)).status_code==422
        assert c.post(root+"item",json=dict(kind="initiative",title="Fix latency",effort=2)).status_code==200
        assert c.post(root+"survey",json=dict(question="What changed?",active=True)).status_code==200
        rows=c.get(root+"product").json()["records"]
        token=next(r["details"]["token"] for r in rows if r["kind"]=="survey-link")
        invalid=c.post("/bi/response/question",json=dict(token=token+"x"))
        assert invalid.status_code==422 and token not in invalid.text
        admin=c.headers.pop("authorization")
        assert c.post("/bi/response/question",json=dict(token=token)).json()=={"question":"What changed?"}
        assert c.post("/bi/response/submit",json=dict(token=token,text="Good",rating=5)).status_code==200
        c.headers["authorization"]=admin
        assert c.post(root+"survey",json=dict(question="Closed",active=False)).status_code==200
        assert c.post("/bi/response/question",json=dict(token=token)).status_code==404
        rows=c.get(root+"product").json()["records"]
        assert len([r for r in rows if r["kind"]=="feedback"])==2
        app.dependency_overrides[access]=lambda: {"admin":False,"org":"other","role":"viewer","project":None}
        try:
            assert c.get(root+"product").status_code==403
        finally:
            app.dependency_overrides.clear()
