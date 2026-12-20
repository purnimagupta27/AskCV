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

const language = "Familiarity with at least one language: Java, Python, JavaScript, or C#";
const fresher = `🚀 We're Hiring: Software Developer (Freshers Welcome!)
Kickstart your tech career with us! We're looking for driven, curious problem-solvers ready to build real-world software from day one.
Role: Software Developer Experience: 0–3 years (Freshers encouraged to apply)
Location: On-site / Hybrid / Remote (flexible)
What You'll Do:
🔹 Design, build, and maintain scalable applications
🔹 Collaborate with cross-functional teams on end-to-end product development
🔹 Write clean, efficient, well-documented code
🔹 Debug, test, and continuously improve existing systems
🔹 Learn new tools and technologies on the job
What We're Looking For:
✅ Degree in Computer Science, IT, or related field (2024/2025/2026 batch welcome)
✅ Solid understanding of programming fundamentals & data structures
✅ ${language}
✅ Eagerness to learn, adapt, and grow in a fast-paced environment
✅ Strong communication and teamwork skills
Why Join Us:
✨ Hands-on mentorship from experienced engineers
✨ Real ownership of projects from day one
✨ Clear growth path into specialized tracks (Full Stack, Backend, Frontend, etc.)
✨ Collaborative, supportive team culture
📩 Interested? Drop a comment below or send your resume to DM — let's build something great together!
#Hiring #SoftwareDeveloper #TechJobs #FreshersJobs #CareerOpportunity
#JavaDeveloper #PythonDeveloper #FullStackDeveloper`;

test("one listed language satisfies the fresher posting even when AI splits it and demands applied experience", () => {
  for (const term of ["JavaScript", "TypeScript", "JS", "TS", "C#", "Java", "Python", "Node.js", "ReactJS"]) {
    const resume = "Languages: " + term;
    const requirements = ["Java", "Python", "JavaScript", "C#"].map(skill => requirement(skill, {
      jobQuote: skill === "JavaScript" ? skill : "✅ " + language,
      evidence: skill === "JavaScript" ? [evidence(resume, "listed")] : [],
      relevantProjects: [scope],
    }));
    const result = compareSkills({ requirements }, { resume, jobDescription: fresher }, projects);
    assert.equal(result.partial, false);
    assert.equal(result.count, 1);
    assert.deepEqual(result.overview, []);
    assert.deepEqual(result.projects.get("Feed"), []);
  }
});

