import { z } from "zod";

const text = z.string().trim().min(1).max(3000);
const refs = z.array(text);
export const sourceSchema = z.object({ repo: text, folder: z.string().max(300) });
export const projectSchema = z.object({
  keepEvidence: z.boolean().optional(),
  id: text,
  name: text.max(150),
  resumeRefs: refs,
  contribution: z.string().max(3000),
  mode: z.enum(["code", "resume-only"]),
  sources: z.array(sourceSchema).max(8),
  consent: z.boolean(),
});
export const requirementSchema = z.object({ id: text, quote: text, required: z.boolean() });
const evidence = z.object({
  id: text,
  projectId: text,
  kind: z.enum(["resume", "code", "self"]),
  locator: text,
  observation: text,
});
const gap = z.object({
  id: text,
  skill: text,
  requirementId: text,
  evidenceIds: refs.min(1),
  status: z.enum(["observed", "unverified"]),
  severity: z.enum(["high", "medium", "low"]),
  reason: text,
  exercise: text,
  successCheck: text,
});
const reviewSchema = z.object({
  coverage: z.enum(["reviewed", "partial", "resume-only"]),
  limitations: refs,
  evidence: z.array(evidence).min(1),
  gaps: z.array(gap),
});
const question = z.object({
  id: text,
  question: text,
  intention: text,
  answer: text,
  evidenceIds: refs.min(1),
});
const day = z.object({
  day: z.number().int(),
  focus: text,
  tasks: refs.min(1),
  questionIds: refs.min(1),
  gapIds: refs,
  successCheck: text,
});
const schema = z.object({
  projectId: text,
  review: reviewSchema,
  technicalQuestions: z.array(question).length(10),
  behavioralQuestions: z.array(question).length(10),
  preparationPlan: z.array(day).length(7),
});
export type Project = z.infer<typeof projectSchema>;
export type Requirement = z.infer<typeof requirementSchema>;
export type Review = z.infer<typeof reviewSchema>;
export type ProjectReport = z.infer<typeof schema>;
export type Source = z.infer<typeof sourceSchema>;

export function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function parseReport(
  raw: unknown,
  project: Project,
  requirements: Requirement[],
): ProjectReport {
  const r = schema.parse(raw);
  const { evidence, gaps, coverage } = r.review;
  const ids = new Set(evidence.map((e) => e.id));
  const questions = [...r.technicalQuestions, ...r.behavioralQuestions];
  const used = new Set(r.preparationPlan.flatMap((d) => d.gapIds));
  const hasCode = evidence.some((e) => e.kind === "code");
  if (
    r.projectId !== project.id ||
    ids.size !== evidence.length ||
    evidence.some((e) => e.projectId !== project.id) ||
    (coverage === "resume-only") !== (project.mode === "resume-only") ||
    hasCode !== (project.mode === "code")
  )
    throw Error("Invalid project evidence");
  if (
    new Set(questions.map((q) => normalize(q.question))).size !== 20 ||
    questions.some(
      (q, i) =>
        q.id !== (i < 10 ? "T" : "B") + ((i % 10) + 1) ||
        !normalize(q.question) ||
        q.evidenceIds.some((id) => !ids.has(id)),
    )
  )
    throw Error("Invalid questions");
  if (
    new Set(gaps.map((g) => g.id)).size !== gaps.length ||
    gaps.some(
      (g) =>
        !requirements.some((req) => req.id === g.requirementId) ||
        g.evidenceIds.some((id) => !ids.has(id)) ||
        (g.severity === "high" && !used.has(g.id)) ||
        (g.status === "observed" &&
          !evidence.some((e) => e.kind === "code" && g.evidenceIds.includes(e.id))),
    )
  )
    throw Error("Unsupported gap");
  if (
    r.preparationPlan.some(
      (d, i) =>
        d.day !== i + 1 ||
        d.questionIds.some((id) => !questions.some((q) => q.id === id)) ||
        d.gapIds.some((id) => !gaps.some((g) => g.id === id)),
    ) ||
    !["T", "B"].every((prefix) =>
      r.preparationPlan[6]!.questionIds.some((id) => id.startsWith(prefix)),
    )
  )
    throw Error("Invalid practice schedule");
  return r;
}
