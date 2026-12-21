"""Product-scoped research records and opt-in anonymous surveys."""
import csv
import hashlib
import html
import io
import re
import secrets
from datetime import date, datetime, timezone
from typing import Annotated, Literal

import requests
from fastapi import APIRouter, Depends, HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, HttpUrl, StringConstraints, ValidationError

from intelligence import db, scope, access, save_record

router=APIRouter()
Title=Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=160)]
Body=Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=4000)]
KINDS=("profile","feedback","rival","initiative","decision","kpi","survey-link","research","competitor","journey")


class Feedback(BaseModel):
    text: Body
    source: Title="Interview"
    url: HttpUrl | None=None
    rating: int | None=Field(default=None,ge=1,le=5)
    day: date=Field(default_factory=date.today)
    theme: str=Field(default="",max_length=80)
    sentiment: Literal["Positive","Negative","Neutral","Auto"]="Auto"


class Item(BaseModel):
    kind: Literal["profile","rival","initiative","decision","kpi"]
    title: Title
    notes: str=Field(default="",max_length=3000)
    url: HttpUrl | None=None
    audience: str=Field(default="",max_length=300)
    features: str=Field(default="",max_length=1500)
    price: str=Field(default="",max_length=160)
    strengths: str=Field(default="",max_length=600)
    weaknesses: str=Field(default="",max_length=600)
    opportunities: str=Field(default="",max_length=600)
    threats: str=Field(default="",max_length=600)
    owner: str=Field(default="",max_length=100)
    status: Literal["Now","Next","Later","Delivered"]="Next"
    reach: int=Field(default=1,ge=0,le=1000000000)
    impact: float=Field(default=1,ge=0,le=3)
    confidence: float=Field(default=80,ge=0,le=100)
    effort: float=Field(default=1,gt=0,le=100000)
    evidence: str=Field(default="",max_length=200)
    day: date=Field(default_factory=date.today)
    value: float=Field(default=0,allow_inf_nan=False)
    target: float=Field(default=0,allow_inf_nan=False)
    direction: Literal["At least","At most"]="At least"
    unit: str=Field(default="",max_length=32)


def insert_feedback(conn,pair,items):
    inserted=0
    for item in items:
        value=item.model_dump(mode="json")
        key=hashlib.sha256(str([value["day"],value["source"].casefold(),value["url"],
                                  " ".join(value["text"].casefold().split()),value["rating"]]).encode()).hexdigest()
        inserted+=conn.execute("""INSERT INTO bi_records(org,project,kind,title,details)
            VALUES (%s,%s,'feedback',%s,%s) ON CONFLICT DO NOTHING""",(*pair,key,Jsonb(value))).rowcount
    return {"saved":inserted,"duplicates":len(items)-inserted}


@router.get("/{org}/{project}/product")
def workspace(pair=Depends(scope),user=Depends(access)):
    with db() as conn:
        rows=conn.execute("""SELECT kind,title,details,changed FROM bi_records WHERE org=%s AND project=%s
           AND kind=ANY(%s) ORDER BY changed DESC,title LIMIT 5001""",(*pair,list(KINDS))).fetchall()
    result=[]
    for row in rows[:5000]:
        if row["kind"]=="survey-link" and not user["admin"]:
            continue
        result.append(row)
    return {"records":result,"truncated":len(rows)>5000}


@router.post("/{org}/{project}/item")
def item(body:Item,pair=Depends(scope)):
    if body.kind=="rival" and not body.url:
        raise HTTPException(422,"Add a public source")
    key=body.title
    if body.kind in ("profile","journey"):
        key=body.kind
    elif body.kind=="kpi":
        key=f"{body.day}:{body.title}"
    elif body.kind=="decision":
        key=secrets.token_hex(16)
    save_record(pair,body.kind,key,body.model_dump(mode="json"))
    return {"saved":1}


@router.post("/{org}/{project}/feedback")
def feedback(items:Annotated[list[Feedback],Field(min_length=1,max_length=500)],pair=Depends(scope)):
    with db() as conn:
        return insert_feedback(conn,pair,items)


class Upload(BaseModel):
    text: str=Field(max_length=1000000)


@router.post("/{org}/{project}/feedback-csv")
def import_csv(body:Upload,pair=Depends(scope)):
    reader=csv.DictReader(io.StringIO(body.text.lstrip("\ufeff")),strict=True)
    items=[]
    try:
        if not reader.fieldnames or "text" not in reader.fieldnames or len(set(reader.fieldnames))!=len(reader.fieldnames):
            raise ValueError()
        for row in reader:
            if None in row or len(items)>=500:
                raise ValueError()
            items.append(Feedback(**{k:v for k,v in row.items() if v and k in Feedback.model_fields}))
        if not items:
            raise ValueError()
    except (csv.Error,ValueError,ValidationError):
        raise HTTPException(422,f"Check CSV header or row {reader.line_num}. Up to 500 entries per import.") from None
    with db() as conn:
        return insert_feedback(conn,pair,items)


class Search(BaseModel):
    source: Literal["GitHub","Hacker News","App Store"]
    query: Title


