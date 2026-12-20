export const skillEvidencePrompt = `
Compare the employer's jobDescription with the resume only. Ignore selfDescription for skill analysis.
Do not assign severity or scores to individual skills. Return an empty requirements array for a vague job with no
specific skills. Do not infer a generic tech stack from a title.

Include every explicit requirement even when the resume has no match. A missing skill needs an empty evidence array, never omission. A skill name alone cannot prove hands-on experience.
For each distinct job skill or concrete responsibility:
- Copy a short exact jobQuote from jobDescription. For skill use an exact phrase inside that
  quote, e.g. "write automated tests" or "React or Vue", not a paraphrase or inferred tool.
  Exclude benefits, qualifications unrelated to skills, negated requirements and employer background.
  Combine synonyms. Treat alternatives (e.g. React OR Vue) as one requirement satisfied by either.
  Split independent skills joined by AND. Repetition does not change priority.
- Use priority required for explicit must-haves, role for ordinary responsibilities and preferred
  for optional skills. Respect section headings. Set target listed for basic familiarity, applied
  for hands-on use by default, advanced only for explicit depth, ownership or optimization demands.
- Search the full resume including skills, education, work history and every project for direct and equivalent
  evidence. For each distinct example, give a short exact quote from the resume. Use the
  project excerpt itself where possible. Never cite the job as candidate evidence. Ignore plans,
  negations and bare aspirations. Return [] when unsupported. Do not infer skills from a related tool.
  Classify adjacent experience as related (MongoDB alone does not prove SQL), names in a skills
  list as listed, concrete work as applied, and demonstrated tradeoffs, debugging at depth or
  measured improvements as advanced. Include enough of the quote to support the classification.
- relevantProjects must include ONLY projects where this skill directly relates to actual work
  described by an excerpt. Copy the supplied project name and a short exact excerpt as context.
  A UI component can justify UI testing practice, not database tuning. Never assign all requirements
  to all projects by default. Use [] when irrelevant.
- Give a short, specific action with a checkable outcome for the role and a tailored action for each
  relevant project. Phrase suggestions as practice, never as claims about completed work.
Keep quotes under 500 characters, actions under 400 and skill names under 100. No personal data.`;
