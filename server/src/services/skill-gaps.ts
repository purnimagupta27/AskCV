import { z } from "zod";
import { InvalidOutput } from "./completion.js";
import { cleanPosting, professionalLabel, professionalSkills } from "./professional-skills.js";

const level = z.enum(["related", "listed", "applied", "advanced"]);
const evidence = z.object({
  quote: z.string(),
  level,
});
const requirement = z.object({
  skill: z.string(),
  jobQuote: z.string(),
  example: z.string(),
  priority: z.enum(["required", "role", "preferred"]),
  target: z.enum(["listed", "applied", "advanced"]),
  evidence: z.array(evidence),
});
export const skillEvidenceSchema = z.object({ requirements: z.array(requirement) });
const parsedRequirement = requirement.extend({
  example: z.string().default(""),
});
type Requirement = z.infer<typeof requirement>;
type Evidence = z.infer<typeof evidence>;
type Input = { resume: string; jobDescription: string };

const compact = (s: string) => s.replace(/\s+/g, " ").trim();
const strength = { related: 0, listed: 1, applied: 2, advanced: 3 };
const importance = { required: 3, role: 2, preferred: 1 };

// A substring inside a different skill (SQL in NoSQL, Java in JavaScript)
// must not pass as a standalone quotation.
function quotePattern(text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(?<![\\p{L}\\p{N}+#])" + escaped + "(?![\\p{L}\\p{N}+#])", "iu");
}

function containsQuote(source: string, text: string) {
  return quotePattern(text).test(compact(source));
}

// Preserve offsets so saved quotes come from the original documents.
const typography = (s: string) => s.replace(/\p{Pd}/gu, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
export function sourceQuote(source: string, value: string, limit: number) {
  const text = compact(value);
  if (!text || text.length > limit) return;
  const original = compact(source);
  const normalized = typography(original);
  const quote = typography(text);
  const trimmed = quote.replace(/^[•"]\s*/, "").replace(/[".,;:!?]+$/, "").trim();
  for (const candidate of new Set([quote, trimmed])) {
    if (!candidate) continue;
    const match = quotePattern(candidate).exec(normalized);
    if (match) return original.slice(match.index, match.index + match[0].length);
  }
}

// Preserve meaningful punctuation (C, C++, C#) and merge common spelling variants.
function skillKey(skill: string) {
  const key = compact(skill).toLowerCase();
  const aliases: Record<string, string> = {
    "react.js": "react", reactjs: "react", "react js": "react", nodejs: "node.js", "node js": "node.js", js: "javascript",
    nextjs: "next.js", "next js": "next.js",
    express: "express.js", expressjs: "express.js", "express js": "express.js",
    "vue.js": "vue", vuejs: "vue", "nest.js": "nestjs", "rest apis": "rest api", "restful apis": "rest api",
    ts: "typescript", postgres: "postgresql", k8s: "kubernetes", "amazon web services": "aws",
  };
  return Object.hasOwn(aliases, key) ? aliases[key]! : key;
}

function strongest(items: Evidence[]) {
  return items.reduce<Evidence | undefined>((best, item) =>
    !best || strength[item.level] > strength[best.level] ? item : best, undefined);
}

function missingExample(req: Requirement, used: Set<string>) {
  const example = compact(req.example).replace(/\.$/, "");
  if (/^\w+ing .{6,100}$/i.test(example) && !/[@<>!?]|\b(?:you|your|resume|the skill|this skill|how to)\b/i.test(example) &&
    !used.has(example.toLowerCase()) &&
    !technologies.some(term => mentions(example, term) && !mentions(req.jobQuote, term))) {
    used.add(example.toLowerCase());
    return example;
  }
  // Local comparisons and older model responses may lack a concrete example.
  switch (skillKey(req.skill)) {
    case "programming fundamentals": return "using loops or conditions to solve a problem";
    case "data structures": return "choosing an array or map for a feature";
    case "debugging": return "tracing a bug to its cause";
    case "testing": return "checking that a feature works after a change";
    case "docker": return "running an app in a container";
    case "react": return "building an interactive component";
    case "sql": return "querying data across tables";
    default: return "";
  }
}

function gapReason(req: Requirement, local: Evidence | undefined, index: number, example: string) {
  const subject = "Your resume";
  const skill = req.skill;
  const preferred = req.priority === "preferred";
  const tool = technologies.some(term => skillKey(term) === skillKey(skill));
  const task = /^(?:build|create|manage|maintain|write|develop|design|work|use|test|implement|lead|support|handle|deploy|analyze|analyse)\s/i.test(skill);
  const experience = (req.target === "advanced" ? "advanced " : "") + skill + (tool ? " experience" : "");
  const source = subject.toLowerCase();
  if (req.target === "listed") {
    const choice = /,|\bor\b/i.test(skill);
    return "The job " + (preferred ? "prefers" : "asks for") + " familiarity with " +
      (choice ? "one of " : "") + skill + ", but " + source +
      (choice ? " doesn't confirm any of them." : " doesn't show it.");
  }
  if (example && !task) {
    if (local?.level === "related") return "For " + skill + ", the employer " + (preferred ? "prefers" : "wants") +
      " work like " + example + ", which isn't clear from " + source + ".";
    const focus = /\bunderstanding of\b/i.test(req.jobQuote) ? "knowledge of " + skill : experience;
    const need = preferred ? "prefers " : "calls for ";
    if (index % 3 === 2) return subject + " leaves out work like " + example +
      ", which would demonstrate the " + (preferred ? "employer's preferred skill of " : "role's requirement for ") + focus + ".";
    if (index % 3 === 1) return "For " + skill + ", the employer " + (preferred ? "prefers" : "looks for") +
      " experience like " + example + ", which " + source + " doesn't describe.";
    return "The job " + need + focus + ", but " + source + " gives no example of " + example + ".";
  }
  const wanted = task
    ? (preferred ? "The employer prefers candidates who can " : "The job asks you to ") + skill[0]!.toLowerCase() + skill.slice(1)
    : "The job " + (preferred ? "prefers " : "asks for ") + experience;
  if (local?.level === "related") return wanted + ", but " + source + " only shows related work.";
  if (index % 2 && !task) return subject + " doesn't mention " + experience +
    (preferred ? ", which the employer prefers." : ", a requirement for this role.");
  return wanted + ", but " + source + (task ? " doesn't show that work." : " doesn't mention it.");
}

function assess(req: Requirement) {
  const local = strongest(req.evidence);
  const target = strength[req.target];
  const rank = importance[req.priority];
  const severity = rank === 3 ? "high" : rank === 2 ? "medium" : "low";
  return {
    skill: req.skill, severity, priority: req.priority, target: req.target,
    jobQuote: req.jobQuote, context: "",
    evidence: local?.quote ?? "", source: local ? "resume" : "none",
    level: local?.level ?? "unverified",
    req, local,
    rank, distance: target - (local ? strength[local.level] : -1),
  };
}

function skillQuote(source: string, label: string) {
  const key = skillKey(label);
  const exact = sourceQuote(source, label, 100);
  if (exact && mentions(source, exact)) return exact;
  const alias = technologies.find(term => skillKey(term) === key && mentions(source, term));
  return alias && sourceQuote(source, alias, 100);
}

function validateQuotes(req: Requirement, input: Input, present: (skill: string) => boolean) {
  // Only substitute an alias for a whole skill name. A rewritten job duty
  // must still be rejected even if it contains a recognizable technology.
  const jobQuote = skillKey(req.jobQuote) === skillKey(req.skill)
    ? skillQuote(input.jobDescription, req.jobQuote)
    : sourceQuote(input.jobDescription, req.jobQuote, 500);
  if (!jobQuote) throw new InvalidOutput("job_quote_mismatch");
  req.jobQuote = jobQuote;
  const skill = skillQuote(jobQuote, req.skill);
  if (!skill) throw new InvalidOutput("skill_name_mismatch");
  req.skill = shortSkill(skill);
  // When the resume already proves the match, discard redundant model quotes.
  if (present(req.skill)) {
    req.evidence = [];
    return;
  }
  for (const item of req.evidence) {
    const quote = sourceQuote(input.resume, item.quote, 500);
    if (!quote) throw new InvalidOutput("resume_quote_mismatch");
    item.quote = quote;
  }
}

export function scoreSkills(raw: unknown, input: Input) {
  const merged = new Map<string, Requirement>();
  const present = resumeMatcher(input.resume);
  for (const req of z.object({ requirements: z.array(parsedRequirement) }).parse(raw).requirements) {
    if (nonTechnical(req.skill)) continue;
    validateQuotes(req, input, present);
    const key = skillKey(req.skill);
    const previous = merged.get(key);
    if (previous) {
      const [primary, other] = importance[previous.priority] > importance[req.priority] ||
        (previous.priority === req.priority && strength[previous.target] >= strength[req.target])
        ? [previous, req] : [req, previous];
      primary.evidence.push(...other.evidence);
      merged.set(key, primary);
    } else merged.set(key, req);
  }
  // Decide presence once, across the entire resume.
  const missing = Array.from(merged.values()).filter(req => {
    if (present(req.skill)) return false;
    // A quote about a different named technology cannot establish a match
    // just because the model labeled it "applied". Semantic evidence still
    // works for concepts, e.g. a queue demonstrates data structures.
    const named = technologies.some(term => skillKey(term) === skillKey(req.skill));
    if (!named && req.evidence.some(e => e.level !== "related" && positive(e.quote))) return false;
    req.evidence = req.evidence.filter(e => e.level === "related" && positive(e.quote));
    return true;
  });
  const gaps = () => {
    const used = new Set<string>();
    return missing
      .map(assess)
      .sort((a, b) => b.rank - a.rank || importance[b.priority] - importance[a.priority] ||
        b.distance - a.distance || a.skill.localeCompare(b.skill))
      .map(({ rank, distance, req, local, ...gap }, index) => ({
        ...gap, reason: gapReason(req, local, index, missingExample(req, used)),
      }));
  };
  return {
    count: merged.size,
    overview: gaps(),
  };
}

// Backstop for named technologies omitted by the model. Leave ambiguous clauses
// and equivalent experience to the semantic comparison.
const technologies = [
  "React", "React.js", "ReactJS", "Angular", "Vue", "Next.js", "JavaScript", "JS",
  "TypeScript", "TS", "Node.js", "NodeJS", "Express.js", "HTML", "CSS", "Redux",
  "Java", "Python", "PHP", "C++", "C#", "SQL", "Postgres", "PostgreSQL", "MySQL",
  "MongoDB", "Redis", "Docker", "Kubernetes", "K8s", "AWS", "Amazon Web Services",
  "Azure", "Git", "GraphQL", "Jest", "Playwright", "CI/CD", "Linux", "Spring Boot", "WordPress",
  "Node JS", "ExpressJS", "Express JS", "Express", "React JS", "NextJS", "Next JS", "Vue.js", "VueJS", "NestJS", "Nest.js",
  "Django", "Flask", "FastAPI", "Laravel", "SQLite", "MariaDB", "Cypress", "Vitest", "Pytest",
];
function mentions(text: string, term: string) {
  if (/^express$/i.test(term)) {
    // Count the bare framework name once, without treating ordinary verbs or
    // product names as Node.js experience. The longer spellings have their own entries.
    for (const match of text.matchAll(/(?<![\p{L}\p{N}+#])express(?![\p{L}\p{N}+#]|[.\s]+js\b)/giu)) {
      const before = text.slice(0, match.index);
      const after = text.slice(match.index + match[0].length);
      if (/\b(?:american|sql server|visual studio|can|could|able to|you|they)\s+$/i.test(before) ||
          /^\s+(?:ideas?|thoughts?|opinions?|interest|yourself|myself|themselves|clearly|delivery|shipping|checkout|concerns?)\b/i.test(after)) continue;
      const inStack = /(?:^|[,;:|/•]|\b(?:using|use|used|with|in|and|or|require[sd]?|of|on))\s*$/im.test(before);
      const technical = /^\s*(?:[,;:|/]|(?:framework|middleware|routes?|apis?|required|experience|developer)\b)/i.test(after);
      if (/^Express/.test(match[0]) || inStack || technical) return true;
    }
    return false;
  }
  return containsQuote(
    /^(?:js|ts)$/i.test(term) ? text.replace(/(?:\.|\b(?:node|react|next|express) )(js|ts)\b/gi, ".") : text, term);
}

// Filter the skill label, not the entire quote: "Docker and teamwork" still
// contains a real Docker requirement. Irrelevant rows aren't verification errors.
const excludedLabels = [
  /\b(soft skills?|interpersonal|communicat(?:e|ion|ions|ing)|team ?work|team player|collaborat\w*|cross functional)\b/i,
  /\b(leadership|mentor\w*|time management|attention to detail|stakeholder\w*|work ethic|adaptab\w*|presentation skills?)\b/i,
  /\b(eagerness|willingness|curiosity|creativity|initiative|ownership|fast paced|self motivated|work(?:ing)? independently)\b/i,
  /\b(degree|bachelor\w*|master's|qualifications?|years? of experience|learn(?:ing)? new (?:tools|technologies))\b/i,
  /\b(problem ?(?:solv\w*|resolution)|solv\w* (?:\w+ ){0,3}problems?|(?:analytical|critical|logical|creative) (?:thinking|reasoning|skills?))\b/i,
  /^(?:(?:design|build|develop|maintain|and)[, ]+)+(?:scalable |real world )?(?:applications|apps|software|products)$/i,
];
function nonTechnical(skill: string) {
  const label = compact(skill.replace(/[\p{Pd}_/]+/gu, " "));
  // Specific technical communication methods are hard skills.
  if (/\b(?:communication protocols?|serial communication|network communication|interprocess communication)\b/i.test(label)) return false;
  return excludedLabels.some(pattern => pattern.test(label));
}

// One-way implications, keyed by what the resume shows. A JavaScript entry
// alone says nothing about whether the candidate has used Node.js.
const implies = new Map<string, string[]>([
  ["node.js", ["javascript"]], ["typescript", ["javascript"]],
  ["react", ["javascript"]], ["vue", ["javascript"]], ["angular", ["javascript"]],
  ["next.js", ["react"]], ["express.js", ["node.js"]], ["nestjs", ["node.js"]],
  ["django", ["python"]], ["flask", ["python"]], ["fastapi", ["python"]], ["laravel", ["php"]],
  ...["postgresql", "mysql", "sqlite", "mariadb"].map((db): [string, string[]] => [db, ["sql"]]),
  ...["jest", "playwright", "cypress", "vitest", "pytest"].map((tool): [string, string[]] => [tool, ["testing", "automated testing"]]),
]);

function positive(text: string) {
  return !/\b(no|not|never|without|learning|plan to|want to|interested in|hope to|yet to|unfamiliar with)\b/i
    .test(text.replace(/\b(machine|deep|reinforcement|transfer) learning\b/gi, ""));
}

function positiveResume(resume: string) {
  const clauses = resume.replace(/https?:\/\/\S+/gi, " ").split(/\r?\n|(?<=[.!?;])\s+|\s+(?:but\b|(?=without\b|not\b|no\b))/i)
    .map(compact).filter(positive);
  return clauses.join("\n");
}

function resumeMatcher(resume: string) {
  const text = positiveResume(resume);
  const known = new Set<string>();
  for (const term of technologies) if (mentions(text, term)) known.add(skillKey(term));
  if (/\bSELECT\s+(?:\*|[\w., ]{1,100})\s+FROM\s+\w+/u.test(text)) known.add("sql");
  // Set iteration also visits newly added entries, e.g. Next.js -> React -> JS.
  for (const key of known) for (const parent of implies.get(key) ?? []) known.add(parent);
  return (skill: string) => {
    const choices = /\bor\b/i.test(skill) ? skill.split(/\s*(?:,|\bor\b)\s*/i) : [skill];
    return choices.some(choice => choice && (known.has(skillKey(choice)) || mentions(text, choice)));
  };
}

// A model can suggest an unlisted tool even without seeing the posting.
// Check known tool names against the resume, including aliases and implications.
export function resumeTools(resume: string) {
  const present = resumeMatcher(resume);
  return technologies.filter(term => mentions(resume, term) && present(term));
}

export function resumeTechnologyCheck(resume: string, missing: string[] = []) {
  const present = resumeMatcher(resume);
  const unsupported = [...technologies, "automated testing", ...missing].filter(term => !present(term));
  return (text: string) => !unsupported.some(term => {
    // "How did you react to feedback?" is not a reference to React.
    if (term === "React" && !/\bReact\b/.test(text)) return false;
    return mentions(text, term);
  });
}

const familiarity = /\b(?:familiarity with|familiar with|awareness of|basic (?:knowledge|understanding) of)\s+/i;

// Recover the entire choice even when the model quotes just one option. Only
// group explicit alternatives. Two skills joined by "and" remain independent.
function basicRequirements(input: Input) {
  const results: Requirement[] = [];
  for (const line of input.jobDescription.split(/\r?\n|(?<=[.!?;])\s+/)) {
    const jobQuote = compact(line);
    const intro = familiarity.exec(jobQuote);
    if (!intro || jobQuote.length > 500 || /\b(no|not|without|hands.on|years?|advanced|production)\b/i.test(jobQuote)) continue;
    const list = jobQuote.slice(intro.index + intro[0].length).replace(/[.!;]$/, "");
    const skill = list.replace(/^(?:at least |any )?one\b\s*(?:of\b\s*(?:the following\b\s*)?)?(?:(?:programming )?languages?\b)?\s*:?\s*/i, "");
    const options = skill.split(/\s*(?:,|\/|\bor\b)\s*/i).filter(Boolean);
    if (!skill || skill.length > 100 || !options.length ||
      (options.length > 1 && list === skill && !/\bor\b/i.test(skill)) ||
      options.some(name => !/^[\p{L}\d.+#-]+(?: [\p{L}\d.+#-]+){0,2}$/u.test(name) || /\band\b/i.test(name))) continue;
    const keys = new Set(options.map(skillKey));
    // Keep broad concepts such as "databases" with the semantic comparison.
    if (!technologies.some(term => keys.has(skillKey(term)))) continue;
    results.push({
      skill, jobQuote, target: "listed", example: "",
      priority: /\b(preferred|optional|bonus)\b/i.test(jobQuote) ? "preferred" : "required",
      evidence: [],
    });
  }
  return results;
}

// Models sometimes copy an entire duty into the skill field. Keep alternatives
// intact and shorten only when one technology is unambiguous.
function shortSkill(skill: string) {
  if (/\b(or|either)\b/i.test(skill) ||
    (skill.split(" ").length < 4 && !/\b(experience|knowledge|hands.on|proficiency|advanced)\b/i.test(skill))) return skill;
  const matches = technologies.filter(term => mentions(skill, term));
  if (matches.length !== 1) return skill;
  const term = matches[0]!;
  const start = skill.toLowerCase().indexOf(term.toLowerCase());
  return skill.slice(start, start + term.length);
}

function supplement(input: Input, verified: Requirement[], basics: Requirement[]) {
  const extra: Requirement[] = [];
  let heading: Requirement["priority"] | "skip" = "role";
  for (const part of input.jobDescription.split(/\r?\n|(?<=[.!?;])\s+/)) {
    const jobQuote = compact(part);
    if (basics.some(basic => jobQuote === basic.jobQuote)) continue;
    const label = jobQuote.split(":", 1)[0]!.trim().replace(/^#+\s*/, "");
    if (/^(?:about (?:us|the company)|company (?:overview|profile)|benefits|perks|what we offer|compensation|equal opportunity)$/i.test(label)) heading = "skip";
    if (/^(?:required|requirements|must[ -]haves?|essential|minimum|basic|mandatory)(?: skills| qualifications| requirements)?$|^qualifications$/i.test(label)) heading = "required";
    if (/^(?:preferred|nice[ -]to[ -]haves?|optional|bonus)(?: skills| qualifications)?$/i.test(label)) heading = "preferred";
    if (/^(?:(?:key |job )?responsibilities|what you['’]ll do|about the role|duties)$/i.test(label)) heading = "role";
    if (heading === "skip" || !jobQuote || jobQuote.length > 500 ||
      /\b(or|either|no|not|without|unnecessary|instead|benefits|our stack|we use|we offer|training provided)\b/i.test(jobQuote)) continue;
    const priority = /\b(preferred|optional|nice.to.have|a plus|bonus)\b/i.test(jobQuote) ? "preferred"
      : /\b(required|must|requires?|essential|requirements)\b/i.test(jobQuote) ? "required" : heading;
    for (const term of technologies) {
      if (!mentions(jobQuote, term)) continue;
      const key = skillKey(term);
      const aliases = technologies.filter(t => skillKey(t) === key);
      const hasSkill = (s: string) => aliases.some(alias => mentions(s, alias));
      if (verified.some(req => hasSkill(req.skill))) continue;
      const start = jobQuote.toLowerCase().indexOf(term.toLowerCase());
      const skill = jobQuote.slice(start, start + term.length);
      extra.push({
        skill, jobQuote, priority, example: "",
        target: /\b(familiarity|awareness|basic knowledge)\b/i.test(jobQuote) ? "listed" : "applied",
        evidence: [],
      });
    }
  }
  return extra;
}

export function compareSkills(raw: unknown, input: Input, recoverQuotes = false) {
  input = { ...input, jobDescription: cleanPosting(input.jobDescription) };
  const professional = professionalSkills(input.jobDescription, positiveResume(input.resume));
  const rows = z.object({ requirements: z.array(parsedRequirement) }).parse(raw).requirements;
  const verified: Requirement[] = [];
  const present = resumeMatcher(input.resume);
  const basics = basicRequirements(input);
  for (const req of rows) {
    if (nonTechnical(req.skill)) continue;
    // Prefer the same independently checked evidence on every run.
    if (professional.has(professionalLabel(req.skill) ?? "")) continue;
    if (recoverQuotes) {
      // Filter before supplementing so an invented row cannot hide a real JD skill.
      try {
        validateQuotes(req, input, present);
      } catch (error) {
        if (error instanceof InvalidOutput) continue;
        throw error;
      }
    }
    const basic = basics.find(item => sourceQuote(item.jobQuote, req.jobQuote, 500) &&
      (sourceQuote(item.skill, req.skill, 100) || containsQuote(req.jobQuote, item.skill)));
    if (basic) {
      basic.priority = req.priority;
      verified.push(basic);
    } else {
      verified.push(req);
    }
  }
  const extra = supplement(input, verified, basics);
  const result = scoreSkills({ requirements: [...verified, ...basics, ...extra] }, input);
  const localOnly = !verified.length && result.count > 0;
  for (const { skill, jobQuote, priority, matched } of professional.values()) {
    if (matched) continue;
    const req: Requirement = { skill, jobQuote, priority, target: "applied", evidence: [], example: "" };
    const { rank, distance, req: source, local, ...gap } = assess(req);
    result.overview.push({ ...gap, reason: gapReason(source, local, result.overview.length, "") });
  }
  result.overview.sort((a,b) => importance[b.priority] - importance[a.priority]);
  return { ...result, count: result.count + professional.size, partial: localOnly || (!rows.length && professional.size > 0), professionalCount: professional.size };
}
