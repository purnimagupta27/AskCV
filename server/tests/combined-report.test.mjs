import test from "node:test";
import assert from "node:assert/strict";
import { generateInterviewReport } from "../src/services/ai.service.ts";

const input = { resume: "Sample", jobDescription: "Developer", selfDescription: "" };
const rows = (kind, length) => Array.from({ length }, (_, i) => ({
  question: kind + " " + i, intention: "Reason", answer: "Example",
}));
const report = (t, b) => ({
  projects: [], matchScore: 70, technicalQuestions: rows("Technical", t),
  behavioralQuestions: rows("Behavioral", b), skillGaps: [], preparationPlan: [],
});

test("combined report retries five of each and returns ten of each", async () => {
  let calls = 0;
  const result = await generateInterviewReport(input, async () =>
    JSON.stringify(++calls === 1 ? report(5, 5) : report(10, 10)));
  assert.equal(calls, 2);
  assert.deepEqual(result, report(10, 10));
});

test("combined report rejects partial, extra, blank or repeated questions after one retry", async () => {
  const duplicate = report(10, 10);
  duplicate.behavioralQuestions[0].question = "TECHNICAL 0?";
  const blank = report(10, 10);
  blank.technicalQuestions[1].answer = " ";
  for (const invalid of [report(5, 10), report(10, 5), report(11, 10), duplicate, blank]) {
    let calls = 0;
    await assert.rejects(generateInterviewReport(input, async () => {
      calls++;
      return JSON.stringify(invalid);
    }), /Invalid interview_report response/);
    assert.equal(calls, 2);
  }
});

test("one combined report groups repeated mentions and covers each detected project", async () => {
  const names = [];
  const result = await generateInterviewReport({ ...input, resume: "Planner React API Weather" },
    async (kind, prompt, data) => {
      if (kind === "interview_report") return JSON.stringify({ ...report(10, 10), projects: [
        { name: "Planner", excerpts: ["Planner React"] },
        { name: "planner", excerpts: ["API"] },
        { name: "Weather", excerpts: ["Weather"] },
      ] });
      names.push(data.name);
      assert.deepEqual(data.excerpts, data.name === "Planner" ? ["Planner React", "API"] : ["Weather"]);
      return JSON.stringify({ ...report(10, 10), preparationPlan: Array.from({ length: 7 },
        (_, i) => ({ day: i + 1, focus: data.name, tasks: ["Practice"] })) });
    });
  assert.deepEqual(names, ["Planner", "Weather"]);
  assert.deepEqual(result.projects.map(p => p.name), names);
  assert.equal(result.projects[1].preparationPlan[0].focus, "Weather");
});

test("unsupported resume quotes never generate a project section", async () => {
  await assert.rejects(generateInterviewReport(input, async () =>
    JSON.stringify({ ...report(10, 10), projects: [{ name: "Fake", excerpts: ["missing"] }] })
  ), /Invalid interview_report/);
});
