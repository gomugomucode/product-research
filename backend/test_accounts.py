import os
import secrets
import pytest
from fastapi.testclient import TestClient
from main import app
from bootstrap import bootstrap

pytestmark=pytest.mark.skipif(os.getenv("ISOLATED_TEST_DB")!="yes",reason="Only disposable PostgreSQL")


def activate(c,invite,password):
    r=c.post("/bi/account/activate",json={"invitation":invite,"password":password})
    assert r.status_code==200
    c.headers["authorization"]="Bearer "+r.json()["token"]


def provision(c,org):
    activate(c,bootstrap(org,"owner"),secrets.token_urlsafe(24))


def test_membership():
    with TestClient(app) as c:
        c.headers["authorization"]="Bearer "+os.environ["ANALYTICS_KEY"]
        assert c.get("/bi/projects").status_code==401
        provision(c,"acme")
        owner=c.headers["authorization"]
        for slug in ["one","two"]:
            assert c.post("/bi/projects",json=dict(org="acme",slug=slug,currency="USD")).status_code==200
        assert c.post("/bi/projects",json=dict(org="external",slug="one",currency="USD")).status_code==403
        invite=c.post("/bi/account/invite",json=dict(username="reader",role="viewer",project="one")).json()["invitation"]
        password=secrets.token_urlsafe(24)
        activate(c,invite,password)
        assert c.post("/bi/account/activate",json=dict(invitation=invite,password=password)).status_code==400
        assert [p["slug"] for p in c.get("/bi/projects").json()["projects"]]==["one"]
        assert c.get("/bi/acme/one/product").status_code==200
        assert c.get("/bi/acme/two/product").status_code==403
        assert c.post("/bi/acme/one/feedback",json=[{"text":"test"}]).status_code==403
        assert c.get("/bi/acme/one/report?start=2026-01-01&end=2026-01-02").status_code==403
        assert c.get("/bi/account/members").status_code==403
        assert c.get("/events").status_code==401
        previous=c.headers["authorization"]
        c.post("/bi/account/logout")
        assert c.get("/bi/projects").status_code==401
        auth=dict(org="acme",username="reader",password=password)
        r=c.post("/bi/account/login",json=auth)
        assert r.status_code==200
        token="Bearer "+r.json()["token"]
        assert token!=previous
        c.headers["authorization"]=owner
        member=next(m for m in c.get("/bi/account/members").json() if m["username"]=="reader")
        assert c.post(f"/bi/account/members/{member['id']}/disable").status_code==200
        c.headers["authorization"]=token
        assert c.get("/bi/projects").status_code==401
        assert c.post("/bi/account/login",json=auth).status_code==401


def test_same_slug_different_companies():
    with TestClient(app) as c:
        roots=[]
        for org in ["north","south"]:
            provision(c,org)
            assert c.post("/bi/projects",json=dict(org=org,slug="same",currency="USD")).status_code==200
            root=f"/bi/{org}/same/"
            assert c.post(root+"feedback",json=[{"text":org}]).status_code==200
            roots.append(root)
        assert c.get(roots[0]+"product").status_code==403
        assert c.get(roots[0]+"web-notes?start=2026-01-01&end=2026-01-02").status_code==403
        assert c.post(roots[0]+"discover",json=dict(source="GitHub",query="a/b")).status_code==403
        assert c.get(roots[0]+"report?start=2026-01-01&end=2026-01-02").status_code==403
        assert [row["details"]["text"] for row in c.get(roots[1]+"product").json()["records"]]==["south"]
        invitation=c.post("/bi/account/invite",json=dict(username="pm",role="editor")).json()["invitation"]
        activate(c,invitation,secrets.token_urlsafe(24))
        assert c.post(roots[1]+"feedback",json=[{"text":"editor"}]).status_code==200
        assert c.post(roots[1]+"import",json={"text":"day,metric,amount"}).status_code==403
        assert c.post(roots[1]+"survey",json={"question":"why","active":True}).status_code==403
        assert c.post(roots[1]+"sync/ga4?day=2026-01-01").status_code==403
        assert c.post("/bi/account/invite",json=dict(username="other",role="viewer")).status_code==403


def test_expiry_and_reset():
    from accounts import db
    with TestClient(app) as c:
        provision(c,"expiry")
        owner=c.headers["authorization"]
        invite=c.post("/bi/account/invite",json=dict(username="user",role="viewer")).json()["invitation"]
        with db() as conn:
            conn.execute("UPDATE pi_invites SET expires=now()-interval '1 minute' WHERE account_id IN (SELECT id FROM pi_accounts WHERE org='expiry')")
        assert c.post("/bi/account/activate",json=dict(invitation=invite,password=secrets.token_urlsafe(24))).status_code==400
        member=next(m for m in c.get("/bi/account/members").json() if m["username"]=="user")
        assert member["state"]=="Expired"
        path=f"/bi/account/members/{member['id']}/reset"
        replacement=c.post(path).json()["invitation"]
        activate(c,replacement,secrets.token_urlsafe(24))
        token=c.headers["authorization"]
        c.headers["authorization"]=owner
        c.post(path)
        c.headers["authorization"]=token
        assert c.get("/bi/projects").status_code==401
        with db() as conn:
            conn.execute("UPDATE pi_sessions SET expires=now()-interval '1 minute' WHERE account_id IN (SELECT id FROM pi_accounts WHERE org='expiry')")
        c.headers["authorization"]=owner
        assert c.get("/bi/projects").status_code==401



def test_activation_minimum():
    with TestClient(app) as c:
        invitation = bootstrap("boundary", "owner")
        password = secrets.token_hex(4)
        response = c.post("/bi/account/activate", json=dict(
            invitation=invitation, password=password[:7]))
        assert response.status_code == 422
        activate(c, invitation, password)
        assert c.get("/bi/projects").status_code == 200
