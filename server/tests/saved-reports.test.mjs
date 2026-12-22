import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Types } from "mongoose";
import { createApp } from "../src/app.ts";
import { InterviewReport } from "../src/models/interview.model.ts";

const owner = new Types.ObjectId();
const other = new Types.ObjectId();
const labels = { title: "Summer interview", targetRole: "Lawyer" };
const record = () => ({
  _id: new Types.ObjectId(), userId: owner, resume: "Private", jobDescription: "Private",
  matchScore: 80, technicalQuestions: [{question: "Describe your work"}],
  behavioralQuestions: [], preparationPlans: [{day: 1, focus: "Research", tasks: ["Practice"]}],
  skillGaps: [{skill: "Legal research", reason: "Missing"}],
});

// Exercise Express, session checks, validation and Mongoose query casting
// with an isolated collection in place of a live MongoDB server.
async function setup(t, rows) {
  const collection = InterviewReport.collection;
  function matches(row, filter) {
    return row.userId.equals(filter.userId) &&
      (!filter._id || (filter._id.$lt ? String(row._id) < String(filter._id.$lt) : row._id.equals(filter._id))) &&
      (filter.isSaved === undefined || (filter.isSaved === true ? row.isSaved : row.isSaved !== true)) &&
      (!filter.$or || filter.$or.some(cond => Object.entries(cond).some(([key,re]) => re.test(row[key]))));
  }
  function update(filter, changes) {
    const row = rows.find(item => matches(item, filter));
    if (!row) return null;
    Object.assign(row, changes.$set);
    for (const key of Object.keys(changes.$unset ?? {})) delete row[key];
    return row;
  }
  t.mock.method(collection, "findOneAndUpdate", async (...args) => update(...args));
  t.mock.method(collection, "updateOne", async (...args) => ({matchedCount: update(...args) ? 1 : 0}));
  t.mock.method(collection, "findOne", async filter => rows.find(row => matches(row, filter)));
  t.mock.method(collection, "find", (filter, options) => {
    assert.equal(options.sort._id, -1);
    assert.equal(options.limit, 13);
    assert.equal(options.projection.resume, undefined);
    return { toArray: async () => rows.filter(row => matches(row, filter)).reverse().slice(0, options.limit) };
  });
  const app = createApp({handler: async () => new Response(null), api: {
    getSession: async ({ headers }) => headers.get("x-test-user") ? { user: { id: headers.get("x-test-user") } } : null,
  }}, "http://localhost:5173");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return async (path, method = "GET", body, as = owner) => {
    const res = await fetch("http://127.0.0.1:" + server.address().port + "/api/interview/reports" + path, {
      method, headers: { "content-type": "application/json", "x-test-user": String(as) },
      body: JSON.stringify(body),
    });
    return {status: res.status, data: res.status === 204 ? null : await res.json()};
  };
}

test("save two existing documents, rename, retry, reopen, remove and undo", async t => {
  const rows = [record(), record()];
  const [a,b] = rows.map(r => "/" + r._id);
  const api = await setup(t, rows);
  assert.deepEqual((await api("")).data.items, []);
  await Promise.all([api(a+"/save","PUT",labels),api(a+"/save","PUT",labels)]);
  const savedAt = rows[0].savedAt;
  assert.equal((await api(a, "PATCH", {title:"First job"})).status, 200);
  await api(b+"/save","PUT",labels);
  const retry = await api(a+"/save","PUT",labels);
  assert.equal(retry.data.title, "First job");
  assert.equal(rows[0].savedAt, savedAt);
  assert.equal(retry.data.createdAt, rows[0]._id.getTimestamp().toISOString());
  const list = (await api("")).data.items;
  assert.deepEqual(list.map(item => item.title), ["Summer interview","First job"]);
  assert.equal(list[0].technicalQuestions, undefined);
  const detail = (await api(a)).data;
  assert.equal(detail.matchScore, 80);
  assert.deepEqual(detail.preparationPlan, rows[0].preparationPlans);
  assert.deepEqual(detail.technicalQuestions, rows[0].technicalQuestions);
  assert.equal(detail.skillGaps[0].skill, "Legal research");
  assert.doesNotMatch(JSON.stringify([list,detail]), /Private|userId/);
  assert.equal((await api(a+"/save","DELETE")).status, 204);
  assert.equal((await api("")).data.items.length, 1);
  assert.equal((await api(a)).data.isSaved, false);
  assert.equal((await api(a,"PATCH", {title:"Changed"})).status, 404);
  assert.equal((await api(a+"/save","PUT", { ...labels, title:"First job" })).status, 200);
  assert.equal((await api("")).data.items.length, 2);
});

test("every operation checks authentication and owner, rejecting invalid fields and IDs", async t => {
  const row = {...record(), ...labels, isSaved:true};
  const api = await setup(t,[row]);
  const path = "/" + row._id;
  for (const [url,method,body] of [[path,"GET"],[path+"/save","PUT",labels],
    [path,"PATCH",{title:"Changed"}],[path+"/save","DELETE"]]) {
    assert.equal((await api(url,method,body,"")).status,401);
    assert.equal((await api(url,method,body,other)).status,404);
  }
  assert.equal((await api("", "GET", undefined, "")).status,401);
  assert.deepEqual((await api("", "GET", undefined, other)).data.items,[]);
  assert.equal((await api("/bad")).status,404);
  assert.equal((await api("?before=no")).status,400);
  for (const title of [" ", "x".repeat(101), {$gt:0}]) {
    assert.equal((await api(path,"PATCH",{title})).status,422);
  }
  assert.equal((await api(path+"/save","PUT",{...labels,userId:String(other)})).status,422);
  assert.equal(row.isSaved,true);
  assert.equal(row.title,labels.title);
});

test("cursor pagination, literal search and safe database failures", async t => {
  const rows = Array.from({length:14},(_,i)=>({...record(),...labels,isSaved:true,title:"Test ["+i+"]"}));
  const api = await setup(t,rows);
  const first = (await api("?q=LAW")).data;
  assert.equal(first.items.length,12);
  const last = (await api("?before="+first.next)).data;
  assert.equal(last.next,null);
  assert.deepEqual(last.items.map(r=>r.title),["Test [1]","Test [0]"]);
  assert.equal((await api("?q=%5B1%5D")).data.items.length,1);
  t.mock.method(InterviewReport.collection,"findOne",async()=>{throw Error("Private");});
  const failure = await api("/"+rows[0]._id);
  assert.equal(failure.status,500);
  assert.doesNotMatch(JSON.stringify(failure),/Private/);
});
