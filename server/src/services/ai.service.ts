import { interviewReportPrompt, projectPracticePrompt } from "../prompts/interview.prompt.js";
import { z } from "zod";
import { complete, batch, type Complete } from "./completion.js";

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


const overviewSchema = practiceSchema.extend({
  matchScore: z.number(),
  projects: z.array(z.object({ name: z.string(), excerpts: z.array(z.string()) })),
});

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
  run: Complete = complete,
) {
  const resume = compact(input.resume);
  const { overview, detected } = await batch(
    run, "interview_report", interviewReportPrompt, input, overviewSchema, (raw) => {
      const { projects, ...overview } = checkPractice(overviewSchema.parse(raw));
      const detected = new Map<string, { name: string; excerpts: Set<string> }>();
      for (const item of projects) {
        const name = compact(item.name);
        const key = name.toLowerCase();
        const excerpts = item.excerpts.map(compact).filter(q => q && resume.includes(q));
        if (!name || !excerpts.length) throw Error("Missing resume evidence");
        const project = detected.get(key) ?? { name, excerpts: new Set<string>() };
        for (const excerpt of excerpts) project.excerpts.add(excerpt);
        detected.set(key, project);
      }
      return { overview, detected };
    },
  );

  // Keep requests sequential so a long resume cannot trigger an unbounded burst.
  const projects = [];
  for (const { name, excerpts } of detected.values()) {
    const practice = await batch(
      run, "project_practice", projectPracticePrompt,
      { name, excerpts: [...excerpts], jobDescription: input.jobDescription, selfDescription: input.selfDescription },
      practiceSchema, (raw) => {
        const section = checkPractice(practiceSchema.parse(raw));
        if (section.preparationPlan.length !== 7 ||
            section.preparationPlan.some((day, i) => day.day !== i + 1 || !day.focus.trim() ||
              !day.tasks.length || day.tasks.some(task => !task.trim()))) {
          throw Error("Expected seven complete practice days");
        }
        return section;
      },
    );
    projects.push({ name, ...practice });
  }
  return { ...overview, projects };
}
