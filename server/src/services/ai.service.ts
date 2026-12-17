import { interviewReportPrompt } from "../prompts/interview.prompt.js";
import { z } from "zod";
import { normalize } from "../schemas/project-report.js";
import { complete, type Complete } from "./project-extraction.js";
import { batch } from "./project-review.js";

const questions = z.array(z.object({
  question: z.string(),
  intention: z.string(),
  answer: z.string(),
}));

const interviewReportSchema = z.object({
  matchScore: z.number(),
  technicalQuestions: questions.describe("Exactly 10 distinct technical questions."),
  behavioralQuestions: questions.describe("Exactly 10 distinct behavioral questions."),
  skillGaps: z
    .array(
      z.object({
        skill: z.string().describe("The skill that the candidate is lacking."),
        severity: z
          .enum(["low", "medium", "high"])
          .describe("The severity of the skill gap."),
      }),
    )
    .describe("A list of skill gaps that the candidate has."),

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

export async function generateInterviewReport(
  input: { resume: string; selfDescription: string; jobDescription: string },
  run: Complete = complete,
) {
  return batch(run, "interview_report", interviewReportPrompt, input, interviewReportSchema, (raw) => {
    const report = interviewReportSchema.parse(raw);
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
  });
}
