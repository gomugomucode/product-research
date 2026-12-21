from pathlib import Path
from typing import Literal
import hashlib
import re
from dotenv import load_dotenv


import os
import time
import secrets
from contextlib import asynccontextmanager
from typing import Annotated

import psycopg
from psycopg.rows import dict_row
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, StringConstraints, field_validator

load_dotenv(Path(__file__).with_name(".env"))

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class Event(BaseModel):
    user: Label
    event: Label
    time: int = Field(strict=True, ge=1000000000000)

    @field_validator("time")
    @classmethod
    def valid_time(cls, value):
        if value > time.time_ns() // 1000000 + 60000:
            raise ValueError("Event is in the future")
        return value


def connect():
    return psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=10,
                           prepare_threshold=None, row_factory=dict_row)


def authorize(authorization: str = Header(default="")):
    expected = "Bearer " + os.environ["ANALYTICS_KEY"]
    if not secrets.compare_digest(authorization.encode(), expected.encode()):
        raise HTTPException(401, "Invalid analytics key")


@asynccontextmanager
async def lifespan(app):
    if len(os.getenv("ANALYTICS_KEY", "")) < 32:
        raise RuntimeError("Configure ANALYTICS_KEY with at least 32 characters")
    if os.getenv("AUTO_MIGRATE", "yes") == "yes":
        with connect() as db:
            db.execute(Path(__file__).with_name("schema.sql").read_text())
            db.execute(Path(__file__).with_name("accounts.sql").read_text())
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.responses import JSONResponse


@app.exception_handler(RequestValidationError)
async def validation_error(request, exc):
    if request.url.path.startswith("/bi/account/"):
        return JSONResponse({"detail":"Check workspace, username and passphrase requirements."},status_code=422)
    if request.url.path.startswith("/bi/response/"):
        return JSONResponse({"detail":"Invalid survey request."},status_code=422)
    return await request_validation_exception_handler(request,exc)


@app.middleware("http")
async def no_cache(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    return response


@app.get("/health/live")
def live():
    return {"status":"live"}


@app.get("/health/ready")
def ready():
    try:
        with connect() as conn:
            for table in ("yb_events","yb_tools","yb_alerts","bi_projects","bi_daily","bi_records","pi_accounts","pi_sessions","pi_invites","pi_login_limits"):
                conn.execute("SELECT 1 FROM public." + table + " LIMIT 0")
    except (psycopg.Error, KeyError):
        raise HTTPException(503,"Database unavailable") from None
    return {"status":"ready"}


legacy = APIRouter(dependencies=[Depends(authorize)])


@legacy.get("/events")
def events():
    with connect() as db:
        return db.execute('''SELECT visitor AS "user", name AS event, occurred_ms AS time
                             FROM yb_events ORDER BY occurred_ms DESC, id DESC LIMIT 100000''').fetchall()[::-1]


@legacy.post("/events", status_code=201)
def ingest(batch: Annotated[list[Event], Field(min_length=1, max_length=100000)]):
    with connect() as db, db.cursor() as cursor:
        with cursor.copy("COPY yb_events (visitor, name, occurred_ms) FROM STDIN") as stream:
            for row in batch:
                stream.write_row((row.user, row.event, row.time))
        for rule in db.execute("SELECT name,value FROM yb_tools WHERE kind='Rule' AND enabled").fetchall():
            count = sum(row.event.startswith(rule["value"]) for row in batch)
            if count:
                db.execute("INSERT INTO yb_alerts(message) VALUES (%s)",
                           (f"{rule['name']} · {count} events beginning with {rule['value']}",))
    return {"inserted": len(batch)}


class Tool(BaseModel):
    kind: Literal["Flag", "Experiment", "Survey", "Rule"]
    name: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,40}$")]
    value: Label
    percent: int = Field(ge=0, le=100)
    enabled: bool


