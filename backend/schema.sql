CREATE TABLE IF NOT EXISTS public.yb_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 visitor varchar(100) NOT NULL, name varchar(100) NOT NULL, occurred_ms bigint NOT NULL
);

CREATE INDEX IF NOT EXISTS yb_events_time ON public.yb_events (occurred_ms,id);

CREATE TABLE IF NOT EXISTS public.yb_tools (
 kind text NOT NULL, name text NOT NULL, value text NOT NULL, percent integer NOT NULL CHECK(percent BETWEEN 0 AND 100), enabled boolean NOT NULL, PRIMARY KEY(kind,name)
);

CREATE TABLE IF NOT EXISTS public.yb_alerts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, created_at timestamptz DEFAULT now(), message text NOT NULL, seen boolean NOT NULL DEFAULT false
);
