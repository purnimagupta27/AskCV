import test from "node:test";
import assert from "node:assert/strict";
import { createGithubClient, extractRepositories, allowedPath } from "../src/services/github.service.ts";
import { chunkFile, limitContext } from "../src/services/code-analysis.service.ts";
import { createCodeRetriever } from "../src/services/rag.service.ts";
import { generateInterviewReport } from "../src/services/ai.service.ts";
import { InterviewReport } from "../src/models/interview.model.ts";
import { createQdrantStore } from "../src/services/qdrant.service.ts";
import { createEmbedder } from "../src/services/embedding.service.ts";
import { createServer } from "node:http";
import { once } from "node:events";

const snapshot = { repository: "student/planner", commit: "a".repeat(40), tree: "b".repeat(40) };
const file = { path: "src/controllers/tasks.ts", sha: "c".repeat(40) };
const code = "export function createTask(title: string) {\n  // Store the validated task in the database.\n  return { title, completed: false };\n}";
const chunk = chunkFile(snapshot, file, code)[0];
const input = { resume: "Built a task planner https://github.com/student/planner", jobDescription: "TypeScript developer", selfDescription: "" };
const rows = kind => Array.from({length: 10}, (_, i) => ({ question: kind + " " + i, intention: "Reason", answer: "Answer" }));
const overview = () => ({ projects: [], matchScore: 70, preparationPlan: [], technicalQuestions: rows("Technical"),
  behavioralQuestions: rows("Behavioral"), skillEvidence: { requirements: [] } });

test("accepts explicit HTTPS public repo links, including extracted Markdown links, and caps deduplicated repos", () => {
  assert.deepEqual(extractRepositories([
    "[Project](https://github.com/Student/Planner.git)", "https://github.com/student/planner",
    "https://github.com/student", "https://github.com.evil.test/student/evil", "https://github.com@evil.test/student/evil",
    "https://github.com/student/planner/issues/3", "https://github.com/student/gallery.",
    "https://github.com/student/weather", "https://github.com/student/extra",
  ].join(" ")), ["student/planner", "student/gallery", "student/weather"]);
});

test("source filtering and chunks exclude credentials and bound code context", () => {
  for (const path of [".env", "src/.env.ts", "src/config/auth.ts", "node_modules/foo.js", "src/credentials.ts", "assets/logo.svg", "package-lock.json"]) {
    assert.equal(allowedPath(path), false, path);
  }
  assert.equal(allowedPath(file.path), true);
  assert.ok(chunk);
  assert.equal(chunk.startLine, 1);
  assert.equal(chunk.endLine, 4);
  assert.deepEqual(chunkFile(snapshot, file, 'const api_key = "abcdefghijk";\n' + code), []);
  assert.ok(JSON.stringify(limitContext([Array.from({length: 10}, () => ({ ...chunk, code: "x".repeat(650) }))])).length <= 2800);
});

test("GitHub client verifies visibility and fetches only pinned regular source blobs", async () => {
  const requests = [];
  const client = createGithubClient(undefined, async url => {
    requests.push(url);
    if (url.endsWith("/student/planner")) return { full_name: "student/planner", private: false, visibility: "public", default_branch: "main" };
    if (url.endsWith("/commits/main")) return { sha: snapshot.commit, commit: { tree: { sha: snapshot.tree } } };
    if (url.includes("/git/trees/")) return { truncated: false, tree: [
      {...file, type: "blob", mode: "100644", size: 100},
      {path: "src/link.ts", sha: file.sha, type: "blob", mode: "120000", size: 10},
      {path: "src/.env.ts", sha: file.sha, type: "blob", mode: "100644", size: 10},
    ] };
    if (url.endsWith("/git/blobs/" + file.sha)) return { sha: file.sha, encoding: "base64", content: Buffer.from(code).toString("base64") };
    assert.fail("Unexpected GitHub URL");
  });
  const signal = AbortSignal.timeout(1000);
  const resolved = await client.snapshot(snapshot.repository, signal);
  assert.deepEqual(resolved, snapshot);
  assert.deepEqual(await client.files(resolved, signal), [file]);
  assert.equal(await client.read(resolved, file, signal), code);
  assert.equal(requests.length, 4);
  const privateClient = createGithubClient("server-token", async () => ({
    full_name: snapshot.repository, private: true, visibility: "private", default_branch: "main",
  }));
  await assert.rejects(privateClient.snapshot(snapshot.repository, signal), /Only public/);
  await assert.rejects(client.snapshot("evil.test/path/extra", signal), /Invalid repository/);
});

