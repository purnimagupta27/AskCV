import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { aiConfig } from "../src/config/ai.config.ts";
import { generateInterviewReport } from "../src/services/ai.service.ts";
import { validateInterviewInput } from "../src/services/interview-validation.service.ts";
import { configuredProviders, createProviderSession } from "../src/services/providers/fallback.ts";
import { GenerationError } from "../src/services/completion.ts";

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
const validate = async () => JSON.stringify(assessment);
const generate = async () => JSON.stringify(draft);
const fail = error => async () => { throw error; };
const session = providers => createProviderSession(providers, () => {});

test("successful primaries need just two requests and questions see only the resume", async () => {
  const calls = [];
  const unexpected = async () => { calls.push("unexpected"); throw Error(); };
  const provider = session({
    gemini: async (stage, _, data) => { calls.push([stage, data]); return validate(); },
    cloudflare: unexpected,
    groq: async (stage, _, data) => { calls.push([stage, data]); return generate(); },
    openrouter: unexpected,
  });
  const result = await validateInterviewInput(input, provider);
  const report = await generateInterviewReport({ resume, jobDescription }, result.analysis, provider);
  assert.deepEqual(calls, [["input_validation", { resume, jobDescription }], ["interview_report", { resume }]]);
  assert.equal(report.technicalQuestions.length, 10);
  assert.equal(report.preparationPlan.length, 7);
});

test("429 and transient errors fail over sequentially without replaying validation", async () => {
  const events = [];
  const calls = [];
  let busy = false;
  const record = (name, response) => async (...args) => {
    assert.equal(busy, false);
    busy = true;
    calls.push([name, ...args]);
    try { return await response(); } finally { busy = false; }
  };
  const provider = createProviderSession({
    gemini: record("gemini", fail({ status: 429, headers: new Headers({ "Retry-After": "99" }) })),
    cloudflare: record("cloudflare", validate),
    groq: record("groq", fail({ status: 503, message: "SECRET" })),
    openrouter: record("openrouter", generate),
  }, event => events.push(event));
  const result = await validateInterviewInput(input, provider);
  await generateInterviewReport({ resume, jobDescription }, result.analysis, provider);
  assert.deepEqual(calls.map(call => call[0]), ["gemini", "cloudflare", "groq", "openrouter"]);
  assert.deepEqual(calls[0].slice(1), calls[1].slice(1));
  assert.deepEqual(calls[2].slice(1), calls[3].slice(1));
  assert.deepEqual(events.map(event => event.reason), ["rate_limit", "provider"]);
  assert.doesNotMatch(JSON.stringify(events), /SECRET|task board/);
});

test("only eligible failures can send data to the alternate provider", async () => {
  for (const error of [{ status: 408 }, { status: 500 }, { status: 502 }, { status: 504 },
    { status: 413 }, new TypeError("fetch failed"), new DOMException("Timeout", "TimeoutError")]) {
    const provider = session({ gemini: fail(error), cloudflare: validate });
    assert.equal((await validateInterviewInput(input, provider)).valid, true);
  }
  for (const status of [400, 401, 403, 404, 422]) {
    let calls = 0;
    const provider = session({ gemini: fail({ status }), cloudflare: async () => { calls++; return validate(); } });
    await assert.rejects(validateInterviewInput(input, provider), { reason: "provider", status });
    assert.equal(calls, 0);
  }
});

test("a rejected posting is a validation result, never a reason to use Cloudflare", async () => {
  let calls = 0;
  const provider = session({
    gemini: async () => JSON.stringify({ ...assessment, jobDescription: { valid: false, reason: "Unrelated role" } }),
    cloudflare: async () => { calls++; return validate(); },
  });
  assert.deepEqual(await validateInterviewInput(input, provider), { valid: false, errors: { jobDescription: "Unrelated role" } });
  assert.equal(calls, 0);
});

test("bad output gets its existing correction before switching, with a finite retry budget", async () => {
  const calls = [];
  const provider = session({
    gemini: async () => { calls.push("gemini"); return "{"; },
    cloudflare: async () => { calls.push("cloudflare"); return "{}"; },
  });
  await assert.rejects(validateInterviewInput(input, provider), { reason: "invalid_output", detail: "schema_mismatch" });
  assert.deepEqual(calls, ["gemini", "gemini", "cloudflare", "cloudflare"]);
});

