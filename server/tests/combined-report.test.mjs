import test from "node:test";
import assert from "node:assert/strict";
import { generateInterviewReport } from "../src/services/ai.service.ts";
import { withRateLimitRecovery } from "../src/services/completion.ts";

const input = { resume: "Sample", jobDescription: "Developer", selfDescription: "" };
const rows = (kind, length) => Array.from({ length }, (_, i) => ({
  question: kind + " " + i, intention: "Reason", answer: "Example",
}));
const report = (t, b) => ({
  projects: [], skillEvidence: { requirements: [] }, matchScore: 70, technicalQuestions: rows("Technical", t),
  behavioralQuestions: rows("Behavioral", b), skillGaps: [], preparationPlan: [],
});
test("project questions use resume bullets in the combined request", async () => {
  const bullet = "Added infinite scrolling to the image feed.";
  const candidate = { ...input, resume: "Gallery\n- " + bullet + "\nhttps://github.com/example/gallery" };
  const calls = [];
  const result = await generateInterviewReport(candidate, async (name, prompt, data) => {
    calls.push(name);
    assert.deepEqual(data, candidate);
    assert.match(prompt, /specific resume bullet points/i);
    assert.match(prompt, /ask what they used and why/i);
    return JSON.stringify({ ...report(10, 10), projects: [{ name: "Gallery", excerpts: [bullet] }] });
  });
  assert.deepEqual(calls, ["interview_report"]);
  assert.deepEqual(result.projects, [{ name: "Gallery", skillGaps: [] }]);
});

test("combined report retries five of each and returns ten of each", async () => {
  let calls = 0;
  const result = await generateInterviewReport(input, async () =>
    JSON.stringify(++calls === 1 ? report(5, 5) : report(10, 10)));
  assert.equal(calls, 2);
  const { skillEvidence, ...expected } = report(10, 10);
  assert.deepEqual(result, { ...expected, skillAnalysis: "unspecified" });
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
  const calls = [];
  const provider = async kind => {
      calls.push(kind);
      if (kind === "interview_report") return JSON.stringify({ ...report(10, 10), projects: [
        { name: "Planner", excerpts: ["Planner React"] },
        { name: "planner", excerpts: ["API"] },
        { name: "Weather", excerpts: ["Weather"] },
      ], skillEvidence: { requirements: [{
        skill: "Testing", jobQuote: "Testing required", priority: "required", target: "applied",
        evidence: [], example: "checking how the API responds to invalid input",
        relevantProjects: [{ name: "Planner", context: "API", action: "Test the Planner API." }],
      }] } });
    };
  const result = await generateInterviewReport({ ...input, resume: "Planner React API Weather", jobDescription: "Testing required" }, provider);
  assert.deepEqual(result.projects.map(p => p.name), ["Planner", "Weather"]);
  assert.deepEqual(calls, ["interview_report"]);
  assert.equal(result.technicalQuestions.length, 10);
  assert.equal(result.behavioralQuestions.length, 10);
  assert.equal(result.skillAnalysis, "complete");
  assert.equal(result.skillGaps[0].severity, "high");
  assert.equal(result.projects[0].skillGaps[0].reason, "The job calls for Testing, but this project description gives no example of checking how the API responds to invalid input.");
  assert.equal(result.projects[0].skillGaps[0].jobQuote, "Testing required");
  assert.equal(result.projects[0].skillGaps[0].context, "API");
  assert.deepEqual(result.projects[1].skillGaps, []);
});

test("overview never generates practice and preserves project order", async () => {
  for (const count of [0, 1, 2, 3, 4, 5, 6]) {
    const names = Array.from({ length: count }, (_, i) => "App " + i);
    const calls = [];
    const result = await generateInterviewReport({ ...input, resume: names.join(" ") },
      async kind => {
        calls.push(kind);
        if (kind === "interview_report") return JSON.stringify({
          ...report(10, 10), projects: names.map(name => ({ name, excerpts: [name] })),
        });
      });
    assert.deepEqual(calls, ["interview_report"]);
    assert.deepEqual(result.projects.map(p => p.name), names);
    assert.deepEqual(result.projects, names.map(name => ({ name, skillGaps: [] })));
  }
});

test("failed skill analysis is distinct from no gaps and preserves the report", async () => {
  const result = await generateInterviewReport(input, async kind =>
    kind === "skill_evidence" ? "{}" : JSON.stringify({ ...report(10, 10), skillEvidence: null }));
  assert.equal(result.skillAnalysis, "unavailable");
  assert.equal(result.technicalQuestions.length, 10);
});

test("one overview request also handles skill analysis when no projects are detected", async () => {
  const calls = [];
  await generateInterviewReport(input, async kind => {
    calls.push(kind);
    return JSON.stringify(report(10, 10));
  });
  assert.deepEqual(calls, ["interview_report"]);
});

