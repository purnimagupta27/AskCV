import assert from "node:assert/strict";
import test from "node:test";
import { scoreSkills } from "../src/services/skill-gaps.ts";
import { InterviewReport } from "../src/models/interview.model.ts";

const input = {
  jobDescription: "Required: React, SQL, testing. Build APIs. Docker preferred. React.js a plus.",
  resume: "Skills: React. Built a feed in React. Saved posts in MongoDB. Built a weather UI.",
  selfDescription: "I tested APIs with Postman.",
};
const projects = [
  { name: "Feed", excerpts: ["Built a feed in React.", "Saved posts in MongoDB."] },
  { name: "Weather", excerpts: ["Built a weather UI."] },
];
const requirement = (skill, extra = {}) => ({
  skill, jobQuote: input.jobDescription, priority: "required", target: "applied",
  evidence: [], relevantProjects: [], action: "Build a working example.", ...extra,
});
const evidence = (quote, level, source = "resume") => ({ quote, level, source });
const scope = { name: "Feed", context: "Saved posts in MongoDB.", action: "Model posts in SQL." };
const assess = (...requirements) => scoreSkills({ requirements }, input, projects);

test("rank by requirement strength and evidence, not repetition or model-provided severity", () => {
  const docker = requirement("Docker", { priority: "preferred", severity: "high" });
  const result = assess(docker, docker, docker,
    requirement("APIs", { priority: "role" }),
    requirement("React", { evidence: [evidence("Skills: React.", "listed")] }),
    requirement("SQL", { evidence: [evidence("Saved posts in MongoDB.", "related")] }));
  assert.deepEqual(result.overview.map(g => [g.skill, g.severity]), [
    ["SQL", "high"], ["React", "medium"], ["APIs", "medium"], ["Docker", "low"],
  ]);
  assert.equal(result.overview[0].level, "related");
  assert.equal(result.overview[2].level, "unverified");
});

test("an applied skill satisfies practical use but can leave an advanced gap", () => {
  const proof = [evidence("Built a feed in React.", "applied")];
  assert.deepEqual(assess(requirement("React", { evidence: proof })).overview, []);
  assert.equal(assess(requirement("React", { target: "advanced", evidence: proof })).overview[0].severity, "medium");
  assert.deepEqual(assess(requirement("React", {
    target: "listed", evidence: [evidence("Skills: React.", "listed")],
  })).overview, []);
});

test("aliases combine evidence and a self-description can demonstrate practical work", () => {
  const result = assess(requirement("React"), requirement("React.js", {
    priority: "preferred", evidence: [evidence("Built a feed in React.", "applied")],
  }), requirement("testing", { evidence: [evidence(input.selfDescription, "applied", "self")] }));
  assert.equal(result.count, 2);
  assert.deepEqual(result.overview, []);
});

test("only relevant projects show a gap and evidence from elsewhere can resolve it", async () => {
  const result = assess(requirement("SQL", { relevantProjects: [scope] }),
    requirement("React", {
      evidence: [evidence("Built a feed in React.", "applied")],
      relevantProjects: [{ name: "Weather", context: "Built a weather UI.", action: "Build a widget." }],
    }));
  assert.deepEqual(result.projects.get("Weather"), []);
  assert.equal(result.projects.get("Feed")[0].context, scope.context);
  const doc = new InterviewReport({
    userId: "507f1f77bcf86cd799439011", jobDescription: input.jobDescription,
    skillAnalysis: "complete", skillGaps: result.overview,
    projects: [{ name: "Feed", skillGaps: result.projects.get("Feed") }],
  });
  await doc.validate();
  assert.deepEqual(doc.toObject().projects[0].skillGaps, result.projects.get("Feed"));
});

test("technology names must match whole terms including punctuation", () => {
  const jobDescription = "JavaScript, NoSQL and C++";
  const check = skill => scoreSkills({ requirements: [requirement(skill, { jobQuote: jobDescription })] },
    { ...input, jobDescription }, []);
  for (const skill of ["Java", "SQL", "C"]) assert.throws(() => check(skill));
  assert.equal(check("C++").overview[0].skill, "C++");
});

test("reject invented requirements, wrong sources and quotes from another project", () => {
  for (const fields of [
    { jobQuote: "SQL is mandatory" }, { skill: "Rust" },
    { evidence: [evidence("Built a SQL app.", "applied")] },
    { evidence: [evidence(input.selfDescription, "applied")] },
    { relevantProjects: [{ ...scope, name: "Weather" }] },
  ]) assert.throws(() => assess(requirement("SQL", fields)));
});
