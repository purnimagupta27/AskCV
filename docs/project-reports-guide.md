# Combined interview report

Upload a text-based resume PDF up to 5 MB and enter the target job description. A self-description is optional.

One submission to POST /api/interview/generate returns one report. The overview includes the resume match score, questions, skill gaps and preparation plan. Expand any detected project to see 10 technical questions, 10 behavioral questions, sample answers, skill gaps and seven days of practice.

Project detection uses resume text. No repository access or manual confirmation is needed. If no projects are detected, the overview is still available. The server saves the report after all sections pass validation.
