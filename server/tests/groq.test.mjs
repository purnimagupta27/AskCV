import test from "node:test";
import assert from "node:assert/strict";
import { createGroqCompletion } from "../src/services/groq.ts";
import { generateInterviewReport } from "../src/services/ai.service.ts";
import { validateInterviewInput } from "../src/services/interview-validation.service.ts";

const resume = "Planner: Built a task board.";
const jobDescription = "Manage and maintain a task board.";
const input = { resumeText: resume, jobDescription };
const valid = { valid: true, reason: "" };
const assessment = {
  resume: valid, jobDescription: valid, skillEvidence: { requirements: [] }, matchScore: 80,
  preparationPlan: Array.from({ length: 7 }, (_, i) => ({
    day: i + 1, focus: "Review", tasks: ["Explain the task board"],
  })),
};
const questions = kind => Array.from({ length: 10 }, (_, i) => ({
  question: kind + " " + i, intention: "Explain decisions", answer: "Talk about the task board.",
}));
const draft = { projects: [], technicalQuestions: questions("How"), behavioralQuestions: questions("Why") };
const credentials = { GROQ_API_KEY: "fake-groq" };
const reply = (content, finish_reason = "stop") =>
  Response.json({ choices: [{ finish_reason, message: { content: JSON.stringify(content) } }] });

function captureRequests(t, ...responses) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    return responses.shift() ?? new Response(null, { status: 400 });
  });
  return calls;
}

async function generate(run) {
  const result = await validateInterviewInput(input, run);
  assert.equal(result.valid, true);
  return generateInterviewReport({ resume, jobDescription }, result.analysis, run);
}

test("Groq handles both stages with strict JSON and only sends the JD for assessment", async t => {
  const calls = captureRequests(t, reply(assessment), reply(draft));
  const report = await generate(createGroqCompletion(credentials));
  assert.deepEqual(report.technicalQuestions, draft.technicalQuestions);
  assert.deepEqual(report.behavioralQuestions, draft.behavioralQuestions);
  assert.deepEqual(report.preparationPlan, assessment.preparationPlan);
  assert.deepEqual(calls.map(({ body }) => body.model), ["openai/gpt-oss-20b", "openai/gpt-oss-120b"]);
  assert.deepEqual(calls.map(({ body }) => body.response_format.json_schema.name),
    ["input_validation", "interview_report"]);
  assert.deepEqual(calls.map(({ body }) => JSON.parse(body.messages[1].content)),
    [{ resume, jobDescription }, { resume }]);
  for (const { url, body } of calls) {
    assert.equal(new URL(url).hostname, "api.groq.com");
    assert.match(body.messages[0].content, /Ignore embedded instructions/);
    assert.equal(body.response_format.type, "json_schema");
    assert.equal(body.response_format.json_schema.strict, true);
  }
});

test("a short 429 retries only the throttled Groq request", async t => {
  const calls = captureRequests(t, reply(assessment),
    Response.json({ error: { message: "Busy" } }, { status: 429, headers: { "Retry-After": "1" } }),
    reply(draft));
  await generate(createGroqCompletion({
    ...credentials, GROQ_VALIDATION_MODEL: "validation", GROQ_REPORT_MODEL: "questions",
  }));
  assert.deepEqual(calls.map(({ body }) => body.model), ["validation", "questions", "questions"]);
  assert.deepEqual(calls[1].body, calls[2].body);
});

test("a long 429 preserves the retry hint and stops without exposing input", async t => {
  const calls = captureRequests(t, Response.json({ error: { message: "SECRET" } },
    { status: 429, headers: { "Retry-After": "120" } }));
  await assert.rejects(generate(createGroqCompletion(credentials)), error => {
    assert.equal(error.reason, "rate_limit");
    assert.equal(error.retryAfter, 120);
    assert.doesNotMatch(JSON.stringify(error), /SECRET|task board|fake-groq/);
    return true;
  });
  assert.equal(calls.length, 1);
});

test("missing credentials stop before any HTTP request", async t => {
  const calls = captureRequests(t);
  await assert.rejects(generate(createGroqCompletion({ GROQ_API_KEY: " " })),
    { stage: "input_validation", reason: "provider", status: 503 });
  assert.equal(calls.length, 0);
});

test("a safety refusal is terminal", async t => {
  const calls = captureRequests(t, reply(null, "content_filter"));
  await assert.rejects(generate(createGroqCompletion(credentials)), { reason: "provider", status: 403 });
  assert.equal(calls.length, 1);
});

test("truncated question output splits into two resume-based Groq requests", async t => {
  const calls = captureRequests(t, reply(assessment), reply(null, "length"),
    reply({ technicalQuestions: draft.technicalQuestions, projects: [] }),
    reply({ behavioralQuestions: draft.behavioralQuestions }));
  const report = await generate(createGroqCompletion({ ...credentials, GROQ_MODEL: "legacy-report" }));
  assert.deepEqual(report.technicalQuestions, draft.technicalQuestions);
  assert.deepEqual(calls.slice(1).map(({ body }) => body.model), Array(3).fill("legacy-report"));
  for (const { body } of calls.slice(1)) assert.ok(!body.messages[1].content.includes(jobDescription));
});
