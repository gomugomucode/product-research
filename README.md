# Development release · individual workspace accounts

This branch is for isolated review. Production still uses the previous authentication system. Do not point a preview at the live API or use production keys for testing.

## Onboarding

1. Use a new disposable PostgreSQL database. With AUTO_MIGRATE=yes the API initializes schema.sql and accounts.sql on startup. With migrations disabled, apply both files on the development database before launching. Set ANALYTICS_KEY to a fresh random secret of at least 32 characters only for the operator event service. Do not share it with members.
2. In the backend environment run `python bootstrap.py demo owner` or `docker compose exec api python bootstrap.py demo owner`. Use a trusted terminal. The command provisions the first owner for this workspace and prints a one-time token. Never run it in a public CI log. Confirm ownership before provisioning any existing workspace ID.
3. In a private browser, open the frontend with `/#invite=TOKEN` appended to its origin. Use a new passphrase of at least 15 characters. After activation, sign in with workspace ID, username and passphrase. Tokens are held in memory. Refreshing requires a new login. Signing in again revokes the previous session. Sessions expire after eight hours.
4. From Manage workspace members choose a role and project scope, then send the one-time link privately to the intended recipient. Invitations expire in 24 hours. The recipient must know the workspace ID and assigned username for future logins. The link proves possession only. There is no email verification. A reset or disable revokes existing sessions and previous invitations. The current release has no self-service owner recovery.

| Capability | Owner | Editor | Viewer |
|---|---|---|---|
| Read product and web reports | Workspace | Assigned scope | Assigned scope |
| Change research, feedback, roadmaps and product KPIs | Yes | Assigned scope | No |
| Manage users, surveys, projects, accounting CSV, financial reports and manual sync | Yes | No | No |

Product KPI entries and notes are shared within their scope. Keep restricted financial data in the owner-only business module. The /events application remains a separate legacy single-dataset tool. Do not use it to ingest multiple companies' private events. Individual sessions cannot authorize its endpoints. Public survey links accept feedback only.

## Before rollout

Review account provisioning, owner recovery, access logs, rate limits and database roles independently. Google service accounts for provider reporting are unchanged. Legacy Google sign-in and the shared operator key no longer authorize /bi. Provision a verified owner for every workspace before switching. Restarting the old code would restore its old access model. Test only on disposable databases with ISOLATED_TEST_DB=yes.

# Product Intelligence

Open / for the PM and CPO research workspace. Quick analysis processes pasted comments in this tab only. Sign in to persist work in Neon. Workspace owners create products. Access is limited by membership and optional project scope.

1. Edit the product brief, pricing, audience, features and SWOT. Discover searches GitHub issues by repository, Hacker News comments by keyword and US App Store listings by name. These are on-demand public previews. Save relevant evidence individually. Submitted URLs are evidence links, not crawler targets.
2. Feedback accepts manual entries, authorized CSV exports and anonymous survey responses. CSV columns are text,source,url,rating,day,theme,sentiment. Only text is mandatory. Dates use YYYY-MM-DD, ratings 1–5 and labels Auto, Positive, Neutral or Negative. Up to 500 entries per batch. Exact normalized repeats on the same day, source, URL and rating are collapsed. Avoid personal information. Share survey links only with intended recipients and close them when done. Anyone with the link can respond.
3. Automatic labels use simple English vocabulary, short negation rules and keyword matches. Explicit sentiment overrides stars, which override language. Neutral can include unrecognized text. Verify before acting. Counts measure entries, not people. Results include the latest 5,000 project research records.
4. Compare manually verified alternatives. Feature gaps use comma-separated exact names after trimming and lowercasing. Track dated KPI observations and import pseudonymous event JSON from /events. The behavior summary replaces the previous one. Raw event IDs are not stored by this import.
5. Link comments to roadmap items. Use consistent reach periods and person-months for RICE. Existing initiative names update in place. Record decisions and print a report. Public sentiment is a selected sample and cannot establish total demand.

No AI models or external inference services are used. External APIs may have quotas. The /events dashboard is a separate global operator dataset. Business KPIs and website analytics remain available in the same signed-in workspace.

## Business intelligence

