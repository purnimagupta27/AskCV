# Combined interview report

Upload a text-based resume PDF up to 5 MB and paste a company's job posting with responsibilities or skill requirements. AskCV supports any profession. Relevant education, skills, experience or projects can justify a career change. Clearly unrelated resume and role combinations receive a field-specific validation error.

## Request flow

1. `interview.routes.ts` authenticates the user and Multer accepts the upload.
2. `resume-input.ts` checks the required fields and PDF signature, extracts text and rejects unreadable PDFs. These checks use no AI.
3. `interview-validation.service.ts` calls the provider and model selected by the signed-in user to validate the resume and posting, extract hard skills and evidence, estimate the match score and draft a seven-day plan. The corresponding prompts are `interview-validation.prompt.ts` and `skill-evidence.prompt.ts`.
4. `skill-gaps.ts` verifies quotes, resolves aliases and directional skill relationships, deduplicates requirements and returns one list of missing hard skills. Required skills precede responsibilities and preferred skills. Soft skills and general qualifications are excluded.
5. `ai.service.ts` sends only the resume to the next request using the same provider and model. `interview.prompt.ts` asks for 10 technical and 10 behavioral questions, intentions, sample answers and project excerpts. The backend checks for duplicates, missing fields and unsupported tools from its known technology list. Replacement requests receive only the resume and retained question text.
6. The backend checks the score, seven consecutive days, coverage of verified gaps and required-before-preferred ordering. If needed, a separate repair request receives the resume, posting and verified gaps and can replace only the invalid score or plan. `interview.controller.ts` saves the complete report through `interview.model.ts` and returns the API response. Failed reports are never saved. The client preserves both inputs for a retry.

The normal success path uses two calls to the user's selected provider and model. Local validation failures use zero calls and incompatible inputs typically use one. Corrections, split question batches and short rate-limit retries can add calls. AskCV does not switch providers or models automatically.

## User AI setup

Each user adds a Groq API key from the AI settings section on `/me`. AskCV checks the key before saving an encrypted copy in the user's account. The selected provider and model are used for every AI stage in that report; no provider or model fallback runs automatically. The model list is maintained by the application and contains models whose provider catalogue advertises structured output; live report quality and latency must still be verified.

| Provider | Model choices |
| --- | --- | --- |
| Groq | `openai/gpt-oss-20b`, `openai/gpt-oss-120b` |

Groq usage depends on the user's plan and account limits. The backend retries a short rate limit once on the same selected model; it never chooses another model for the user.

Users can make a Groq key in the [Groq console](https://console.groq.com/keys). The UI includes beginner steps and the official key guide.

### Get an API key (simple steps)

You need an account with Groq. You can add your Groq key from **Your profile → AI setup**. You only need one key.

**Groq**

1. Open [Groq API Keys](https://console.groq.com/keys) and sign in or create an account.
2. Choose **Create API Key**, give it a name, and create it.
3. Copy the key while Groq shows it. Return to AskCV, paste it in the Groq box, and choose **Check and save**.
4. If you need more help, follow Groq's [official quickstart](https://console.groq.com/docs/quickstart).

Treat the key like a password: don't share it or post it in screenshots. AskCV checks the key and stores an encrypted copy in your account. Your resume and job description are sent to the provider you select when you generate a report. Providers can change their free limits and prices, so check the linked pricing page before choosing a paid model.

The server needs `AI_API_KEY_ENCRYPTION_SECRET` in the ignored `server/.env`. Generate a 64-character hex value with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep it private, do not commit it, and use the same secret across server instances so saved keys remain decryptable.

## Project questions

Project questions use the bullet points in your resume. Links remain plain text. The report stores project names using the existing project shape, with empty per-project gap arrays. All displayed gaps are consolidated across the resume.

## Skill matching

A listed hard skill counts even when the posting asks for hands-on experience. Node.js, React and TypeScript count toward JavaScript, but JavaScript alone does not imply Node.js. Django counts toward Python and PostgreSQL toward SQL. A single match satisfies a choice of languages. Legal drafting, contract review, accounting, marketing and other professional hard skills are compared using verified semantic evidence.

New and saved reports open directly in the full-screen viewer. Use Save Report in the toolbar to add a report to My Reports.

Only Groq is supported. Users with a previously selected provider must add or select their Groq key and save a Groq default model. Old provider selections are rejected, never silently reused. Existing database records are not bulk-deleted; saving or deleting a key replaces the stored key object with the supported Groq fields.
