import { z } from "zod";
import { planPrompt } from "../prompts/interview.prompt.js";
import { batch, generationError, InvalidOutput, type Complete } from "./completion.js";
import type { SkillAnalysis } from "./interview-validation.service.js";

export const planSchema = z.object({
  preparationPlan: z.array(z.object({
    day: z.number(), focus: z.string(), tasks: z.array(z.string()),
  })),
});
type Plan = z.infer<typeof planSchema>["preparationPlan"];
type Questions = {
  technicalQuestions: { question: string }[];
  behavioralQuestions: { question: string }[];
};

function normalize(s: string) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
}
function planIssue(preparationPlan: Plan, analysis: SkillAnalysis):
  "invalid_plan" | "missing_gap" | "gap_order" | undefined {
  if (preparationPlan.length !== 7 ||
      preparationPlan.some((day, index) => day.day !== index + 1 || !day.focus.trim() ||
        !day.tasks.length || day.tasks.length > 3 || day.tasks.some(task => !task.trim()))) {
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

export function schedule(analysis: SkillAnalysis) {
  const priority = { required: 0, role: 1, preferred: 2 };
  return [...analysis.skillGaps]
    .sort((a, b) => priority[a.priority] - priority[b.priority])
    .map(({ skill, priority }, i, gaps) => ({
      skill, priority, day: 1 + Math.floor(i * 6 / Math.max(6, gaps.length)),
    }));
}

// Use only reviewed questions and verified gaps. No generated personal claims.
function localPlan(gaps: ReturnType<typeof schedule>, questions: Questions): Plan {
  const topics = ["Review your recent work", "Explain your approach", "Practice a difficult task",
    "Compare alternatives", "Review decisions", "Rehearse a work example", "Mock interview"];
  return topics.map((focus, i) => {
    const skills = gaps.filter(g => g.day === i + 1).map(g => g.skill).join(", ");
    const technical = questions.technicalQuestions[i]!.question;
    const behavioral = questions.behavioralQuestions[i]!.question;
    const tasks = skills
      ? ["Review the basics of " + skills + ".",
         "Complete a small practice exercise for each skill and explain how you checked the result."]
      : ["Answer aloud: " + technical, "Use a real example to answer: " + behavioral];
    if (i === 6) tasks.push("Time a mock interview and revisit the answers that need more detail.");
    return { day: i + 1, focus: skills || focus, tasks };
  });
}

export async function finishPreparation(run: Complete, resume: string, analysis: SkillAnalysis,
  questions: Questions, raw: unknown) {
  const skillGaps = schedule(analysis);
  if (!skillGaps.length) return localPlan(skillGaps, questions);
  function check(value: unknown) {
    const days = planSchema.parse(value).preparationPlan.sort((a, b) => a.day - b.day);
    const issue = planIssue(days, analysis);
    if (issue) throw new InvalidOutput(issue);
    return days;
  }
  try {
    return check(raw);
  } catch (error) {
    if (generationError("interview_report", error).reason !== "invalid_output") throw error;
  }
  try {
    return await batch(run, "interview_report", planPrompt, { resume, skillGaps }, planSchema, check, 1);
  } catch (error) {
    const failure = generationError("interview_report", error);
    if (failure.reason === "provider" && (failure.status ?? 0) < 500) throw failure;
    return localPlan(skillGaps, questions);
  }
}
