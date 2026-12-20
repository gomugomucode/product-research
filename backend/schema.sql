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

CREATE TABLE IF NOT EXISTS public.bi_projects (
 org text NOT NULL, slug text NOT NULL, currency text NOT NULL,
 PRIMARY KEY(org,slug)
);
CREATE TABLE IF NOT EXISTS public.bi_daily (
 org text NOT NULL, project text NOT NULL, day date NOT NULL, source text NOT NULL,
 metric text NOT NULL, amount numeric(20,2) NOT NULL,
 PRIMARY KEY(org,project,day,source,metric),
 FOREIGN KEY(org,project) REFERENCES public.bi_projects(org,slug)
);
CREATE TABLE IF NOT EXISTS public.bi_records (
 org text NOT NULL, project text NOT NULL, kind text NOT NULL, title text NOT NULL,
 details jsonb NOT NULL, changed timestamptz DEFAULT now(),
 PRIMARY KEY(org,project,kind,title),
 FOREIGN KEY(org,project) REFERENCES public.bi_projects(org,slug)
);

CREATE TABLE IF NOT EXISTS public.bi_web_cache (
 org text NOT NULL, project text NOT NULL, source text NOT NULL,
 target text NOT NULL, report text NOT NULL, first_day date NOT NULL, last_day date NOT NULL,
 payload jsonb NOT NULL, synced_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(org,project,source,target,report,first_day,last_day),
 FOREIGN KEY(org,project) REFERENCES public.bi_projects(org,slug)
);