def discover(body):
    query=body.query
    if body.source=="GitHub":
        repo=re.sub(r"^https?://github.com/","",query).strip("/")
        if not re.fullmatch(r"[a-zA-Z0-9_-]+/[a-zA-Z0-9_.-]+",repo) or ".." in repo or repo.endswith("/."):
            raise HTTPException(422,"Use owner/repository or its public GitHub URL")
        url=f"https://api.github.com/repos/{repo}/issues"
        params={"state":"all","per_page":40}
    elif body.source=="App Store":
        url="https://itunes.apple.com/search"
        params={"term":query,"entity":"software","limit":10,"country":"us"}
    else:
        url="https://hn.algolia.com/api/v1/search_by_date"
        params={"query":query,"tags":"comment","hitsPerPage":25}
    res=requests.get(url,params=params,timeout=12,allow_redirects=False,
                     headers={"User-Agent":"ProductResearchDashboard/1.0"})
    if res.status_code in (403,429):
        raise HTTPException(429,"Provider limit reached. Try later or import a CSV.")
    if res.status_code!=200:
        raise HTTPException(502,"Source unavailable. Check the product or repository.")
    data=res.json()
    if body.source=="App Store":
        return [{"name":r["trackName"],"url":r["trackViewUrl"],"notes":r.get("description","")[:800],
                 "price":r.get("formattedPrice",""),"rating":r.get("averageUserRating"),
                 "count":r.get("userRatingCount")} for r in data["results"]]
    if body.source=="GitHub":
        return [{"text":r["title"],"url":r["html_url"],"day":r["created_at"][:10],"source":"GitHub issue"}
                for r in data if "pull_request" not in r]
    return [{"text":html.unescape(re.sub(r"<[^>]+>"," ",r["comment_text"])).strip()[:600],
             "url":"https://news.ycombinator.com/item?id="+r["objectID"],
             "day":r["created_at"][:10],"source":"Hacker News"}
            for r in data["hits"] if r.get("comment_text")]


@router.post("/{org}/{project}/discover")
def search(body:Search,pair=Depends(scope)):
    try:
        return discover(body)
    except (requests.RequestException,ValueError,KeyError,TypeError):
        raise HTTPException(502,"Provider unavailable. Try importing an export.") from None


class Survey(BaseModel):
    question: Title
    active: bool


@router.post("/{org}/{project}/survey")
def publish(body:Survey,pair=Depends(scope),user=Depends(access)):
    if not user["admin"]:
        raise HTTPException(403,"Administrator access required")
    save_record(pair,"survey-link","current",{"token":secrets.token_urlsafe(32) if body.active else "",
                                            "question":body.question})
    return {"saved":1}


class SurveyKey(BaseModel):
    token: str = Field(min_length=43,max_length=43)


class Reply(SurveyKey):
    rating: int=Field(ge=1,le=5)
    text: Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=1200)]


def find_survey(conn,token):
    if not re.fullmatch("[A-Za-z0-9_-]{43}",token):
        raise HTTPException(404,"Link unavailable")
    row=conn.execute("""SELECT org,project,details FROM bi_records WHERE kind='survey-link'
                        AND details->>'token'=%s""",(token,)).fetchone()
    if not row:
        raise HTTPException(404,"Link unavailable")
    return row


@router.post("/response/question")
def question(body:SurveyKey):
    token=body.token
    with db() as conn:
        return {"question":find_survey(conn,token)["details"]["question"]}


@router.post("/response/submit")
def reply(body:Reply):
    token=body.token
    with db() as conn:
        r=find_survey(conn,token)
        pair=(r["org"],r["project"])
        conn.execute("SELECT pg_advisory_xact_lock(hashtext(%s))",("/".join(pair),))
        count=conn.execute("""SELECT count(*) AS n FROM bi_records WHERE org=%s AND project=%s
            AND kind='feedback' AND changed>now()-interval '1 minute'""",pair).fetchone()["n"]
        if count>=60:
            raise HTTPException(429,"Try again in one minute")
        insert_feedback(conn,pair,[Feedback(text=body.text,rating=body.rating,
                         source="Survey · "+r["details"]["question"][:140],day=datetime.now(timezone.utc).date())])
    return {"accepted":True}


class Interaction(BaseModel):
    user:Title
    event:Title
    time:int=Field(ge=1000000000000,le=4102444800000)


class Funnel(BaseModel):
    steps:list[Title]=Field(min_length=2,max_length=8)
    rows:list[Interaction]=Field(min_length=1,max_length=20000)


def analyze_funnel(body):
    counts=[0]*len(body.steps)
    users={}
    pages={}
    first={}
    weeks={}
    sessions=0
    last={}
    for r in sorted(body.rows,key=lambda x:x.time):
        pos=users.get(r.user,0)
        if pos<len(counts) and r.event==body.steps[pos]:
            counts[pos]+=1
            pos+=1
        users[r.user]=pos
        if r.user not in last or r.time-last[r.user]>=1800000:
            sessions+=1
        last[r.user]=r.time
        if r.event.startswith("Page: "):
            page=r.event[6:].split("?")[0].split("#")[0]
            pages[page]=pages.get(page,0)+1
        first.setdefault(r.user,r.time)
        week=(r.time-first[r.user])//604800000
        weeks.setdefault(week,set()).add(r.user)
    cutoff=max(last.values())
    retained=[user for user,t in first.items() if cutoff-t>=1209600000]
    return {"steps":body.steps,"counts":counts,"visitors":len(users),"sessions":sessions,
            "pages":sorted(pages.items(),key=lambda x:-x[1])[:15],
            "events":len(body.rows),"start":min(first.values()),"end":cutoff,
            "eligible":len(retained),"returned":sum(u in weeks.get(1,set()) for u in retained)}


@router.post("/{org}/{project}/funnel")
def funnel(body:Funnel,pair=Depends(scope)):
    save_record(pair,"journey","journey",analyze_funnel(body))
    return {"saved":1}
