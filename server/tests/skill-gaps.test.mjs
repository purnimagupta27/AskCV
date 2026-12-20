import assert from "node:assert/strict";
import test from "node:test";
import { analyzeSkills, compareSkills, scoreSkills } from "../src/services/skill-gaps.ts";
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

test("a long WordPress duty becomes one clear sentence, even if extraction misses it", () => {
  const jobQuote = "Create and upload product pages on the WordPress website";
  const posting = { jobDescription: jobQuote, resume: "Built a catalog in React." };
  const duty = { skill: jobQuote, jobQuote, priority: "role", target: "listed", evidence: [], relevantProjects: [] };
  for (const requirements of [[duty], []]) {
    const { overview } = compareSkills({ requirements }, posting, []);
    assert.equal(overview.length, 1);
    assert.equal(overview[0].skill, "WordPress");
    assert.equal(overview[0].reason, "The job asks for WordPress experience, but your resume doesn’t mention it.");
    assert.equal(overview[0].jobQuote, jobQuote);
  }
});

test("simple reasons distinguish preferred skills, listed skills and advanced requirements", () => {
  const [preferred] = assess(requirement("Docker", { priority: "preferred" })).overview;
  assert.match(preferred.reason, /prefers Docker experience/);
  const [listed] = assess(requirement("React", { evidence: [evidence("Skills: React.", "listed")] })).overview;
  assert.equal(listed.reason, "Your resume lists React, but it doesn’t show how you used it.");
  const [advanced] = assess(requirement("React", { target: "advanced", evidence: [evidence("Built a feed in React.", "applied")] })).overview;
  assert.match(advanced.reason, /advanced React experience/);
});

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

test("aliases combine resume evidence but self-description alone cannot close a gap", () => {
  const result = assess(requirement("React"), requirement("React.js", {
    priority: "preferred", evidence: [evidence("Built a feed in React.", "applied")],
  }), requirement("testing", { evidence: [evidence(input.selfDescription, "applied", "self")] }));
  assert.equal(result.count, 2);
  assert.deepEqual(result.overview.map(gap => [gap.skill, gap.level, gap.source]), [
    ["testing", "unverified", "none"],
  ]);
});

test("company requirements distinguish missing skills, weak examples and preferred skills", () => {
  const posting = {
    resume: "Built a feed in React.\nSkills: Docker",
    jobDescription: [
      "About us", "Our data platform runs on Azure.", "Minimum qualifications:",
      "- React", "- PostgreSQL", "- Docker", "Preferred qualifications:", "- AWS",
      "Benefits", "Free Python training.",
    ].join("\n"),
    selfDescription: "I deployed PostgreSQL and AWS at my last job.",
  };
  const result = compareSkills({ requirements: [] }, posting, []);
  assert.deepEqual(result.overview.map(g => [g.skill, g.priority, g.level]), [
    ["PostgreSQL", "required", "unverified"],
    ["Docker", "required", "listed"],
    ["AWS", "preferred", "unverified"],
  ]);
});

test("only resume evidence counts for both the full resume and project filters", () => {
  const req = requirement("SQL", { relevantProjects: [scope], evidence: [
    evidence("Saved posts in MongoDB.", "related"), evidence("Built reports in SQL", "applied", "self"),
  ] });
  const result = compareSkills({ requirements: [req] }, { ...input, selfDescription: "Built reports in SQL" }, projects);
  assert.equal(result.overview.find(g => g.skill === "SQL").level, "related");
  assert.equal(result.projects.get("Feed")[0].level, "related");
});

test("the skill repair request excludes the optional self-description", async () => {
  let sent;
  await analyzeSkills(input, projects, async (_, __, data) => {
    sent = data;
    return JSON.stringify({ requirements: [] });
  });
  assert.deepEqual(sent, { resume: input.resume, jobDescription: input.jobDescription, projects });
});

test("a resume skills list fills missing AI evidence without claiming hands-on work", () => {
  const result = compareSkills({ requirements: [requirement("Docker", { jobQuote: "Docker required" })] },
    { resume: "Skills: Docker", jobDescription: "Docker required" }, []);
  assert.equal(result.overview[0].level, "listed");
  assert.equal(result.overview[0].evidence, "Skills: Docker");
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
