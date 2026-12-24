# Report generation load test

The k6 test sends one PDF resume and job description per account to the interview report API. The API returns the report after generation and storage. The test reopens it as the owner and, with two or more accounts, confirms a different user receives HTTP 404.

## Set up

1. Install [Grafana k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) and confirm that `k6 version` runs.
2. Use a local or staging API configured with MongoDB, Google sign-in, and Groq. Point `K6_BASE_URL` to the API origin. It defaults to `http://localhost:3000`.
3. Sign in with separate test Google accounts using separate browser profiles. In DevTools, find the request to `/api/me` or generate a report and inspect the API request headers. Copy the value of the `Cookie` request header for each account into a private local fixture. Session cookies grant access to their associated accounts. Keep them out of Git, terminal logs, and shared output.
4. Copy `report-users.example.json` to `report-users.local.json` in this directory. Replace the sample values with the test session cookies and text-based synthetic resume PDFs, with a matching job description per account. Keep test PDFs under `fixtures/` or supply absolute file paths. Relative paths in the fixture are resolved from the script directory.

## Run from the repository root

```powershell
$env:K6_BASE_URL = "http://localhost:3000"
$env:REPORT_TEST_USERS = "1"
k6 run .\tests\load\generate-report.js

$env:REPORT_TEST_USERS = "10"
k6 run .\tests\load\generate-report.js
```

The script checks the sessions through `/api/me` before sending generation requests. It uses the first N entries from the fixture, one distinct account per virtual user. Set `REPORT_TEST_DATA` to use another fixture path and `REPORT_P95_MS` to add a p95 latency limit in milliseconds.

A run passes when all requested reports are generated and all checks pass. Read `report_generation_ms` for end-to-end latency on completed reports and `reports_completed` for the completion count. k6 includes HTTP statuses in its metrics. HTTP 429 from the generation endpoint indicates provider rate limiting in this app. An expected 404 during the account isolation check counts as success.

Run the one-user smoke test before increasing concurrency. Each request uses the configured Groq quota and creates a report in the target database.
