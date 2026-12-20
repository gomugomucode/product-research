import os
import csv
import json
import secrets
from datetime import date
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, Header, HTTPException
from google.auth.transport.requests import Request
from google.oauth2.id_token import verify_oauth2_token
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, HttpUrl, StringConstraints
from connectors import configured, pull
from insights import parse_csv, summarize

router = APIRouter()
Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9_-]{0,47}$")]


def db():
    from main import connect
    return connect()


def access(authorization: str = Header(default="")):
    if not authorization.startswith("Bearer "):
        raise HTTPException(401,"Sign in")
    token = authorization[7:]
    key = os.getenv("ANALYTICS_KEY","")
    if len(key)>=32 and secrets.compare_digest(token.encode(),key.encode()):
        return {"admin":True, "orgs":[]}
    audience = os.getenv("GOOGLE_CLIENT_ID")
    if not audience:
        raise HTTPException(401,"Invalid key")
    try:
        info = verify_oauth2_token(token,Request(),audience)
        if not info.get("sub"):
            raise ValueError()
        orgs = json.loads(os.getenv("BI_MEMBERS","{}")).get(info["sub"],[])
        if not isinstance(orgs,list) or not orgs:
            raise HTTPException(403,"Account has no organization")
        return {"admin":False,"orgs":orgs}
    except (ValueError,KeyError):
        raise HTTPException(401,"Sign in again")


@router.get("/projects")
def projects(user=Depends(access)):
    with db() as conn:
        items = conn.execute("SELECT * FROM bi_projects ORDER BY org,slug").fetchall()
    return {**user, "projects":[p for p in items if user["admin"] or p["org"] in user["orgs"]]}


class Project(BaseModel):
    org: Slug
    slug: Slug
    currency: str = Field(pattern="^[A-Z]{3}$")


@router.post("/projects")
def create(project: Project,user=Depends(access)):
    if not user["admin"]:
        raise HTTPException(403,"Admin only")
    with db() as conn:
        row = conn.execute("INSERT INTO bi_projects VALUES (%s,%s,%s) ON CONFLICT DO NOTHING RETURNING slug",
                           (project.org,project.slug,project.currency)).fetchone()
        if not row:
            raise HTTPException(409,"Project already exists")
    return project


def scope(org:Slug,project:Slug,user=Depends(access)):
    if not user["admin"] and org not in user["orgs"]:
        raise HTTPException(403,"Organization denied")
    with db() as conn:
        if not conn.execute("SELECT 1 FROM bi_projects WHERE org=%s AND slug=%s",(org,project)).fetchone():
            raise HTTPException(404,"Unknown project")
    return (org,project)


def store(pair,source,values):
    with db() as conn, conn.cursor() as cur:
        cur.executemany("""INSERT INTO bi_daily VALUES (%s,%s,%s,%s,%s,%s)
            ON CONFLICT(org,project,day,source,metric) DO UPDATE SET amount=excluded.amount""",
            [(*pair,day,source,name,amount) for (day,name),amount in values.items()])
    return {"saved":len(values)}


class Import(BaseModel):
    text: str = Field(max_length=500000)


@router.post("/{org}/{project}/import")
def upload(body:Import,pair=Depends(scope)):
    try:
        values = parse_csv(body.text)
    except (TypeError,ValueError,csv.Error,OverflowError):
        raise HTTPException(422,"Check the CSV header, dates, precision, metrics and duplicate rows")
    return store(pair,"csv",values)


class Record(BaseModel):
    kind: Literal["task","competitor","milestone","research"]
    title: Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=120)]
    owner: str = Field(default="",max_length=80)
    due: date | None = None
    status: Literal["Open","Blocked","Done"] = "Open"
    url: HttpUrl | None = None
    price: str = Field(default="",max_length=100)
    notes: str = Field(default="",max_length=1500)


def save_record(pair,kind,title,details):
    with db() as conn:
        conn.execute("""INSERT INTO bi_records(org,project,kind,title,details) VALUES (%s,%s,%s,%s,%s)
            ON CONFLICT(org,project,kind,title) DO UPDATE SET details=excluded.details,changed=now()""",
            (*pair,kind,title,Jsonb(details)))


@router.post("/{org}/{project}/records")
def record(body:Record,pair=Depends(scope)):
    if body.kind in ("competitor","research") and not body.url:
        raise HTTPException(422,"Provide a public source URL")
    if body.kind not in ("competitor","research") and not body.due:
        raise HTTPException(422,"Provide a deadline")
    save_record(pair,body.kind,body.title,body.model_dump(mode="json"))
    return {"saved":1}


def sync_one(pair,source,day):
    target = configured().get("/".join(pair),{}).get(source)
    if not target or day>=date.today():
        raise HTTPException(422,"Configure the source and choose a completed day")
    try:
        data = pull(source,target,day.isoformat())
    except Exception:
        raise HTTPException(502,"Source request failed. Check access and quotas.")
    if not data:
        return {"saved":0}
    saved=store(pair,source,{(day,k):v for k,v in data.items()})
    if source in ("ga4","search"):
        from website import save
        save((*pair,source,target,"daily-sync",day,day),[data])
    return saved


@router.post("/{org}/{project}/sync/{source}")
def sync(source:Literal["github","ga4","search"],day:date,pair=Depends(scope)):
    return sync_one(pair,source,day)


def report(pair,start,end):
    if not 0 <= (end-start).days <= 365:
        raise HTTPException(422,"Choose 1 to 366 days")
    with db() as conn:
        rows = conn.execute("""SELECT day,metric,amount FROM bi_daily WHERE org=%s AND project=%s
                               AND day BETWEEN %s AND %s ORDER BY day""",(*pair,start,end)).fetchall()
        records = conn.execute("""SELECT kind,title,details,changed FROM bi_records
            WHERE org=%s AND project=%s AND kind IN ('snapshot','competitor','task','milestone','research') ORDER BY changed DESC""",pair).fetchall()
    return {**summarize(rows),"records":records,"sources":list(configured().get("/".join(pair),{}))}


@router.get("/{org}/{project}/report")
def dashboard(start:date,end:date,pair=Depends(scope)):
    return report(pair,start,end)
