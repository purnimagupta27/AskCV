# Combined interview report

Upload a text-based resume PDF up to 5 MB and paste a company's job posting with responsibilities or skill requirements. AskCV supports any profession. Relevant education, skills, experience or projects can justify a career change. Clearly unrelated resume and role combinations receive a field-specific validation error.

## Request flow

1. `interview.routes.ts` authenticates the user and Multer accepts the upload.
2. `resume-input.ts` checks the required fields and PDF signature, extracts text and rejects unreadable PDFs. These checks use no AI.
3. `interview-validation.service.ts` calls Groq once to validate the resume and posting, extract hard skills and evidence, estimate the match score and draft a seven-day plan. The corresponding prompts are `interview-validation.prompt.ts` and `skill-evidence.prompt.ts`.
4. `skill-gaps.ts` verifies quotes, resolves aliases and directional skill relationships, deduplicates requirements and returns one list of missing hard skills. Required skills precede responsibilities and preferred skills. Soft skills and general qualifications are excluded.
5. `ai.service.ts` sends only the resume to the second Groq request. `interview.prompt.ts` asks for 10 technical and 10 behavioral questions, intentions, sample answers and project excerpts. The backend checks for duplicates, missing fields and unsupported tools from its known technology list. Replacement requests receive only the resume and retained question text.
6. The backend checks the score, seven consecutive days, coverage of verified gaps and required-before-preferred ordering. If needed, a separate repair request receives the resume, posting and verified gaps and can replace only the invalid score or plan. `interview.controller.ts` saves the complete report through `interview.model.ts` and returns the API response. Failed reports are never saved. The client preserves both inputs for a retry.

The normal success path uses two Groq calls. Local validation failures use zero calls and incompatible inputs typically use one. Corrections, split question batches and rate-limit retries can add calls.

## Groq setup

Set `GROQ_API_KEY` in `server/.env` and restart the backend. AskCV sends AI requests only to Groq. Both stages require models that support strict JSON schemas.

| Stage | Default model | Optional override |
| --- | --- | --- |
| Validation, skill evidence, score and draft plan | `openai/gpt-oss-20b` | `GROQ_VALIDATION_MODEL` |
| Interview questions and any score or plan repairs | `openai/gpt-oss-120b` | `GROQ_REPORT_MODEL` |

Existing installations can still use `GROQ_MODEL` for the report stage. An explicit `GROQ_REPORT_MODEL` takes precedence. The backend retries short rate limits on the affected call only. If the wait exceeds the report's retry budget, the API returns HTTP 429 and forwards the retry delay when available.

## Project questions

Project questions use the bullet points in your resume. Links remain plain text. The report stores project names using the existing project shape, with empty per-project gap arrays. All displayed gaps are consolidated across the resume.

## Skill matching

A listed hard skill counts even when the posting asks for hands-on experience. Node.js, React and TypeScript count toward JavaScript, but JavaScript alone does not imply Node.js. Django counts toward Python and PostgreSQL toward SQL. A single match satisfies a choice of languages. Legal drafting, contract review, accounting, marketing and other professional hard skills are compared using verified semantic evidence.

New and saved reports open directly in the full-screen viewer. Use Save Report in the toolbar to add a report to My Reports.
