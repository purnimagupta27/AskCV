export const skillEvidencePrompt = `
Compare the employer's jobDescription with the resume only. Ignore selfDescription for skill analysis.
Do not assign severity or scores to individual skills. Return an empty requirements array for a vague job with no
specific skills. Do not infer a generic tech stack from a title.

Include every explicit requirement even when the resume has no match. A missing skill needs an empty evidence array, never omission.
For each distinct job skill or concrete responsibility:
- Copy a short exact jobQuote from jobDescription. For skill choose the shortest meaningful
  skill or tool name in that quote. For "Create and upload product pages on the WordPress
  website", use "WordPress". Keep the full duty in jobQuote only. If no tool is named,
  choose a short phrase such as "automated tests". Never infer a tool.
  Exclude benefits, qualifications unrelated to skills, negated requirements and employer background.
  Combine synonyms. Treat alternatives ("one of", "or") as ONE requirement. Copy the list as skill and include the whole clause in jobQuote. Any one option suffices.
  Familiarity needs only a mention anywhere in the resume. For JavaScript familiarity accept JS, TypeScript or TS too. Never demand project experience for familiarity.
  Ignore hashtags and benefits. Hands-on requirements still need an example of work.
  Split independent skills joined by AND. Repetition does not change priority.
- Use priority required for explicit must-haves, role for ordinary responsibilities and preferred
  for optional skills. Respect section headings. Set target listed for basic familiarity, applied
  for hands-on use by default, advanced only for explicit depth, ownership or optimization demands.
- Search the full resume including skills, education, work history and every project for direct and equivalent
  evidence. For each distinct example, give a short exact quote from the resume. Use the
  project excerpt itself where possible. Never cite the job as candidate evidence. Ignore plans,
  negations and bare aspirations. Return [] when unsupported. Do not infer skills from a related tool.
  Look for concrete evidence even without a keyword (e.g. a queue for data structures, peer reviews for teamwork). Never assign unrelated skills lists to programming fundamentals.
  Classify adjacent experience as related (MongoDB alone does not prove SQL), names in a skills
  list as listed, concrete work as applied, and demonstrated tradeoffs, debugging at depth or
  measured improvements as advanced. Include enough of the quote to support the classification.
- For an unmet requirement, example is a short, specific action starting with an -ing verb,
  e.g. "tracking down the cause of a failed request" for debugging. Capture the exact duty
  or the missing depth, not a generic "using the skill". Give distinct examples for distinct
  gaps. No new tools, employers, personal data or made-up claims. Use "" for met requirements.
- relevantProjects must include ONLY projects where this skill directly relates to actual work
  described by an excerpt. Copy the supplied project name and a short exact excerpt as context.
  A UI component can justify UI testing practice, not database tuning. Never assign all requirements
  to all projects by default. Use [] when irrelevant.
Keep practice tasks in the preparation plan. Keep quotes under 500 characters and skill names under 100. No personal data.`;
