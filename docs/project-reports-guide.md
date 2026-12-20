# Combined interview report

Upload a text-based resume PDF up to 5 MB and paste a company's job posting. An excerpt with the responsibilities and qualifications is enough. The optional self-description can personalize interview practice.

POST /api/interview/generate returns one match score, 10 technical and 10 behavioral questions with answers, skill gaps and one seven-day preparation plan.

Project questions use the bullet points in your resume. The job description helps prioritize relevant examples. If a bullet mentions a feature without naming the technology, expect a question about what you used and why. AskCV treats links in your resume as text and does not open them.

## Skill gaps

AskCV compares the employer's required skills, responsibilities and preferences against the resume. A skill mentioned only in the self-description still counts as missing from the resume. Each gap gets one sentence explaining what the job asks for and what your resume leaves out. Practice tasks appear in the preparation plan.

When a posting asks for familiarity with one of several languages, a single listed option is enough. TypeScript also counts for basic JavaScript familiarity. A job that specifically requires hands-on JavaScript development still needs a work example. For gaps, the same report request asks for a concrete example of the missing work.

The Tailor my resume button displays a coming-soon message. It leaves the uploaded document unchanged and sends no request.

The report opens with Full resume selected. Select a project to see only its gaps. Changing the selection uses the saved report and makes no network request. Questions and the preparation plan stay the same.

If no projects are detected, the report still shows the overall analysis. If skill analysis is unavailable, the report explains that separately from finding no relevant gaps.