The new business workspace lives at **/intelligence**. The event dashboard is at **/events**. The legacy event operator key cannot open business or research workspaces.

## Run the stack

1. Copy backend/.env.example to backend/.env. Configure DATABASE_URL from the intended Neon branch with TLS enabled, plus a random ANALYTICS_KEY of at least 32 characters. For tests use an isolated database. Do not commit credentials.
2. Run `docker compose up --build` at the repository root. Open http://localhost:3000/intelligence and activate the account as described below. The UI binds to loopback. The Python API, Redis broker, Celery worker and scheduler stay on the internal network.
3. Create a project with lower-case organization and project slugs, for example yarshabyte/website and currency NPR. Each project uses a single currency. Import a CSV under Integrations. Choose dates covering those rows.

```csv
day,metric,amount
2026-01-01,revenue,14000
2026-01-01,expenses,8000
2026-01-01,investment,20000
```

Expect profit 6000 and ROI 30%. Values are daily totals. Recording a second value for the same source, day and metric replaces the previous value. Duplicate rows within one file fail validation. Use actual investment rather than repeating an opening balance. No currency conversion is applied. The revenue estimate projects one day past the last observation using ordinary least squares over at least seven contiguous observations. It is a trend estimate. Missing source data can distort totals.

## Optional integrations

- BI_SOURCES in backend/.env is a JSON map, for example `{"yarshabyte/website":{"github":"gomugomucode/product-research","ga4":"12345678","search":"sc-domain:example.com"}}`. Replace examples with authorized properties. Remove unused entries. Set GH_READ_TOKEN only if needed, with read access limited to selected repositories. GitHub counts default-branch commits by UTC day, not developer productivity.
- Enable Analytics Data and Search Console APIs. Grant your service account read access to the intended properties. Put its credentials outside the build contexts in private/google.json. For non-Docker execution set GOOGLE_APPLICATION_CREDENTIALS to its local path. GA4 and Search Console dates follow provider reporting calendars. Empty responses do not erase existing rows.
- Run one Celery beat instance. At 06:00 UTC the worker refreshes four recently completed days and saves a rolling 30-day snapshot per project. Use manual sync to backfill older days. Missing credentials or provider quotas can leave gaps. Client report supports print/PDF and saved snapshots. Check coverage before sharing. No automatic external delivery.
- Projects tracks tasks, milestones, owners and deadlines. Competitors records public evidence supplied by an operator. Source URLs are links, never fetched by the backend. Prices and feature observations are user-entered. No competitor traffic inference or scraping.

## Deployment and validation

Compose is a local deployment recipe. Before public exposure configure a TLS reverse proxy, login protection, backups, secret management and rate limits. The workflow in .github/workflows/check.yml runs the Python suite on isolated Postgres plus frontend tests and build. Never enable ISOLATED_TEST_DB on a shared branch. Redis and external service credentials are unnecessary for these tests.

## Event dashboard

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

Open http://localhost:3000/events. Start in sandbox mode or enter ANALYTICS_KEY to load saved events. Connecting replaces sandbox data. Import appends rows and repeated imports create duplicates. Refresh fetches the latest data. Disconnect restores the demo. Set API_ORIGIN before building if FastAPI runs elsewhere. Use HTTPS outside localhost.

## API

GET /events returns the newest 100,000 rows in chronological order. POST /events accepts an array of 1–100,000 objects with user and event strings (1–100 characters) and time in Unix milliseconds. Both require Authorization: Bearer followed by a space and the analytics key. Next.js proxies /api/events to FastAPI /events.

Reports use the loaded rows only, including today and the preceding 6 or 29 UTC days. Funnel steps count distinct visitors in order. Search only filters the recent event table.

Single workspace for trusted operators. Anyone with the key can read and append all events. Keep it out of public tracking scripts. Use pseudonymous visitor IDs. Add per-user authorization, request limits and retention controls before a public rollout.

## Manual analytics tools

No AI service, model, or API key for an AI provider is required. Ctrl+K or Cmd+K filters navigation by tool name. Overview has an ordered funnel and date range. Saved reports retain names, step labels and date ranges in this browser only. People opens an exact visitor timeline in Activity. Product analytics ranks events by count.

