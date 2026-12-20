import os
from datetime import date,timedelta
from celery import Celery
from celery.schedules import crontab
from connectors import configured
from intelligence import db, report, save_record, sync_one

app = Celery("jobs",broker=os.environ["REDIS_URL"])
app.conf.update(task_ignore_result=True, broker_connection_retry_on_startup=True,
                task_serializer="json",accept_content=["json"],timezone="UTC",
                worker_prefetch_multiplier=1)
app.conf.beat_schedule = {
    "heartbeat":{"task":"jobs.heartbeat","schedule":60.0,"options":{"expires":90}},
    "daily":{"task":"jobs.daily","schedule":crontab(hour=6,minute=0)}}


@app.task
def heartbeat():
    from redis import Redis
    with Redis.from_url(os.environ["REDIS_URL"],socket_timeout=5) as redis:
        redis.set("yb:beat:processed","1",ex=180)


@app.task
def daily():
    with db() as conn:
        projects=conn.execute("SELECT org,slug FROM bi_projects").fetchall()
    for row in projects:
        refresh.delay(row["org"],row["slug"])


@app.task
def refresh(org,slug):
    pair=(org,slug)
    end=date.today()-timedelta(days=1)
    start=end-timedelta(days=29)
    missing=[]
    for source in configured().get(org+"/"+slug,{}):
        for offset in range(4):
            try:
                sync_one(pair,source,end-timedelta(days=offset))
            except Exception:
                missing.append([source,offset])
    from website import collect_clarity
    try:
        collect_clarity(pair,date.today())
    except Exception:
        missing.append(["clarity",0])
    data=report(pair,start,end)
    for key in ("records","sources"):
        data.pop(key)
    save_record(pair,"snapshot",str(end),{**data,"start":str(start),"sync_errors":missing})
