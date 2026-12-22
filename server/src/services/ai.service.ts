import { behavioralQuestionsPrompt, interviewReportPrompt, technicalQuestionsPrompt } from "../prompts/interview.prompt.js";
import { z } from "zod";
import { batch, generationError, InvalidOutput, type Complete } from "./completion.js";
import { createProviderSession, runStage } from "./providers/fallback.js";
import type { ProviderSession } from "./providers/provider.types.js";
import { preparationSchema, type SkillAnalysis } from "./interview-validation.service.js";
import { resumeTechnologyCheck } from "./skill-gaps.js";

function normalize(s: string) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
}
const compact = (value: string) => value.replace(/\s+/g, " ").trim();

const questions = z.array(z.object({
  question: z.string(),
  intention: z.string(),
  answer: z.string(),
}));

const questionSchema = z.object({
  technicalQuestions: questions.describe("Exactly 10 distinct technical questions."),
  behavioralQuestions: questions.describe("Exactly 10 distinct behavioral questions."),
  projects: z.array(z.object({ name: z.string(), excerpts: z.array(z.string()) })),
});

type Draft = z.infer<typeof questionSchema>;
type Input = { resume: string; jobDescription: string };

function planIssue(preparationPlan: SkillAnalysis["preparationPlan"], analysis: SkillAnalysis):
  "invalid_plan" | "missing_gap" | "gap_order" | undefined {
  if (preparationPlan.length !== 7 ||
      preparationPlan.some((day, index) => day.day !== index + 1 || !day.focus.trim() ||
        !day.tasks.length || day.tasks.some(task => !task.trim()))) {
    return "invalid_plan";
  }
  const dayTexts = preparationPlan.map(day => " " + normalize([day.focus, ...day.tasks].join(" ")) + " ");
  const firstDays = analysis.skillGaps.map(gap => ({
    priority: gap.priority,
    day: dayTexts.findIndex(text => text.includes(" " + normalize(gap.skill) + " ")),
  }));
  if (firstDays.some(gap => gap.day < 0)) return "missing_gap";
  const lastRequired = Math.max(-1, ...firstDays.filter(gap => gap.priority === "required").map(gap => gap.day));
  if (firstDays.some(gap => gap.priority === "preferred" && gap.day < lastRequired)) return "gap_order";
}

// The first call drafts the plan alongside skill extraction. Check it against
// the locally verified gaps before saving, repairing only the fields that failed.
async function finishPreparation(run: Complete, input: Input, analysis: SkillAnalysis) {
  const { matchScore, skillGaps } = analysis;
  const preparationPlan = [...analysis.preparationPlan].sort((a, b) => a.day - b.day);
  const badScore = matchScore < 0 || matchScore > 100;
  const plan = planIssue(preparationPlan, analysis);
  if (!badScore && !plan) return { matchScore, preparationPlan };

  const fields = preparationSchema.shape;
  const shape = z.object({
    ...(badScore ? { matchScore: fields.matchScore } : {}),
    ...(plan ? { preparationPlan: fields.preparationPlan } : {}),
  });
  const instructions = [
    "Return only the requested fields as JSON. Use the verified skillGaps in priority order.",
    badScore && "Score the resume against this job from 0 to 100, prioritizing required skills.",
    plan && "Return seven preparation days numbered 1 to 7. Each needs a focus and concrete job-related practice tasks. Include each skillGaps.skill verbatim on its assigned day. Introduce required skills first. If there are no gaps, revise existing job-relevant skills. End with a mock interview.",
  ].filter(Boolean).join(" ");
  const data = {
    ...input,
    skillGaps: skillGaps.map(({ skill, priority, reason }, i) => ({
      skill, priority, reason, day: 1 + Math.floor(i * 6 / Math.max(6, skillGaps.length)),
    })),
  };
  const check = (raw: unknown) => {
    const patch = shape.parse(raw) as Partial<z.infer<typeof preparationSchema>>;
    const score = patch.matchScore ?? matchScore;
    if (score < 0 || score > 100) throw new InvalidOutput("invalid_score");
    const days = patch.preparationPlan?.sort((a, b) => a.day - b.day) ?? preparationPlan;
    const issue = planIssue(days, analysis);
    if (issue) throw new InvalidOutput(issue);
    return { matchScore: score, preparationPlan: days };
  };
  try {
    return await batch(run, "interview_report", instructions, data, shape, check, 1);
  } catch (error) {
    const failure = generationError("interview_report", error);
    // If only the plan needs repair, use the verified job-specific gaps to
    // avoid resending a large posting. A score repair still needs the full JD.
    if (failure.reason !== "too_large" || badScore || !skillGaps.length) throw failure;
    return batch(run, "interview_report", instructions + " Keep each day concise.",
      { resume: input.resume, skillGaps: data.skillGaps }, shape, check, 1);
  }
}

