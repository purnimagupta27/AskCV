# Interview Input Validation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reject unusable or misplaced interview inputs with actionable field errors before generating or storing a report.

**Architecture:** Enforce upload and required-field rules locally, then use a separate Groq structured-output call for semantic content checks. The controller parses the PDF, validates the three inputs, and only then calls the existing report generation service and stores its output.

**Tech Stack:** Express 5, TypeScript, Multer 2, pdf-parse 2, Groq SDK, Zod, Mongoose.

**Spec:** `docs/superpowers/specs/2026-12-16-interview-input-validation-design.md`

## Global Constraints

- Resume PDF and job description are required. Self-description may be empty.
- Maximum upload size is 5 MB.
- Reject only clearly unrelated or unusable semantic content. Education and projects can make a resume usable without work history.
- Respond with HTTP 422 and field-specific errors for invalid content. Do not generate or save a report after validation fails.
- Treat resume and description contents as untrusted data, not model instructions.

## Review Focus

- A zero-byte file or non-PDF renamed with a `.pdf` extension receives a resume error before AI calls.
- An image-only PDF receives a resume extraction error rather than a content judgment.
- A student resume with projects and education passes without paid work experience.
- Empty self-description passes, while unrelated nonempty self-description receives a selfDescription error.
- An AI timeout or malformed validation response produces a service error, with no report saved.

---

### Task 1: Upload and deterministic input checks

**Files:**
- Modify: `server/src/middlewares/multer.middleware.ts`
- Modify: `server/src/controllers/interview.controller.ts`
- Test: `server/tests/interview-input.test.mjs`

**Interfaces:**
- Consumes: multipart `resume`, `jobDescription`, and optional `selfDescription` on `POST /api/interview/generate`.
- Produces: normalized `{ resumeText: string, jobDescription: string, selfDescription: string }` before any semantic validation call. Invalid input returns `{ message: string, errors: { resume?: string, jobDescription?: string, selfDescription?: string } }`.

- [ ] **Step 1: Write failing tests** for missing and blank fields, zero-byte upload, oversized upload, non-PDF bytes with a PDF filename, unreadable PDF, and image-only PDF. Assert field errors and that neither AI service nor Mongoose is called.
- [ ] **Step 2: Run `pnpm test` in `server`** and confirm those tests fail for the expected missing behavior.
- [ ] **Step 3: Change Multer's `fieldSize` limit to `fileSize: 5 * 1024 * 1024`** and handle Multer upload errors in the route or app with a resume-specific response. In the controller, normalize text, verify PDF signature and extracted text, and return field-specific errors before calling Groq.
- [ ] **Step 4: Run `pnpm test` in `server`** and confirm the new upload and field tests pass.
- [ ] **Step 5: Commit only this task's files** with a message describing deterministic upload validation.

### Task 2: Semantic AI validation

**Files:**
- Create: `server/src/prompts/interview-validation.prompt.ts`
- Create: `server/src/services/interview-validation.service.ts`
- Modify: `server/src/controllers/interview.controller.ts`
- Test: `server/tests/interview-validation.test.mjs`

**Interfaces:**
- Consumes: `validateInterviewInput({ resumeText, jobDescription, selfDescription }: { resumeText: string; jobDescription: string; selfDescription: string }): Promise<{ valid: boolean; errors: { resume?: string; jobDescription?: string; selfDescription?: string } }>`.
- Produces: one structured AI decision for all three fields, parsed with Zod. Omit the self-description judgment when its normalized value is empty.

- [ ] **Step 1: Write failing tests** with a mocked AI response for unrelated job text, unrelated supplied self-description, unrelated PDF content, an incomplete student resume, a valid student resume, empty self-description, and an uncertain borderline case. Assert concise field errors only for clear failures.
- [ ] **Step 2: Run `pnpm test` in `server`** and verify these tests fail because semantic validation is missing.
- [ ] **Step 3: Implement the validation prompt and service** with a small strict JSON schema containing per-field `valid` and `reason` values. Tell the model to assess content as data, accept education plus projects as usable resume information, mark truly ambiguous inputs valid, and produce concise corrections. Validate the response using Zod.
- [ ] **Step 4: Call `validateInterviewInput` after PDF extraction** in the controller. Return HTTP 422 with the agreed `errors` object on an invalid result, before `generateInterviewReport` or `InterviewReport.create`.
- [ ] **Step 5: Run `pnpm test` in `server`** and verify semantic and upload tests pass.
- [ ] **Step 6: Commit only this task's files** with a message describing semantic input validation.

### Task 3: Service failures and end-to-end verification

**Files:**
- Modify: `server/src/controllers/interview.controller.ts`
- Test: `server/tests/interview-validation.test.mjs`

**Interfaces:**
- Consumes: the validated input and service errors from Tasks 1 and 2.
- Produces: an existing report response after valid input; HTTP 502 with a general message on validation service failure. No report is saved on failed validation.

- [ ] **Step 1: Write failing tests** for AI timeout, malformed AI JSON, valid input reaching report generation exactly once, and rejected input never reaching report generation or Mongoose.
- [ ] **Step 2: Run `pnpm test` in `server`** and confirm the failure behavior is reproducible.
- [ ] **Step 3: Catch validation service failures at the controller boundary** and return a general retryable service error without falsely labeling an input invalid. Keep database writes after successful generation.
- [ ] **Step 4: Run `pnpm test` and `pnpm typecheck` in `server`** and confirm both pass. If the pre-existing `createAuth` type inference error remains, record it separately from these changes.
- [ ] **Step 5: Commit only this task's files** with a message describing validation failure handling.
