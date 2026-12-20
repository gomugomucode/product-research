import os
import json
from datetime import date, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from psycopg.types.json import Jsonb
from connectors import configured, google_report, clarity_snapshot, GA_DIM
from intelligence import scope, db

router=APIRouter()
DAY=timedelta(days=1)
KEYS="org=%s AND project=%s AND source=%s AND target=%s AND report=%s AND first_day=%s AND last_day=%s"


def validate_range(start,end):
    if not 0 <= (end-start).days <= 365 or start.year<2005 or end>date.today()+DAY:
        raise HTTPException(422,"Choose up to 366 days through today")


def save(key,rows):
    with db() as conn:
        return conn.execute("""INSERT INTO bi_web_cache
            (org,project,source,target,report,first_day,last_day,payload)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
            ON CONFLICT(org,project,source,target,report,first_day,last_day)
            DO UPDATE SET payload=excluded.payload,synced_at=now()
            RETURNING synced_at""",(*key,Jsonb(rows))).fetchone()["synced_at"]


def cached(key,ttl,fetch):
    with db() as conn:
        old=conn.execute("SELECT payload,synced_at,extract(epoch FROM now()-synced_at) AS age FROM bi_web_cache WHERE "+KEYS,key).fetchone()
    if old and old["age"]<ttl:
        return {"rows":old["payload"],"synced":old["synced_at"]}
    try:
        rows=fetch()
    except Exception:
        if old:
            return {"rows":old["payload"],"synced":old["synced_at"],"warning":"Refresh failed. Showing cached data."}
        raise HTTPException(502,"Provider unavailable. Check property access, credentials and quota.") from None
    return {"rows":rows,"synced":save(key,rows)}


def clarity_accounts():
    return json.loads(os.getenv("CLARITY_TOKENS","{}"))


def collect_clarity(pair,day):
    token=clarity_accounts().get("/".join(pair))
    if token:
        return cached((*pair,"clarity","project","snapshot",day,day),86400,lambda:clarity_snapshot(token))


def summarize(items):
    if not items:
        return {}
    out={}
    for key in ("sessions","page_views","engaged_sessions","engagement_seconds","conversions","clicks","impressions"):
        if all(key in row for row in items):
            out[key]=sum(row[key] for row in items)
    if len(items)==1 and "active_users" in items[0]:
        out["active_users"]=items[0]["active_users"]
    if out.get("sessions"):
        if "engaged_sessions" in out:
            out["engagement_rate"]=100*out["engaged_sessions"]/out["sessions"]
        if "engagement_seconds" in out:
            out["seconds_per_session"]=out["engagement_seconds"]/out["sessions"]
    if out.get("impressions"):
        if "clicks" in out:
            out["ctr"]=100*out["clicks"]/out["impressions"]
        if all("position" in r for r in items):
            out["position"]=sum(r["position"]*r["impressions"] for r in items)/out["impressions"]
    return out


def bucket(day,group):
    if group=="week":
        return day-timedelta(days=day.weekday())
    if group=="month":
        return day.replace(day=1)
    return day


def aggregate(rows,start,end,group):
    days={}
    for row in rows:
        days[row["label"]]=row
    groups={}
    consecutive=[]
    alerts=[]
    for offset in range((end-start).days+1):
        day=start+timedelta(days=offset)
        key=str(bucket(day,group))
        values=groups.setdefault(key,[])
        item=days.get(str(day))
        values.append(item)
        if not item or "sessions" not in item:
            consecutive=[]
            continue
        if len(consecutive)>=7:
            baseline=sum(consecutive[-7:])/7
            if baseline>=10 and item["sessions"]<=baseline*0.6:
                alerts.append(f"{day}: sessions fell at least 40% below the prior seven-day mean.")
        consecutive.append(item["sessions"])
    trend=[]
    for label,items in groups.items():
        valid=[v for v in items if v is not None]
        values=summarize(valid)
        if group!="day":
            values.pop("active_users",None)
        trend.append({"day":label,"coverage":f"{len(valid)}/{len(items)}",**values})
    return {"series":trend,"missing":(end-start).days+1-len(days),"alerts":alerts}


@router.get("/{org}/{project}/web")
def web(start:date,end:date,source:Literal["ga4","search"],group:Literal["day","week","month"]="day",
        detail:str="summary",pair=Depends(scope)):
    validate_range(start,end)
    target=configured().get("/".join(pair),{}).get(source)
    if not target:
        raise HTTPException(409,"Source not configured for this project")
    def load(dim):
        a,b=(date.today(),date.today()) if dim=="live" else (start,end)
        result=cached((*pair,source,target,dim,a,b),60 if dim=="live" else 3600,
                      lambda:google_report(source,target,a,b,dim))
        return result
    if detail!="summary":
        allowed=set(GA_DIM)|{"live"} if source=="ga4" else {"query","page","country","device"}
        if detail not in allowed:
            raise HTTPException(422,"Unsupported dimension")
        return load(detail)
    daily=load("day")
    normalized=[]
    for row in daily["rows"]:
        normalized.append({**row,"label":str(date.fromisoformat(row["label"]))})
    summary=aggregate(normalized,start,end,group)
    total=load("total")
    summary["totals"]=summarize(total["rows"])
    warnings=[x["warning"] for x in (total,daily) if x.get("warning")]
    if source=="ga4" and group!="day":
        unique=load(group)
        if unique.get("warning"):
            warnings.append(unique["warning"])
        lookup={r["label"]:r["active_users"] for r in unique["rows"]}
        for row in summary["series"]:
            key=date.fromisoformat(row["day"]).strftime("%G%V" if group=="week" else "%Y%m")
            if key in lookup:
                row["active_users"]=lookup[key]
    with db() as conn:
        last=conn.execute("""SELECT max(synced_at) AS stamp FROM bi_web_cache
            WHERE org=%s AND project=%s AND source=%s AND target=%s AND report='daily-sync'""",
            (*pair,source,target)).fetchone()["stamp"]
    return {**summary,"synced":daily["synced"],"last_import":last,"warnings":warnings}


@router.get("/{org}/{project}/web-notes")
def notes(start:date,end:date,pair=Depends(scope)):
    validate_range(start,end)
    with db() as conn:
        records=conn.execute("""SELECT kind,title,details,changed FROM bi_records
             WHERE org=%s AND project=%s AND kind IN ('research','competitor') ORDER BY changed DESC""",pair).fetchall()
        clarity=conn.execute("""SELECT first_day,synced_at,payload FROM bi_web_cache
             WHERE org=%s AND project=%s AND source='clarity' AND first_day BETWEEN %s AND %s
             ORDER BY first_day DESC""",(*pair,start,end)).fetchall()
    return {"records":records,"clarity":clarity,"clarity_enabled":"/".join(pair) in clarity_accounts(),
            "sources":list(configured().get("/".join(pair),{}))}