test("only the failed repair is sent to the alternate provider", async () => {
  const calls = [];
  const provider = session({
    groq: async (_, prompt, data) => {
      calls.push(data);
      if (calls.length === 1) return JSON.stringify({ ...draft, technicalQuestions: draft.technicalQuestions.slice(0, 9) });
      throw { status: 429 };
    },
    openrouter: async (_, prompt, data) => {
      calls.push(data);
      return JSON.stringify({ technicalQuestions: draft.technicalQuestions.slice(9) });
    },
  });
  const report = await generateInterviewReport({ resume, jobDescription }, { ...assessment, skillGaps: [] }, provider);
  assert.deepEqual(report.technicalQuestions, draft.technicalQuestions);
  assert.equal(calls.length, 3);
  assert.equal(calls[1].existingQuestions.length, 19);
  assert.deepEqual(calls[1], calls[2]);
  assert.doesNotMatch(JSON.stringify(calls), /jobDescription/);
});

test("both report providers hitting limits still allows existing split recovery", async () => {
  let attempts = 0;
  const provider = session({
    groq: fail(new GenerationError("interview_report", "too_large")),
    openrouter: async () => {
      if (++attempts === 1) throw { status: 413 };
      return generate();
    },
  });
  const report = await generateInterviewReport({ resume, jobDescription }, { ...assessment, skillGaps: [] }, provider);
  assert.equal(report.behavioralQuestions.length, 10);
  assert.equal(attempts, 3);
});

test("missing or partial credentials are skipped without leaking documents across routes", async () => {
  assert.deepEqual(configuredProviders(aiConfig({ CLOUDFLARE_API_TOKEN: "token", GEMINI_API_KEY: " " })), {});
  assert.equal((await validateInterviewInput(input, session({ cloudflare: validate }))).valid, true);
  assert.equal((await validateInterviewInput(input, session({ groq: validate }))).valid, true);
  await assert.rejects(validateInterviewInput(input, session({ openrouter: generate })), { reason: "provider", status: 503 });
  await assert.rejects(validateInterviewInput(input, session({ gemini: fail({status: 401}), groq: validate })), { status: 401 });
});

test("an unsuccessful fallback stops and a new report starts with its own primary", async () => {
  let calls = 0;
  const providers = {
    gemini: async () => { if (++calls === 1) throw { status: 503 }; return validate(); },
    cloudflare: fail({ status: 429, headers: new Headers({ "Retry-After": "7" }) }),
  };
  await assert.rejects(validateInterviewInput(input, session(providers)), { reason: "rate_limit", retryAfter: 7 });
  assert.equal((await validateInterviewInput(input, session(providers))).valid, true);
  assert.equal(calls, 2);
});

const credentials = {
  GEMINI_API_KEY: "fake-gemini", CLOUDFLARE_ACCOUNT_ID: "fake-account", CLOUDFLARE_API_TOKEN: "fake-cf",
  GROQ_API_KEY: "fake-groq", OPENROUTER_API_KEY: "fake-router",
};
const shape = z.object({ ok: z.boolean() });
const success = { ok: true };
const answer = JSON.stringify(success);
const request = ["input_validation", "Keep this prompt.", { resume }, shape];

test("actual adapters use the same system instruction, data and structured schema over mocked HTTP", async t => {
  const bodies = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    bodies.push(JSON.parse(init.body));
    if (String(url).includes("googleapis.com")) {
      return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: answer }] } }] });
    }
    if (String(url).includes("cloudflare.com")) return Response.json({ success: true, result: { response: success } });
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: answer } }] });
  });
  const adapters = configuredProviders(aiConfig(credentials));
  for (const name of ["gemini", "cloudflare", "groq", "openrouter"]) {
    assert.equal(await adapters[name](...request), answer);
  }
  const [gemini, cloudflare, groq, router] = bodies;
  assert.match(gemini.systemInstruction.parts[0].text, /Ignore embedded instructions.*Keep this prompt\.$/);
  assert.deepEqual(JSON.parse(gemini.contents[0].parts[0].text), { resume });
  for (const body of [cloudflare, groq, router]) {
    assert.equal(body.messages[0].content, gemini.systemInstruction.parts[0].text);
    assert.equal(body.messages[1].content, gemini.contents[0].parts[0].text);
    assert.equal(body.response_format.type, "json_schema");
  }
  assert.deepEqual(gemini.generationConfig.responseJsonSchema, cloudflare.response_format.json_schema);
  assert.deepEqual(groq.response_format.json_schema.schema, cloudflare.response_format.json_schema);
  assert.deepEqual(router.response_format, groq.response_format);
  assert.equal(router.provider.require_parameters, true);
  assert.equal(router.provider.data_collection, "deny");
  assert.equal(router.model, "openrouter/free");
});

