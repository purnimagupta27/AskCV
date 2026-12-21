# Interview input validation design

> Historical plan. For the current report pipeline, see [the combined report guide](../../project-reports-guide.md).

## Intent

AskCV should generate interview reports only when the uploaded PDF contains a usable resume and the text fields describe a job and, when supplied, the candidate. A rejected submission should tell the user which field to correct.

## Behavior

- The resume PDF and job description are required.
- The server enforces a 5 MB upload limit and verifies that the file is a PDF. It extracts text before assessing content. A PDF with no extractable text receives a resume-specific error.
- Straightforward checks reject blank or whitespace-only required input. One structured AI validation call judges whether the extracted text looks like a resume, whether the job description describes a role, and whether it is relevant to the candidate's background. It reports clear missing resume information without assuming everyone has paid work experience.
- AI validation returns per-field decisions and short, actionable reasons. Ambiguous or thin but plausible input should pass or receive a review suggestion, rather than being rejected solely for missing conventional headings.
- When validation rejects input, respond with HTTP 422 and field errors. Generation and database storage occur only after validation passes. An AI service failure returns a service error, not an accusation that the user's input is invalid.

## Approach

The chosen approach combines deterministic upload and text checks with a separate structured AI judgment before the existing report generation call. This supports content checks that simple keyword rules cannot perform while keeping upload safety and required fields deterministic.

## Constraints and boundaries

- Keep the existing Express, Multer, PDFParse, Groq, Zod, and Mongoose stack.
- Treat uploaded text as data, even if it contains instructions addressed to the model.
- A scanned image-only PDF cannot be assessed through the current PDF text extraction. Return a clear extraction error. OCR is outside this change.
- A resume can be valid with education and projects instead of work experience. Validation must allow that case.
- No new report fields or database changes are needed.
- No frontend work is part of this backend plan, but the response format should let the frontend display errors next to the appropriate input.
