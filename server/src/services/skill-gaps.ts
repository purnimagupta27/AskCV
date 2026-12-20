import { z } from "zod";
import { batch, type Complete } from "./completion.js";
import { skillEvidencePrompt } from "../prompts/skill-evidence.prompt.js";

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
  relevantProjects: z.array(z.object({
    name: z.string(),
    context: z.string(),
  })),
});
// Groq only needs to return resume quotes. Older responses can include an
// explicit source, so discard self-description entries before scoring them.
export const skillEvidenceSchema = z.object({ requirements: z.array(requirement) });
const parsedRequirement = requirement.extend({
  example: z.string().default(""),
  evidence: z.array(evidence.extend({ source: z.enum(["resume", "self"]).default("resume") }))
    .transform(items => items.flatMap(({ source, quote, level }) => source === "resume" ? [{ quote, level }] : [])),
});
type Requirement = z.infer<typeof requirement>;
type Evidence = z.infer<typeof evidence>;
type Input = { resume: string; jobDescription: string };
type Project = { name: string; excerpts: string[] };

const compact = (s: string) => s.replace(/\s+/g, " ").trim();
const skillList = /^(?:(?:technical|core|programming) )?(?:skills|technologies|tech stack|tools|languages|frameworks)\s*:/i;
const strength = { related: 0, listed: 1, applied: 2, advanced: 3 };
const importance = { required: 3, role: 2, preferred: 1 };

