# Combined interview report

Upload a text-based resume PDF up to 5 MB and enter the target job description. A self-description is optional.

POST /api/interview/generate returns one match score, 10 technical and 10 behavioral questions with answers, skill gaps and one seven-day preparation plan.

Project questions use the bullet points in your resume. The job description helps prioritize relevant examples. If a bullet mentions a feature without naming the technology, expect a question about what you used and why. AskCV treats links in your resume as text and does not open them.

## Skill gaps

The backend detects projects in the resume and uses evidence from the report analysis to calculate gaps for the full resume and for each project. A gap indicates missing or weak evidence for the role. You may already have that skill.

The report opens with Full resume selected. Select a project to see only its gaps. Changing the selection uses the saved report and makes no network request. Questions and the preparation plan stay the same.

If no projects are detected, the report still shows the overall analysis. If skill analysis is unavailable, the report explains that separately from finding no relevant gaps.
