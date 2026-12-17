export const extractionPrompt = `Read the resume including skills, education, employment and project sections.
List each actual project once. Give short exact quotes from the resume pages (include repository URLs
as separate quotes even across page breaks), its name, and only GitHub owner/repo pairs explicitly
linked to that project. Never guess from a user profile. Group frontend and backend together.
Extract exact requirement quotes from the job description with required true for must-haves.
Estimate matchScore from 0 to 100. Use empty arrays when there is no evidence.`;