// A substring inside a different skill (SQL in NoSQL, Java in JavaScript)
// must not pass as a standalone quotation.
function containsQuote(source: string, text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(?<![\\p{L}\\p{N}+#])" + escaped + "(?![\\p{L}\\p{N}+#])", "iu")
    .test(compact(source));
}

function checkedText(value: string, limit: number, source?: string) {
  const text = compact(value);
  if (!text || text.length > limit || (source !== undefined && !containsQuote(source, text))) {
    throw Error("Invalid skill evidence");
  }
  return text;
}

// Preserve meaningful punctuation (C, C++, C#) and merge common spelling variants.
function skillKey(skill: string) {
  const key = compact(skill).toLowerCase();
  const aliases: Record<string, string> = {
    "react.js": "react", reactjs: "react", nodejs: "node.js", js: "javascript",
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
    case "teamwork": return "sharing a task with a teammate";
    case "communication": return "explaining a technical decision to a teammate";
    case "debugging": return "tracing a bug to its cause";
    case "testing": return "checking that a feature works after a change";
    case "docker": return "running an app in a container";
    case "react": return "building an interactive component";
    case "sql": return "querying data across tables";
    default: return "";
  }
}

function gapReason(req: Requirement, local: Evidence | undefined, resume: string, index: number, example: string, project?: Project) {
  const subject = project ? "This project description" : "Your resume";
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
  const text = project ? project.excerpts.join(" ") : resume;
  const listed = mentions(text, skill);
  if (example && !task) {
    if (local?.level === "applied") return subject + " shows work with " + skill +
      ", but the employer " + (preferred ? "prefers " : "wants ") + experience + ".";
    if (local?.level === "related") return "For " + skill + ", the employer " + (preferred ? "prefers" : "wants") +
      " work like " + example + ", which isn't clear from " + source + ".";
    const focus = /\bunderstanding of\b/i.test(req.jobQuote) ? "knowledge of " + skill : experience;
    const need = preferred ? "prefers " : "calls for ";
    if (index % 3 === 2) return subject + " leaves out work like " + example +
      ", which would demonstrate the " + (preferred ? "employer's preferred skill of " : "role's requirement for ") + focus + ".";
    if (listed && index % 3 === 1) return subject + " mentions " + skill + ", but the role " + need +
      "practical knowledge, such as " + example + ".";
    if (!listed && index % 3 === 1) return "For " + skill + ", the employer " + (preferred ? "prefers" : "looks for") +
      " experience like " + example + ", which " + source + " doesn't describe.";
    return "The job " + need + focus + ", but " + source + " gives no example of " + example + ".";
  }
  const wanted = task
    ? (preferred ? "The employer prefers candidates who can " : "The job asks you to ") + skill[0]!.toLowerCase() + skill.slice(1)
    : "The job " + (preferred ? "prefers " : "asks for ") + experience;
  if (local?.level === "applied") return wanted + ", but " + source + " doesn't show that level of experience.";
  if (listed) return wanted + ", but " + source + " gives no concrete example.";
  if (local?.level === "related") return wanted + ", but " + source + " only shows related work.";
  if (index % 2 && !task) return subject + " doesn't mention " + experience +
    (preferred ? ", which the employer prefers." : ", a requirement for this role.");
  return wanted + ", but " + source + (task ? " doesn't show that work." : " doesn't mention it.");
}

function assess(req: Requirement, project?: Project) {
  const scope = project && req.relevantProjects.find(p => p.name === project.name);
  if (project && !scope) return;
  const overall = strongest(req.evidence);
  const local = project ? strongest(req.evidence.filter(e =>
    project.excerpts.some(s => containsQuote(s, e.quote))
  )) : overall;
  const target = strength[req.target];
  if (local && strength[local.level] >= target) return;

  // A different project can prove the candidate already meets the requirement.
  // Never present that as a missing skill in this project.
  if (project && overall && strength[overall.level] >= target) return;
  const partial = local && local.level !== "related";
  const priority = importance[req.priority];
  const rank = Math.max(1, priority - (partial ? 1 : 0));
  const severity = rank === 3 ? "high" : rank === 2 ? "medium" : "low";
  return {
    skill: req.skill, severity, priority: req.priority, target: req.target,
    jobQuote: req.jobQuote, context: scope?.context ?? "",
    evidence: local?.quote ?? "", source: local ? "resume" : "none",
    level: local?.level ?? "unverified",
    req, local,
    rank, distance: target - (local ? strength[local.level] : -1),
  };
}

export function scoreSkills(raw: unknown, input: Input, projects: Project[]) {
  const merged = new Map<string, Requirement>();
  for (const req of z.object({ requirements: z.array(parsedRequirement) }).parse(raw).requirements) {
    req.jobQuote = checkedText(req.jobQuote, 500, input.jobDescription);
    req.skill = shortSkill(checkedText(req.skill, 100, req.jobQuote));
    for (const item of req.evidence) {
      item.quote = checkedText(item.quote, 500, input.resume);
      if (item.level !== "related" && (skillList.test(item.quote) || skillKey(item.quote) === skillKey(req.skill))) {
        item.level = "listed";
      }
    }
    for (const scope of req.relevantProjects) {
      const project = projects.find(p => p.name === scope.name);
      scope.context = checkedText(scope.context, 500);
      if (!project?.excerpts.some(s => containsQuote(s, scope.context))) {
        throw Error("Unknown project or unsupported context");
      }
    }
    const key = skillKey(req.skill);
    const previous = merged.get(key);
    if (previous) {
      const [primary, other] = importance[previous.priority] > importance[req.priority] ||
        (previous.priority === req.priority && strength[previous.target] >= strength[req.target])
        ? [previous, req] : [req, previous];
      primary.evidence.push(...other.evidence);
      primary.relevantProjects.push(...other.relevantProjects);
      merged.set(key, primary);
    } else merged.set(key, req);
  }
  const gaps = (project?: Project) => {
    const used = new Set<string>();
    return Array.from(merged.values())
      .map(req => assess(req, project))
      .filter(gap => gap !== undefined)
      .sort((a, b) => b.rank - a.rank || importance[b.priority] - importance[a.priority] ||
        b.distance - a.distance || a.skill.localeCompare(b.skill))
      .map(({ rank, distance, req, local, ...gap }, index) => ({
        ...gap, reason: gapReason(req, local, input.resume, index, missingExample(req, used), project),
      }));
  };
  return {
    count: merged.size,
    overview: gaps(),
    projects: new Map(projects.map(project => [project.name, gaps(project)])),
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
];
const mentions = (text: string, term: string) => containsQuote(
  /^(?:js|ts)$/i.test(term) ? text.replace(/\.(js|ts)\b/gi, ".") : text, term);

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
    // TypeScript is evidence of basic JavaScript familiarity, never the reverse.
    if (keys.has("javascript")) keys.add("typescript");
    const terms = [...options, ...technologies.filter(term => keys.has(skillKey(term)))];
    const match = input.resume.split(/\r?\n|(?<=[.!?;])\s+/).map(compact)
      .filter(text => !/\b(no|not|never|without|learning|plan to|want to|interested in)\b/i.test(text))
      .map(text => terms.find(term => mentions(text, term))).find(Boolean);
    results.push({
      skill, jobQuote, target: "listed", example: "", relevantProjects: [],
      priority: /\b(preferred|optional|bonus)\b/i.test(jobQuote) ? "preferred" : "required",
      evidence: match ? [{ quote: match, level: "listed" }] : [],
    });
  }
  return results;
}

// Models sometimes copy an entire duty into the skill field. Keep alternatives
// intact and shorten only when one technology is unambiguous.
function shortSkill(skill: string) {
  if (skill.split(" ").length < 4 || /\b(or|either)\b/i.test(skill)) return skill;
  const matches = technologies.filter(term => mentions(skill, term));
  if (matches.length !== 1) return skill;
  const term = matches[0]!;
  const start = skill.toLowerCase().indexOf(term.toLowerCase());
  return skill.slice(start, start + term.length);
}

function supplement(input: Input, verified: Requirement[], basics: Requirement[]) {
  const extra: Requirement[] = [];
  const lines = input.resume.split(/\r?\n/).map(compact);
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
      const known = verified.find(req => hasSkill(req.skill));
      if (known?.evidence.length) continue;
      const matches = lines.filter(hasSkill);
      if (matches.some(line => !skillList.test(line) || line.length > 500)) continue;
      const quote = matches[0];
      if (known) {
        if (quote && skillKey(known.skill) === key) known.evidence.push({ quote, level: "listed" });
        continue;
      }
      const start = jobQuote.toLowerCase().indexOf(term.toLowerCase());
      const skill = jobQuote.slice(start, start + term.length);
      extra.push({
        skill, jobQuote, priority, relevantProjects: [], example: "",
        target: /\b(familiarity|awareness|basic knowledge)\b/i.test(jobQuote) ? "listed" : "applied",
        evidence: quote ? [{ quote, level: "listed" }] : [],
      });
    }
  }
  return extra;
}