// This stage never receives the posting, score, plan or gap analysis.
async function buildQuestions(run: Complete, resume: string) {
  const name = "interview_report";
  const data = { resume };
  const supported = resumeTechnologyCheck(resume);
  function review(draft: Draft, patch?: Partial<Draft>) {
    const seen = new Set<string>();
    let issue: InvalidOutput["detail"] = "question_count";
    function usable(items: Draft["technicalQuestions"]) {
      if (items.length > 10) return [];
      return items.filter(item => {
        const key = normalize(item.question);
        if (!key || !item.intention.trim() || !item.answer.trim()) {
          issue = "incomplete_question";
          return false;
        }
        if (seen.has(key)) {
          issue = "duplicate_question";
          return false;
        }
        if (!supported([item.question, item.intention, item.answer].join(" "))) {
          issue = "unsupported_technology";
          return false;
        }
        seen.add(key);
        return true;
      });
    }
    const technicalQuestions = usable(draft.technicalQuestions);
    const behavioralQuestions = usable(draft.behavioralQuestions);
    // A provider may return a full section instead of just its missing entries.
    if (patch?.technicalQuestions) technicalQuestions.push(...usable(patch.technicalQuestions).slice(0, 10 - technicalQuestions.length));
    if (patch?.behavioralQuestions) behavioralQuestions.push(...usable(patch.behavioralQuestions).slice(0, 10 - behavioralQuestions.length));
    const complete = technicalQuestions.length === 10 && behavioralQuestions.length === 10;
    return { technicalQuestions, behavioralQuestions, issue: complete ? undefined : issue };
  }
  function checked(raw: unknown) {
    const draft = questionSchema.parse(raw);
    const { issue } = review(draft);
    if (issue) throw new InvalidOutput(issue);
    return draft;
  }

  // Keep the usual single question request on the happy path. If the
  // provider runs out of room, generate smaller sections using the same resume.
  async function splitQuestions(): Promise<Draft> {
    const technicalShape = questionSchema.pick({ technicalQuestions: true, projects: true });
    const technical = await batch(run, name, technicalQuestionsPrompt, data, technicalShape, raw => {
      const section = technicalShape.parse(raw);
      const reviewed = review({ ...section, behavioralQuestions: [] });
      if (reviewed.technicalQuestions.length !== 10) throw new InvalidOutput(reviewed.issue ?? "question_count");
      return section;
    });
    const behavioralShape = questionSchema.pick({ behavioralQuestions: true });
    return batch(run, name, behavioralQuestionsPrompt, {
      resume, existingQuestions: technical.technicalQuestions.map(item => item.question),
    }, behavioralShape, raw => {
      return checked({ ...technical, ...behavioralShape.parse(raw) });
    });
  }

  async function combinedQuestions(): Promise<Draft> {
    let draft: Draft;
    try {
      draft = questionSchema.parse(JSON.parse(await run(name, interviewReportPrompt, data, questionSchema)));
    } catch (error) {
      const failure = generationError(name, error);
      if (failure.reason !== "invalid_output") throw failure;
      return batch(run, name, interviewReportPrompt + " Return complete JSON matching the schema exactly.",
        data, questionSchema, checked, 1);
    }
    const { technicalQuestions, behavioralQuestions, issue } = review(draft);
    if (!issue) return draft;

    const techCount = 10 - technicalQuestions.length;
    const behaviorCount = 10 - behavioralQuestions.length;
    const shape = z.object({
      ...(techCount ? { technicalQuestions: questions.describe("Exactly " + techCount + " new technical questions.") } : {}),
      ...(behaviorCount ? { behavioralQuestions: questions.describe("Exactly " + behaviorCount + " new behavioral questions.") } : {}),
    });
    const instructions = [
      "Return only the missing questions as JSON. Use only specific resume bullet points, skills, coursework or experiences.",
      techCount && "Write exactly " + techCount + " new technical questions about how the candidate did the work.",
      behaviorCount && "Write exactly " + behaviorCount + " new behavioral questions about decisions and lessons from that work.",
      "Do not repeat existing questions. Give a short intention and a concise answer or answer guidance. Never invent tools, upgrades, incidents or contributions.",
    ].filter(Boolean).join(" ");
    const existingQuestions = [...technicalQuestions, ...behavioralQuestions].map(q => q.question);
    return batch(run, name, instructions, { resume, existingQuestions }, shape, raw => {
      const patch = shape.parse(raw) as Partial<Draft>;
      const repaired = review({ ...draft, technicalQuestions, behavioralQuestions }, patch);
      if (repaired.issue) throw new InvalidOutput(repaired.issue);
      return {
        projects: draft.projects,
        technicalQuestions: repaired.technicalQuestions,
        behavioralQuestions: repaired.behavioralQuestions,
      };
    }, 1);
  }

  try {
    return await combinedQuestions();
  } catch (error) {
    const failure = generationError(name, error);
    if (failure.reason !== "too_large") throw failure;
    return splitQuestions();
  }
}

export async function generateInterviewReport(
  input: Input, analysis: SkillAnalysis, runner: Complete | ProviderSession = createProviderSession(),
) {
  const { projects, ...report } = await runStage(runner, "interview_report", run => buildQuestions(run, input.resume));
  const preparation = await runStage(runner, "interview_report", run => finishPreparation(run, input, analysis));
  const detected = new Map<string, { name: string; skillGaps: SkillAnalysis["skillGaps"] }>();
  const resume = compact(input.resume);
  for (const item of projects) {
    const name = compact(item.name);
    const key = name.toLowerCase();
    if (!name || detected.has(key) || !item.excerpts.some(excerpt => {
      const quote = compact(excerpt);
      return quote && resume.includes(quote);
    })) continue;
    detected.set(key, { name, skillGaps: [] });
  }
  return {
    ...report, projects: [...detected.values()], ...preparation,
    skillGaps: analysis.skillGaps, skillAnalysis: analysis.skillAnalysis,
  };
}
