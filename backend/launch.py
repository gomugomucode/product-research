"""One image for the API, queue worker and singleton scheduler."""
import os

if __name__ == "__main__":
    role = os.getenv("SERVICE_ROLE", "api")
    if role == "api":
        import uvicorn
        uvicorn.run("main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
    elif role in {"worker","beat"}:
        args = ["celery", "-A", "jobs:app", role, "--loglevel=INFO"]
        args += ["--concurrency=2"] if role=="worker" else ["--schedule=/tmp/yb-schedule"]
        os.execvp("celery",args)
    else:
        raise SystemExit("Unknown SERVICE_ROLE")
