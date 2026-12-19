import { interviewReportPrompt, projectPracticePrompt } from "../prompts/interview.prompt.js";
import { z } from "zod";
import { complete, batch, type Complete } from "./completion.js";
import { analyzeSkills, scoreSkills, skillEvidenceSchema } from "./skill-gaps.js";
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
  matchScore: z.number(),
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

const projectResponse = z.object({
  sections: z.array(practiceSchema.extend({ name: z.string() })),
});

function checkProject(raw: unknown) {
  const section = checkPractice(practiceSchema.parse(raw));
  if (section.preparationPlan.length !== 7 ||
      section.preparationPlan.some((day, i) => day.day !== i + 1 || !day.focus.trim() ||
        !day.tasks.length || day.tasks.some(task => !task.trim()))) {
    throw Error("Expected seven complete practice days");
  }
  return section;
}

export async function generateInterviewReport(
  input: { resume: string; selfDescription: string; jobDescription: string },
  run: Complete = complete,
) {
  const resume = compact(input.resume);
  const { overview, detected, skillEvidence } = await batch(
    run, "interview_report", combinedPrompt, input, overviewSchema, (raw) => {
      // Validate evidence separately so a bad quote never regenerates all 20 questions.
      const { projects, ...overview } = checkPractice(overviewFields.parse(raw));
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
      return { overview, detected, skillEvidence: (raw as { skillEvidence?: unknown }).skillEvidence };
    },
  );

  const sources = Array.from(detected.values(), ({ name, excerpts }) => ({
    name, excerpts: [...excerpts],
  }));
  let skills;
  try {
    skills = scoreSkills(skillEvidence, input, sources);
  } catch {
    // Repair only the evidence. Preserve the existing unavailable state if repair fails.
    skills = await analyzeSkills(input, sources, run).catch(() => null);
  }
  const skillAnalysis = !skills ? "unavailable" : skills.count ? "complete" : "unspecified";
  // Bound each response to 40 questions and two plans, even for a long resume.
  const practice = new Map<string, ReturnType<typeof checkProject>>();
  for (let i = 0; i < sources.length; i += 2) {
    const group = sources.slice(i, i + 2).map(project => ({
      ...project, skillGaps: skills?.projects.get(project.name) ?? [],
    }));
    // Rebuild the request on retry so a valid sibling is never generated twice.
    const request = () => ({
      jobDescription: input.jobDescription,
      selfDescription: input.selfDescription,
      projects: group.filter(p => !practice.has(p.name)),
    });
    await batch(run, "project_practice", projectPracticePrompt, request, projectResponse, raw => {
      const { sections } = z.object({ sections: z.array(z.unknown()) }).parse(raw);
      for (const { name } of group) {
        if (practice.has(name)) continue;
        const matches = sections.filter(item => (item as { name?: unknown } | null)?.name === name);
        if (matches.length !== 1) continue;
        try {
          practice.set(name, checkProject(matches[0]));
        } catch {
          // Validate the other project before retrying incomplete sections.
        }
      }
      if (group.some(p => !practice.has(p.name))) throw Error("Incomplete project practice");
    });
  }
  const projects = sources.map(({ name }) => ({
    name, ...practice.get(name)!, skillGaps: skills?.projects.get(name) ?? [],
  }));
  return { ...overview, projects, skillGaps: skills?.overview ?? [], skillAnalysis };
}
