import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../src/app.ts";
import { InterviewReport } from "../src/models/interview.model.ts";

test("the old project practice endpoint is no longer available", async () => {
  const server = createApp({ handler: async () => new Response(null) }, "http://localhost:5173")
    .listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const response = await fetch("http://127.0.0.1:" + server.address().port +
      "/api/interview/report/projects/project/practice", { method: "POST" });
    assert.equal(response.status, 404);
  } finally {
    server.close();
  }
});

test("new reports save only project names and skill gaps inside projects", async () => {
  const gap = { skill: "Testing", severity: "high", action: "Write an API test." };
  const report = new InterviewReport({
    userId: "507f1f77bcf86cd799439011", jobDescription: "React developer",
    projects: [{ name: "Planner", skillGaps: [gap], technicalQuestions: [], preparationPlan: [] }],
  });
  await report.validate();
  assert.deepEqual(report.toObject().projects, [{ name: "Planner", skillGaps: [gap] }]);
});
