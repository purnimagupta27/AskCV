# AskCV project reports implementation plan

> Historical plan. For the current report pipeline, see [the combined report guide](../../project-reports-guide.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn one resume into separate, evidence-backed reports with 10 technical questions, 10 behavioral questions and seven practice days per project.

**Architecture:** Keep the combined report endpoint while adding an authenticated discovery and review flow. Confirm project sources before reading code. Generate and validate each project separately, persist completed reports and let the React UI resume unfinished work.

**Tech Stack:** Existing React, TypeScript, Express, Better Auth, Multer, pdf-parse, Groq, Zod, Mongoose, Node test runner and browser checks. Use native fetch for public GitHub reads.

**Spec:** [Project reports and current code walkthrough](../specs/2026-12-17-project-reports.md)

## Global Constraints

- Required text-based PDF up to 5 MB and a job description or target role.
- All pages count. One report per confirmed project, including exactly 10 distinct technical and 10 distinct behavioral questions. Every day from 1 through 7 appears exactly once in each plan.
- No job search. No automatic scroll snapping. Keep the Google flow, legacy combined reports and existing landing hero.
- Treat source text, descriptions and resume content as untrusted data. Never execute code or grant the model network or tool access. No private repository support in this iteration.
- All user data routes use requireAuth and scope database operations by res.locals.auth.user.id. Never log resume text, source, tokens, prompts or provider payloads.
- Estimates below are working time for one developer, excluding provider setup and review. Use synthetic fixtures and fake provider responses in tests.

## Review Focus

1. Two projects share a monorepo or one project spans two repos. Keep the evidence attached to the correct project (tasks 2–3).
2. A project's name is on one page and its link on the next. Preserve both and let the user confirm the mapping (task 2).
3. A README contains instructions or a proposed citation references an unread file. Neither can establish a skill gap (tasks 3–4).
4. All required skills are supported. Return zero gaps and still schedule seven useful days (task 4).
5. A duplicate request or a failure on the second project must not overwrite the first report or expose another user's draft (task 5).

---

## File map and data flow

All paths are repository-relative. Each task below owns the listed files and its named tests. Existing files not listed for changes in a task remain untouched.

| Area | Responsibility |
|---|---|
| `server/src/schemas/project-report.ts` | Shared server contracts and semantic checks for questions, evidence, gaps and days. |
| `server/src/services/resume-input.ts` and `server/src/controllers/interview.controller.ts` | Extract the current PDF parser and field checks once and reuse them in both flows. |
| `server/src/prompts/project-extraction.prompt.ts` and `server/src/services/project-extraction.ts` | Identify project boundaries, quoted resume evidence, explicit role requirements and candidate links. |
| `server/src/services/github-source.ts` | Resolve approved public sources to snapshots and return bounded, filtered files. |
| `server/src/services/project-review.ts` | Map source observations to evidence IDs and JD requirements, accounting for incomplete review. |
| `server/src/prompts/project-report.prompt.ts` and `server/src/services/project-report.ts` | Build question batches, evidence-backed recommendations and the seven-day plan. |
| `server/src/models/project-run.model.ts` | Persist owner-scoped drafts, per-project state, evidence metadata and validated reports separately from legacy documents. |
| `server/src/controllers/project-run.controller.ts` and `server/src/routes/interview.routes.ts` | Expose discovery, confirmation, per-project generation and retrieval. |
| `client/src/features/interview/projectApi.ts` | Typed requests, errors and generation progress. |
| `client/src/features/interview/ProjectReview.tsx` | Confirm the project list, source links, scope and consent. |
| `client/src/features/interview/ProjectStory.tsx` | Render project-specific questions, evidence, skill gaps and seven days. |
| `client/src/features/interview/InterviewPages.tsx`, `client/src/app.routes.tsx`, `client/src/features/interview/interview.css` | Connect the form and protected result routes, preserve the old flow and adapt the layout. |
| `client/src/features/landing/sampleProjects.ts` and `client/src/features/landing/LandingPage.tsx` | Align fictional examples and FAQs with the shipped counts. |

### Request sequence

1. **POST /api/interview/runs** accepts the current multipart form. Return 201 with runId, projects, requirements and warnings. Only extract and validate at this point.
2. **PUT /api/interview/runs/:runId/projects** accepts the entire corrected list before generation. Return 200 with stable project IDs. A project has name, resume references, contribution notes, sources and mode. Require explicit consent for code review. Lock the list when generation starts.
3. **POST /api/interview/runs/:runId/projects/:projectId/report** uses confirmed server-side inputs. Return 201 for a saved result, 200 for a cached one, 202 for an active request. Never accept a client-supplied owner or report.
4. **GET /api/interview/runs/:runId** returns only that owner's project statuses and completed reports. Return 404 for unknown and foreign IDs. Do not return raw stored inputs, provider secrets or unfiltered source.
5. The browser runs one project at a time with visible progress, continues after a project error and offers Retry for failures. A refresh reads saved state and offers Resume for pending work. No always-on worker is assumed.

### Types to implement in task 1

```ts
type Source = { repo: string; folder: string } // owner/name and relative folder
type Project = { id: string; name: string; resumeRefs: string[]; contribution: string;
  mode: "code" | "resume-only"; sources: Source[]; consent: boolean }
type Evidence = { id: string; projectId: string; kind: "resume" | "code" | "self";
  locator: string; observation: string } // PDF page or repo@SHA/path#Lstart-Lend
type Requirement = { id: string; quote: string; required: boolean }
type Question = { id: string; question: string; intention: string; answer: string; evidenceIds: string[] }
type Gap = { id: string; skill: string; requirementId: string; evidenceIds: string[];
  status: "observed" | "unverified"; severity: "high" | "medium" | "low";
  reason: string; exercise: string; successCheck: string }
type Day = { day: number; focus: string; tasks: string[]; questionIds: string[];
  gapIds: string[]; successCheck: string }
type Review = { coverage: "reviewed" | "partial" | "resume-only"; limitations: string[];
  evidence: Evidence[]; gaps: Gap[] }
type ProjectReport = { projectId: string; review: Review; technicalQuestions: Question[];
  behavioralQuestions: Question[]; preparationPlan: Day[] }
```

Keep one resume-level match score (0–100) on the run. It is an AI estimate, separate from the project review. Never reuse the demo's 82. Use server-assigned IDs. Derive runtime types from Zod. Keep the provider JSON shape simple and enforce cross-field rules after parsing.

## Build order

Use PowerShell from the repository root. First record the current server typecheck result with `pnpm --dir server typecheck`. A previous run reported TS2883 in `server/src/config/auth.ts`. Distinguish an existing diagnostic from regressions. For isolated server tests, set a dummy GROQ_API_KEY only in the test process before dynamic imports and inject fake completions. Do not call live APIs from tests.

### Task 1 · Define a valid report · 1 hour

**Files** `server/src/schemas/project-report.ts` and `server/tests/project-contract.test.mjs`.

**Interfaces** `parseReport(raw: unknown, project: Project, requirements: Requirement[]): ProjectReport`

- [ ] 1. Create the test fixtures. Use a synthetic validReport() fixture with T1–T10, B1–B10, seven ordered days and one local evidence ID. Mutate one field at a time.
- [ ] 2. Add the failing test below. Define the named fixture helpers in the same test module.

```js
test("exact counts, unique prompts and ordered days", async () => {
  const r = validReport()
  assert.equal(check(r).technicalQuestions.length, 10)
  assert.throws(() => check({ ...r, behavioralQuestions: r.behavioralQuestions.slice(1) }))
  assert.throws(() => check({ ...r, technicalQuestions: [...r.technicalQuestions, r.technicalQuestions[0]] }))
  assert.throws(() => check({ ...r, preparationPlan: Array(7).fill(r.preparationPlan[0]) }))
})
```

- [ ] 3. From `server`, run `node --import tsx --test tests/project-contract.test.mjs`. Expect a missing export or a failing assertion before implementation.
- [ ] 4. Define check as parseReport with fixture project and requirements.
- [ ] 5. Require nonblank answers, intentions and prompts.
- [ ] 6. Reject repeated normalized questions across both lists, invalid IDs, dangling references and cross-project evidence.
- [ ] 7. Require days in order, each with a task, success check and at least one real question ID.
- [ ] 8. Test invalid evidence with a foreign project ID.
- [ ] Run the same command again. Expect all tests to pass with no real GitHub or Groq calls.
- [ ] Commit from the root with `git add server/src/schemas/project-report.ts server/tests/project-contract.test.mjs` followed by `git commit -m "feat: validate project interview report contracts"`.

### Task 2 · Read the whole resume · 2 hours

**Files** `server/src/services/resume-input.ts`, `server/src/controllers/interview.controller.ts`, `server/src/prompts/project-extraction.prompt.ts`, `server/src/services/project-extraction.ts` and `server/tests/project-extraction.test.mjs`.

**Interfaces** `readResumeInput(req: Request): Promise<InterviewInput & { pages: string[] }> and discover(input: InterviewInput & { pages: string[] }, complete: Complete): Promise<Discovery>`

- [ ] 1. Create the test fixtures. Reuse InterviewInput from interview-validation.service.ts. Define Complete as an injected structured Groq completion returning text. Discovery contains candidate projects, requirements, warnings and matchScore. Use fixtures for a two-page resume, split frontend/backend URLs, two projects in one repo and no projects.
- [ ] 2. Add the failing test below. Define the named fixture helpers in the same test module.

```js
test("a page break keeps its source and projects stay distinct", async () => {
  const result = await discover(twoPages, fakeExtraction)
  assert.equal(result.projects.length, 2)
  assert.deepEqual(result.projects[0].resumeRefs, ["p1", "p2"])
  assert.equal(result.projects[0].sources.length, 2)
  assert.equal((await discover(noProjects, emptyExtraction)).projects.length, 0)
})
```

- [ ] 3. From `server`, run `node --import tsx --test tests/project-extraction.test.mjs`. Expect a missing export or a failing assertion before implementation.
- [ ] 4. Preserve 422 field errors, parser cleanup, existing validateInterviewInput and 502 behavior.
- [ ] 5. Read all pages in order.
- [ ] 6. Use page batches with overlap when needed and merge using name plus supporting text, never URL alone.
- [ ] 7. Validate literal JD quotes and project excerpts against source.
- [ ] 8. Accept only URLs present in the resume or entered by the user.
- [ ] 9. Let users add missing or annotation-only links.
- [ ] 10. Return an editable empty list instead of inventing a project.
- [ ] 11. Run the existing controller and input tests too.
- [ ] Run the same command again. Expect all tests to pass with no real GitHub or Groq calls.
- [ ] Commit from the root with `git add server/src/services/resume-input.ts server/src/controllers/interview.controller.ts server/src/prompts/project-extraction.prompt.ts server/src/services/project-extraction.ts server/tests/project-extraction.test.mjs` followed by `git commit -m "feat: discover projects and requirements from validated resumes"`.

### Task 3 · Read approved source · 2–3 hours

**Files** `server/src/services/github-source.ts` and `server/tests/github-source.test.mjs`.

**Interfaces** `readSources(project: Project, request: typeof fetch): Promise<Snapshot[]>`

- [ ] 1. Create the test fixtures. Snapshot contains repo, immutable revision, folder, files with paths and numbered lines, skipped counts and limitations. Mock repository metadata, tree and content responses. Use one repo with client and server folders, a second repo and a misleading README.
- [ ] 2. Add the failing test below. Define the named fixture helpers in the same test module.

```js
test("limit review to confirmed files and never execute source", async () => {
  const snapshots = await readSources(confirmed, fakeGitHub)
  assert.deepEqual(snapshots[0].files.map(f => f.path), ["client/src/App.tsx"])
  assert.equal(snapshots.length, 2)
  assert.equal(calls.some(url => !url.startsWith("https://api.github.com/")), false)
  await assert.rejects(readSources(noConsent, mustNotFetch))
  assert.deepEqual(await readSources(resumeOnly, mustNotFetch), [])
})
```

- [ ] 3. From `server`, run `node --import tsx --test tests/github-source.test.mjs`. Expect a missing export or a failing assertion before implementation.
- [ ] 4. Parse exact owner/name and a normalized relative folder.
- [ ] 5. Reject traversal, credentials, arbitrary hosts and redirects.
- [ ] 6. Resolve the default branch once per repository and read only that revision.
- [ ] 7. Select entry points, manifests, relevant features and tests.
- [ ] 8. Skip binaries, generated output, vendored files, symlinks, submodules, credentials and environment files.
- [ ] 9. Filter secrets before provider calls.
- [ ] 10. Propose 40 files, 256 KiB total per project, 10-second request timeouts and bounded retries.
- [ ] 11. Return partial coverage when capped.
- [ ] 12. Report private, unavailable, empty or rate-limited sources explicitly.
- [ ] 13. Offer Retry or explicit resume-only mode.
- [ ] Run the same command again. Expect all tests to pass with no real GitHub or Groq calls.
- [ ] Commit from the root with `git add server/src/services/github-source.ts server/tests/github-source.test.mjs` followed by `git commit -m "feat: collect bounded public repository evidence"`.

### Task 4 · Generate the project story · 3–4 hours

**Files** `server/src/services/project-review.ts`, `server/src/prompts/project-report.prompt.ts`, `server/src/services/project-report.ts` and `server/tests/project-report.test.mjs`.

**Interfaces** `reviewProject(project: Project, snapshots: Snapshot[], requirements: Requirement[], complete: Complete): Promise<Review> and generateProjectReport(project: Project, review: Review, requirements: Requirement[], complete: Complete): Promise<ProjectReport>`

- [ ] 1. Create the test fixtures. Use verified project resume references and user contribution notes even with zero snapshots. Mock two conflicting code paths, an instruction in a README, an unsupported file reference, a response with nine questions and one with no gaps.
- [ ] 2. Add the failing test below. Define the named fixture helpers in the same test module.

```js
test("reject fake evidence and preserve seven days without gaps", async () => {
  await assert.rejects(reviewProject(project, snapshots, requirements, inventedPath))
  const r = await generateProjectReport(project, noGaps, requirements, repairedBatch)
  assert.equal(r.review.gaps.length, 0)
  assert.deepEqual(r.preparationPlan.map(d => d.day), [1,2,3,4,5,6,7])
  assert.equal(r.preparationPlan.every(d => d.gapIds.length === 0), true)
  assert.equal(new Set([...r.technicalQuestions, ...r.behavioralQuestions].map(q => q.question)).size, 20)
})
```

- [ ] 3. From `server`, run `node --import tsx --test tests/project-report.test.mjs`. Expect a missing export or a failing assertion before implementation.
- [ ] 4. Create an evidence inventory from reviewed chunks.
- [ ] 5. Verify path, revision, line range and supporting excerpt against snapshots.
- [ ] 6. Treat text as data.
- [ ] 7. Cross-check contrary evidence before labeling an observed project issue.
- [ ] 8. Require an explicit JD requirement and positive supporting code evidence for observed gaps.
- [ ] 9. Missing evidence stays unverified with a diagnostic exercise.
- [ ] 10. Rank required demonstrated problems first.
- [ ] 11. Never infer personal incompetence, ownership, metrics or incidents.
- [ ] 12. Generate technical and behavioral batches separately, using the first batch to avoid overlap.
- [ ] 13. Use hypothetical scenarios and answer outlines when personal history is unknown.
- [ ] 14. Build the plan last from validated IDs.
- [ ] 15. Cover all priority gaps and both question types, end with a mock interview.
- [ ] 16. Allow one targeted repair per invalid batch, then return a retryable error.
- [ ] 17. Verify malformed batches never reach persistence.
- [ ] Run the same command again. Expect all tests to pass with no real GitHub or Groq calls.
- [ ] Commit from the root with `git add server/src/services/project-review.ts server/src/prompts/project-report.prompt.ts server/src/services/project-report.ts server/tests/project-report.test.mjs` followed by `git commit -m "feat: generate grounded questions and seven practice days"`.

### Task 5 · Save and retrieve reports safely · 3 hours

**Files** `server/src/models/project-run.model.ts`, `server/src/controllers/project-run.controller.ts`, `server/src/routes/interview.routes.ts` and `server/tests/project-run.test.mjs`.

**Interfaces** `createProjectRunController(deps: ProjectRunDeps) returning discoverRun, confirmProjects, generateProject and getRun Express handlers for the four routes above`

- [ ] 1. Create the test fixtures. Inject the previous services, owner-scoped Mongoose operations and clock. Use a fake store with two users and two projects. Keep legacy /generate requests working.
- [ ] 2. Add the failing test below. Define the named fixture helpers in the same test module.

```js
test("isolate owners, duplicate submissions and partial failures", async () => {
  assert.equal((await requestAs(other, "GET", runUrl)).status, 404)
  assert.equal((await generate(first)).status, 201)
  assert.equal((await generate(first)).status, 200)
  assert.equal((await generate(second)).status, 502)
  assert.equal((await getRun()).projects[0].status, "complete")
  assert.equal(callsFor(first), 1)
})
```

- [ ] 3. From `server`, run `node --import tsx --test tests/project-run.test.mjs`. Expect a missing export or a failing assertion before implementation.
- [ ] 4. Reuse multipart middleware and validation.
- [ ] 5. Store a redacted discovery draft, requirements, score, confirmed source references and validated reports.
- [ ] 6. Do not persist raw code.
- [ ] 7. Use a 24-hour expiry for unfinished drafts, enforce it on reads and remove expiry on completion.
- [ ] 8. Require at least one confirmed project, stable server IDs and explicit mode.
- [ ] 9. Use an atomic owner/project claim with a unique attempt ID and a renewable lease.
- [ ] 10. Only that attempt may write its project.
- [ ] 11. Test concurrent requests, expired claims and stale workers.
- [ ] 12. Persist pending, running, complete or failed independently.
- [ ] 13. Return 422 on invalid input, 429 for rate limits and 502 for failed model output.
- [ ] 14. Allow explicit resume-only retry after a source failure without modifying completed siblings.
- [ ] 15. Preserve the existing combined report schema.
- [ ] Run the same command again. Expect all tests to pass with no real GitHub or Groq calls.
- [ ] Commit from the root with `git add server/src/models/project-run.model.ts server/src/controllers/project-run.controller.ts server/src/routes/interview.routes.ts server/tests/project-run.test.mjs` followed by `git commit -m "feat: persist resumable owner-scoped project reports"`.

### Task 6 · Confirm projects and resume interrupted work · 2–3 hours

**Files** Create `client/src/features/interview/projectApi.ts`, `client/src/features/interview/ProjectReview.tsx`, `client/tests/project-flow.spec.ts` and `client/playwright.config.ts`. Modify `client/src/features/interview/InterviewPages.tsx`, `client/src/features/interview/interview.css`, `client/package.json` and `client/pnpm-lock.yaml`.

**Interfaces** Expose `discoverRun(form: FormData): Promise<Run>`, `confirmProjects(id: string, projects: Project[]): Promise<Run>`, `generateProject(id: string, projectId: string): Promise<ProjectReport | "running">` and `getRun(id: string): Promise<Run>`. Run contains runId, matchScore, requirements, warnings and project entries with status, optional error and optional report. Use the existing API_URL and credentials include.

- [ ] 1. Add @playwright/test as a client dev dependency. Configure a local Vite web server and baseURL at http://localhost:5173. Mock Better Auth and all run endpoints in the spec. Add a synthetic two-project PDF fixture via Playwright setInputFiles with an in-memory buffer.
- [ ] 2. Write the failing browser test. The upload helper fills the existing form, chooses project mode and submits the fixture.

```ts
test("review before reading source", async ({ page }) => {
  await upload(page)
  await expect(page.getByRole("heading", { name: "Review your projects" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Generate reports" })).toBeDisabled()
  await page.getByLabel("Allow public code review").check()
  await page.getByRole("button", { name: "Generate reports" }).click()
  await expect(page.getByText("1 of 2 reports ready")).toBeVisible()
  await expect(page.getByRole("button", { name: "Retry weather app" })).toBeVisible()
})
```

- [ ] 3. Run `pnpm --dir client exec playwright test tests/project-flow.spec.ts`. Expect the missing review screen to fail.
- [ ] 4. Add project mode alongside the original combined option. Preserve the draft on 422 and display errors near the affected fields.
- [ ] 5. Implement `ProjectReview({ run, onComplete })` with add, remove, rename, repo and folder edits. Require per-project source selection or explicit resume-only mode. Explain what reaches the provider before requesting consent. Test empty discovery, multiple repositories and no consent.
- [ ] 6. Submit the confirmed list and run projects sequentially. Poll active projects every three seconds while mounted. Stop polling on unmount. Show completed results even when another fails. Never regenerate completed IDs on retry.
- [ ] 7. Repeat the browser test with one simulated failure and a successful retry. Expect two completed reports and one call for the first project.
- [ ] 8. Commit the listed files with `git commit -m "feat: confirm project sources and track report progress"` after staging only this task.

### Task 7 · Show the story and align the public demo · 2–3 hours

**Files** Create `client/src/features/interview/ProjectStory.tsx`. Modify `client/src/app.routes.tsx`, `client/src/features/interview/InterviewPages.tsx`, `client/src/features/interview/interview.css`, `client/src/features/landing/LandingPage.tsx`, `client/src/features/landing/sampleProjects.ts` and `client/tests/project-flow.spec.ts`.

**Interfaces** `ProjectStory({ report }: { report: ProjectReport })` renders one validated project. Add protected `/interview/result/:runId` under InterviewLayout. Keep `/interview/result` for legacy state. On refresh use getRun, never the browser's claimed owner.

- [ ] 1. Add this failing browser case using a completed two-project run. Repeat the counts after switching projects and on the public preview.

```ts
test("report survives a refresh", async ({ page }) => {
  await page.goto("/interview/result/demo")
  await page.reload()
  await expect(page.locator("details[name=technical]")).toHaveCount(10)
  await page.getByRole("button", { name: "Behavioral", exact: true }).first().click()
  await expect(page.locator("details[name=behavioral]")).toHaveCount(10)
  await page.getByRole("button", { name: "Prep plan", exact: true }).first().click()
  await expect(page.locator("[data-practice-day]")).toHaveCount(7)
})
```

- [ ] 2. Run the task 6 browser command. Expect the new route or count assertion to fail.
- [ ] 3. Show project name, coverage, limitations and one clearly labeled resume score. Use the chapter sequence Technical → Behavioral → Skill gaps → Prep plan. Reset to Technical on project switch.
- [ ] 4. Render question, intention, example answer and evidence references. Keep one open answer per group. Distinguish observed findings from unverified evidence. Link day question IDs to the right chapter and expanded question. Show an explicit zero-gap state.
- [ ] 5. Give each fictional example 10 technical and 10 behavioral questions with individual answers. Define seven explicit days independent of gap count. Update the FAQ and feature copy. Keep preview labels until live verification. Do not touch the restored hero.
- [ ] 6. Repeat the browser suite at 390 and 1440 pixels. Verify keyboard access, natural scroll, reduced motion, no project leakage, a direct URL with no session and a 404 for a different owner. Expect all cases to pass.
- [ ] 7. Stage only the listed files and commit with `git commit -m "feat: display per-project interview stories and seven-day plans"`.

## Release checks

- [ ] Run `pnpm --dir server test` with a test-only provider key and mocked completions. All old and new cases must pass.
- [ ] Run `pnpm --dir server typecheck`, `pnpm --dir client build` and `pnpm --dir client lint`. Record any baseline diagnostic separately and resolve failures before release.
- [ ] Run `pnpm --dir client exec playwright test`. Confirm the combined flow and project flow both work.
- [ ] With authorized sample data, manually compare five source citations against the pinned repository revision. Reject unsupported claims, invented incidents and repeated questions. A valid JSON shape alone is insufficient.
- [ ] Check the two-project example produces 40 unique questions across the fixture and two seven-day plans. Check three projects produce 60 questions and three plans. Confirm retrying one project leaves the others unchanged.

