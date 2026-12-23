import { connection } from "./compatibility.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { generateInterviewReport } from "../src/services/ai.service.ts";
import { validateInterviewInput } from "../src/services/interview-validation.service.ts";
import { generationError, GenerationError, withRateLimitRecovery } from "../src/services/completion.ts";

const input = { resume: "Sample", jobDescription: "Developer" };
const rows = (kind, length) => Array.from({ length }, (_, i) => ({
  question: kind + " " + i, intention: "Reason", answer: "Example",
}));
const plan = (...skills) => Array.from({ length: 7 }, (_, i) => ({
  day: i + 1, focus: skills[i] ?? "Review " + (i + 1), tasks: ["Practice explaining a relevant topic"],
}));
const analysis = { skillGaps: [], skillAnalysis: "unspecified", matchScore: 70 };
const report = (t = 10, b = 10) => ({
  projects: [], technicalQuestions: rows("Technical", t),
  behavioralQuestions: rows("Behavioral", b),
});

test("two stages use verified hard skill gaps to generate the preparation plan", async () => {
  const candidate = { resume: "Planner: Built an API in Node.js.",
    jobDescription: "Backend developer. JavaScript, Docker required. AWS preferred. Communication skills." };
  const calls = [];
  const provider = async (name, prompt, data, schema) => {
    calls.push(name);
    if (name === "input_validation") {
      assert.doesNotMatch(prompt, /preparationPlan|preparation plan/i);
      assert.ok(!schema.shape.preparationPlan);
      const requirements = ["JavaScript", "Docker", "AWS", "Communication"].map(skill => ({
        skill, jobQuote: skill, example: "", priority: skill === "AWS" ? "preferred" : "required",
        target: "applied", evidence: [],
      }));
      return JSON.stringify({resume: {valid:true, reason:""}, jobDescription: {valid:true, reason:""},
        compatibility: connection("Node.js","JavaScript"), skillEvidence: {requirements}, matchScore: 70});
    }
    assert.deepEqual(data, { resume: candidate.resume, skillGaps: [{skill:"Docker",priority:"required",day:1},{skill:"AWS",priority:"preferred",day:2}] });
    assert.doesNotMatch(prompt, /job description|target role|Docker|AWS/i);
    assert.match(prompt, /specific resume bullet points/i);
    assert.match(prompt, /ask what they used and why/i);
    assert.deepEqual(Object.keys(schema.shape).sort(), ["behavioralQuestions","preparationPlan","projects","technicalQuestions"]);
    return JSON.stringify({...report(), preparationPlan: plan("Docker","AWS"),
      projects:[{name:"Planner", excerpts:["Built an API in Node.js."]}]});
  };
  const validated = await validateInterviewInput({resumeText:candidate.resume, jobDescription:candidate.jobDescription}, provider);
  assert.equal(validated.valid,true);
  const result = await generateInterviewReport(candidate, validated.analysis, provider);
  assert.deepEqual(calls, ["input_validation", "interview_report"]);
  assert.equal(result.skillAnalysis,"complete");
  assert.deepEqual(result.projects,[{name:"Planner",skillGaps:[]}]);
  assert.deepEqual(result.skillGaps.map(g=>g.skill),["Docker","AWS"]);
  assert.equal(result.preparationPlan.length,7);
  assert.equal(result.technicalQuestions.length,10);
  assert.equal(result.behavioralQuestions.length,10);
});

