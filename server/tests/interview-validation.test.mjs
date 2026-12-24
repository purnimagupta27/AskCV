import { connection } from "./compatibility.mjs";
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
  compatibility: connection("React","React"),
  matchScore: 75,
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
    assert.deepEqual(Object.keys(schema.shape), ["resume", "jobDescription", "compatibility", "skillEvidence", "matchScore"]);
    assert.match(prompt, /career switches with relevant evidence/);
    assert.match(prompt, /any profession/i);
    assert.doesNotMatch(prompt, /report only missing skills/i);
    return JSON.stringify(validFields);
  });
  assert.deepEqual(requests, ["input_validation"]);
  assert.equal(result.valid, true);
  assert.deepEqual(result.analysis.skillGaps.map(g => g.skill), ["TypeScript"]);
});

test("formatting differences and known aliases recover the original posting text without a retry", async () => {
  const candidate = {resumeText:"Skills: NodeJS", jobDescription:"Hands–on React and Node.js experience"};
  const requirements = [
    requirement("React.js", "Hands-on React and Node.js experience."),
    requirement("NodeJS", "NodeJS"),
  ];
  let calls = 0;
  const result = await validateInterviewInput(candidate, async () => {
    calls++;
    return JSON.stringify({...validFields, compatibility: connection("NodeJS","Node.js"), skillEvidence:{requirements}});
  });
  assert.equal(calls,1);
  assert.deepEqual(result.analysis.skillGaps.map(g => [g.skill,g.jobQuote]), [["React",candidate.jobDescription]]);
});

test("a paraphrased resume quote cannot block a skill independently matched in the resume", async () => {
  const requirements = [
    requirement("JavaScript", "JavaScript", {evidence:[{level:"applied",quote:"Used Node.js for APIs"}]}),
    requirement("Docker", "Docker"),
  ];
  const result = await validateInterviewInput({...input,jobDescription:"JavaScript and Docker required."},
    reply({...validFields,compatibility:connection("Node.js","JavaScript"),skillEvidence:{requirements}}));
  assert.deepEqual(result.analysis.skillGaps.map(g=>g.skill),["Docker"]);
});

test("unverified claims are excluded after one retry and local coverage is labeled partial", async () => {
  for (const [row, detail] of [
    [requirement("React", "unrelated company text"), "job_quote_mismatch"],
    [requirement("Java", "JavaScript"), "skill_name_mismatch"],
    [requirement("TypeScript", "TypeScript", {evidence:[{level:"applied",quote:"Invented private text"}]}), "resume_quote_mismatch"],
  ]) {
    let calls = 0;
    const result = await validateInterviewInput({...input,jobDescription:input.jobDescription + " JavaScript."}, async () => {
      calls++;
      return JSON.stringify({...validFields,skillEvidence:{requirements:[row]}});
    });
    assert.equal(result.analysis.skillAnalysis,"partial",detail);
    assert.deepEqual(result.analysis.skillGaps.map(g=>g.skill),["TypeScript"]);
    assert.doesNotMatch(JSON.stringify(result),/unrelated company|Invented private/);
    assert.equal(calls,2);
  }
});

