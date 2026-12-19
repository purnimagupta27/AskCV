import assert from "node:assert/strict";
import test from "node:test";
import { validateInterviewInput } from "../src/services/interview-validation.service.ts";

const input = {
  resumeText: "Jane Doe. BCA student. Projects: React image gallery. Skills: React, Node.js.",
  jobDescription: "Frontend developer role using React and TypeScript.",
  selfDescription: "I enjoy building accessible React interfaces.",
};

const validFields = {
  resume: { valid: true, reason: "" },
  jobDescription: { valid: true, reason: "" },
  selfDescription: { valid: true, reason: "" },
};

function completion(fields, requests) {
  return async (request) => {
    requests.push(request);
    return { choices: [{ message: { content: JSON.stringify(fields) } }] };
  };
}

test("reports an unrelated job description in the correct field", async () => {
  const requests = [];
  const result = await validateInterviewInput(input, completion({
    ...validFields,
    jobDescription: { valid: false, reason: "Describe a role and its responsibilities." },
  }, requests));
  assert.deepEqual(result, { valid: false, errors: { jobDescription: "Describe a role and its responsibilities." } });
  assert.equal(requests.length, 1);
});

test("reports unrelated self-description, when present", async () => {
  const result = await validateInterviewInput(input, completion({
    ...validFields,
    selfDescription: { valid: false, reason: "Tell us about your experience or interests." },
  }, []));
  assert.deepEqual(result.errors, { selfDescription: "Tell us about your experience or interests." });
});

test("reports an unrelated document or a clearly unusable resume", async () => {
  const result = await validateInterviewInput(input, completion({
    ...validFields,
    resume: { valid: false, reason: "Add education, skills, experience, or projects." },
  }, []));
  assert.deepEqual(result.errors, { resume: "Add education, skills, experience, or projects." });
});

test("permits a student resume without employment history and empty self-description", async () => {
  const requests = [];
  const result = await validateInterviewInput({ ...input, selfDescription: "" }, completion({
    ...validFields,
    selfDescription: { valid: false, reason: "Missing candidate description." },
  }, requests));
  assert.deepEqual(result, { valid: true, errors: {} });
  assert.equal(JSON.parse(requests[0].messages[1].content).selfDescription, "");
});

test("keeps plausible borderline input when model considers it valid", async () => {
  const result = await validateInterviewInput(input, completion(validFields, []));
  assert.deepEqual(result, { valid: true, errors: {} });
});

test("rejects malformed AI validation data rather than treating it as user error", async () => {
  await assert.rejects(validateInterviewInput(input, async () => ({ choices: [{ message: { content: "oops" } }] })));
  await assert.rejects(validateInterviewInput(input, async () => { throw { status: 504 }; }), { reason: "timeout" });
});

test("retries a transient Groq JSON validation failure once", async () => {
  let attempts = 0;
  const result = await validateInterviewInput(input, async () => {
    attempts += 1;
    if (attempts === 1) {
      throw { status: 400, error: { error: { code: "json_validate_failed" } } };
    }
    return { choices: [{ message: { content: JSON.stringify(validFields) } }] };
  });
  assert.equal(attempts, 2);
  assert.deepEqual(result, { valid: true, errors: {} });
});

test("does not retry authentication or configuration errors", async () => {
  let attempts = 0;
  await assert.rejects(validateInterviewInput(input, async () => {
    attempts += 1;
    throw { status: 401, error: { error: { code: "invalid_api_key" } } };
  }));
  assert.equal(attempts, 1);
});

test("empty or malformed validation replies recover once", async () => {
  for (const content of [null, "oops", "{}"]) {
    let calls = 0;
    const result = await validateInterviewInput(input, async () => ({
      choices: [{ message: { content: ++calls === 1 ? content : JSON.stringify(validFields) } }],
    }));
    assert.equal(calls, 2);
    assert.equal(result.valid, true);
  }
});
