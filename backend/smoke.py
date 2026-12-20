"""No persistent writes on production. Test through the public Next.js origin."""
import os
import time
import requests

base = os.environ["FRONTEND_URL"].rstrip("/")
headers = {"Authorization": "Bearer "+os.environ["ANALYTICS_KEY"]}


def test(path, expected=200, auth=False):
    r = requests.get(base+path,headers=headers if auth else {},timeout=25,allow_redirects=False)
    if r.status_code != expected:
        raise RuntimeError(f"{path} returned {r.status_code}")
    print("PASS",path,expected,flush=True)
    return r


def check():
    for page in ("/","/intelligence"):
        if "/_next/" not in test(page).text:
            raise RuntimeError("Next.js not detected")
    for path in ("live","ready"):
        if test("/api/health/"+path).json()["status"] != path:
            raise RuntimeError(path)
    for path in ("events","tools","bi/projects","health/workers"):
        test("/api/"+path,401)
    if test("/api/bi/projects",auth=True).json()["admin"] is not True:
        raise RuntimeError("Admin login failed")
    if "items" not in test("/api/tools",auth=True).json():
        raise RuntimeError("Tool response missing")
    for attempt in range(36):
        try:
            if test("/api/health/workers",auth=True).json()["status"] == "ready":
                return
        except RuntimeError:
            pass
        time.sleep(5)
    raise RuntimeError("Scheduler heartbeat missing")


if __name__=="__main__":
    check()
