# Combined interview report

Upload a text-based resume PDF up to 5 MB and paste a company's job posting. An excerpt with the responsibilities and qualifications is enough. The optional self-description can personalize interview practice.

POST /api/interview/generate returns one match score, 10 technical and 10 behavioral questions with answers, skill gaps and one seven-day preparation plan.

Project questions use the bullet points in your resume. The job description helps prioritize relevant examples. If a bullet mentions a feature without naming the technology, expect a question about what you used and why. AskCV treats links in your resume as text and does not open them.

## Skill gaps

AskCV shows only technical skills requested in the posting and missing from the entire resume. It skips soft skills such as communication, teamwork and problem solving. A skill mentioned only in the self-description still counts as missing. Each gap gets one sentence explaining what the job asks for and what the resume leaves out.

A skill listed on the resume counts even when the posting asks for hands-on experience. The comparison checks for presence, without grading proficiency. Node.js, React and TypeScript count toward JavaScript. JavaScript alone does not imply Node.js. Django counts toward Python, and PostgreSQL toward SQL. A single match satisfies a choice of languages.

The Tailor my resume button displays a coming-soon message. It leaves the uploaded document unchanged and sends no request.

The report opens with Full resume selected. Select a project to see only its gaps. Changing the selection uses the saved report and makes no network request. Questions and the preparation plan stay the same.

If no projects are detected, the report still shows the overall analysis. If skill analysis is unavailable, the report explains that separately from finding no relevant gaps.
