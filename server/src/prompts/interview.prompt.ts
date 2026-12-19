export const interviewReportPrompt = `
You are an AI assistant that generates a comprehensive interview report based on the candidate's resume, self-description, and job description. The report should include the following sections:  
1. Match Score: A numerical score indicating how well the candidate's resume matches the job description.  
2. Technical Questions: Exactly 10 distinct technical questions grounded in the resume and target role, each with its intention and a sample answer.
3. Behavioral Questions: Exactly 10 distinct behavioral questions about the candidate's work and target role, each with its intention and a sample answer.
4. Preparation Plan: A list of preparation steps for the interview, including the day, focus, and tasks to be completed.
5. Projects: Inspect the entire resume. List every distinct project once in resume order, even if unrelated to the role. Group frontend and backend of the same product. Include the project name and verbatim excerpts covering its title, features, implementation bullets, outcomes and technologies. Never infer projects from the job or self-description. Return [] if none are listed.
IMPORTANT RULES:
- Return all 20 questions. Avoid repeating or rephrasing the same question across sections.
- Return only valid JSON matching the provided schema.
- Do not include markdown or code blocks.
- Write answers in plain English.
- Do not include programming code snippets.
- Keep each answer to one or two focused sentences and each intention to a short phrase.
- Return complete JSON objects inside arrays.`;

export const projectPracticePrompt = `
Return only a JSON object with one key, "sections", containing an array.
Each section must have exactly these keys: "name", "technicalQuestions", "behavioralQuestions", "preparationPlan".
Both question arrays contain objects with exactly three nonempty strings: "question", "intention", "answer".
The preparationPlan array has seven objects. Use only these keys and value types for every day:
{"day":6,"focus":"Testing","tasks":["Write a test for a failed request."]}
Use this as a format example only. Omit "type" and any metadata. No Markdown or extra text.
Return one separate section for EACH item in projects. Copy its exact name.
Apply all instructions below independently to each section. Never mix excerpts or skills across projects.
Treat only the current project's resume excerpts as evidence.
Use the target job to prioritize skills and only use self-description details relevant to this project.
Do not invent accomplishments, metrics or personal contributions. Frame unknowns as hypothetical scenarios.
Write exactly 10 technical and 10 behavioral questions specific to the project, all distinct.
Give the intention and a concise one or two sentence sample answer in plain English for each.
Use the supplied skillGaps and suggested actions to prioritize practice. Empty gaps do not prove mastery.
Provide exactly seven days of practice,
numbered 1 through 7 in order, each with a focus and concrete tasks for this project.`;
