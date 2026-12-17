# AskCV project reports

## Follow one submission

A run is one application for a target role. It contains a separate report for every confirmed project. For example, a Task Planner and a Weather App produce **40 questions and two seven-day plans**. Each plan focuses on its own project. The combined report is still available.

1. Open /interview. Select Project reports, upload a text-based PDF and enter the job description. Optionally describe your contribution. The form sends these to POST /api/interview/runs.
2. The server reads all PDF pages, asks Groq to identify projects and role requirements, then checks the quotes against their original sources. It saves a draft and returns its runId. Review the list before continuing. A hyperlink hidden behind the word GitHub may need to be entered manually.
3. Correct names, remove unrelated excerpts, add missed projects and confirm your contribution. Check the repository and folder for each project. Choose resume-only preparation or approve sending selected public code for analysis. PUT /api/interview/runs/:runId/projects saves these choices.
4. The browser calls POST /api/interview/runs/:runId/projects/:projectId/report for each project in sequence. For approved sources, the server reads a limited sample from the default branch at a fixed commit, checks evidence, then generates technical questions, behavioral questions and a practice plan. Validation runs before the report is saved.
5. Open /interview/result/:runId. GET /api/interview/runs/:runId restores progress for the signed-in owner. If the Weather App fails, retry just that project. Closing the tab can pause later requests. Return to the saved URL to continue.
6. Choose a project and work through Technical, Behavioral, Skill gaps and Prep plan. Each question includes the interviewer's intent and a sample answer. Follow a day's question links to practice, then use the success check to judge your answer.

## How to interpret skill gaps

Suppose the job requires handling API failures. A reviewed Weather App function that reads an unsuccessful HTTP response as valid data can support a specific practice exercise. Simulate a failed request, display an error, then show that retry restores the forecast. A missing file alone cannot establish that you lack the skill. Check the observation, job requirement, source and coverage before treating a suggestion as a priority. Unverified items need confirmation. Zero gaps is a valid result. AI checks can still be wrong.

## Where the code lives

Start with InterviewPages.tsx in the browser and project-run.controller.ts on the server. Read the smaller files when you reach the step they handle. Paths below are relative to the repository root.

### Browser

| File | Responsibility |
| --- | --- |
| client/src/app.routes.tsx | Adds the saved run URL alongside the original result route. |
| client/src/features/interview/InterviewPages.tsx | Collects the inputs and selects the project or combined flow. |
| client/src/features/interview/projectApi.ts | Describes the response in TypeScript and sends authenticated requests with cookies. |
| client/src/features/interview/ProjectReview.tsx | Edits the discovered list, collects consent and manages progress, retries and fallback. |
| client/src/features/interview/ProjectStory.tsx | Displays each report, evidence, expandable questions and links from practice days. |
| client/src/features/interview/interview.css | Styles the review form, progress and responsive report chapters. |
| client/src/features/landing/LandingPage.tsx | Connects the public preview to the expanded examples. |
| client/src/features/landing/sampleProjects.ts | Provides two fictional projects, each with 20 questions and seven days of practice. |

### Server

| File | Responsibility |
| --- | --- |
| server/src/routes/interview.routes.ts | Registers the four authenticated run endpoints and keeps the original generation endpoint. |
| server/src/controllers/interview.controller.ts | Reuses PDF handling for the existing combined report. |
| server/src/services/resume-input.ts | Checks the upload and extracts readable PDF text. A scan without text needs a searchable copy. |
| server/src/controllers/project-run.controller.ts | Coordinates discovery, confirmation, ownership checks, per-project attempts and retry. Returns 201 for new results, 200 for saved ones and 202 while work is active. |
| server/src/models/project-run.model.ts | Stores runs in MongoDB. The version check prevents one update from overwriting another. Drafts have a 24-hour expiry. Completed runs have no automatic expiry. |
| server/src/prompts/project-extraction.prompt.ts | Specifies what Groq should extract from the resume, role and optional notes. |
| server/src/services/project-extraction.ts | Reads overlapping text sections, checks quotes and suggests visible GitHub links. |
| server/src/services/github-source.ts | Fetches approved public folders using GitHub's API. Records revisions, filters files and flags incomplete coverage. No repository code is executed. |
| server/src/services/project-review.ts | Checks file and line references, attaches evidence IDs and rechecks proposed findings against the surrounding text. |
| server/src/prompts/project-report.prompt.ts | Defines the instructions for generating questions, answers and daily exercises. |
| server/src/services/project-report.ts | Generates batches for each project and allows one correction for invalid output. |
| server/src/schemas/project-report.ts | Enforces 10 technical and 10 behavioral questions per project, valid evidence links and days 1 through 7. Checks that the final rehearsal covers both question types. |
| server/src/config/auth.ts | Names the Better Auth options type so TypeScript can generate declarations. Login behavior stays the same. |

### Tests

| File | What it checks |
| --- | --- |
| server/tests/project-contract.test.mjs | Question counts, references and plan rules. |
| server/tests/project-extraction.test.mjs | Resume evidence and repository suggestions. |
| server/tests/github-source.test.mjs | Permission, folder boundaries and incomplete source coverage. |
| server/tests/project-report.test.mjs | Evidence checks, repair, multiple projects and valid empty gap lists. |
| server/tests/project-run.test.mjs | Ownership, concurrent attempts, replacement projects and retry. |
| client/tests/project-flow.cjs | Browser workflow with simulated API responses, including reload, mobile layout and the combined flow. |

## Running the checks

Use PowerShell from the repository root with the project dependencies installed. Run the offline key assignment in a temporary shell. The browser script needs Chrome and a resolvable playwright package.

~~~powershell
Set-Location server
$env:GROQ_API_KEY = 'offline'
node --import tsx --test tests/*.test.mjs
node node_modules/typescript/bin/tsc --noEmit
Set-Location ../client
node node_modules/typescript/bin/tsc -b
node node_modules/eslint/bin/eslint.js src
node node_modules/vite/bin/vite.js build
node tests/project-flow.cjs
~~~

## Before a live release

- Use a fictional resume and a public test repository you control. Check that the stored evidence matches the cited commit, switch accounts to test privacy, then simulate an unavailable repository and retry. The automated checks use fixtures for external services and storage.
- The project run stores extracted information and reports. It does not archive the PDF or full repository. Resume text goes to the AI provider during discovery. Approved code samples also go to the provider. Filtering cannot guarantee removal of all sensitive information.
- A run supports up to 30 confirmed projects. Public code review samples up to 40 files across the approved sources per project. Check folder hints manually, especially for branches other than main or master. Private repositories require resume-only preparation in this version.
- The production build warned about a roughly 549 KB minified JavaScript bundle. Consider loading the report screen on demand if initial page load becomes slow.
