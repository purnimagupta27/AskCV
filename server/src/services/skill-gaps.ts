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
  priority: z.enum(["required", "role", "preferred"]),
  target: z.enum(["listed", "applied", "advanced"]),
  evidence: z.array(evidence),
  action: z.string(),
  relevantProjects: z.array(z.object({
    name: z.string(),
    context: z.string(),
    action: z.string(),
  })),
});
// Groq only needs to return resume quotes. Older responses can include an
// explicit source, so discard self-description entries before scoring them.
export const skillEvidenceSchema = z.object({ requirements: z.array(requirement) });
const parsedRequirement = requirement.extend({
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
const targets = { listed: "familiarity", applied: "hands-on use", advanced: "advanced use" };
const descriptions = {
  related: "The example shows related experience only.",
  listed: "The skill is mentioned without a concrete example.",
  applied: "The example shows hands-on use, but the role asks for more depth.",
  advanced: "The example shows advanced use.",
};

// A substring inside a different skill (SQL in NoSQL, Java in JavaScript)
// must not pass as a standalone quotation.
function containsQuote(source: string, text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(?<![\\p{L}\\p{N}+#])" + escaped + "(?![\\p{L}\\p{N}+#])", "u")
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
  const reason = local ? descriptions[local.level] : project
    ? "This project's resume excerpts don't show the requested skill."
    : "No supporting example was found in the resume.";
  return {
    skill: req.skill, severity, priority: req.priority, target: req.target,
    jobQuote: req.jobQuote, context: scope?.context ?? "",
    evidence: local?.quote ?? "", source: local ? "resume" : "none",
    level: local?.level ?? "unverified",
    reason: "The role calls for " + targets[req.target] + ". " + reason,
    action: scope?.action ?? req.action,
    rank, distance: target - (local ? strength[local.level] : -1),
  };
}

export function scoreSkills(raw: unknown, input: Input, projects: Project[]) {
  const merged = new Map<string, Requirement>();
  for (const req of z.object({ requirements: z.array(parsedRequirement) }).parse(raw).requirements) {
    req.jobQuote = checkedText(req.jobQuote, 500, input.jobDescription);
    req.skill = checkedText(req.skill, 100, req.jobQuote);
    req.action = checkedText(req.action, 400);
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
      scope.action = checkedText(scope.action, 400);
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
  const gaps = (project?: Project) => Array.from(merged.values())
    .map(req => assess(req, project))
    .filter(gap => gap !== undefined)
    .sort((a, b) => b.rank - a.rank || importance[b.priority] - importance[a.priority] ||
      b.distance - a.distance || a.skill.localeCompare(b.skill))
    .map(({ rank, distance, ...gap }) => gap);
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
  "Azure", "Git", "GraphQL", "Jest", "Playwright", "CI/CD", "Linux", "Spring Boot",
];
const mentions = (text: string, term: string) => containsQuote(text.toLowerCase(), term.toLowerCase());

function supplement(input: Input, verified: Requirement[]) {
  const extra: Requirement[] = [];
  const lines = input.resume.split(/\r?\n/).map(compact);
  let heading: Requirement["priority"] | "skip" = "role";
  for (const part of input.jobDescription.split(/\r?\n|(?<=[.!?;])\s+/)) {
    const jobQuote = compact(part);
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
        skill, jobQuote, priority, relevantProjects: [],
        target: /\b(familiarity|awareness|basic knowledge)\b/i.test(jobQuote) ? "listed" : "applied",
        evidence: quote ? [{ quote, level: "listed" }] : [],
        action: "Build a small feature using " + skill + ". Test one failure case and explain your implementation decisions.",
      });
    }
  }
  return extra;
}

export function compareSkills(raw: unknown, input: Input, projects: Project[]) {
  const rows = z.object({ requirements: z.array(z.unknown()) }).parse(raw).requirements;
  const verified: Requirement[] = [];
  let partial = false;
  for (const row of rows) {
    try {
      const req = parsedRequirement.parse(row);
      // Project attribution is optional. Preserve the resume comparison even
      // if a project was omitted from the overview or an excerpt was rewritten.
      req.relevantProjects = req.relevantProjects.filter(scope => {
        const project = projects.find(p => p.name === scope.name);
        const context = compact(scope.context);
        const valid = context.length > 0 && context.length <= 500 &&
          compact(scope.action).length > 0 && compact(scope.action).length <= 400 &&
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
  const extra = supplement(input, verified);
  const result = scoreSkills({ requirements: [...verified, ...extra] }, input, projects);
  return { ...result, partial: partial || (!verified.length && extra.length > 0) };
}

export function analyzeSkills(input: Input, projects: Project[], run: Complete) {
  const { resume, jobDescription } = input;
  return batch(run, "skill_evidence", skillEvidencePrompt, { resume, jobDescription, projects }, skillEvidenceSchema,
    raw => compareSkills(raw, input, projects));
}
