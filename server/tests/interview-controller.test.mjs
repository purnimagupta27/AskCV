import { connection } from "./compatibility.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createGenerateInterviewController } from "../src/controllers/interview.controller.ts";
import { validateInterviewInput } from "../src/services/interview-validation.service.ts";
import { generateInterviewReport } from "../src/services/ai.service.ts";
import { GenerationError } from "../src/services/completion.ts";

function pdfWithText(text) {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf);
}

function request(buffer = pdfWithText("Jane Doe BCA Projects React Skills TypeScript")) {
  return {
    file: { buffer, size: buffer.length, originalname: "resume.pdf" },
    body: { jobDescription: "React developer role" },
  };
}

function response() {
  return {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    locals: { auth: { user: { id: "507f1f77bcf86cd799439011" } } },
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("report errors identify the failed step without leaking provider payloads or saving", async () => {
  for (const [status, expected, code] of [[429, 429, "rate_limit"], [413, 413, "too_large"],
    [504, 504, "timeout"], [503, 503, "provider"], [401, 502, "provider"]]) {
    const controller = createGenerateInterviewController({
      validate: async () => ({ valid: true, errors: {}, analysis: { skillGaps: [], skillAnalysis: "complete" } }),
      generate: async () => {
        throw { status, headers: new Headers({ "retry-after": "32" }), message: "secret resume text" };
      },
      save: async () => assert.fail("failed reports must not be saved"),
    });
    const res = response();
    await controller(request(), res);
    assert.equal(res.statusCode, expected);
    assert.equal(res.body.code, code);
    assert.equal(res.body.stage, "interview_report");
    assert.doesNotMatch(JSON.stringify(res.body), /secret/);
    if (status === 429) assert.equal(res.headers["Retry-After"], "32");
  }
});
test("truncated AI output returns a retryable response without blaming the posting", async () => {
  const controller = createGenerateInterviewController({
    validate: async () => ({ valid: true, errors: {}, analysis: { skillGaps: [], skillAnalysis: "complete" } }),
    generate: async () => { throw new GenerationError("interview_report", "too_large", undefined, undefined, false, undefined, "output"); },
    save: async () => assert.fail("failed reports must not be saved"),
  });
  const res = response();
  await controller(request(), res);
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.code, "too_large");
  assert.equal(res.body.limit, "output");
  assert.match(res.body.message, /retry with the same inputs/);
  assert.doesNotMatch(res.body.message, /shorter job description/);
});

test("invalid AI assessment returns field errors without generating or saving", async () => {
  const called = [];
  const controller = createGenerateInterviewController({
    validate: async () => ({ valid: false, errors: { jobDescription: "Describe a real role." } }),
    generate: async () => { called.push("generate"); },
    save: async () => { called.push("save"); },
  });
  const res = response();
  await controller(request(), res);
  assert.equal(res.statusCode, 422);
  assert.match(res.body.message, /couldn't process your request/i);
  assert.deepEqual(res.body.errors, { jobDescription: "Describe a real role." });
  assert.deepEqual(called, []);
});

test("valid inputs generate and save once using verified gaps", async () => {
  const called = [];
  const projects = [{ name: "Planner", skillGaps: [] }];
  const report = { projects, matchScore: 80, technicalQuestions: [], behavioralQuestions: [], skillGaps: [], preparationPlan: [] };
  const controller = createGenerateInterviewController({
    validate: async (input) => { called.push(["validate", input]); return { valid: true, errors: {}, analysis: { skillGaps: [], skillAnalysis: "complete" } }; },
    generate: async (input, analysis) => { called.push(["generate", input, analysis]); return report; },
    save: async (document) => { called.push(["save", document]); return { id: "report-id" }; },
  });
  const res = response();
  await controller(request(), res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.id, "report-id");
  assert.deepEqual(Object.keys(called[0][1]).sort(), ["jobDescription", "resumeText"]);
  assert.deepEqual(called[1][2], { skillGaps: [], skillAnalysis: "complete" });
  assert.deepEqual(called[2][1].preparationPlans, report.preparationPlan);
  assert.match(called[0][1].resumeText, /Jane Doe/);
  assert.equal(called[1][1].resume, called[0][1].resumeText);
  assert.deepEqual(res.body.projects, projects);
  assert.deepEqual(called[2][1].projects, projects);
  assert.equal(called.length, 3);
  assert.equal(called[2][1].userId, "507f1f77bcf86cd799439011");
});

test("AI validation failure is retryable and does not create a report", async () => {
  const called = [];
  const controller = createGenerateInterviewController({
    validate: async () => { throw new Error("timeout"); },
    generate: async () => { called.push("generate"); },
    save: async () => { called.push("save"); },
  });
  const res = response();
  await controller(request(), res);
  assert.equal(res.statusCode, 502);
  assert.match(res.body.message, /try again/i);
  assert.deepEqual(called, []);
});

test("a bad JD quote and unsupported technology on both attempts still save a grounded report", async () => {
  let validations = 0;
  let generations = 0;
  const saved = [];
  const rows = kind => Array.from({length:10}, (_,i) => ({
    question:kind + " " + i, intention:"Reason", answer:i ? "Example" : "I used Kubernetes.",
  }));
  const controller = createGenerateInterviewController({
    validate: input => validateInterviewInput(input, async () => {
      validations++;
      return JSON.stringify({
        compatibility: connection("React","React"), matchScore: 70, resume: {valid:true,reason:""}, jobDescription: {valid:true,reason:""},
        skillEvidence: {requirements:[{skill:"invented",jobQuote:"not in posting",priority:"required",target:"applied",example:"",evidence:[]}]},
      });
    }),
    generate: (input,analysis) => generateInterviewReport(input,analysis,async () => {
      generations++;
      if (generations === 1) return JSON.stringify({projects:[],technicalQuestions:rows("Tech"),behavioralQuestions:rows("Behavior")});
      return JSON.stringify({technicalQuestions:rows("Retry T").slice(0,1),behavioralQuestions:rows("Retry B").slice(0,1)});
    }),
    save: async doc => { saved.push(doc); return {id:"recovered"}; },
  });
  const res = response();
  await controller(request(),res);
  assert.equal(validations,2);
  assert.equal(generations,2);
  assert.equal(res.statusCode,201);
  assert.equal(saved.length,1);
  assert.equal(saved[0].skillAnalysis,"partial");
  assert.equal(saved[0].technicalQuestions.length,10);
  assert.equal(saved[0].behavioralQuestions.length,10);
  assert.equal(saved[0].preparationPlans.length,7);
  assert.match(saved[0].technicalQuestions.at(-1).question,/React|TypeScript/);
  assert.doesNotMatch(JSON.stringify([res.body,saved]), /not in posting|Kubernetes|invented/);
});

test("incomplete report after successful validation never reaches MongoDB", async () => {
  let calls = 0;
  const controller = createGenerateInterviewController({
    validate: async () => ({valid:true,errors:{},analysis:{skillGaps:[],skillAnalysis:"complete"}}),
    generate: (input,analysis) => generateInterviewReport(input,analysis,async ()=>{
      calls++;
      return JSON.stringify({matchScore:70,projects:[],technicalQuestions:[],behavioralQuestions:[],preparationPlan:[]});
    }),
    save: async () => assert.fail("Do not save an incomplete report"),
  });
  const res=response();
  await controller(request(),res);
  assert.equal(calls,2);
  assert.equal(res.statusCode,502);
  assert.equal(res.body.stage,"interview_report");
  assert.equal(res.body.detail,"question_count");
  assert.doesNotMatch(JSON.stringify(res.body), /Jane Doe|React developer/);
});

test("image-only PDF returns a resume extraction error", async () => {
  const controller = createGenerateInterviewController({
    validate: async () => { throw new Error("unexpected AI call"); },
    generate: async () => { throw new Error("unexpected generation"); },
    save: async () => { throw new Error("unexpected save"); },
  });
  const res = response();
  await controller(request(pdfWithText("")), res);
  assert.equal(res.statusCode, 422);
  assert.match(res.body.errors.resume, /extractable text/i);
});

test("a corrected plan is saved once with the original questions", async () => {
  const questions = kind => Array.from({length:10}, (_, i) =>
    ({question:kind + " " + i, intention:"Reason", answer:"Example"}));
  const days = Array.from({length:7}, (_, i) =>
    ({day:i+1, focus:"Review", tasks:["Practice a job-specific task"]}));
  const draft = {matchScore:75, projects:[], technicalQuestions:questions("Technical"),
    behavioralQuestions:questions("Behavioral"), preparationPlan:days};
  const analysis = {matchScore:75, preparationPlan:days, skillAnalysis:"complete", skillGaps:[
    {skill:"Docker", priority:"required", reason:"Missing Docker.", severity:"high"},
  ]};
  const saved = [];
  let calls = 0;
  const controller = createGenerateInterviewController({
    validate: async () => ({valid:true, errors:{}, analysis}),
    generate: (input, verified) => generateInterviewReport(input, verified, async () => {
      if (++calls === 1) return JSON.stringify(draft);
      return JSON.stringify({preparationPlan:[
        {day:1, focus:"Docker", tasks:["Run the application in a container"]}, ...days.slice(1),
      ]});
    }),
    save: async doc => { saved.push(doc); return {id:"corrected"}; },
  });
  const res = response();
  await controller(request(),res);
  assert.equal(res.statusCode, 201);
  assert.equal(calls, 2);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].preparationPlans[0].focus, "Docker");
  assert.deepEqual(res.body.preparationPlan, saved[0].preparationPlans);
  assert.deepEqual(saved[0].technicalQuestions, draft.technicalQuestions);
  assert.deepEqual(saved[0].behavioralQuestions, draft.behavioralQuestions);
});
