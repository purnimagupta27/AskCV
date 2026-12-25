import { connection } from "./compatibility.mjs";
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
  compatibility: connection("task board", "task board"),
  resume: valid, jobDescription: valid, skillEvidence: { requirements: [] }, matchScore: 80,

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
  assert.equal(report.preparationPlan.length, 7);
  assert.match(report.preparationPlan[0].tasks[0], /How 0/);
  assert.match(report.preparationPlan[6].focus, /mock interview/i);
  assert.deepEqual(calls.map(({ body }) => body.model), ["openai/gpt-oss-20b", "openai/gpt-oss-20b"]);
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

const rejected = failed_generation => Response.json({
  error: { code: "json_validate_failed", message: "SECRET", failed_generation },
}, { status: 400 });

test("an unreadable rejected assessment retries in JSON mode with local validation", async t => {
  const calls = captureRequests(t, rejected("{"), reply(assessment), reply(draft));
  const report = await generate(createGroqCompletion(credentials));
  assert.deepEqual(report.technicalQuestions, draft.technicalQuestions);
  assert.deepEqual(calls.map(c => c.body.response_format.type), ["json_schema", "json_object", "json_schema"]);
  assert.equal(calls[1].body.messages[1].content, calls[0].body.messages[1].content);
  assert.match(calls[1].body.messages[0].content, /"properties"/);
  assert.doesNotMatch(JSON.stringify(calls), /SECRET/);
});

test("truncated assessment uses compact compatibility and score, then only verified gaps", async t => {
  const calls = captureRequests(t, reply(null, "length"),
    reply({resume:valid, jobDescription:valid, compatibility: assessment.compatibility, matchScore:80}), reply(draft));
  const report = await generate(createGroqCompletion(credentials));
  assert.equal(report.matchScore, 80);
  assert.equal(report.skillAnalysis, "unavailable");
  assert.equal(report.preparationPlan.length, 7);
  assert.deepEqual(calls[1].body.response_format.json_schema.schema.required, ["resume","jobDescription","compatibility","matchScore"]);
  assert.equal(calls.length, 3);
});

test("a rejected assessment with no score requests a score without inventing one", async t => {
  const calls = captureRequests(t, rejected({ ...assessment, matchScore: null }), reply({ matchScore: 72 }), reply(draft));
  const report = await generate(createGroqCompletion(credentials));
  assert.equal(report.matchScore, 72);
  assert.deepEqual(calls[1].body.response_format.json_schema.schema.required, ["matchScore"]);
});

test("after schema rejection and an incomplete retry, check compatibility and mark local gaps partial", async t => {
  const preparationPlan = Array.from({length:7}, (_,i)=>({day:i+1, focus:i ? "Review" : "Docker", tasks:["Practice"]}));
  const calls = captureRequests(t, rejected(), reply({ resume: "true" }),
    reply({ resume: valid, jobDescription: valid, compatibility: connection("React","React"), matchScore:72 }), reply({...draft, preparationPlan}));
  const run = createGroqCompletion(credentials);
  const resume = "Built a task board using React.";
  const jobDescription = "React and Docker required.";
  const result = await validateInterviewInput({ resumeText: resume, jobDescription }, run);
  assert.equal(result.valid, true);
  const report = await generateInterviewReport({ resume, jobDescription }, result.analysis, run);
  assert.equal(report.skillAnalysis, "partial");
  assert.deepEqual(report.skillGaps.map(g => g.skill), ["Docker"]);
  assert.equal(report.matchScore, 72);
  assert.deepEqual(report.preparationPlan, preparationPlan);
  assert.deepEqual(calls[2].body.response_format.json_schema.schema.required, ["resume", "jobDescription", "compatibility", "matchScore"]);
  assert.equal(calls.length, 4);
});

test("a real mismatch survives a provider rejection even without a plan", async t => {
  const calls = captureRequests(t, rejected({ resume: valid, jobDescription: { valid: false, reason: "Unrelated role" } }));
  const result = await validateInterviewInput(input, createGroqCompletion(credentials));
  assert.deepEqual(result, { valid: false, errors: { jobDescription: "Unrelated role" } });
  assert.equal(calls.length, 1);
});

