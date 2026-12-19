# Combined interview report

Upload a text-based resume PDF up to 5 MB and enter the target job description. A self-description is optional.

One submission to POST /api/interview/generate returns one report. The overview includes the resume match score, questions, skill gaps and preparation plan. Expand any detected project to see 10 technical questions, 10 behavioral questions, sample answers, skill gaps and seven days of practice.

Project detection uses resume text. No repository access or manual confirmation is needed. If no projects are detected, the overview is still available.

## How it works

1. The server validates the inputs and generates the overview. It saves each project’s ID, name, resume excerpts and skill gaps in the same MongoDB report. The browser receives the overview and a list of project IDs and names.
2. Opening a project sends `POST /api/interview/:reportId/projects/:projectId/practice`. The server checks the signed-in user and uses the saved inputs. The browser doesn't resend the PDF.
3. MongoDB lets one request claim the project. Other tabs receive HTTP 202 while it is being prepared. A failed request releases the claim. A claim left by a crashed server expires after five minutes.
4. The server checks the questions and plan before saving them. Reopening the same project uses React state or the saved database section. A failed section can be retried without regenerating the overview.

Normally the overview takes two AI calls, including validation. Each new project opened adds one call. Repairs and provider retries can add calls. Opening every project can cost more requests than the previous paired generation.