test("invalid skill quotes trigger targeted repair without regenerating the overview", async () => {
  const calls = [];
  const result = await generateInterviewReport(input, async kind => {
    calls.push(kind);
    if (kind === "skill_evidence") return '{"requirements":[]}';
    return JSON.stringify({ ...report(10, 10), skillEvidence: { requirements: [{
      skill: "SQL", jobQuote: "SQL required", priority: "required", target: "applied",
      action: "Write queries", evidence: [], relevantProjects: [],
    }] } });
  });
  assert.deepEqual(calls, ["interview_report", "skill_evidence"]);
  assert.equal(result.skillAnalysis, "unspecified");
});

test("oversized overview retries without skill evidence, then retrieves evidence separately", async () => {
  const calls = [];
  const result = await generateInterviewReport(input, async (kind, prompt, data, schema) => {
    calls.push(kind);
    if (schema.shape.skillEvidence) throw { status: 413 };
    if (kind === "skill_evidence") return '{"requirements":[]}';
    const { skillEvidence, ...overview } = report(10, 10);
    return JSON.stringify(overview);
  });
  assert.deepEqual(calls, ["interview_report", "interview_report", "skill_evidence"]);
  assert.equal(result.skillAnalysis, "unspecified");
});

test("a brief quota pause retries once but a long rate limit stops without splitting", async () => {
  let calls = 0;
  const result = await generateInterviewReport(input, async () => {
    if (++calls === 1) throw { status: 429, headers: new Headers({ "retry-after": "1" }) };
    return JSON.stringify(report(10, 10));
  });
  assert.equal(calls, 2);
  assert.equal(result.matchScore, 70);
  let requests = 0;
  await assert.rejects(generateInterviewReport(input, async () => {
    requests++;
    throw { status: 429, headers: new Headers({ "retry-after": "45" }) };
  }), { stage: "interview_report", reason: "rate_limit", retryAfter: 45 });
  assert.equal(requests, 1);
});

test("two successive ten-second overview limits recover without restarting generation", async () => {
  const delays = [];
  const calls = [];
  const provider = withRateLimitRecovery(async kind => {
    calls.push(kind);
    if (calls.length <= 2) throw { status: 429, headers: new Headers({ "retry-after": "10" }) };
    if (kind === "interview_report") return JSON.stringify({
      ...report(10, 10), projects: [{ name: "Sample", excerpts: ["Sample"] }],
    });
    assert.fail("Unexpected additional request");
  }, async ms => { delays.push(ms); });
  const result = await generateInterviewReport(input, provider);
  assert.deepEqual(delays, [10500, 10500]);
  assert.deepEqual(calls, ["interview_report", "interview_report", "interview_report"]);
  assert.equal(result.projects.length, 1);
});

test("the same report cannot wait indefinitely or send more calls after exhausting its budget", async () => {
  const delays = [];
  let calls = 0;
  const run = withRateLimitRecovery(async () => {
    calls++;
    if (calls === 2) return "ok";
    throw { status: 429, headers: new Headers({ "retry-after": "15" }) };
  }, async ms => { delays.push(ms); });
  assert.equal(await run("interview_report"), "ok");
  await assert.rejects(run("skill_evidence"), { reason: "rate_limit", retryAfter: 15 });
  await assert.rejects(run("interview_report"), { reason: "rate_limit" });
  assert.equal(calls, 4);
  assert.deepEqual(delays, [15500, 15500]);
});

test("Groq fractional TPM delay works without a header and never undercuts a longer header", async () => {
  const delays = [];
  const calls = [];
  const run = withRateLimitRecovery(async stage => {
    calls.push(stage);
    if (calls.length % 2 === 0) return "ok";
    throw {
      status: 429,
      headers: new Headers(calls.length === 1 ? {} : { "retry-after": "30" }),
      error: { error: {
        code: "rate_limit_exceeded",
        message: "Rate limit reached on tokens per minute (TPM): Limit 8000, Used 7104, Requested 2505. Please try again in 12.067499999s.",
      } },
    };
  }, async ms => { delays.push(ms); });
  assert.equal(await run("interview_report"), "ok");
  assert.equal(await run("interview_report"), "ok");
  assert.equal(await run("interview_report"), "ok");
  await assert.rejects(run("interview_report"), { reason: "rate_limit", tokensPerMinute: true });
  assert.deepEqual(delays, [13500, 30500, 30500]);
  assert.equal(calls.length, 7);
});

test("unverified projects cannot discard verified projects or the report", async () => {
  let calls = 0;
  const result = await generateInterviewReport(input, async () => {
    calls++;
    return JSON.stringify({ ...report(10, 10), projects: [
      { name: "Fake", excerpts: ["missing"] }, { name: "Sample", excerpts: ["Sample"] },
    ] });
  });
  assert.deepEqual(result.projects.map(p => p.name), ["Sample"]);
  assert.equal(calls, 1);
});