test("repeated provider failures never assume compatibility", async t => {
  const calls = captureRequests(t, rejected(), rejected(), rejected());
  await assert.rejects(generate(createGroqCompletion(credentials)), { detail: "provider_schema_rejection" });
  assert.equal(calls.length, 3);
});

test("validated decisions survive broken evidence without an extra compatibility request", async t => {
  const calls = captureRequests(t, rejected({ ...assessment, skillEvidence: { requirements: "wrong" } }),
    rejected(), reply(draft));
  const report = await generate(createGroqCompletion(credentials));
  assert.equal(report.skillAnalysis, "unavailable");
  assert.deepEqual(report.skillGaps, []);
  assert.equal(report.matchScore, 80);
  assert.deepEqual(report.technicalQuestions, draft.technicalQuestions);
  assert.equal(calls.length, 3);
});

const docker = {
  ...assessment,
  skillEvidence: { requirements: [{
    skill:"Docker", jobQuote:"Docker required.", priority:"required", target:"applied", evidence:[], example:"",
  }] },
};
async function generateDockerReport() {
  const run = createGroqCompletion(credentials);
  const jobDescription = "Manage a task board. Docker required.";
  const result = await validateInterviewInput({resumeText:resume, jobDescription}, run);
  assert.equal(result.valid, true);
  return generateInterviewReport({resume,jobDescription}, result.analysis, run);
}

test("a rejected plan keeps the questions and repairs only the plan without the JD", async t => {
  const plan = Array.from({length:7}, (_,i)=>({day:i+1, focus:i ? "Review" : "Docker", tasks:["Practice"]}));
  const calls = captureRequests(t, reply(docker), rejected({...draft, preparationPlan:"bad"}), reply({preparationPlan:plan}));
  const report = await generateDockerReport();
  assert.deepEqual(report.preparationPlan, plan);
  assert.deepEqual(report.technicalQuestions, draft.technicalQuestions);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2].body.response_format.json_schema.schema.required, ["preparationPlan"]);
  for (const {body} of calls.slice(1)) {
    assert.deepEqual(JSON.parse(body.messages[1].content), {resume, skillGaps:[{skill:"Docker", priority:"required", day:1}]});
  }
});

test("truncated combined output splits questions, then a failed plan uses local gap practice", async t => {
  const calls = captureRequests(t, reply(docker), reply(null,"length"),
    reply({projects:[],technicalQuestions:draft.technicalQuestions}),
    reply({behavioralQuestions:draft.behavioralQuestions}), reply(null,"length"));
  const report = await generateDockerReport();
  assert.deepEqual(report.technicalQuestions, draft.technicalQuestions);
  assert.deepEqual(report.behavioralQuestions, draft.behavioralQuestions);
  assert.equal(report.preparationPlan[0].focus, "Docker");
  assert.equal(report.preparationPlan.length, 7);
  assert.deepEqual(calls.map(c => c.body.response_format.json_schema.schema.required), [
    ["resume","jobDescription","compatibility","skillEvidence","matchScore"],
    ["technicalQuestions","behavioralQuestions","projects","preparationPlan"],
    ["technicalQuestions","projects"], ["behavioralQuestions"], ["preparationPlan"],
  ]);
  for (const {body} of calls.slice(2,4)) assert.doesNotMatch(body.messages[1].content, /Docker|jobDescription/);
});

test("truncated validation still rejects a genuine mismatch", async t => {
  const calls = captureRequests(t, reply(null,"length"),
    reply({resume:valid, jobDescription:{valid:false,reason:"Unrelated role"},matchScore:0}));
  const result = await validateInterviewInput(input, createGroqCompletion(credentials));
  assert.deepEqual(result, {valid:false,errors:{jobDescription:"Unrelated role"}});
  assert.equal(calls.length,2);
});


