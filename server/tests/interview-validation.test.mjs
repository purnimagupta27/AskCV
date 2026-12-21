import assert from "node:assert/strict";
import test from "node:test";
import { validateInterviewInput } from "../src/services/interview-validation.service.ts";
import { withRateLimitRecovery } from "../src/services/completion.ts";

const input = {
  resumeText: "Jane Doe. BCA student. Projects: React image gallery. Skills: React, Node.js.",
  jobDescription: "Frontend developer role using React and TypeScript.",
};
const requirement = (skill, jobQuote, extra = {}) => ({
  skill, jobQuote, example: "", priority: "required", target: "applied", evidence: [], ...extra,
});
const validFields = {
  resume: { valid: true, reason: "" },
  jobDescription: { valid: true, reason: "" },
  skillEvidence: { requirements: [
    requirement("React", "Frontend developer role using React and TypeScript."),
    requirement("TypeScript", "Frontend developer role using React and TypeScript."),
  ] },
};
const reply = assessment => async () => JSON.stringify(assessment);

test("validates both documents and extracts verified gaps in one request", async () => {
  const requests = [];
  const result = await validateInterviewInput(input, async (stage, prompt, data, schema) => {
    requests.push(stage);
    assert.deepEqual(data, { resume: input.resumeText, jobDescription: input.jobDescription });
    assert.deepEqual(Object.keys(schema.shape), ["resume", "jobDescription", "skillEvidence"]);
    assert.match(prompt, /career switches with relevant evidence/);
    assert.match(prompt, /any profession/i);
    return JSON.stringify(validFields);
  });
  assert.deepEqual(requests, ["input_validation"]);
  assert.equal(result.valid, true);
  assert.deepEqual(result.analysis.skillGaps.map(g => g.skill), ["TypeScript"]);
});

test("rejects a mismatched profession through the job description field, without skill verification", async () => {
  const result = await validateInterviewInput({
    resumeText: "LLB. Legal associate; drafted contracts.",
    jobDescription: "Software developer using React.",
  }, reply({
    resume: validFields.resume,
    jobDescription: { valid: false, reason: "Choose a role related to the skills or experience in your resume." },
    skillEvidence: { requirements: [] },
  }));
  assert.deepEqual(result, { valid: false, errors: { jobDescription: "Choose a role related to the skills or experience in your resume." } });
});
test("reports an unrelated document and a vague job posting in their fields", async () => {
  const result = await validateInterviewInput(input, reply({
    resume: { valid: false, reason: "Upload a resume." },
    jobDescription: { valid: false, reason: "Paste the responsibilities." },
    skillEvidence: { requirements: [] },
  }));
  assert.deepEqual(result.errors, {resume: "Upload a resume.", jobDescription: "Paste the responsibilities."});
});

test("accepts relevant career switches and non-software roles with gaps", async () => {
  const cases = [
    ["BBA. Built a React storefront.", "Frontend developer: React, Docker.", "Docker"],
    ["LLB. Drafted contracts during internship.", "Legal associate: contract review, legal research.", "legal research"],
    ["BCom. Used spreadsheets for bookkeeping.", "Accountant: financial reporting and Tally.", "Tally"],
  ];
  for (const [resumeText, jobDescription, gap] of cases) {
    const result = await validateInterviewInput({resumeText, jobDescription}, reply({
      ...validFields,
      skillEvidence: { requirements: [requirement(gap, jobDescription)] },
    }));
    assert.equal(result.valid, true);
    assert.ok(result.analysis.skillGaps.some(g => g.skill === gap));
  }
});

test("only the extraction stage is retried for partial or invalid evidence", async () => {
  let attempts = 0;
  const bad = {...validFields, skillEvidence: {requirements: [
    ...validFields.skillEvidence.requirements,
    requirement("imaginary", input.jobDescription),
  ]}};
  const result = await validateInterviewInput(input, async stage => {
    assert.equal(stage, "input_validation");
    return JSON.stringify(++attempts === 1 ? bad : validFields);
  });
  assert.equal(attempts, 2);
  assert.equal(result.valid, true);
  attempts = 0;
  await assert.rejects(validateInterviewInput(input, async () => {
    attempts++;
    return JSON.stringify(bad);
  }), {stage: "input_validation", reason: "invalid_output"});
  assert.equal(attempts, 2);
});

test("empty extraction for an explicit technical posting is repaired", async () => {
  let calls = 0;
  const result = await validateInterviewInput(input, async () =>
    JSON.stringify(++calls === 1 ? {...validFields, skillEvidence: {requirements: []}} : validFields));
  assert.equal(calls, 2);
  assert.equal(result.analysis.skillGaps[0].skill, "TypeScript");
});

test("no hard skills in a valid posting is distinct from failed extraction", async () => {
  const result = await validateInterviewInput({
    resumeText: "Experienced receptionist", jobDescription: "Receptionist: communicate with visitors.",
  }, reply({...validFields, skillEvidence: {requirements: []}}));
  assert.equal(result.analysis.skillAnalysis, "unspecified");
  assert.deepEqual(result.analysis.skillGaps, []);
});

test("malformed or empty validation output retries once", async () => {
  for (const content of ["", "oops", "{}"]) {
    let calls = 0;
    const result = await validateInterviewInput(input, async () => ++calls === 1 ? content : JSON.stringify(validFields));
    assert.equal(calls, 2);
    assert.equal(result.valid, true);
  }
});
test("permanent validation provider errors do not retry", async () => {
  let attempts = 0;
  await assert.rejects(validateInterviewInput(input, async () => {
    attempts++;
    throw {status: 401};
  }), {reason: "provider"});
  assert.equal(attempts, 1);
});
test("Groq schema rejection recovers valid output locally", async () => {
  let calls = 0;
  const run = withRateLimitRecovery(async () => {
    calls++;
    throw {status: 400, error: {error: {code: "json_validate_failed", failed_generation: JSON.stringify({...validFields, extra: true})}}};
  });
  const result = await validateInterviewInput(input, run);
  assert.equal(calls, 1);
  assert.equal(result.valid, true);
});