export function compareSkills(raw: unknown, input: Input, projects: Project[]) {
  const rows = z.object({ requirements: z.array(z.unknown()) }).parse(raw).requirements;
  const verified: Requirement[] = [];
  const basics = basicRequirements(input);
  let partial = false;
  for (const row of rows) {
    try {
      const req = parsedRequirement.parse(row);
      const basic = basics.find(item => req.jobQuote.trim() && req.skill.trim() &&
        containsQuote(item.jobQuote, compact(req.jobQuote)) &&
        (containsQuote(item.skill, compact(req.skill)) || containsQuote(req.jobQuote, item.skill)));
      if (basic) {
        basic.priority = req.priority;
        req.skill = basic.skill;
        req.jobQuote = basic.jobQuote;
        req.target = "listed";
        req.evidence = basic.evidence;
      }
      req.skill = shortSkill(checkedText(req.skill, 100, req.jobQuote));
      // Project attribution is optional. Preserve the resume comparison even
      // if a project was omitted from the overview or an excerpt was rewritten.
      req.relevantProjects = req.relevantProjects.filter(scope => {
        const project = projects.find(p => p.name === scope.name);
        const context = compact(scope.context);
        const valid = context.length > 0 && context.length <= 500 &&
          project?.excerpts.some(text => containsQuote(text, context));
        if (!valid) partial = true;
        return valid;
      });
      scoreSkills({ requirements: [req] }, input, projects);
      verified.push(req);
    } catch {
      // One unsupported quote must not invalidate unrelated requirements.
      partial = true;
    }
  }
  if (rows.length && !verified.length) throw Error("No verifiable skill evidence");
  const extra = supplement(input, verified, basics);
  const result = scoreSkills({ requirements: [...verified, ...basics, ...extra] }, input, projects);
  return { ...result, partial: partial || (!verified.length && result.count > 0) };
}

export function analyzeSkills(input: Input, projects: Project[], run: Complete) {
  const { resume, jobDescription } = input;
  return batch(run, "skill_evidence", skillEvidencePrompt, { resume, jobDescription, projects }, skillEvidenceSchema,
    raw => compareSkills(raw, input, projects));
}