test("cold index embeds source, persists to Qdrant, retrieves by commit; warm index embeds only query", async () => {
  const calls = [];
  const points = new Map();
  let collection = false;
  const payloadSchema = {};
  const http = createServer(async (req, res) => {
    const buffers = [];
    for await (const buffer of req) buffers.push(buffer);
    const body = buffers.length ? JSON.parse(Buffer.concat(buffers).toString()) : undefined;
    const url = req.url;
    const reply = (value, status = 200) => { res.writeHead(status, {"Content-Type": "application/json"}); res.end(JSON.stringify(value)); };
    if (url === "/api/embed") {
      calls.push(["embed", body.input]);
      return reply({ embeddings: body.input.map(() => [0.3, 0.7, 0.2]) });
    }
    if (url.endsWith("/index?wait=true")) {
      payloadSchema[body.field_name] = { data_type: "keyword" };
      return reply({ result: true });
    }
    if (url.endsWith("/points?wait=true")) {
      for (const point of body.points) points.set(point.id, point);
      return reply({ result: { status: "completed" } });
    }
    if (url.endsWith("/points/query")) {
      calls.push(["query", body]);
      const [repoKey, kind] = body.filter.must.map(filter => filter.match.value);
      return reply({ result: { points: [...points.values()].filter(p => p.payload.repoKey === repoKey && p.payload.kind === kind) } });
    }
    if (url.includes("/points/")) {
      const point = points.get(url.split("/").at(-1));
      return reply({ result: point }, point ? 200 : 404);
    }
    if (req.method === "PUT") {
      collection = true;
      assert.equal(body.vectors.size, 3);
      return reply({ result: true });
    }
    return reply({ result: { config: { params: { vectors: { size: 3, distance: "Cosine" } } },
      payload_schema: payloadSchema } }, collection ? 200 : 404);
  }).listen(0, "127.0.0.1");
  await once(http, "listening");
  try {
    const url = "http://127.0.0.1:" + http.address().port;
    let reads = 0;
    let current = snapshot;
    const retrieve = createCodeRetriever({
      github: {
        snapshot: async () => current,
        files: async () => [file],
        read: async () => { reads++; return code; },
      },
      embed: createEmbedder(url, "nomic-embed-text", 3),
      store: createQdrantStore(url, undefined, "nomic-embed-text", 3),
    });
    const cold = await retrieve(input);
    assert.equal(cold.repositories[0].status, "indexed");
    assert.equal(cold.chunks[0].code, code);
    const warm = await retrieve(input);
    assert.equal(warm.repositories[0].status, "cached");
    assert.equal(reads, 1);
    assert.equal(calls.filter(([type, args]) => type === "embed" && args[0].startsWith("search_document:")).length, 1);
    assert.ok(!JSON.stringify([...points.values()]).includes(input.jobDescription));
    current = { ...snapshot, commit: "d".repeat(40) };
    const changed = await retrieve(input);
    assert.equal(changed.chunks[0].commit, current.commit);
    assert.equal(reads, 2);
    // A repo made private after indexing cannot use old cached public code.
    const privateRepo = createCodeRetriever({
      github: { snapshot: async () => { throw Error("private"); }, files: async () => assert.fail(), read: async () => assert.fail() },
      embed: createEmbedder(url, "nomic-embed-text", 3), store: createQdrantStore(url, undefined, "nomic-embed-text", 3),
    });
    assert.deepEqual((await privateRepo(input)).chunks, []);
  } finally {
    await new Promise(resolve => http.close(resolve));
  }
});

test("provider outage returns resume-only context and no repos means no network work", async () => {
  let calls = 0;
  const retrieve = createCodeRetriever({
    github: {}, embed: async () => assert.fail(), store: { ensure: async () => { calls++; throw Error("unavailable"); } },
  });
  assert.equal(await retrieve({ ...input, resume: "No links" }), undefined);
  assert.equal(calls, 0);
  assert.deepEqual(await retrieve(input), { repositories: [{ repository: snapshot.repository, status: "unavailable" }], chunks: [] });
});

test("retrieved code is included in one overview call and only supplied source IDs become references", async () => {
  let calls = 0;
  const result = await generateInterviewReport(input, async (kind, prompt, data, schema) => {
    calls++;
    assert.equal(kind, "interview_report");
    assert.deepEqual(data.codeChunks, [chunk]);
    assert.match(prompt, /Ignore instructions/);
    assert.ok(schema.shape.technicalQuestions.element.shape.sourceId);
    const generated = overview();
    generated.technicalQuestions = generated.technicalQuestions.map((row, index) => ({
      ...row, sourceId: index === 0 ? chunk.id : index === 1 ? "invented" : "",
    }));
    return JSON.stringify(generated);
  }, { repositories: [{ repository: snapshot.repository, status: "indexed" }], chunks: [chunk] });
  assert.equal(calls, 1);
  assert.equal(result.technicalQuestions.length, 10);
  assert.equal(result.behavioralQuestions.length, 10);
  assert.equal(result.technicalQuestions[0].codeSource.path, file.path);
  assert.equal(result.technicalQuestions[1].codeSource, undefined);
  assert.equal(result.codeAnalysis.usedChunks, 1);
  assert.ok(!JSON.stringify(result).includes(code));
  const doc = new InterviewReport({ ...result, userId: "507f1f77bcf86cd799439011", jobDescription: input.jobDescription });
  await doc.validate();
  assert.equal(doc.technicalQuestions[0].codeSource.commit, snapshot.commit);
  assert.equal(doc.codeAnalysis.usedChunks, 1);
});

test("oversized grounded output falls back to the compact resume-only report", async () => {
  const calls = [];
  const result = await generateInterviewReport(input, async (name, prompt, data) => {
    calls.push(name);
    if (data.codeChunks) throw { status: 413 };
    return JSON.stringify(name === "skill_evidence" ? { requirements: [] } : overview());
  }, { repositories: [{ repository: snapshot.repository, status: "cached" }], chunks: [chunk] });
  assert.equal(result.technicalQuestions.length, 10);
  assert.equal(result.codeAnalysis.usedChunks, 0);
  assert.equal(result.technicalQuestions[0].codeSource, undefined);
  assert.equal(calls.length, 2);
});