@legacy.get("/tools")
def tools():
    with connect() as db:
        return {
            "items": db.execute("SELECT * FROM yb_tools ORDER BY kind,name").fetchall(),
            "alerts": db.execute("SELECT * FROM yb_alerts ORDER BY id DESC LIMIT 200").fetchall()
        }


@legacy.post("/tools")
def configure(tool: Tool):
    with connect() as db:
        db.execute("""INSERT INTO yb_tools(kind,name,value,percent,enabled)
            VALUES (%s,%s,%s,%s,%s) ON CONFLICT(kind,name) DO UPDATE
            SET value=excluded.value, percent=excluded.percent, enabled=excluded.enabled""",
            (tool.kind, tool.name, tool.value, tool.percent, tool.enabled))
    return tool


@legacy.post("/seen/{item_id}")
def seen(item_id: int):
    with connect() as db:
        db.execute("UPDATE yb_alerts SET seen=true WHERE id=%s", (item_id,))
    return {"seen": item_id}


class Visitor(BaseModel):
    user: Label


@legacy.post("/evaluate")
def evaluate(visitor: Visitor):
    result = {"Flag": {}, "Experiment": {}, "Survey": {}}
    with connect() as db:
        for item in db.execute("SELECT * FROM yb_tools WHERE enabled AND kind != 'Rule'").fetchall():
            kind, name = item["kind"], item["name"]
            seed = f"{kind}:{name}:{visitor.user}".encode()
            bucket = int.from_bytes(hashlib.sha256(seed).digest()[:4], "big") % 100
            active = bucket < item["percent"]
            if kind == "Survey":
                if active:
                    result[kind][name] = item["value"]
            else:
                result[kind][name] = active if kind == "Flag" else ("B" if active else "A")
    return result


class Query(BaseModel):
    sql: str = Field(max_length=500)


@legacy.post("/query")
def query(body: Query):
    # Generate SQL exclusively from allowlisted tokens. No raw input is executed.
    text = " ".join(body.sql.lower().split()).removesuffix(";")
    match = re.fullmatch(
        r"select (name|visitor), count\(\*\) from yb_events group by \1"
        r"(?: order by count\(\*\) desc)?(?: limit ([0-9]{1,3}))?", text)
    if match:
        column = {"name": "name", "visitor": "visitor"}[match[1]]
        limit = min(int(match[2] or 100), 500)
        order = "count(*) DESC, " if "order by" in text else ""
        sql = f"SELECT {column}, count(*) AS total FROM yb_events GROUP BY {column} ORDER BY {order}{column} LIMIT %s"
    else:
        match = re.fullmatch(r"select \* from yb_events(?: limit ([0-9]{1,3}))?", text)
        if not match:
            raise HTTPException(400, "Use one of the supported SELECT templates")
        limit = min(int(match[1] or 100), 500)
        sql = "SELECT * FROM yb_events ORDER BY occurred_ms DESC,id DESC LIMIT %s"
    with connect() as db:
        db.execute("SET TRANSACTION READ ONLY")
        db.execute("SET LOCAL statement_timeout='3s'")
        return db.execute(sql, (limit,)).fetchall()

from intelligence import router
app.include_router(legacy)
app.include_router(router, prefix="/bi")


@app.get("/health/workers", dependencies=[Depends(authorize)])
def workers():
    from redis import Redis, RedisError
    try:
        with Redis.from_url(os.environ["REDIS_URL"], socket_timeout=4, socket_connect_timeout=4) as redis:
            if redis.get("yb:beat:processed") == b"1":
                return {"status":"ready"}
    except (KeyError, RedisError):
        pass
    raise HTTPException(503,"No recent scheduled heartbeat")

from website import router as web_router
app.include_router(web_router, prefix="/bi")

from product import router as product_router
app.include_router(product_router, prefix="/bi")

from accounts import router as accounts_router
app.include_router(accounts_router,prefix="/bi/account")
