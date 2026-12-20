"""Only server-configured properties and repositories can be queried."""
import os
import json
import re
from urllib.parse import quote
import requests
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession


def configured():
    return json.loads(os.getenv("BI_SOURCES", "{}"))


def github(repo, day):
    if not re.fullmatch(r"[\w-]+/[\w.-]+", repo) or ".." in repo or repo.endswith("/."):
        raise ValueError("Invalid repository")
    headers = {"Accept": "application/vnd.github+json"}
    if os.getenv("GH_READ_TOKEN"):
        headers["Authorization"] = "Bearer " + os.environ["GH_READ_TOKEN"]
    total = 0
    for page in range(1, 21):
        res = requests.get(f"https://api.github.com/repos/{repo}/commits",
                           params={"since": day+"T00:00:00Z", "until": day+"T23:59:59Z",
                                   "per_page": 100, "page": page},
                           headers=headers, timeout=12, allow_redirects=False)
        if res.status_code != 200:
            raise ValueError("GitHub request failed")
        data = res.json()
        total += len(data)
        if len(data) < 100:
            return {"commits": total}
    raise ValueError("Commit volume exceeds limit")


def google_session(source):
    scope = "analytics.readonly" if source == "ga4" else "webmasters.readonly"
    credentials = json.loads(os.environ["GOOGLE_CREDENTIALS_JSON"]) if os.getenv("GOOGLE_CREDENTIALS_JSON") else None
    factory = service_account.Credentials
    options = {"scopes":["https://www.googleapis.com/auth/"+scope]}
    creds = (factory.from_service_account_info(credentials, **options) if credentials else
             factory.from_service_account_file(os.environ["GOOGLE_APPLICATION_CREDENTIALS"], **options))
    return AuthorizedSession(creds)


GA_METRICS = {
    "sessions":"sessions", "active_users":"activeUsers", "page_views":"screenPageViews",
    "engaged_sessions":"engagedSessions", "engagement_seconds":"userEngagementDuration",
    "conversions":"keyEvents"
}
GA_DIM = {"day":"date","week":"isoYearIsoWeek","month":"yearMonth","channel":"sessionDefaultChannelGroup",
          "device":"deviceCategory","country":"country","city":"city","page":"pagePath","browser":"browser"}


def google_report(source,target,start,end,dimension="total"):
    dates = {"startDate":str(start),"endDate":str(end)}
    with google_session(source) as client:
        if source=="ga4":
            if not target.isdigit():
                raise ValueError("Invalid property")
            base = f"https://analyticsdata.googleapis.com/v1beta/properties/{target}:"
            if dimension=="live":
                url = base+"runRealtimeReport"
                body = {"metrics":[{"name":"activeUsers"}]}
            else:
                url = base+"runReport"
                body = {"dateRanges":[dates],"metrics":[{"name":v} for v in GA_METRICS.values()]}
                if dimension!="total":
                    body["dimensions"]=[{"name":GA_DIM[dimension]}]
                    if dimension not in ("day","week","month"):
                        order = "screenPageViews" if dimension=="page" else "sessions"
                        body.update(limit="50",orderBys=[{"metric":{"metricName":order},"desc":True}])
        elif source=="search":
            url = "https://www.googleapis.com/webmasters/v3/sites/"+quote(target,safe="")+"/searchAnalytics/query"
            body = {**dates,"rowLimit":500 if dimension=="day" else 50,"dataState":"all"}
            if dimension!="total":
                body["dimensions"]=["date" if dimension=="day" else dimension]
        else:
            raise ValueError("Unknown provider")
        response=client.post(url,json=body,timeout=18)
        response.raise_for_status()
        raw=response.json().get("rows",[])
    output=[]
    for row in raw:
        if source=="ga4":
            names=["active_users"] if dimension=="live" else list(GA_METRICS)
            values={k:float(v["value"]) for k,v in zip(names,row["metricValues"],strict=True)}
            label=row.get("dimensionValues",[{"value":"total"}])[0]["value"]
        else:
            values={k:float(row[k]) for k in ("clicks","impressions","position")}
            values["ctr"]=100*row["ctr"]
            label=row.get("keys",["total"])[0]
        output.append({"label":label,**values})
    return output


def pull(source,target,day):
    if source=="github":
        return github(target,day)
    rows=google_report(source,target,day,day)
    if not rows:
        return {}
    keys=GA_METRICS if source=="ga4" else ("clicks","impressions")
    return {k:rows[0][k] for k in keys}


def clarity_snapshot(token):
    res=requests.get("https://www.clarity.ms/export-data/api/v1/project-live-insights",
                     params={"numOfDays":1},headers={"Authorization":"Bearer "+token},
                     timeout=15,allow_redirects=False)
    if res.status_code!=200:
        raise ValueError("Clarity unavailable")
    return [{"label":r["metricName"],"metrics":r.get("information",[])[:10]} for r in res.json()
            if any(k in r["metricName"].lower() for k in ("click","scroll","engagement","traffic","browser","device"))]
