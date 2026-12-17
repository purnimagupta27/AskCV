import test from "node:test";
import assert from "node:assert/strict";
import { parseReport } from "../src/schemas/project-report.ts";
export const project = {
  id: "p1",
  name: "Planner",
  resumeRefs: ["p1"],
  contribution: "Built filters",
  sources: [],
  mode: "resume-only",
  consent: false,
};
const questions = (prefix) =>
  Array.from({ length: 10 }, (_, i) => ({
    id: prefix + (i + 1),
    question: prefix + " question " + i,
    intention: "tests",
    answer: "answer",
    evidenceIds: ["r1"],
  }));
const report = {
  projectId: "p1",
  review: {
    coverage: "resume-only",
    limitations: ["No code"],
    evidence: [
      { id: "r1", projectId: "p1", kind: "resume", locator: "p1", observation: "filters" },
    ],
    gaps: [],
  },
  technicalQuestions: questions("T"),
  behavioralQuestions: questions("B"),
  preparationPlan: Array.from({ length: 7 }, (_, i) => ({
    day: i + 1,
    focus: "test",
    tasks: ["task"],
    successCheck: "check",
    questionIds: ["T1", "B2"],
    gapIds: [],
  })),
};
test("validate counts, order, evidence and duplicates", () => {
  const check = (r) => parseReport(r, project, []);
  assert.equal(check(report).technicalQuestions.length, 10);
  for (const mutate of [
    (r) => r.technicalQuestions.push(r.technicalQuestions[0]),
    (r) => r.behavioralQuestions.pop(),
    (r) => (r.preparationPlan[1].day = 1),
    (r) => (r.review.evidence[0].projectId = "other"),
    (r) => (r.technicalQuestions[0].question = "B question 1?"),
    (r) => (r.preparationPlan[0].questionIds = ["T11"]),
  ]) {
    const bad = structuredClone(report);
    mutate(bad);
    assert.throws(() => check(bad));
  }
});