test("rejects a mismatched profession through the job description field, without skill verification", async () => {
  const result = await validateInterviewInput({
    resumeText: "LLB. Legal associate; drafted contracts.",
    jobDescription: "Software developer using React.",
  }, reply({
    matchScore: 0, resume: validFields.resume,
    jobDescription: { valid: false, reason: "Choose a role related to the skills or experience in your resume." },
    skillEvidence: { requirements: [] },
  }));
  assert.deepEqual(result, { valid: false, errors: { jobDescription: "Choose a role related to the skills or experience in your resume." } });
});
test("reports an unrelated document and a vague job posting in their fields", async () => {
  const result = await validateInterviewInput(input, reply({
    matchScore: 0, resume: { valid: false, reason: "Upload a resume." },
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
      ...validFields, compatibility: connection(resumeText, jobDescription),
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
  const partial = await validateInterviewInput(input, async () => {
    attempts++;
    return JSON.stringify(bad);
  });
  assert.equal(partial.analysis.skillAnalysis,"partial");
  assert.deepEqual(partial.analysis.skillGaps.map(g=>g.skill),["TypeScript"]);
  assert.equal(attempts, 2);
});

test("empty extraction for an explicit technical posting is repaired", async () => {
  let calls = 0;
  const result = await validateInterviewInput(input, async () =>
    JSON.stringify(++calls === 1 ? {...validFields, skillEvidence: {requirements: []}} : validFields));
  assert.equal(calls, 2);
  assert.equal(result.analysis.skillGaps[0].skill, "TypeScript");
});

test("unrecoverable failures distinguish missing skills, bad JSON and schema errors", async () => {
  for (const [raw, detail] of [
    ["{", "invalid_json"],
    ['{"resume":false}', "schema_mismatch"],
    [JSON.stringify({...validFields,skillEvidence:{requirements:[]}}), "empty_skill_extraction"],
  ]) {
    let calls = 0;
    await assert.rejects(validateInterviewInput(input, async () => {
      calls++;
      return raw;
    }), {reason:"invalid_output",detail});
    assert.equal(calls,2);
  }
});

test("no hard skills in a valid posting is distinct from failed extraction", async () => {
  const result = await validateInterviewInput({
    resumeText: "Experienced receptionist", jobDescription: "Receptionist: communicate with visitors.",
  }, reply({...validFields, compatibility:connection("receptionist","Receptionist"), skillEvidence: {requirements: []}}));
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

test("unrelated occupations block generation despite high scores and valid documents", async () => {
  for (const [resumeText, jobDescription] of [
    ["Accountant. TallyPrime and statutory compliance.", "Corporate legal associate. Regulatory compliance and arbitration."],
    ["Dental surgeon. Root canal treatment.", "Pilot. Commercial flight operations."],
  ]) {
    const compatibility = {resumeDomain:resumeText, jobDomain:jobDescription, relationship:"unrelated", reason:"Unrelated duties", evidence:[]};
    const result = await validateInterviewInput({resumeText,jobDescription}, reply({...validFields, compatibility, matchScore:95}));
    assert.equal(result.valid,false);
    assert.ok(result.errors.jobDescription);
  }
});

test("unfamiliar adjacent fields and career changes accept grounded evidence", async () => {
  for (const [resumeText, jobDescription, relationship] of [
    ["Nurse. Collected patient observations.", "Clinical research assistant. Monitor participants.", "adjacent"],
    ["Accountant. Internship in contract drafting.", "Legal associate. Draft commercial contracts.", "career_switch"],
  ]) {
    const result = await validateInterviewInput({resumeText,jobDescription}, reply({...validFields,
      compatibility:connection(resumeText,jobDescription,relationship), skillEvidence:{requirements:[]}}));
    assert.equal(result.valid,true);
  }
});

test("missing or fabricated evidence cannot approve even after retry", async () => {
  for (const compatibility of [undefined, connection("Invented", "React"), connection("React", "Invented"), {...validFields.compatibility, evidence:[]}]) {
    await assert.rejects(validateInterviewInput(input,reply({...validFields, compatibility})),{reason:"invalid_output"});
  }
});

test("generic overlap alone cannot link different professions", async () => {
  const data = {resumeText:"Accountant. Tax compliance.", jobDescription:"Legal associate. Corporate compliance."};
  const compatibility = connection("compliance","compliance");
  await assert.rejects(validateInterviewInput(data,reply({...validFields, compatibility})),{detail:"compatibility_evidence"});
});

test("repairs a blank compatibility reason while field validation reasons stay empty", async () => {
  let calls = 0;
  const result = await validateInterviewInput(input, async (_stage, prompt, _data, schema) => {
    calls++;
    if (calls === 1) {
      assert.match(prompt, /resume\.reason and jobDescription\.reason/);
      assert.match(prompt, /compatibility\.reason.*non-empty/);
      assert.equal(schema.shape.compatibility.shape.reason.safeParse("").success, false);
      return JSON.stringify({
        ...validFields,
        compatibility: { ...validFields.compatibility, reason: "" },
      });
    }
    assert.match(prompt, /compatibility\.reason.*non-empty/);
    return JSON.stringify(validFields);
  });
  assert.equal(calls, 2);
  assert.equal(result.valid, true);
});
