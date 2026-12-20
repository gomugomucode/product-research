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


def pull(source, target, day):
    if source == "github":
        return github(target, day)
    if source not in ("ga4", "search"):
        raise ValueError("Unsupported source")
    scope = "analytics.readonly" if source == "ga4" else "webmasters.readonly"
    creds = service_account.Credentials.from_service_account_file(
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"],
        scopes=["https://www.googleapis.com/auth/"+scope])
    with AuthorizedSession(creds) as client:
        dates = {"startDate": day, "endDate": day}
        if source == "ga4":
            if not target.isdigit():
                raise ValueError("Invalid property")
            url = f"https://analyticsdata.googleapis.com/v1beta/properties/{target}:runReport"
            body = {"dateRanges": [dates], "metrics": [{"name":"sessions"},{"name":"activeUsers"}]}
        else:
            url = "https://www.googleapis.com/webmasters/v3/sites/"+quote(target,safe="")+"/searchAnalytics/query"
            body = dates
        res = client.post(url, json=body, timeout=15)
        res.raise_for_status()
        rows = res.json().get("rows", [])
        if not rows:
            return {}
        if source == "ga4":
            values = rows[0]["metricValues"]
            return {"sessions":int(values[0]["value"]), "active_users":int(values[1]["value"])}
        return {key:int(rows[0][key]) for key in ("clicks","impressions")}