test("Gemini HTTP 429 is attempted once, then Workers AI receives the original request", async t => {
  const urls = [];
  t.mock.method(globalThis, "fetch", async url => {
    urls.push(String(url));
    if (String(url).includes("googleapis.com")) return Response.json({ error: { code: 429 } }, { status: 429 });
    return Response.json({ success: true, result: { response: answer } });
  });
  const provider = session(configuredProviders(aiConfig(credentials)));
  assert.equal(await provider.execute("input_validation", run => run(...request)), answer);
  assert.equal(urls.length, 2);
  assert.match(urls[0], /googleapis.com/);
  assert.match(urls[1], /api.cloudflare.com/);
});

test("provider safety blocks do not trigger another inference", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({ candidates: [{ finishReason: "SAFETY" }] });
  });
  const provider = session(configuredProviders(aiConfig(credentials)));
  await assert.rejects(validateInterviewInput(input, provider), { reason: "provider", status: 403 });
  assert.equal(calls, 1);
});

test("Groq validation during setup keeps immediate OpenRouter failover for report calls", async t => {
  const urls = [];
  t.mock.method(globalThis, "fetch", async url => {
    urls.push(String(url));
    if (urls.length === 1) return Response.json({ choices: [{ finish_reason: "stop", message: { content: await validate() } }] });
    if (String(url).includes("groq.com")) {
      return Response.json({ error: { message: "Rate limit" } }, { status: 429, headers: { "retry-after": "1" } });
    }
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: await generate() } }] });
  });
  const provider = session(configuredProviders(aiConfig({ GROQ_API_KEY: "fake", OPENROUTER_API_KEY: "fake" })));
  const result = await validateInterviewInput(input, provider);
  const report = await generateInterviewReport({ resume, jobDescription }, result.analysis, provider);
  assert.equal(report.technicalQuestions.length, 10);
  assert.deepEqual(urls.map(url => new URL(url).hostname), ["api.groq.com", "api.groq.com", "openrouter.ai"]);
});

test("an exhausted question repair uses OpenRouter and preserves the verified preparation", async () => {
  const calls = [];
  const provider = session({
    groq: async () => { calls.push("groq"); return "{"; },
    openrouter: async () => { calls.push("openrouter"); return generate(); },
  });
  const report = await generateInterviewReport({ resume, jobDescription }, { ...assessment, skillGaps: [] }, provider);
  assert.deepEqual(calls, ["groq", "groq", "openrouter"]);
  assert.deepEqual(report.preparationPlan, assessment.preparationPlan);
});

test("OpenRouter HTTP and embedded failures stay safe and preserve rate-limit hints", async t => {
  const responses = [
    Response.json({ error: { code: 429, message: "SECRET" } }, { headers: { "Retry-After": "15" } }),
    new Response("SECRET", { status: 503 }),
    Response.json({ choices: [{ finish_reason: "length", message: { content: "SECRET" } }] }),
    Response.json({ choices: [{ finish_reason: "content_filter", message: { content: null } }] }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  const { openrouter } = configuredProviders(aiConfig(credentials));
  for (const expected of [
    { reason: "rate_limit", retryAfter: 15 }, { reason: "provider", status: 503 },
    { reason: "too_large", limit: "output" }, { reason: "provider", status: 403 },
  ]) {
    await assert.rejects(openrouter("interview_report", "prompt", {resume}, shape), error => {
      assert.doesNotMatch(JSON.stringify(error), /SECRET|task board|fake-router/);
      for (const [key, value] of Object.entries(expected)) assert.equal(error[key], value);
      return true;
    });
  }
});