test("different postings pass only verified gaps for planning and keep question retries resume-only", async () => {
  const resume = "Pixora: Built image boards. Netflix GPT: Built movie search.";
  const requests = [];
  for (const skill of ["Kubernetes", "CI/CD"]) {
    const candidate = { resume, jobDescription: "Developer with " + skill };
    const verified = { ...analysis, skillAnalysis: "complete",
      skillGaps: [{ skill, priority: "required", reason: "Missing " + skill }] };
    for (const mode of ["full", "partial"]) {
      const calls = [];
      const result = await generateInterviewReport(candidate, verified, async (_, prompt, data, schema) => {
        calls.push({prompt, data, keys: Object.keys(schema.shape)});
        if (calls.length === 1) {
          if (mode === "full") return "{";
          const bad = report();
          bad.technicalQuestions[0].question = "Move Pixora to Kubernetes?";
          bad.behavioralQuestions[0].question = "How did you teach teammates CI/CD for Netflix GPT?";
          bad.technicalQuestions[1].answer = "I used K8s.";
          bad.technicalQuestions[2].question = "How would you add automated testing to your projects?";
          return JSON.stringify({...bad, preparationPlan:plan(skill)});
        }
        if (mode === "full") return JSON.stringify(calls.length === 2 ? report() : {preparationPlan:plan(skill)});
        return JSON.stringify({technicalQuestions:rows("Pixora boards",3), behavioralQuestions:rows("Movie search",1)});
      });
      assert.equal(calls.length, mode === "full" ? 3 : 2);
      assert.deepEqual(calls[0].data, {resume, skillGaps:[{skill,priority:"required",day:1}]});
      if (mode === "full") assert.deepEqual(calls[1].data, {resume});
      else assert.equal(calls[1].data.existingQuestions.length, 16);
      assert.doesNotMatch(JSON.stringify(calls[1]), /Kubernetes|CI\/CD|K8s|skillGaps|jobDescription|preparationPlan/i);
      assert.doesNotMatch(JSON.stringify([result.technicalQuestions, result.behavioralQuestions]), /Kubernetes|CI\/CD|K8s/i);
      assert.equal(result.preparationPlan[0].focus, skill);
      assert.equal(result.skillGaps[0].skill, skill);
      requests.push(calls[1]);
    }
  }
  assert.deepEqual(requests.slice(0,2), requests.slice(2));
});

test("technologies supported by resume evidence remain available for questions", async () => {
  const draft = report();
  draft.technicalQuestions[0].question = "How did you deploy Pixora on Kubernetes?";
  draft.technicalQuestions[1].question = "How did you use JavaScript for movie search?";
  draft.behavioralQuestions[0].question = "How did you react to feedback on Pixora?";
  const result = await generateInterviewReport({ ...input, resume: "Deployed Pixora on K8s. Built movie search in Node.js." },
    analysis, async () => JSON.stringify(draft));
  assert.deepEqual(result.technicalQuestions, draft.technicalQuestions);
  assert.deepEqual(result.behavioralQuestions, draft.behavioralQuestions);
});

