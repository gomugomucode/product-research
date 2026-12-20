# Yarsha Byte Analytics

Next.js App Router dashboard and Python FastAPI service backed by Neon PostgreSQL. The original index.html and DASHBOARD.md remain as an offline prototype.

## Backend

Use a dedicated Neon development branch. Copy the pooled connection string with TLS enabled from Neon Connect. In backend/.env (ignored by Git), set DATABASE_URL to that string and ANALYTICS_KEY to a private random token of at least 32 characters. Generate one with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Never send the database URL to the browser.

PowerShell with Python 3.12:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn main:app --env-file .env
```

Startup creates yb_events and its index if missing. The database role needs permission to create them. For the integration test use a disposable branch configured in .env. The test writes and removes a unique test visitor.

```powershell
.\.venv\Scripts\python -m pip install pytest httpx
.\.venv\Scripts\python -c "from dotenv import load_dotenv; load_dotenv('.env'); import pytest; raise SystemExit(pytest.main(['-q']))"
```

## Frontend

In another terminal with Node.js 22:

```powershell
cd frontend
npm install
npm test
npm run build
npm run start
```

Open http://localhost:3000. Start in sandbox mode or enter ANALYTICS_KEY to load saved events. Connecting replaces sandbox data. Import appends rows and repeated imports create duplicates. Refresh fetches the latest data. Disconnect restores the demo. Set API_ORIGIN before building if FastAPI runs elsewhere. Use HTTPS outside localhost.

## API

GET /events returns the newest 100,000 rows in chronological order. POST /events accepts an array of 1–100,000 objects with user and event strings (1–100 characters) and time in Unix milliseconds. Both require Authorization: Bearer followed by a space and the analytics key. Next.js proxies /api/events to FastAPI /events.

Reports use the loaded rows only, including today and the preceding 6 or 29 UTC days. Funnel steps count distinct visitors in order. Search only filters the recent event table.

Single workspace for trusted operators. Anyone with the key can read and append all events. Keep it out of public tracking scripts. Use pseudonymous visitor IDs. Add per-user authorization, request limits and retention controls before a public rollout.

## Manual analytics tools

No AI service, model, or API key for an AI provider is required. Ctrl+K or Cmd+K filters navigation by tool name. Overview has an ordered funnel and date range. Saved reports retain names, step labels and date ranges in this browser only. People opens an exact visitor timeline in Activity. Product analytics ranks events by count.

Web analytics counts events named `Page: /pricing` and similar paths. Error tracking counts events named `Error: Request timeout` and similar labels. These are explicit event conventions. Instrument the source application or import JSON. Do not include personal details or credentials in labels.
