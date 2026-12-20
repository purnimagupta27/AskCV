import { interviewReportPrompt } from "../prompts/interview.prompt.js";
import { z } from "zod";
import { complete, batch, GenerationError, withRateLimitRecovery, type Complete } from "./completion.js";
import { analyzeSkills, compareSkills, skillEvidenceSchema } from "./skill-gaps.js";
import { skillEvidencePrompt } from "../prompts/skill-evidence.prompt.js";

function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const questions = z.array(z.object({
  question: z.string(),
  intention: z.string(),
  answer: z.string(),
}));

const practiceSchema = z.object({
  technicalQuestions: questions.describe("Exactly 10 distinct technical questions."),
  behavioralQuestions: questions.describe("Exactly 10 distinct behavioral questions."),
  preparationPlan: z
    .array(
      z.object({
        day: z.number().describe("The day of the preparation plan."),
        focus: z
          .string()
          .describe("The focus of the preparation plan for that day."),
        tasks: z
          .array(z.string())
          .describe(
            "The tasks to be completed for that day's preparation plan.",
          ),
      }),
    )
    .describe("A list of preparation steps for the interview."),
});


const overviewFields = practiceSchema.extend({
  matchScore: z.number().describe("Percentage from 0 to 100."),
  projects: z.array(z.object({ name: z.string(), excerpts: z.array(z.string()) })),
});
const overviewSchema = overviewFields.extend({ skillEvidence: skillEvidenceSchema });
const combinedPrompt = `${interviewReportPrompt}
Also populate skillEvidence using the project names and excerpts you return in projects.
${skillEvidencePrompt}`;

function checkPractice<T extends z.infer<typeof practiceSchema>>(report: T): T {
  const { technicalQuestions, behavioralQuestions } = report;
  const all = [...technicalQuestions, ...behavioralQuestions];
  if (
    technicalQuestions.length !== 10 ||
    behavioralQuestions.length !== 10 ||
    new Set(all.map((item) => normalize(item.question))).size !== 20 ||
    all.some((item) => !normalize(item.question) || !item.intention.trim() || !item.answer.trim())
  ) {
    throw new Error("Expected 10 complete, distinct questions in each section.");
  }
  return report;
}

const compact = (value: string) => value.replace(/\s+/g, " ").trim();

export async function generateInterviewReport(
  input: { resume: string; selfDescription: string; jobDescription: string },
  provider: Complete = complete,
) {
  const run = withRateLimitRecovery(provider);
  const resume = compact(input.resume);
  const getOverview = (compactRequest: boolean) => batch(
    run, "interview_report", compactRequest ? interviewReportPrompt : combinedPrompt,
    input, compactRequest ? overviewFields : overviewSchema, (raw) => {
      // Validate evidence separately so a bad quote never regenerates all 20 questions.
      const { projects, ...overview } = checkPractice(overviewFields.parse(raw));
      if (overview.matchScore < 0 || overview.matchScore > 100 || overview.preparationPlan.some(day => !day.focus.trim())) {
        throw Error("Invalid score or preparation plan");
      }
      const detected = new Map<string, { name: string; excerpts: Set<string> }>();
      for (const item of projects) {
        const name = compact(item.name);
        const key = name.toLowerCase();
        const excerpts = item.excerpts.map(compact).filter(q => q && resume.includes(q));
        if (!name || !excerpts.length) continue;
        const project = detected.get(key) ?? { name, excerpts: new Set<string>() };
        for (const excerpt of excerpts) project.excerpts.add(excerpt);
        detected.set(key, project);
      }
      return { overview, detected, skillEvidence: (raw as { skillEvidence?: unknown }).skillEvidence };
    }, compactRequest ? 2 : 1,
  );
  const { overview, detected, skillEvidence } = await getOverview(false).catch(error => {
    if (!(error instanceof GenerationError)) throw error;
    if (error.reason === "too_large" || (error.reason === "invalid_output" && error.status === 400)) return getOverview(true);
    if (error.reason === "invalid_output") return getOverview(false);
    throw error;
  });

  const sources = Array.from(detected.values(), ({ name, excerpts }) => ({
    name, excerpts: [...excerpts],
  }));
  let skills;
  try {
    skills = compareSkills(skillEvidence, input, sources);
  } catch {
    // Keep the overview even if only the local job comparison is available.
    skills = await analyzeSkills(input, sources, run).catch(() => {
      const local = compareSkills({ requirements: [] }, input, sources);
      return local.count ? local : null;
    });
  }
  const skillAnalysis = !skills ? "unavailable" : skills.partial ? "partial" : skills.count ? "complete" : "unspecified";
  const projects = sources.map(project => ({
    name: project.name, skillGaps: skills?.projects.get(project.name) ?? [],
  }));
  return { ...overview, projects, skillGaps: skills?.overview ?? [], skillAnalysis };
}
