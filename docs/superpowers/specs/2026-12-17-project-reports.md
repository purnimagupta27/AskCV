# AskCV project reports · design and code walkthrough

> Historical plan. For the current report pipeline, see [the combined report guide](../../project-reports-guide.md).

**Start with the example below.** This is a proposal. Only this walkthrough and the implementation plan have been added. The running app still creates one combined report.

## What the user gets

A student uploads a resume with a task planner and a weather dashboard. They describe a frontend internship that requires React, reliable API calls and component testing. They optionally explain which parts they built.

1. AskCV reads all pages, including experience, skills, education and project descriptions. It proposes two projects. The student can correct the list and confirm which repositories belong to each.
2. The student approves read-only review of the selected public GitHub source and disclosure of relevant, filtered excerpts to the AI provider. No code runs. No repository is guessed from a project name.
3. Each project gets its own story. The first chapter has **10 technical questions**. The second has **10 behavioral questions**. Each question has an explanation, a sample answer or answer outline and the evidence that motivated it.
4. The next chapter distinguishes specific implementation issues from requirements that need verification. The last chapter contains **seven days per project**. A day links to questions, a practice task and a test the student can perform.
5. Two projects produce 40 questions and two seven-day plans. Three produce 60 questions and three plans. The student can switch projects at any point. There is no job search.

## Example of evidence that earns a recommendation

**Illustration only.** Suppose a weather component sets the forecast when any search finishes. A request for Delhi takes two seconds. A later request for Pune takes half a second. The old Delhi result can replace Pune. Check the request wrapper too, since it might already prevent this.

| What the reader sees | Example |
|---|---|
| Technical question T1 | What happens if the Delhi response arrives last? |
| What it tests | Can you reason about the order of asynchronous responses? |
| Example answer | I would give each search an ID and apply results only if that ID is still current. I would resolve the Pune request first in a test, then resolve Delhi and check the screen still says Pune. |
| Behavioral question B1 | How would you explain this problem to a teammate and agree on a fix? |
| Answer outline | Describe the visible symptom, show a reproducible example, compare fixes and agree on a test. Use a real experience if you have one. |
| Supported finding | The role requires reliable API behavior. The reviewed search handler accepts stale responses. Show the actual file, revision and line range and explain why the guard is missing along this path. |
| Unverified requirement | The reviewer did not see component tests in the sampled files. Ask the candidate for a test or demonstration. Do not infer they lack testing skills. |
| Success check | Deliberately reverse the response order. Both the city label and forecast still show Pune. |

The report describes observable work. It cannot prove what somebody knows, who wrote a file or which team events happened. If the evidence is weak, ask a diagnostic question. Do not manufacture gaps to fill a quota.

## Example final chapter · weather dashboard

| Day | Practice on this project | Evidence of progress |
|---|---|---|
| 1 | Trace a city search from the input to the rendered forecast. | Explain the path in 90 seconds without notes. |
| 2 | Reproduce the Delhi/Pune issue with delayed responses. | A repeatable test demonstrates the wrong result. |
| 3 | Implement a latest-request guard and explain an alternative. | The same test passes in both response orders. |
| 4 | Test empty results, offline mode and retry. | Each state shows a distinct message and a recovery action. |
| 5 | Rehearse a behavioral answer about prioritizing the fix. | Explain your own contribution, a trade-off and what you observed. |
| 6 | Answer three technical follow-ups without looking at the code. | Check the answers against the actual handler and correct weak explanations. |
| 7 | Run a mock interview with technical and behavioral questions. | Retest the original issue and record one remaining practice goal. |

## Follow one request through the current code

Read in order. Paths below are relative to the repository root.

| Step | Existing file | What it does today |
|---|---|---|
| 1 | `client/src/features/landing/LandingPage.tsx` | Starts Google sign-in or opens the interview page. The sample report is independent of generation. |
| 2 | `client/src/features/landing/sampleProjects.ts` | Holds fictional questions, answers and practice tasks. The sample currently has five questions of each type and derives the day count from the gaps. |
| 3 | `client/src/lib/auth-client.ts`, `client/src/App.tsx` | Create the API client and synchronize the current session with Redux. |
| 4 | `client/src/app.routes.tsx`, `client/src/features/interview/InterviewPages.tsx` | Guard the interview area. The form sends resume and jobDescription in FormData to POST /api/interview/generate with cookies. |
| 5 | `server/src/app.ts`, `server/src/routes/interview.routes.ts` | Mount the interview router and connect the generate endpoint to its middleware and controller. |
| 6 | `server/src/middlewares/requireAuth.ts`, `server/src/middlewares/multer.middleware.ts` | Check the session first, then accept a single PDF in memory up to 5 MB. |
| 7 | `server/src/controllers/interview.controller.ts` | Check input fields and the PDF header, extract text from every page, run validation, call generation, save the result and return HTTP 201. |
| 8 | `server/src/prompts/interview-validation.prompt.ts`, `server/src/services/interview-validation.service.ts` | Define acceptable inputs and ask Groq to validate each field. |
| 9 | `server/src/prompts/interview.prompt.ts`, `server/src/services/ai.service.ts` | Request a single structured report from Groq. Zod checks the fields but does not enforce 10 + 10 questions or seven days. There is no repository reader here. |
| 10 | `server/src/models/interview.model.ts` | Persist the report with its owner. The controller maps API preparationPlan to the database field preparationPlans. |
| 11 | `client/src/features/interview/InterviewPages.tsx` | Pass the response and owner ID through router state to /interview/result. A direct link without that state cannot retrieve a saved report. |

## Proposed decisions to review

- Keep resume and target role required. Use the full resume for context, but do not attribute experience to a particular project without support.
- Start with public GitHub repositories. Allow separate frontend and backend repositories for one project or different folders of a shared repository. A profile, live deployment or missing link needs confirmation. Google login does not authorize private GitHub access.
- Support a clearly marked resume-only report when the user explicitly skips code review. Never silently substitute it for a failed review. Show coverage, missing files and limitations.
- Keep the existing combined report available. Generate the new reports one project at a time. A failed project can be retried without charging for or losing successful projects.
- Keep the current chapter order, manual navigation, natural scrolling and one open question per group. Do not add job recommendations or change the hero.