test("recover a rejected extra field locally without exposing it or resending the resume", async () => {
  let calls = 0;
  const data = report(10, 10);
  data.preparationPlan = Array.from({length: 7}, (_, i) => ({
    day: i + 1, focus: "Testing", tasks: ["Practice"], type: "extra",
  }));
  const result = await generateInterviewReport(input, async () => {
    calls++;
    throw { status: 400, error: { error: { code: "json_validate_failed", failed_generation: JSON.stringify(data) } } };
  });
  assert.equal(calls, 1);
  assert.deepEqual(result.preparationPlan[5], { day: 6, focus: "Testing", tasks: ["Practice"] });
});

test("rejected content still has to pass report validation", async () => {
  let calls = 0;
  const result = await generateInterviewReport(input, async kind => {
    calls++;
    if (calls === 1) throw { status: 400, error: { error: {
      code: "json_validate_failed", failed_generation: JSON.stringify(report(5, 10)),
    } } };
    return JSON.stringify(kind === "skill_evidence" ? { requirements: [] } : report(10, 10));
  });
  assert.equal(result.technicalQuestions.length, 10);
  assert.ok(calls >= 2);
});

test("transient upstream failures get one retry, permanent errors get none", async () => {
  for (const status of [400, 401, 500, 502, 503, 504]) {
    let calls = 0;
    const delays = [];
    const run = withRateLimitRecovery(async () => {
      calls++;
      throw { status };
    }, async ms => delays.push(ms));
    await assert.rejects(run("interview_report"), { status });
    assert.equal(calls, status >= 500 ? 2 : 1);
    assert.equal(delays.length, calls - 1);
  }
});

test("empty extraction still compares explicit JD skills with the resume without another call", async () => {
  let calls = 0;
  const result = await generateInterviewReport({
    resume: "Built a React.js frontend with JavaScript and NoSQL.\nSkills: Docker",
    jobDescription: "Required: React, Java, SQL, Docker. AWS preferred. Redis not required. Angular or Vue.",
    selfDescription: "",
  }, async () => { calls++; return JSON.stringify(report(10, 10)); });
  assert.equal(calls, 1);
  assert.deepEqual(result.skillGaps.map(g => [g.skill, g.level, g.severity]), [
    ["Java", "unverified", "high"], ["SQL", "unverified", "high"],
    ["AWS", "unverified", "low"],
  ]);
  assert.equal(result.skillGaps[0].jobQuote, "Required: React, Java, SQL, Docker.");
});

test("a bad quote does not hide a valid technical gap", async () => {
  const req = { skill: "Terraform", jobQuote: "Requires Terraform", priority: "required",
    target: "applied", evidence: [], relevantProjects: [] };
  const result = await generateInterviewReport({ ...input, jobDescription: req.jobQuote },
    async kind => kind === "skill_evidence" ? "{}" : JSON.stringify({
      ...report(10, 10), skillEvidence: { requirements: [req, { ...req, skill: "imaginary" }] },
    }));
  assert.equal(result.skillAnalysis, "partial");
  assert.deepEqual(result.skillGaps.map(g => g.skill), ["Terraform"]);
});

test("a soft-skill-only posting does not trigger a repair call or partial report", async () => {
  const jobDescription = "Requires mentoring and communication";
  let calls = 0;
  const result = await generateInterviewReport({ ...input, jobDescription }, async () => {
    calls++;
    return JSON.stringify({ ...report(10, 10), skillEvidence: { requirements: [{
      skill: "mentoring", jobQuote: jobDescription, priority: "required", target: "applied",
      evidence: [], relevantProjects: [],
    }] } });
  });
  assert.equal(calls, 1);
  assert.equal(result.skillAnalysis, "unspecified");
  assert.deepEqual(result.skillGaps, []);
});

test("a listed technology is never flagged for missing proof", async () => {
  const result = await generateInterviewReport({ ...input, resume: "Skills: Docker", jobDescription: "Docker required" },
    async () => JSON.stringify({ ...report(10, 10), skillEvidence: { requirements: [{
      skill: "Docker", jobQuote: "Docker required", priority: "required", target: "applied",
      evidence: [{source: "resume", quote: "Skills: Docker", level: "applied"}],
      action: "Containerize the app.", relevantProjects: [],
    }] } }));
  assert.deepEqual(result.skillGaps, []);
  assert.equal(result.skillAnalysis, "complete");
});

test("unsupported project context preserves the overall requirement", async () => {
  const result = await generateInterviewReport({ ...input, jobDescription: "Unit testing required" },
    async () => JSON.stringify({ ...report(10, 10), skillEvidence: { requirements: [{
      skill: "Unit testing", jobQuote: "Unit testing required", priority: "required", target: "applied",
      evidence: [], action: "Draft a report.", relevantProjects: [{ name: "Unknown", context: "invented", action: "Draft." }],
    }] } }));
  assert.equal(result.skillGaps[0].skill, "Unit testing");
  assert.equal(result.skillAnalysis, "partial");
  assert.deepEqual(result.projects, []);
});