test("missing alternatives produce one gap and the comparison works even without AI evidence", () => {
  for (const requirements of [[], [requirement("JavaScript", { jobQuote: language }), requirement("Python", { jobQuote: language })]]) {
    for (const resume of ["No Node.js experience", "No JavaScript experience", "Learning Python", "Languages: Ruby"]) {
      const { overview } = compareSkills({ requirements }, { resume, jobDescription: fresher }, []);
      assert.equal(overview.length, 1);
      assert.match(overview[0].reason, /one of.*Java, Python, JavaScript, or C#/i);
    }
    assert.deepEqual(compareSkills({ requirements }, { resume: "Built a TypeScript app", jobDescription: fresher }, []).overview, []);
  }
});

test("a language implied by the resume covers both familiarity and hands-on requirements", () => {
  const jobDescription = language + "\nHands-on JavaScript development required.\nFamiliarity with Docker.";
  const requirements = [requirement("JavaScript", { jobQuote: language }),
    requirement("JavaScript", { jobQuote: "Hands-on JavaScript development required." }),
    requirement("Docker", { jobQuote: "Familiarity with Docker." })];
  for (const term of ["Node.js", "NodeJS", "Node JS", "TypeScript", "JS", "Express.js", "Next.js"]) {
    const { overview } = compareSkills({ requirements }, { resume: "Skills: " + term + ", Docker", jobDescription }, []);
    assert.deepEqual(overview, []);
  }
});

test("listing a technical skill is enough even without a separate project example", () => {
  const resume = "Skills: JavaScript, programming fundamentals, data structures";
  const requirements = ["programming fundamentals", "data structures"].map(skill => requirement(skill, {
    jobQuote: "Solid understanding of programming fundamentals & data structures", evidence: [evidence(resume, "listed")],
  }));
  const { overview } = compareSkills({ requirements }, { resume, jobDescription: fresher }, []);
  assert.deepEqual(overview, []);
});

test("soft skills and generic responsibilities never become resume or project gaps", () => {
  const skills = ["communication", "teamwork", "problem-solving skills", "analytical thinking", "leadership",
    "Collaborate with cross-functional teams", "adaptability", "time management", "Eagerness to learn",
    "Strong written and verbal communication", "ability to solve complex problems", "Degree in Computer Science"];
  const requirements = skills.map(skill => requirement(skill, { jobQuote: skill, relevantProjects: [scope] }));
  const result = compareSkills({ requirements }, { resume: input.resume, jobDescription: skills.join("\n") }, projects);
  assert.equal(result.partial, false);
  assert.equal(result.count, 0);
  assert.deepEqual(result.overview, []);
  assert.deepEqual(result.projects.get("Feed"), []);
});

test("the model and local fallback both return only the missing technical requirement", () => {
  const jobDescription = "Hands-on experience with JavaScript. Docker required. Communication and problem solving.";
  const requirements = ["JavaScript", "Docker", "Communication", "problem solving"].map(skill =>
    requirement(skill, { jobQuote: skill, relevantProjects: [scope] }));
  for (const rows of [requirements, []]) {
    const result = compareSkills({ requirements: rows }, { resume: "Skills: Node.js", jobDescription }, projects);
    assert.deepEqual(result.overview.map(g => g.skill), ["Docker"]);
    assert.deepEqual(result.projects.get("Feed").map(g => g.skill), rows.length ? ["Docker"] : []);
  }
});

test("technology implications are directional and exclude plans and negations", () => {
  for (const [skill, resume, present] of [
    ["JavaScript", "Built an API using Node.js", true], ["JavaScript", "Skills: React", true],
    ["Node.js", "Express.js REST service", true], ["React", "Built pages in Next.js", true],
    ["Python", "Created a Django app", true], ["SQL", "Skills: PostgreSQL", true],
    ["SQL", "Optimized SELECT id FROM orders", true],
    ["Python", "Machine learning using Python", true], ["JavaScript", "Built a Node.js app without Docker", true],
    ["testing", "Tested the UI using Playwright", true],
    ["JavaScript", "No experience with Node.js", false], ["JavaScript", "Plan to learn React", false],
    ["JavaScript", "Downloaded file.js", false], ["Node.js", "Skills: JavaScript", false],
    ["Java", "Skills: Node.js, JavaScript", false], ["TypeScript", "Built an API using Node.js", false],
    ["React", "Skills: Vue", false], ["SQL", "Skills: NoSQL, MongoDB", false],
    ["Docker", "Skills: Kubernetes", false], ["PostgreSQL", "Skills: SQL", false],
  ]) {
    const jobDescription = "Hands-on experience with " + skill;
    const result = compareSkills({ requirements: [requirement(skill, { jobQuote: jobDescription })] }, { resume, jobDescription }, []);
    assert.equal(result.overview.length, present ? 0 : 1, skill + " vs " + resume);
  }
});

test("a model mislabel cannot reverse an implication or claim SQL from MongoDB", () => {
  const resume = "Built a JavaScript app using MongoDB.";
  const jobDescription = "Node.js and SQL required";
  const requirements = ["Node.js", "SQL"].map(skill => requirement(skill, {
    jobQuote: jobDescription, evidence: [evidence(resume, "applied")],
  }));
  const result = compareSkills({ requirements }, { resume, jobDescription }, []);
  assert.deepEqual(result.overview.map(g => g.skill), ["Node.js", "SQL"]);
});

test("avoid adding tools the employer never mentioned", () => {
  const [testing] = assess(requirement("testing", { example: "writing tests with Jest" })).overview;
  assert.doesNotMatch(testing.reason, /Jest/);
});

test("a project can show data structures without listing the exact words", () => {
  const resume = "Used a queue to process uploads in order.";
  const req = requirement("data structures", {
    jobQuote: "Solid understanding of programming fundamentals & data structures",
    evidence: [evidence(resume, "applied")],
  });
  const result = compareSkills({ requirements: [req] }, { resume: resume + "\nSkills: TypeScript", jobDescription: fresher }, []);
  assert.deepEqual(result.overview, []);
});

test("a long WordPress duty becomes one clear sentence, even if extraction misses it", () => {
  const jobQuote = "Create and upload product pages on the WordPress website";
  const posting = { jobDescription: jobQuote, resume: "Built a catalog in React." };
  const duty = { skill: jobQuote, jobQuote, priority: "role", target: "listed", evidence: [], relevantProjects: [] };
  for (const requirements of [[duty], []]) {
    const { overview } = compareSkills({ requirements }, posting, []);
    assert.equal(overview.length, 1);
    assert.equal(overview[0].skill, "WordPress");
    assert.match(overview[0].reason, /The job asks for (familiarity with WordPress|WordPress experience), but your resume doesn't (show|mention) it\./);
    assert.equal(overview[0].jobQuote, jobQuote);
  }
});

test("preferred skills remain labeled and a listed skill never becomes a depth gap", () => {
  const [preferred] = assess(requirement("Docker", { priority: "preferred" })).overview;
  assert.match(preferred.reason, /prefers Docker experience/);
  assert.deepEqual(assess(requirement("React", { target: "advanced", evidence: [evidence("Skills: React.", "listed")] })).overview, []);
});

test("rank by requirement strength and evidence, not repetition or model-provided severity", () => {
  const docker = requirement("Docker", { priority: "preferred", severity: "high" });
  const result = assess(docker, docker, docker,
    requirement("APIs", { priority: "role" }),
    requirement("React", { evidence: [evidence("Skills: React.", "listed")] }),
    requirement("SQL", { evidence: [evidence("Saved posts in MongoDB.", "related")] }));
  assert.deepEqual(result.overview.map(g => [g.skill, g.severity]), [
    ["SQL", "high"], ["APIs", "medium"], ["Docker", "low"],
  ]);
  assert.equal(result.overview[0].level, "related");
  assert.equal(result.overview[2].level, "unverified");
});

test("an applied skill is present regardless of seniority", () => {
  const proof = [evidence("Built a feed in React.", "applied")];
  assert.deepEqual(assess(requirement("React", { evidence: proof })).overview, []);
  assert.deepEqual(assess(requirement("React", { target: "advanced", evidence: proof })).overview, []);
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

test("company requirements distinguish missing skills and preferred skills", () => {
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

test("a listed skill stays out of gaps when AI overlooks it", () => {
  const result = compareSkills({ requirements: [requirement("Docker", { jobQuote: "Docker required" })] },
    { resume: "Skills: Docker", jobDescription: "Docker required" }, []);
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
