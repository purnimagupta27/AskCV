import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.ts";

const auth = {
  handler: async () => new Response(null, { status: 404 }),
  api: {
    getSession: async () => ({ user: { id: "507f1f77bcf86cd799439011" }, session: {} }),
  },
};

async function submit(url, { file, jobDescription = "Frontend developer role", selfDescription = "" }) {
  const body = new FormData();
  if (file) body.append("resume", file);
  body.append("jobDescription", jobDescription);
  body.append("selfDescription", selfDescription);
  const response = await fetch(url, { method: "POST", body });
  return { status: response.status, body: await response.json() };
}

test("POST /api/interview/generate rejects bad inputs before report generation", async (t) => {
  const server = createApp(auth, "http://localhost:5173").listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api/interview/generate`;
  try {
    await t.test("missing resume", async () => {
      const result = await submit(url, {});
      assert.equal(result.status, 422);
      assert.match(result.body.message, /couldn't process your request/i);
      assert.match(result.body.errors.resume, /resume/i);
    });
    await t.test("reports both missing required inputs together", async () => {
      const result = await submit(url, { jobDescription: "  " });
      assert.equal(result.status, 422);
      assert.match(result.body.errors.resume, /resume/i);
      assert.match(result.body.errors.jobDescription, /job description/i);
    });
    await t.test("missing job description", async () => {
      const file = new File(["%PDF-1.4\n"], "resume.pdf", { type: "application/pdf" });
      const result = await submit(url, { file, jobDescription: "   " });
      assert.equal(result.status, 422);
      assert.match(result.body.errors.jobDescription, /job description/i);
    });
    await t.test("one-word filler in job description gets a concrete correction", async () => {
      const file = new File(["%PDF-1.4\n"], "resume.pdf", { type: "application/pdf" });
      const result = await submit(url, { file, jobDescription: "heheee" });
      assert.equal(result.status, 422);
      assert.match(result.body.errors.jobDescription, /role|responsibilities/i);
    });
    await t.test("empty resume", async () => {
      const result = await submit(url, { file: new File([], "resume.pdf", { type: "application/pdf" }) });
      assert.equal(result.status, 422);
      assert.match(result.body.errors.resume, /pdf/i);
    });
    await t.test("renamed text file", async () => {
      const result = await submit(url, { file: new File(["hello"], "resume.pdf", { type: "application/pdf" }) });
      assert.equal(result.status, 422);
      assert.match(result.body.errors.resume, /pdf/i);
    });
    await t.test("oversized upload", async () => {
      const file = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "resume.pdf", { type: "application/pdf" });
      const result = await submit(url, { file });
      assert.equal(result.status, 422);
      assert.match(result.body.errors.resume, /5 mb/i);
    });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
