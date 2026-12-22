import { planPrompt, behavioralQuestionsPrompt, interviewReportPrompt, technicalQuestionsPrompt } from "../prompts/interview.prompt.js";
import { z } from "zod";
import { batch, generationError, InvalidOutput, rejectedGeneration, type Complete } from "./completion.js";
import { createGroqCompletion } from "./groq.js";
import { finishPreparation, planSchema, schedule } from "./preparation.js";
import type { SkillAnalysis } from "./interview-validation.service.js";
import { resumeTechnologyCheck } from "./skill-gaps.js";
import { replacementQuestions } from "./question-recovery.js";

function normalize(s: string) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
}
const compact = (value: string) => value.replace(/\s+/g, " ").trim();

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
function conciseAnswer(answer: string) {
  let count = 0;
  for (const { index } of sentences.segment(answer)) {
    if (++count > 3) return answer.slice(0, index).trimEnd();
  }
  return answer;
}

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

async function buildQuestions(run: Complete, resume: string, analysis: SkillAnalysis) {
  const name = "interview_report";
  const data = { resume };
  const skillGaps = schedule(analysis);
  const supported = resumeTechnologyCheck(resume, skillGaps.map(g => g.skill));
  let planCandidate: unknown;
  function review(draft: Draft, patch?: Partial<Draft>, recover = false) {
    const seen = new Set<string>();
    let issue: InvalidOutput["detail"] = "question_count";
    function usable(items: Draft["technicalQuestions"], kind: "technical" | "behavioral") {
      if (items.length > 10) return [];
      let unsupported = 0;
      const accepted = items.filter(item => {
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
          unsupported++;
          return false;
        }
        seen.add(key);
        return true;
      });
      if (recover && unsupported) {
        for (const item of replacementQuestions(resume, draft.projects, kind)) {
          const key = normalize(item.question);
          if (seen.has(key) || !supported([item.question, item.intention, item.answer].join(" "))) continue;
          seen.add(key);
          accepted.push(item);
          if (--unsupported === 0) break;
        }
      }
      return accepted;
    }
    const technicalQuestions = usable(draft.technicalQuestions, "technical");
    const behavioralQuestions = usable(draft.behavioralQuestions, "behavioral");
    // A provider may return a full section instead of just its missing entries.
    if (patch?.technicalQuestions) technicalQuestions.push(...usable(patch.technicalQuestions, "technical").slice(0, 10 - technicalQuestions.length));
    if (patch?.behavioralQuestions) behavioralQuestions.push(...usable(patch.behavioralQuestions, "behavioral").slice(0, 10 - behavioralQuestions.length));
    const complete = technicalQuestions.length === 10 && behavioralQuestions.length === 10;
    return { technicalQuestions, behavioralQuestions, issue: complete ? undefined : issue };
  }
  function checked(raw: unknown) {
    const draft = questionSchema.parse(raw);
    const { issue, technicalQuestions, behavioralQuestions } = review(draft, undefined, true);
    if (issue) throw new InvalidOutput(issue);
    return { ...draft, technicalQuestions, behavioralQuestions };
  }

  // Keep the usual single question request on the happy path. If the
  // provider runs out of room, generate smaller sections using the same resume.
  async function splitQuestions(): Promise<Draft> {
    const technicalShape = questionSchema.pick({ technicalQuestions: true, projects: true });
    const technical = await batch(run, name, technicalQuestionsPrompt, data, technicalShape, raw => {
      const section = technicalShape.parse(raw);
      const reviewed = review({ ...section, behavioralQuestions: [] }, undefined, true);
      if (reviewed.technicalQuestions.length !== 10) throw new InvalidOutput(reviewed.issue ?? "question_count");
      return { ...section, technicalQuestions: reviewed.technicalQuestions };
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
      const raw = await run(name, skillGaps.length ? interviewReportPrompt + "\n" + planPrompt : interviewReportPrompt,
        skillGaps.length ? { resume, skillGaps } : data,
        skillGaps.length ? questionSchema.extend(planSchema.shape) : questionSchema).catch(error => {
          // A rejected plan must not discard otherwise usable questions.
          if (generationError(name, error).detail === "provider_schema_rejection") {
            const candidate = rejectedGeneration(error);
            if (candidate !== undefined) return candidate;
          }
          throw error;
        });
      planCandidate = JSON.parse(raw);
      draft = questionSchema.parse(planCandidate);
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
      "Do not repeat existing questions. Give a short intention and two or three concise sentences per answer or answer guidance. Never invent tools, upgrades, incidents or contributions.",
    ].filter(Boolean).join(" ");
    const existingQuestions = [...technicalQuestions, ...behavioralQuestions].map(q => q.question);
    return batch(run, name, instructions, { resume, existingQuestions }, shape, raw => {
      const patch = shape.parse(raw) as Partial<Draft>;
      const repaired = review({ ...draft, technicalQuestions, behavioralQuestions }, patch, true);
      if (repaired.issue) throw new InvalidOutput(repaired.issue);
      return {
        projects: draft.projects,
        technicalQuestions: repaired.technicalQuestions,
        behavioralQuestions: repaired.behavioralQuestions,
      };
    }, 1);
  }

  let draft: Draft;
  try {
    draft = await combinedQuestions();
  } catch (error) {
    const failure = generationError(name, error);
    if (failure.reason !== "too_large") throw failure;
    draft = await splitQuestions();
  }
  for (const item of [...draft.technicalQuestions, ...draft.behavioralQuestions]) {
    item.answer = conciseAnswer(item.answer);
  }
  return { ...draft, preparationPlan: await finishPreparation(run, resume, analysis, draft, planCandidate) };
}

export async function generateInterviewReport(
  input: Input, analysis: SkillAnalysis, run: Complete = createGroqCompletion(),
) {
  let matchScore = analysis.matchScore;
  if (matchScore === null || matchScore < 0 || matchScore > 100) {
    const shape = z.object({ matchScore: z.number() });
    matchScore = await batch(run, "input_validation", "Score resume fit for this job from 0 to 100, prioritizing required skills. Return only matchScore as JSON.",
      input, shape, raw => {
        const score = shape.parse(raw).matchScore;
        if (score < 0 || score > 100) throw new InvalidOutput("invalid_score");
        return score;
      }, 1);
  }
  const { projects, ...report } = await buildQuestions(run, input.resume, analysis);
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
    ...report, projects: [...detected.values()], matchScore,
    skillGaps: analysis.skillGaps, skillAnalysis: analysis.skillAnalysis,
  };
}
