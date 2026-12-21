import { interviewReportPrompt } from "../prompts/interview.prompt.js";
import { z } from "zod";
import { complete, batch, withRateLimitRecovery, type Complete } from "./completion.js";
import type { SkillAnalysis } from "./interview-validation.service.js";

function normalize(s: string) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
}
const compact = (value: string) => value.replace(/\s+/g, " ").trim();

const questions = z.array(z.object({
  question: z.string(),
  intention: z.string(),
  answer: z.string(),
}));

const reportSchema = z.object({
  matchScore: z.number().describe("Percentage from 0 to 100."),
  technicalQuestions: questions.describe("Exactly 10 distinct technical questions."),
  behavioralQuestions: questions.describe("Exactly 10 distinct behavioral questions."),
  preparationPlan: z.array(z.object({
    day: z.number(),
    focus: z.string(),
    tasks: z.array(z.string()),
  })).describe("Seven consecutive days with concrete tasks."),
  projects: z.array(z.object({ name: z.string(), excerpts: z.array(z.string()) })),
});

function checkReport(report: z.infer<typeof reportSchema>, analysis: SkillAnalysis) {
  const { technicalQuestions, behavioralQuestions, preparationPlan } = report;
  const all = [...technicalQuestions, ...behavioralQuestions];
  if (technicalQuestions.length !== 10 || behavioralQuestions.length !== 10 ||
      new Set(all.map(item => normalize(item.question))).size !== 20 ||
      all.some(item => !normalize(item.question) || !item.intention.trim() || !item.answer.trim())) {
    throw Error("Expected 10 complete, distinct questions in each section.");
  }
  if (report.matchScore < 0 || report.matchScore > 100 ||
      preparationPlan.length !== 7 ||
      preparationPlan.some((day, index) => day.day !== index + 1 || !day.focus.trim() ||
        !day.tasks.length || day.tasks.some(task => !task.trim()))) {
    throw Error("Expected a valid score and seven complete preparation days.");
  }
  const dayTexts = preparationPlan.map(day => " " + normalize([day.focus, ...day.tasks].join(" ")) + " ");
  const firstDays = analysis.skillGaps.map(gap => ({
    priority: gap.priority,
    day: dayTexts.findIndex(text => text.includes(" " + normalize(gap.skill) + " ")),
  }));
  if (firstDays.some(gap => gap.day < 0)) {
    throw Error("Preparation plan must cover every verified skill gap by name.");
  }
  const lastRequired = Math.max(-1, ...firstDays.filter(gap => gap.priority === "required").map(gap => gap.day));
  if (firstDays.some(gap => gap.priority === "preferred" && gap.day < lastRequired)) {
    throw Error("Schedule required skills before preferred skills.");
  }
  return report;
}

export async function generateInterviewReport(
  input: { resume: string; jobDescription: string },
  analysis: SkillAnalysis,
  run: Complete = withRateLimitRecovery(complete),
) {
  const data = {
    resume: input.resume,
    jobDescription: input.jobDescription,
    skillGaps: analysis.skillGaps.map(({ skill, priority, reason }) => ({ skill, priority, reason })),
  };
  return batch(run, "interview_report", interviewReportPrompt, data, reportSchema, raw => {
    const { projects, ...report } = checkReport(reportSchema.parse(raw), analysis);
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
    return { ...report, projects: [...detected.values()], ...analysis };
  });
}
