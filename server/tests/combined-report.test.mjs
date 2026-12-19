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
const section = name => ({
  name, technicalQuestions: rows(name + " technical", 10),
  behavioralQuestions: rows(name + " behavioral", 10),
  preparationPlan: Array.from({ length: 7 }, (_, i) => ({
    day: i + 1, focus: name, tasks: ["Practice"],
  })),
});

test("Groq project day six can contain an extra type without losing the report or retrying", async t => {
  const formats = [];
  const project = section("Sample");
  project.preparationPlan[5].type = "practice";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const { response_format: format } = await new Request(url, init).json();
    formats.push(format.type);
    if (format.json_schema?.name === "project_practice") {
      return Response.json({ error: {
        code: "json_validate_failed",
        message: "/sections/0/preparationPlan/5: additionalProperties 'type' not allowed",
      } }, { status: 400 });
    }
    const content = format.json_schema?.name === "interview_report"
      ? { ...report(10, 10), projects: [{ name: "Sample", excerpts: ["Sample"] }] }
      : { sections: [project] };
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }] });
  });
  const result = await generateInterviewReport(input);
  assert.deepEqual(formats, ["json_schema", "json_object"]);
  assert.deepEqual(result.projects, [{ ...section("Sample"), skillGaps: [] }]);
});

test("day six with missing tasks is rejected even if an extra type is present", async () => {
  const project = section("Sample");
  project.preparationPlan[5] = { day: 6, focus: "Practice", type: "testing" };
  await assert.rejects(generateInterviewReport(input, async kind => JSON.stringify(
    kind === "interview_report"
      ? { ...report(10, 10), projects: [{ name: "Sample", excerpts: ["Sample"] }] }
      : { sections: [project] }
  )), { stage: "project_practice", reason: "invalid_output" });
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
  const names = [];
  const result = await generateInterviewReport({ ...input, resume: "Planner React API Weather", jobDescription: "Testing required" },
    async (kind, prompt, data) => {
      if (kind === "interview_report") return JSON.stringify({ ...report(10, 10), projects: [
        { name: "Planner", excerpts: ["Planner React"] },
        { name: "planner", excerpts: ["API"] },
        { name: "Weather", excerpts: ["Weather"] },
      ], skillEvidence: { requirements: [{
        skill: "Testing", jobQuote: "Testing required", priority: "required", target: "applied",
        evidence: [], action: "Write an API test.",
        relevantProjects: [{ name: "Planner", context: "API", action: "Test the Planner API." }],
      }] } });
      for (const project of data.projects) {
        names.push(project.name);
        assert.equal(project.skillGaps.length, project.name === "Planner" ? 1 : 0);
        if (project.name === "Planner") assert.deepEqual(project.skillGaps[0], {
          skill: "Testing", severity: "high", action: "Test the Planner API.",
        });
        assert.deepEqual(project.excerpts, project.name === "Planner" ? ["Planner React", "API"] : ["Weather"]);
      }
      return JSON.stringify({ sections: data.projects.map(p => section(p.name)).reverse() });
    });
  assert.deepEqual(names, ["Planner", "Weather"]);
  assert.deepEqual(result.projects.map(p => p.name), names);
  assert.equal(result.projects[1].preparationPlan[0].focus, "Weather");
  assert.equal(result.skillAnalysis, "complete");
  assert.equal(result.skillGaps[0].severity, "high");
  assert.equal(result.projects[0].skillGaps[0].action, "Test the Planner API.");
  assert.equal(result.projects[0].skillGaps[0].jobQuote, "Testing required");
  assert.equal(result.projects[0].skillGaps[0].context, "API");
  assert.deepEqual(result.projects[1].skillGaps, []);
});

test("project requests grow by one per pair and preserve complete sections in resume order", async () => {
  for (const count of [0, 1, 2, 3, 4, 5, 6]) {
    const names = Array.from({ length: count }, (_, i) => "App " + i);
    const calls = [];
    const result = await generateInterviewReport({ ...input, resume: names.join(" ") },
      async (kind, prompt, data) => {
        calls.push(kind);
        if (kind === "interview_report") return JSON.stringify({
          ...report(10, 10), projects: names.map(name => ({ name, excerpts: [name] })),
        });
        assert.ok(data.projects.length <= 2);
        return JSON.stringify({ sections: data.projects.map(p => section(p.name)).reverse() });
      });
    assert.deepEqual(calls, ["interview_report", ...Array(Math.ceil(count / 2)).fill("project_practice")]);
    assert.deepEqual(result.projects, names.map(name => ({ ...section(name), skillGaps: [] })));
  }
});