test("a failed question batch retries once without recomputing skill gaps", async () => {
  let calls = 0;
  const result = await generateInterviewReport(input, analysis, async name => {
    assert.equal(name,"interview_report");
    return JSON.stringify(++calls === 1 ? report(5,5) : report());
  });
  assert.equal(calls, 2);
  assert.equal(result.technicalQuestions.length,10);
});
test("oversized question generation splits into two verified resume-only sections", async () => {
  const candidate = { resume: "Planner. Built a task board.", jobDescription: "Developer. " + "Build and maintain scalable applications. ".repeat(500) };
  for (const tooLarge of [
    new GenerationError("interview_report", "too_large", undefined, undefined, false, undefined, "output"),
    { status: 413 },
    { status: 400, error: { error: { code: "context_length_exceeded" } } },
  ]) {
    const calls = [];
    const draft = { ...report(), projects: [{ name: "Planner", excerpts: ["Built a task board."] }] };
    const result = await generateInterviewReport(candidate, analysis, async (stage, prompt, data, shape) => {
      assert.equal(stage, "interview_report");
      assert.equal(data.resume, candidate.resume);
      assert.equal("jobDescription" in data, false);
      calls.push(Object.keys(shape.shape).sort());
      if (calls.length === 1) throw tooLarge;
      if (calls.length === 2) return JSON.stringify({ technicalQuestions: draft.technicalQuestions, projects: draft.projects });
      assert.deepEqual(data.existingQuestions, draft.technicalQuestions.map(q => q.question));
      return JSON.stringify({ behavioralQuestions: draft.behavioralQuestions });
    });
    assert.deepEqual(calls, [
      ["behavioralQuestions", "projects", "technicalQuestions"],
      ["projects", "technicalQuestions"],
      ["behavioralQuestions"],
    ]);
    assert.deepEqual(result.technicalQuestions, draft.technicalQuestions);
    assert.deepEqual(result.behavioralQuestions, draft.behavioralQuestions);
    assert.deepEqual(result.projects, [{ name: "Planner", skillGaps: [] }]);
    assert.equal(result.preparationPlan.length, 7);
  }
});
test("split question batches reject cross-section duplicates and do not split recursively", async () => {
  const draft = report();
  let calls = 0;
  await assert.rejects(generateInterviewReport(input, analysis, async (_name, _prompt, _data, shape) => {
    calls++;
    if (calls === 1) throw { status: 413 };
    if (calls === 2) return JSON.stringify(draft);
    assert.deepEqual(Object.keys(shape.shape), ["behavioralQuestions"]);
    return JSON.stringify({ behavioralQuestions: draft.technicalQuestions });
  }), { reason: "invalid_output", detail: "duplicate_question" });
  assert.equal(calls, 4);
  calls = 0;
  await assert.rejects(generateInterviewReport(input, analysis, async () => {
    calls++;
    throw { status: 413 };
  }), { reason: "too_large", limit: "input" });
  assert.equal(calls, 2);
});
test("an oversized plan repair falls back locally without resending a long posting", async () => {
  const candidate = { ...input, jobDescription: "Docker required. " + "Build scalable systems. ".repeat(500) };
  const verified = { ...analysis, skillAnalysis: "complete", skillGaps: [{ skill: "Docker", priority: "required", reason: "Missing Docker." }] };
  let calls = 0;
  const result = await generateInterviewReport(candidate, verified, async (_, prompt, data, shape) => {
    calls++;
    if (calls === 1) return JSON.stringify(report());
    assert.deepEqual(Object.keys(shape.shape), ["preparationPlan"]);
    assert.equal("jobDescription" in data, false);
    assert.equal(data.skillGaps[0].skill, "Docker");
    throw { status: 413 };
  });
  assert.equal(calls, 2);
  assert.equal(result.preparationPlan[0].focus, "Docker");
  assert.equal(result.technicalQuestions.length, 10);
});
test("provider input size and context errors identify the input limit", () => {
  for (const error of [{ status: 413 }, { status: 400, error: { error: { code: "context_length_exceeded" } } }]) {
    assert.equal(generationError("interview_report", error).limit, "input");
  }
});
test("reject incomplete, extra, blank or repeated questions after one retry", async () => {
  const duplicate = report();
  duplicate.behavioralQuestions[0].question = "TECHNICAL 0?";
  const blank = report();
  blank.technicalQuestions[1].answer = " ";
  for (const invalid of [report(5,10),report(10,5),report(11,10),duplicate,blank]) {
    let calls = 0;
    await assert.rejects(generateInterviewReport(input, analysis, async () => {
      calls++;
      return JSON.stringify(invalid);
    }), {stage:"interview_report",reason:"invalid_output"});
    assert.equal(calls,2);
  }
});
test("seven consecutive nonempty days and coverage of verified gaps are required", async () => {
  const verified = {...analysis, skillAnalysis:"complete", skillGaps:[{skill:"Docker",priority:"required",reason:"Missing Docker."}]};
  for (const preparationPlan of [[], plan().slice(0,6), plan(), plan("Docker").map(d=>({...d,day:1})),
    plan("Docker").map(d=>({...d,tasks:[]})),plan("Docker").map(d=>({...d,tasks:["1","2","3","4"]}))]) {
    let calls = 0;
    const result = await generateInterviewReport(input, verified, async () => {
      calls++;
      return JSON.stringify({...report(), preparationPlan});
    });
    assert.equal(calls, 2);
    assert.equal(result.preparationPlan[0].focus, "Docker");
    assert.deepEqual(result.preparationPlan.map(d=>d.day), [1,2,3,4,5,6,7]);
    assert.ok(result.preparationPlan.every(d=>d.tasks.length && d.tasks.length <= 3));
  }
  let calls = 0;
  const result = await generateInterviewReport(input, verified, async () => JSON.stringify({
    ...report(),preparationPlan: ++calls === 1 ? plan() : plan("Docker"),
  }));
  assert.equal(calls,2);
  assert.equal(result.preparationPlan[0].focus,"Docker");
});
test("no gaps still produces a seven-day revision and interview practice plan", async () => {
  const result = await generateInterviewReport(input, analysis, async (_,prompt,data)=>{
    assert.deepEqual(data, { resume: input.resume });
    return JSON.stringify(report());
  });
  assert.equal(result.preparationPlan.length,7);
  assert.deepEqual(result.skillGaps,[]);
});
test("preferred skills cannot be scheduled before required skills", async () => {
  const verified = {...analysis, skillAnalysis:"complete", skillGaps:[
    {skill:"Docker",priority:"required",reason:"Missing Docker."},
    {skill:"AWS",priority:"preferred",reason:"Optional AWS."},
  ]};
  let calls=0;
  const result=await generateInterviewReport(input,{...verified, preparationPlan:plan("AWS","Docker")},async ()=>JSON.stringify({
    ...report(),preparationPlan: ++calls===1 ? plan("AWS","Docker") : plan("Docker","AWS"),
  }));
  assert.equal(calls,2);
  assert.equal(result.preparationPlan[0].focus,"Docker");
});
test("project detection preserves order, groups duplicate names and excludes unverified projects", async () => {
  for (const count of [0,1,2,3,4,5,6]) {
    const names=Array.from({length:count},(_,i)=>"App "+i);
    const projects=names.map(name=>({name,excerpts:[name]}));
    if (count) projects.push({name:names[0].toUpperCase(),excerpts:[names[0]]});
    projects.push({name:"Invented",excerpts:["not present"]});
    const result=await generateInterviewReport({...input,resume:names.join(" ")},analysis,
      async ()=>JSON.stringify({...report(),projects}));
    assert.deepEqual(result.projects,names.map(name=>({name,skillGaps:[]})));
  }
});
test("brief quota pause retries only the affected request", async () => {
  let calls=0;
  const delays=[];
  const provider=withRateLimitRecovery(async ()=>{
    if(++calls===1) throw {status:429,headers:new Headers({"retry-after":"1"})};
    return JSON.stringify(report());
  },async ms=>{delays.push(ms)});
  const result=await generateInterviewReport(input,analysis,provider);
  assert.equal(calls,2);
  assert.deepEqual(delays,[1500]);
  assert.equal(result.matchScore,70);
});
test("a long rate limit stops without splitting", async ()=>{
  let calls=0;
  const run=withRateLimitRecovery(async ()=>{
    calls++;
    throw {status:429,headers:new Headers({"retry-after":"45"})};
  },async ()=>assert.fail("Should not wait"));
  await assert.rejects(generateInterviewReport(input,analysis,run),{stage:"interview_report",reason:"rate_limit",retryAfter:45});
  assert.equal(calls,1);
});
test("recover rejected extra fields locally and still validate the report", async () => {
  let calls=0;
  const run=withRateLimitRecovery(async ()=>{
    calls++;
    const data=report();
    data.technicalQuestions[0].type="extra";
    throw {status:400,error:{error:{code:"json_validate_failed",failed_generation:JSON.stringify(data)}}};
  });
  const result=await generateInterviewReport(input,analysis,run);
  assert.equal(calls,1);
  assert.deepEqual(result.technicalQuestions[0],report().technicalQuestions[0]);
});
test("rejected content with only five questions still requires a retry",async ()=>{
  let calls=0;
  const run=withRateLimitRecovery(async ()=>{
    if(++calls===1) throw {status:400,error:{error:{code:"json_validate_failed",failed_generation:JSON.stringify(report(5,10))}}};
    return JSON.stringify(report());
  });
  const result=await generateInterviewReport(input,analysis,run);
  assert.equal(calls,2);
  assert.equal(result.technicalQuestions.length,10);
});
test("the same report cannot wait indefinitely or send more calls after exhausting its budget", async () => {
  const delays = [];
  let calls = 0;
  const run = withRateLimitRecovery(async () => {
    calls++;
    if (calls === 2) return "ok";
    throw { status: 429, headers: new Headers({ "retry-after": "15" }) };
  }, async ms => { delays.push(ms); });
  assert.equal(await run("interview_report"), "ok");
  await assert.rejects(run("skill_evidence"), { reason: "rate_limit", retryAfter: 15 });
  await assert.rejects(run("interview_report"), { reason: "rate_limit" });
  assert.equal(calls, 4);
  assert.deepEqual(delays, [15500, 15500]);
});