Web analytics counts events named `Page: /pricing` and similar paths. Error tracking counts events named `Error: Request timeout` and similar labels. These are explicit event conventions. Instrument the source application or import JSON. Do not include personal details or credentials in labels.

## Neon and operators

The production branch br-sweet-block-bmxwc0np in project small-dust-09565001 has the tables in backend/schema.sql. No credentials are committed. From backend, after installing requirements, run `.\.venv\Scripts\python start_neon.py` in PowerShell. Without DATABASE_URL this prompts privately for the Neon role password and uses the configured branch endpoint with TLS verification. Without ANALYTICS_KEY it prompts for your dashboard key. For a hosted API set both environment variables in your hosting provider and use uvicorn main:app. Do not expose operator credentials to website visitors.

## Tools and instrumentation

Use authenticated server-side requests. POST /events accepts batches with event, user and time (Unix milliseconds). Only record interactions after appropriate consent. Use pseudonymous IDs and sanitized labels. Do not send personal details, typed content, URLs with query strings or authorization data.

- Session replay reconstructs a timed event sequence with a 30-minute inactivity boundary, not a video or DOM recording. Send Page: /pricing then Click: 30,60 (viewport percentages). Heatmaps aggregate these clicks by page. The most recent 500 session starts in the chosen window are selectable.
- Create flags, experiments, surveys and prefix rules in the connected dashboard. POST /evaluate with {"user":"v1"} from your trusted server. Apply the Flag boolean in your own app. Experiment returns A or B. Record Experiment: cart:B when showing variant B of cart, then the configured goal event. Conversion uses first exposure per visitor in the report window. Use a new name for a new experiment.
- Survey returns active questions by name. Send Survey: ease:5 for a 5/5 response to ease. Each rating counts. The dashboard can also collect a rating manually.
- Logs selects Log: and Error: events. Automation creates one inbox notification per matching rule per incoming batch. Open Notifications or refresh the inbox to see the latest 200. No outbound messages are sent.
- SQL editor accepts only the shown SELECT forms on yb_events, using name or visitor for grouping. Results span the database, limited to 500. Arbitrary SQL is unavailable.
- Use a separate disposable database for tests. ISOLATED_TEST_DB=yes enables tests that leave fixtures in that database. Never set it for production.

### Optional browser recorder

Import startRecording from /interaction-recorder.mjs in your own application after consent. Pass a fixed route label and a send callback that relays each event to your own authenticated server. Your server must validate the fields, attach a pseudonymous visitor ID, rate-limit submissions and forward batches to FastAPI. Never proxy arbitrary operator endpoints. Stop on navigation or consent withdrawal. Mark excluded regions with data-private.

```js
const stop = startRecording({page: '/pricing', send: sendToYourServer})
// On cleanup:
stop()
```

## Website Analytics & Market Trends

Visit /intelligence/analytics and sign in. Select or create a business project. Set BI_SOURCES on both API and worker as described above. Use GOOGLE_CREDENTIALS_JSON as a private alternative to a service-account file. Never expose Google keys to the frontend. Optional CLARITY_TOKENS is a private JSON mapping of org/project to the Clarity export token on API and worker. Keep tokens out of BI_SOURCES.

- The scheduler revisits four complete days at 06:00 UTC. It stores daily metrics and the last successful nonempty import. Clarity archives a rolling 24-hour export once per day from configuration onward. Snapshot dates refer to collection time.
- Interactive reports fetch the selected date range from the provider, cached for an hour by project, property and dimension. Realtime uses a one-minute cache. The dashboard uses Nepal preset dates. Provider time zones still determine each source day. Weekly groups start Monday. Boundary buckets cover only selected dates. Use Last calendar month for full month comparisons.
- GA4 unique counts come from whole-period or grouped provider reports. Missing days stay blank. CTR uses total clicks divided by total impressions. Weighted search position uses impressions. Key events use the GA4 property configuration. The traffic alert requires seven previous consecutive reported days in range with a mean of at least 10 and a decline of at least 40%. Query opportunities require 1,000 impressions and CTR below 2%.
- Market Research opens Google Trends for manual comparison and saves dated evidence. No automated Trends access or exact search volumes are assumed. Research titles are update keys. The separate legacy session viewer is operator-only.
