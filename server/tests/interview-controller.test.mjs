import assert from "node:assert/strict";
import test from "node:test";
import { createGenerateInterviewController } from "../src/controllers/interview.controller.ts";
import { readResumeInput } from "../src/services/resume-input.ts";

function pdfWithText(text, link) {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R " + (link ? "/Annots [6 0 R] " : "") + ">>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  if (link) objects.push(`<< /Type /Annot /Subtype /Link /Rect [70 710 220 735] /A << /S /URI /URI (${link}) >> >>`);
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
    body: { jobDescription: "React developer role", selfDescription: "" },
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
      validate: async () => ({ valid: true, errors: {} }),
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

test("valid inputs generate and save once, including optional empty self-description", async () => {
  const called = [];
  const projects = [{ name: "Planner", skillGaps: [{ skill: "Testing", severity: "high" }] }];
  const report = { projects, matchScore: 80, technicalQuestions: [], behavioralQuestions: [], skillGaps: [], preparationPlan: [] };
  const controller = createGenerateInterviewController({
    validate: async (input) => { called.push(["validate", input]); return { valid: true, errors: {} }; },
    generate: async (input) => { called.push(["generate", input]); return report; },
    save: async (document) => { called.push(["save", document]); return { id: "report-id" }; },
  });
  const res = response();
  await controller(request(), res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.id, "report-id");
  assert.equal(called[0][1].selfDescription, "");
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

test("GitHub retrieval runs only after validation and failure does not block the report", async () => {
  const called = [];
  const req = request();
  req.body.repositoryLinks = "https://github.com/student/planner";
  const controller = createGenerateInterviewController({
    validate: async () => { called.push("validate"); return { valid: true, errors: {} }; },
    retrieve: async ({ repositoryLinks }) => {
      called.push("retrieve");
      assert.equal(repositoryLinks, req.body.repositoryLinks);
      throw Error("Qdrant unavailable");
    },
    generate: async (_input, _provider, context) => {
      called.push("generate");
      assert.deepEqual(context, { repositories: [{repository: "student/planner", status: "unavailable"}], chunks: [] });
      return { preparationPlan: [] };
    },
    save: async () => { called.push("save"); return { id: "report-id" }; },
  });
  const res = response();
  await controller(req, res);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(called, ["validate", "retrieve", "generate", "save"]);
});

test("a hidden GitHub hyperlink is extracted from the PDF annotation without changing resume text", async () => {
  const parsed = await readResumeInput(request(pdfWithText("Jane Doe Project GitHub", "https://github.com/student/planner")));
  assert.equal(parsed.repositoryLinks, "https://github.com/student/planner");
  assert.match(parsed.resumeText, /Jane Doe Project GitHub/);
  assert.doesNotMatch(parsed.resumeText, /github\.com/);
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
