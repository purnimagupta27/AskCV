import { z } from "zod";
import { batch, type Complete } from "./completion.js";
import { skillEvidencePrompt } from "../prompts/skill-evidence.prompt.js";

const level = z.enum(["related", "listed", "applied", "advanced"]);
const evidence = z.object({
  source: z.enum(["resume", "self"]),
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
export const skillEvidenceSchema = z.object({ requirements: z.array(requirement) });
type Requirement = z.infer<typeof requirement>;
type Evidence = z.infer<typeof evidence>;
type Input = { resume: string; jobDescription: string; selfDescription: string };
type Project = { name: string; excerpts: string[] };

const compact = (s: string) => s.replace(/\s+/g, " ").trim();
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
    e.source === "resume" && project.excerpts.some(s => containsQuote(s, e.quote))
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
    : "No supporting example was found in the supplied text.";
  return {
    skill: req.skill, severity, priority: req.priority, target: req.target,
    jobQuote: req.jobQuote, context: scope?.context ?? "",
    evidence: local?.quote ?? "", source: local?.source ?? "none",
    level: local?.level ?? "unverified",
    reason: "The role calls for " + targets[req.target] + ". " + reason,
    action: scope?.action ?? req.action,
    rank, distance: target - (local ? strength[local.level] : -1),
  };
}

export function scoreSkills(raw: unknown, input: Input, projects: Project[]) {
  const merged = new Map<string, Requirement>();
  for (const req of skillEvidenceSchema.parse(raw).requirements) {
    req.jobQuote = checkedText(req.jobQuote, 500, input.jobDescription);
    req.skill = checkedText(req.skill, 100, req.jobQuote);
    req.action = checkedText(req.action, 400);
    for (const item of req.evidence) {
      item.quote = checkedText(item.quote, 500, item.source === "resume" ? input.resume : input.selfDescription);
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

export function analyzeSkills(input: Input, projects: Project[], run: Complete) {
  return batch(run, "skill_evidence", skillEvidencePrompt, { ...input, projects }, skillEvidenceSchema,
    raw => scoreSkills(raw, input, projects));
}