test("Groq fractional TPM delay works without a header and never undercuts a longer header", async () => {
  const delays = [];
  const calls = [];
  const run = withRateLimitRecovery(async stage => {
    calls.push(stage);
    if (calls.length % 2 === 0) return "ok";
    throw {
      status: 429,
      headers: new Headers(calls.length === 1 ? {} : { "retry-after": "30" }),
      error: { error: {
        code: "rate_limit_exceeded",
        message: "Rate limit reached on tokens per minute (TPM): Limit 8000, Used 7104, Requested 2505. Please try again in 12.067499999s.",
      } },
    };
  }, async ms => { delays.push(ms); });
  assert.equal(await run("interview_report"), "ok");
  assert.equal(await run("interview_report"), "ok");
  assert.equal(await run("interview_report"), "ok");
  await assert.rejects(run("interview_report"), { reason: "rate_limit", tokensPerMinute: true });
  assert.deepEqual(delays, [13500, 30500, 30500]);
  assert.equal(calls.length, 7);
});

test("transient upstream failures get one retry, permanent errors get none", async () => {
  for (const status of [400, 401, 500, 502, 503, 504]) {
    let calls = 0;
    const delays = [];
    const run = withRateLimitRecovery(async () => {
      calls++;
      throw { status };
    }, async ms => delays.push(ms));
    await assert.rejects(run("interview_report"), { status });
    assert.equal(calls, status >= 500 ? 2 : 1);
    assert.equal(delays.length, calls - 1);
  }
});

