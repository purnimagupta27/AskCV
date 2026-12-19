import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { InterviewReport } from "../src/models/interview.model.ts";
import { createProjectPracticeController } from "../src/controllers/interview.controller.ts";

const owner = "507f1f77bcf86cd799439011";
const other = "507f1f77bcf86cd799439012";

// Stub only MongoDB I/O so Mongoose still casts the filters and validates the update.
function setup(t, generate) {
  const projectId = randomUUID();
  const doc = new InterviewReport({
    userId: owner, jobDescription: "React developer", resume: "private",
    projects: [{ name: "Planner", projectId, excerpts: ["Built a calendar"] }],
  }).toObject();
  const project = doc.projects[0];
  const owns = filter => String(filter.userId) === owner && String(filter._id) === String(doc._id);
  const db = InterviewReport.collection;
  t.mock.method(db, "findOneAndUpdate", async (filter, update) => {
    const match = filter.projects.$elemMatch;
    if (!owns(filter) || match.projectId !== projectId || project.ready !== match.ready ||
        project.leaseUntil > match.$or[1].leaseUntil.$lte) return null;
    project.leaseUntil = update.$set["projects.$.leaseUntil"];
    project.generationToken = update.$set["projects.$.generationToken"];
    return doc;
  });
  t.mock.method(db, "findOne", async filter =>
    owns(filter) && filter["projects.projectId"] === projectId ? doc : null);
  t.mock.method(db, "updateOne", async (filter, update) => {
    assert.ok(owns(filter));
    assert.equal(filter.projects.$elemMatch.generationToken, project.generationToken);
    for (const [key, value] of Object.entries(update.$set ?? {})) project[key.split(".").at(-1)] = value;
    for (const key of Object.keys(update.$unset)) delete project[key.split(".").at(-1)];
    return { matchedCount: 1 };
  });
  const controller = createProjectPracticeController(generate);
  const open = async (id = owner, selected = projectId) => {
    const res = {
      locals: { auth: { user: { id } } }, statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = JSON.parse(JSON.stringify(body)); },
    };
    await controller({ params: { reportId: String(doc._id), projectId: selected } }, res);
    return res;
  };
  return { project, open };
}

const practice = {
  technicalQuestions: [{ question: "Why?", answer: "Example", intention: "Reason" }],
  behavioralQuestions: [], preparationPlan: [],
};

test("only the owner can generate practice, concurrent opens wait and later opens reuse it", async t => {
  let calls = 0;
  const { open } = setup(t, async input => {
    calls++;
    assert.deepEqual(input.excerpts, ["Built a calendar"]);
    assert.equal(input.resume, undefined);
    assert.equal((await open()).statusCode, 202);
    return practice;
  });
  assert.equal((await open(other)).statusCode, 404);
  assert.equal((await open(owner, randomUUID())).statusCode, 404);
  assert.equal((await open(owner, "invalid")).statusCode, 404);
  assert.equal(calls, 0);
  for (let i = 0; i < 2; i++) {
    const res = await open();
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { ...practice, skillGaps: [] });
  }
  assert.equal((await open(other)).statusCode, 404);
  assert.equal(calls, 1);
});

test("expired claims can be reclaimed and failures release the project for retry", async t => {
  let calls = 0;
  const { project, open } = setup(t, async () => {
    if (++calls === 1) throw { status: 429 };
    return practice;
  });
  project.leaseUntil = new Date(0);
  assert.equal((await open()).statusCode, 429);
  assert.equal(project.leaseUntil, undefined);
  assert.equal(project.ready, false);
  assert.equal((await open()).statusCode, 200);
  assert.equal(calls, 2);
});
