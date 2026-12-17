import test from "node:test";
import assert from "node:assert/strict";
import { reviewProject } from "../src/services/project-review.ts";
import { generateProjectReport } from "../src/services/project-report.ts";
const project = {
  id: "demo",
  name: "Planner",
  resumeRefs: ["p1"],
  sources: [],
  contribution: "filters",
  mode: "resume-only",
  consent: false,
};
const snapshots = [
  {
    repo: "example/planner",
    revision: "abc",
    folder: "",
    skipped: 0,
    limitations: [],
    files: [
      { path: "app.ts", lines: ["loadTasks()", "saveTasks()"] },
      { path: "store.ts", lines: ["retry()"] },
    ],
  },
];
const findings = {
  observations: [{ file: 0, start: 1, end: 1, quote: "loadTasks()", observation: "loads tasks" }],
};
test("reject an invented line and use verified evidence", async () => {
  const code = { ...project, mode: "code" };
  await assert.rejects(
    reviewProject(code, snapshots, [], async () =>
      JSON.stringify({ observations: [{ ...findings.observations[0], file: 55 }] }),
    ),
  );
  const result = await reviewProject(code, snapshots, [], async (name) =>
    JSON.stringify(name === "observations" ? findings : { gaps: [] }),
  );
  assert(result.evidence.some((e) => e.locator.includes("app.ts#L1-L1")));
});
test("repair short technical batch and generate a week even with no gaps", async () => {
  let attempts = 0;
  const review = await reviewProject(project, [], [], async () => JSON.stringify({ gaps: [] }));
  const fake = async (name) => {
    if (name === "plan")
      return JSON.stringify({
        days: Array.from({ length: 7 }, (_, i) => ({
          focus: "practice " + i,
          tasks: ["explain filters"],
          successCheck: "replay",
          gapIds: [],
          questionIds: ["T1", "B1"],
        })),
      });
    return JSON.stringify({
      questions: Array.from({ length: name === "technical" && !attempts++ ? 9 : 10 }, (_, i) => ({
        question: name + " filters " + i,
        intention: "explain",
        answer: "sample",
        evidenceIds: [review.evidence[0].id],
      })),
    });
  };
  const r = await generateProjectReport(project, review, [], fake);
  assert.equal(attempts, 2);
  assert.equal(r.review.gaps.length, 0);
  assert.deepEqual(
    r.preparationPlan.map((d) => d.day),
    [1, 2, 3, 4, 5, 6, 7],
  );
  assert.equal(
    new Set([...r.technicalQuestions, ...r.behavioralQuestions].map((q) => q.question)).size,
    20,
  );
  await assert.rejects(generateProjectReport(project, review, [], async () => '{"questions":[]}'));
});

test("repair JSON provider errors, require actual code references for technical questions", async () => {
  const code = { ...project, mode: "code" };
  const review = await reviewProject(code, snapshots, [], async (name) =>
    JSON.stringify(name === "observations" ? findings : { gaps: [] }),
  );
  let calls = 0;
  const fake = async (name) => {
    calls++;
    if (calls === 1)
      throw Object.assign(Error(), { error: { error: { code: "json_validate_failed" } } });
    return JSON.stringify({
      questions: Array.from({ length: 10 }, (_, i) => ({
        question: "Test " + i,
        intention: "test",
        answer: "sample",
        evidenceIds: ["R1"],
      })),
    });
  };
  await assert.rejects(generateProjectReport(code, review, [], fake));
  assert.equal(calls, 2);
});
test("five citations refer to exact lines and three separate reports produce sixty questions", async () => {
  const files = [
    {
      path: "tasks.ts",
      lines: ["listTasks()", "createTask()", "editTask()", "saveTask()", "removeTask()"],
    },
  ];
  const all = new Set();
  for (const id of ["red", "green", "blue"]) {
    const p = { ...project, id, name: id, mode: "code" };
    const mock = async (name) => {
      if (name === "observations")
        return JSON.stringify({
          observations: files[0].lines.map((quote, i) => ({
            file: 0,
            start: i + 1,
            end: i + 1,
            quote,
            observation: "Call " + quote,
          })),
        });
      if (name === "plan")
        return JSON.stringify({
          days: Array.from({ length: 7 }, (_, i) => ({
            focus: "topic " + i,
            tasks: ["task"],
            questionIds: ["T1", "B2"],
            gapIds: [],
            successCheck: "check",
          })),
        });
      return JSON.stringify({
        questions: Array.from({ length: 10 }, (_, i) => ({
          question: id + " " + name + " " + i,
          intention: "test",
          answer: "sample",
          evidenceIds: ["C2"],
        })),
      });
    };
    const review = await reviewProject(p, [{ ...snapshots[0], files }], [], mock);
    const refs = review.evidence.filter((e) => e.kind === "code");
    assert.deepEqual(
      refs.map((e) => e.locator),
      files[0].lines.map((_, i) => "example/planner@abc/tasks.ts#L" + (i + 1) + "-L" + (i + 1)),
    );
    const report = await generateProjectReport(p, review, [], mock);
    assert.equal(report.preparationPlan.length, 7);
    for (const q of [...report.technicalQuestions, ...report.behavioralQuestions])
      all.add(q.question);
  }
  assert.equal(all.size, 60);
});
test("reject trivial citations and downgrade contradicted findings", async () => {
  const code = { ...project, mode: "code" };
  const bad = [{ ...snapshots[0], files: [{ path: "a.js", lines: ["{", "[redacted]"] }] }];
  for (const quote of ["{", "[redacted]"])
    await assert.rejects(
      reviewProject(code, bad, [], async () =>
        JSON.stringify({
          observations: [{ file: 0, start: 1, end: 2, quote, observation: "No retry" }],
        }),
      ),
    );
  const review = await reviewProject(
    code,
    snapshots,
    [{ id: "J1", quote: "retries", required: true }],
    async (name) =>
      JSON.stringify(
        name === "observations"
          ? findings
          : name === "verify_findings"
            ? { supported: [] }
            : {
                gaps: [
                  {
                    skill: "Retry",
                    requirementId: "J1",
                    evidenceIds: ["C2"],
                    status: "observed",
                    severity: "high",
                    reason: "No retry",
                    exercise: "Retry",
                    successCheck: "succeeds",
                  },
                ],
              },
      ),
  );
  assert.equal(review.gaps[0].status, "unverified");
});