test("repair only a missing gap without losing valid questions or projects", async () => {
  const verified = {...analysis, skillAnalysis:"complete", skillGaps:[
    {skill:"Docker", priority:"required", reason:"Missing Docker."},
    {skill:"AWS", priority:"preferred", reason:"Optional AWS."},
  ]};
  const initial = { ...report(), preparationPlan: plan("Docker"),
    projects:[{name:"Planner", excerpts:["Sample"]}] };
  const requests = [];
  const result = await generateInterviewReport(input, verified, async (_, prompt, data, schema) => {
    requests.push(Object.keys(schema.shape));
    if (requests.length === 1) {
      assert.equal(data.resume, input.resume);
      assert.equal("jobDescription" in data, false);
      return JSON.stringify(initial);
    }
    assert.equal("jobDescription" in data, false);
    assert.deepEqual(data.skillGaps.map(gap => gap.day), [1, 2]);
    assert.match(prompt, /verbatim/);
    // Even a stray broken question section in the retry must not replace valid work.
    return JSON.stringify({ preparationPlan: plan("Docker", "AWS"), technicalQuestions: [] });
  });
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1], ["preparationPlan"]);
  assert.deepEqual(result.technicalQuestions, initial.technicalQuestions);
  assert.deepEqual(result.behavioralQuestions, initial.behavioralQuestions);
  assert.equal(result.projects[0].name, "Planner");
  assert.equal(result.preparationPlan[1].focus, "AWS");
});

test("repair a duplicate across sections and a blank answer with two new questions", async () => {
  const initial = report();
  initial.technicalQuestions[2].answer = " ";
  initial.behavioralQuestions[4].question = "TECHNICAL 0?";
  let calls = 0;
  const result = await generateInterviewReport(input, analysis, async (_, prompt, data, schema) => {
    if (++calls === 1) return JSON.stringify(initial);
    assert.deepEqual(Object.keys(schema.shape).sort(), ["behavioralQuestions", "technicalQuestions"]);
    assert.match(prompt, /exactly 1 new technical/);
    assert.equal(data.existingQuestions.length, 18);
    return JSON.stringify({technicalQuestions: rows("Replacement T",1), behavioralQuestions: rows("Replacement B",1)});
  });
  assert.equal(calls, 2);
  assert.equal(result.technicalQuestions.length, 10);
  assert.equal(result.behavioralQuestions.length, 10);
  assert.equal(result.preparationPlan.length, 7);
  assert.equal(result.matchScore, 70);
});

test("a shuffled but complete plan needs no retry", async () => {
  let calls = 0;
  const verified = {...analysis, skillGaps:[{skill:"Docker", priority:"required"}]};
  const result = await generateInterviewReport(input, verified, async () => {
    calls++;
    return JSON.stringify({...report(), preparationPlan:plan("Docker").reverse()});
  });
  assert.equal(calls, 1);
  assert.deepEqual(result.preparationPlan, plan("Docker"));
});

test("invalid score repair never invents a score or starts questions", async () => {
  let calls = 0;
  await assert.rejects(generateInterviewReport(input, {...analysis, matchScore:150}, async (name, _, data, schema) => {
    calls++;
    assert.equal(name, "input_validation");
    assert.deepEqual(Object.keys(schema.shape), ["matchScore"]);
    return JSON.stringify({matchScore:150});
  }), {stage:"input_validation", reason:"invalid_output", detail:"invalid_score"});
  assert.equal(calls,1);
});

test("gap names outside the technology list are excluded and long answers stop at three sentences", async () => {
  const verified = {...analysis, skillGaps:[{skill:"contract drafting",priority:"required"}]};
  const initial = {...report(),preparationPlan:plan("contract drafting")};
  initial.technicalQuestions[0].question = "How do you approach contract drafting?";
  initial.technicalQuestions[1].answer = "First sentence. Second sentence. Third sentence. Fourth sentence.";
  let calls = 0;
  const result = await generateInterviewReport(input, verified, async (_,prompt,data) => {
    if (++calls === 1) return JSON.stringify(initial);
    assert.equal("skillGaps" in data,false);
    return JSON.stringify({technicalQuestions:rows("Reviewed",1)});
  });
  assert.equal(calls,2);
  assert.equal(result.technicalQuestions[0].answer, "First sentence. Second sentence. Third sentence.");
  assert.doesNotMatch(JSON.stringify(result.technicalQuestions),/contract drafting/i);
});
