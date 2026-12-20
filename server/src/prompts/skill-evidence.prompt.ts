export const skillEvidencePrompt = `
Compare only explicit TECHNICAL skills in jobDescription against the entire resume. Ignore selfDescription.
Include tools, languages, frameworks, platforms, databases and specific technical methods or concepts.
Exclude soft skills, communication, teamwork, problem solving, personality, degrees, years, general
responsibilities and vague expectations like building applications or learning new tools. Return an
empty requirements array if no technical skills are requested. Never infer requirements from a title.

Include both matched and missing technical skills. Use empty evidence for a missing skill.
For each distinct technical skill:
- Copy a short exact jobQuote from jobDescription. For skill choose the shortest meaningful
  skill or tool name in that quote. For "Create and upload product pages on the WordPress
  website", use "WordPress". Keep the full duty in jobQuote only. If no tool is named,
  choose a short phrase such as "automated tests". Never infer a tool.
  Exclude benefits, qualifications unrelated to skills, negated requirements and employer background.
  Combine synonyms. Treat alternatives ("one of", "or") as ONE requirement. Copy the list as skill and include the whole clause in jobQuote. Any one option suffices.
  Report only missing skills. A mention in the resume counts even if the job asks for hands-on or advanced work.
  Accept strong technical implications: Node.js, React and TypeScript imply JavaScript, Django implies Python,
  Next.js implies React, and PostgreSQL implies SQL. Never reverse these implications. Ignore hashtags.
  Split independent skills joined by AND. Repetition does not change priority.
- Use priority required for explicit must-haves, role for ordinary responsibilities and preferred
  for optional skills. Respect section headings. Set target listed for basic familiarity, applied
  for hands-on use by default, advanced only for explicit depth, ownership or optimization demands.
- Search the full resume including skills, education, work history and every project for direct and equivalent
  evidence. For each distinct example, give a short exact quote from the resume. Use the
  project excerpt itself where possible. Never cite the job as candidate evidence. Ignore plans,
  negations and bare aspirations. Return [] when unsupported. Accept specific equivalent work without a
  keyword (e.g. a queue for data structures). Mere similarity is insufficient.
  Classify adjacent experience as related (MongoDB alone does not prove SQL), names in a skills
  list as listed, concrete work as applied, and demonstrated tradeoffs, debugging at depth or
  measured improvements as advanced. Include enough of the quote to support the classification.
- For a missing technical skill, example is a short, specific action starting with an -ing verb,
  e.g. "tracking down the cause of a failed request" for debugging. Give distinct examples for distinct
  gaps. No new tools, employers, personal data or made-up claims. Use "" for met requirements.
- relevantProjects must include ONLY projects where this skill directly relates to actual work
  described by an excerpt. Copy the supplied project name and a short exact excerpt as context.
  A UI component can justify UI testing practice, not database tuning. Never assign all requirements
  to all projects by default. Use [] when irrelevant.
Keep practice tasks in the preparation plan. Keep quotes under 500 characters and skill names under 100. No personal data.`;
