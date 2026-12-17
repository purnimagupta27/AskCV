import { z } from "zod";
import {
  normalize,
  parseReport,
  type Project,
  type ProjectReport,
  type Requirement,
  type Review,
} from "../schemas/project-report.js";
import { instructions } from "../prompts/project-report.prompt.js";
import { complete, type Complete } from "./project-extraction.js";
import { batch } from "./project-review.js";

const str = z.string();
const questions = z.object({
  questions: z.array(
    z.object({
      question: str,
      intention: str,
      answer: str,
      evidenceIds: z.array(str),
    }),
  ),
});
const plan = z.object({
  days: z.array(
    z.object({
      focus: str,
      tasks: z.array(str),
      successCheck: str,
      questionIds: z.array(str),
      gapIds: z.array(str),
    }),
  ),
});

export async function generateProjectReport(
  project: Project,
  review: Review,
  requirements: Requirement[],
  run: Complete = complete,
  target = "",
): Promise<ProjectReport> {
  const context = { target, name: project.name, review, requirements };
  const ask = (kind: "technical" | "behavioral", avoid: string[]) =>
    batch(
      run,
      kind,
      instructions[kind] +
        " Include what each question tests and a concise sample answer. Use only supplied evidence IDs. Avoid prior questions.",
      { ...context, avoid },
      questions,
      (raw) => {
        const seen = new Set(avoid.map(normalize));
        const rows = questions.parse(raw).questions;
        if (rows.length !== 10) throw Error();
        if (
          kind === "technical" &&
          project.mode === "code" &&
          !rows.some((q) =>
            q.evidenceIds.some((id) =>
              review.evidence.some((e) => e.id === id && e.kind === "code"),
            ),
          )
        )
          throw Error();
        return rows.map((q, i) => {
          const key = normalize(q.question);
          if (
            !key ||
            seen.has(key) ||
            !q.intention.trim() ||
            !q.answer.trim() ||
            !q.evidenceIds.length ||
            q.evidenceIds.some((id) => !review.evidence.some((e) => e.id === id))
          )
            throw Error();
          seen.add(key);
          return { ...q, id: (kind === "technical" ? "T" : "B") + (i + 1) };
        });
      },
    );
  const technicalQuestions = await ask("technical", []);
  const behavioralQuestions = await ask(
    "behavioral",
    technicalQuestions.map((q) => q.question),
  );
  const prompts = [...technicalQuestions, ...behavioralQuestions].map(({ id, question }) => ({
    id,
    question,
  }));
  return batch(run, "plan", instructions.plan, { ...context, questions: prompts }, plan, (raw) =>
    parseReport(
      {
        projectId: project.id,
        review,
        technicalQuestions,
        behavioralQuestions,
        preparationPlan: plan.parse(raw).days.map((d, i) => ({ ...d, day: i + 1 })),
      },
      project,
      requirements,
    ),
  );
}