test("retry only a missing, duplicated, misnamed or incomplete section", async () => {
  for (const invalid of [[], [section("B"), section("B")], [section("Other")],
    [{ ...section("B"), preparationPlan: [] }], [{ ...section("B"), technicalQuestions: [] }]]) {
    const requests = [];
    const result = await generateInterviewReport({ ...input, resume: "A B" }, async (kind, prompt, data) => {
      if (kind === "interview_report") return JSON.stringify({
        ...report(10, 10), projects: ["A", "B"].map(name => ({ name, excerpts: [name] })),
      });
      requests.push(data.projects.map(p => p.name));
      return JSON.stringify({ sections: requests.length === 1 ? [section("A"), ...invalid] : [section("B")] });
    });
    assert.deepEqual(requests, [["A", "B"], ["B"]]);
    assert.deepEqual(result.projects.map(p => p.name), ["A", "B"]);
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

test("unsupported resume quotes never generate a project section", async () => {
  await assert.rejects(generateInterviewReport(input, async () =>
    JSON.stringify({ ...report(10, 10), projects: [{ name: "Fake", excerpts: ["missing"] }] })
  ), /Invalid interview_report/);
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

test("oversized or malformed project pairs recover with two smaller requests", async () => {
  for (const failure of [413, "malformed"]) {
    const groups = [];
    const result = await generateInterviewReport({ ...input, resume: "Alpha Beta" }, async (kind, prompt, data) => {
      if (kind === "interview_report") return JSON.stringify({ ...report(10, 10),
        projects: ["Alpha", "Beta"].map(name => ({ name, excerpts: [name] })) });
      groups.push(data.projects.map(project => project.name));
      if (data.projects.length === 2) {
        if (failure === 413) throw { status: 413 };
        return '{"sections":[';
      }
      return JSON.stringify({ sections: [section(" " + data.projects[0].name.toLowerCase())] });
    });
    assert.deepEqual(groups, [["Alpha", "Beta"], ["Alpha"], ["Beta"]]);
    assert.deepEqual(result.projects.map(p => p.name), ["Alpha", "Beta"]);
  }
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
  await assert.rejects(generateInterviewReport({ ...input, resume: "Alpha Beta" }, async kind => {
    if (kind === "interview_report") return JSON.stringify({ ...report(10, 10),
      projects: ["Alpha", "Beta"].map(name => ({ name, excerpts: [name] })) });
    requests++;
    throw { status: 429, headers: new Headers({ "retry-after": "45" }) };
  }), { stage: "project_practice", reason: "rate_limit", retryAfter: 45 });
  assert.equal(requests, 1);
});

test("two successive ten-second overview limits recover without restarting generation", async () => {
  const delays = [];
  const calls = [];
  const provider = withRateLimitRecovery(async (kind, prompt, data) => {
    calls.push(kind);
    if (calls.length <= 2) throw { status: 429, headers: new Headers({ "retry-after": "10" }) };
    if (kind === "interview_report") return JSON.stringify({
      ...report(10, 10), projects: [{ name: "Sample", excerpts: ["Sample"] }],
    });
    return JSON.stringify({ sections: data.projects.map(p => section(p.name)) });
  }, async ms => { delays.push(ms); });
  const result = await generateInterviewReport(input, provider);
  assert.deepEqual(delays, [10500, 10500]);
  assert.deepEqual(calls, ["interview_report", "interview_report", "interview_report", "project_practice"]);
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
  await assert.rejects(run("project_practice"), { reason: "rate_limit" });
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
  assert.equal(await run("project_practice"), "ok");
  assert.equal(await run("project_practice"), "ok");
  await assert.rejects(run("project_practice"), { reason: "rate_limit", tokensPerMinute: true });
  assert.deepEqual(delays, [13500, 30500, 30500]);
  assert.equal(calls.length, 7);
});
