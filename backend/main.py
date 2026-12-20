import os
import time
import secrets
from contextlib import asynccontextmanager
from typing import Annotated

import psycopg
from psycopg.rows import dict_row
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, StringConstraints, field_validator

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
    with connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS yb_events (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            visitor varchar(100) NOT NULL,
            name varchar(100) NOT NULL,
            occurred_ms bigint NOT NULL
        )""")
        db.execute("CREATE INDEX IF NOT EXISTS yb_events_time ON yb_events (occurred_ms, id)")
    yield


app = FastAPI(lifespan=lifespan, dependencies=[Depends(authorize)])


@app.get("/events")
def events():
    with connect() as db:
        return db.execute('''SELECT visitor AS "user", name AS event, occurred_ms AS time
                             FROM yb_events ORDER BY occurred_ms DESC, id DESC LIMIT 100000''').fetchall()[::-1]


@app.post("/events", status_code=201)
def ingest(batch: Annotated[list[Event], Field(min_length=1, max_length=100000)]):
    with connect() as db, db.cursor() as cursor:
        with cursor.copy("COPY yb_events (visitor, name, occurred_ms) FROM STDIN") as stream:
            for row in batch:
                stream.write_row((row.user, row.event, row.time))
    return {"inserted": len(batch)}
