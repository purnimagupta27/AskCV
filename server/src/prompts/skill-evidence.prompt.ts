export const skillEvidencePrompt = `
Compare only explicit job-specific HARD SKILLS in jobDescription against the entire resume, for ANY profession.
Include tools, languages, frameworks, platforms, databases, specific technical methods and professional skills such as legal drafting, contract review, financial reporting, accounting software or SEO.
Exclude soft skills, communication, teamwork, problem solving, personality, degrees, years, general
responsibilities and vague expectations like building applications or learning new tools. Return an
empty requirements array only if no hard skills are requested or the inputs are invalid. Never infer requirements from a title.

In skillEvidence.requirements include BOTH matched and missing hard skills. The backend decides which ones are gaps.
For each distinct hard skill:
- Copy a short exact jobQuote from jobDescription. For skill choose the shortest meaningful
  skill or tool name in that quote. For "Create and upload product pages on the WordPress
  website", use "WordPress". Keep the full duty in jobQuote only. If no tool is named,
  choose a short phrase such as "automated tests". Never infer a tool.
  Exclude benefits, qualifications unrelated to skills, negated requirements and employer background.
  Combine synonyms. Treat alternatives ("one of", "or") as ONE requirement. Copy the list as skill and include the whole clause in jobQuote. Any one option suffices.
  Use the exact spelling in the posting, even for abbreviations. A mention in the resume counts even if the job asks for hands-on or advanced work.
  Accept strong technical implications: Node.js, React and TypeScript imply JavaScript, Django implies Python,
  Next.js implies React, and PostgreSQL implies SQL. Never reverse these implications. Ignore hashtags.
  Split independent skills joined by AND. Repetition does not change priority.
- Use priority required for explicit must-haves, role for ordinary responsibilities and preferred
  for optional skills. Respect section headings. Set target listed for basic familiarity, applied
  for hands-on use by default, advanced only for explicit depth, ownership or optimization demands.
- Search the full resume including skills, education, work history and every project for direct and equivalent
  evidence. Return only the strongest short verbatim excerpt, or [] if missing. Never paraphrase or add
  punctuation. Never cite the job as candidate evidence. Ignore plans,
  negations and bare aspirations. Return [] when unsupported. Accept specific equivalent work without a
  keyword (e.g. a queue for data structures). Mere similarity is insufficient.
  Classify adjacent experience as related (MongoDB alone does not prove SQL), names in a skills
  list as listed, concrete work as applied, and demonstrated tradeoffs, debugging at depth or
  measured improvements as advanced. Include enough of the quote to support the classification.
- For a missing technical skill, example is a short, specific action starting with an -ing verb,
  e.g. "tracking down the cause of a failed request" for debugging. Give distinct examples for distinct
  gaps. No new tools, employers, personal data or made-up claims. Use "" for met requirements.
Compare the full resume once. Do not attribute gaps to individual projects.
Keep practice tasks in the preparation plan. Keep quotes under 500 characters and skill names under 100. No personal data.`;
