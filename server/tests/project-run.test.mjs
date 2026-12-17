import test from "node:test";
import assert from "node:assert/strict";
process.env.GROQ_API_KEY = "test";
const { createProjectRunController } = await import("../src/controllers/project-run.controller.ts");
test("owners, concurrent requests, failed sibling, fallback and stale workers", async () => {
  const entry = (id) => ({
    id,
    name: id,
    sources: [{ repo: "a/b", folder: "" }],
    consent: true,
    mode: "code",
    status: "pending",
  });
  let state = {
    id: "run",
    owner: "user",
    projects: [entry("a"), entry("b")],
    confirmed: true,
    version: 0,
    expires: Date.now() + 999999,
  };
  let calls = 0,
    release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const api = createProjectRunController({
    store: {
      load: async (id, owner) => (owner === state.owner ? structuredClone(state) : null),
      save: async (r) => {
        if (r.version !== state.version) return false;
        state = structuredClone({ ...r, version: r.version + 1 });
        return true;
      },
    },
    build: async (p) => {
      calls++;
      if (calls === 1) await gate;
      if (p.id === "b" && p.mode === "code") throw Error("provider");
      return { projectId: p.id };
    },
  });
  async function send(handler, id, owner = "user", body = {}) {
    const res = {
      locals: { auth: { user: { id: owner } } },
      status(n) {
        this.code = n;
        return this;
      },
      json(data) {
        this.data = data;
      },
    };
    await handler({ params: { runId: "run", projectId: id }, body }, res);
    return res.code;
  }
  assert.equal(await send(api.getRun, "a", "other"), 404);
  const generate = (id, body) => send(api.generateProject, id, "user", body);
  const first = generate("a");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await generate("a"), 202);
  release();
  assert.equal(await first, 201);
  assert.equal(await generate("a"), 200);
  assert.equal(calls, 1);
  assert.equal(await generate("b"), 502);
  assert.equal(state.projects[0].status, "complete");
  assert.equal(await generate("b", { resumeOnly: true }), 201);
  assert.equal(state.expires, null);
  state.projects[1].status = "running";
  state.projects[1].lease = 1;
  assert.equal(await generate("b"), 201);
  state.expires = 1;
  assert.equal(await send(api.getRun, "a"), 404);
});

test("replacement project cannot silently inherit stale resume evidence", async () => {
  const old = {
    id: "1",
    name: "Old",
    excerpts: ["Old claim"],
    resumeRefs: ["p1"],
    mode: "resume-only",
    consent: false,
    sources: [],
    status: "pending",
    contribution: "",
  };
  let state = { projects: [old], id: "a", owner: "u" };
  const api = createProjectRunController({
    store: {
      load: async () => structuredClone(state),
      save: async (r) => {
        state = r;
        return true;
      },
    },
  });
  const res = {
    locals: { auth: { user: { id: "u" } } },
    status(n) {
      this.code = n;
      return this;
    },
    json() {},
  };
  await api.confirmProjects(
    { params: { runId: "a" }, body: { projects: [{ ...old, name: "New" }] } },
    res,
  );
  assert.equal(res.code, 200);
  assert.deepEqual(state.projects[0].excerpts, []);
});
