import { check } from "k6";
import { SharedArray } from "k6/data";
import execution from "k6/execution";
import http from "k6/http";
import { Counter, Trend } from "k6/metrics";

const baseUrl = (__ENV.K6_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const userCount = Number(__ENV.REPORT_TEST_USERS ?? "1");
const sharedAccount = __ENV.REPORT_SHARED_ACCOUNT === "true";
const p95Limit = Number(__ENV.REPORT_P95_MS ?? "0");

if (!/^https?:\/\/[^/?#@]+$/i.test(baseUrl)) {
  throw new Error("K6_BASE_URL must be the API origin, such as http://localhost:3000.");
}
if (!Number.isInteger(userCount) || userCount < 1) {
  throw new Error("REPORT_TEST_USERS must be a positive integer.");
}
if (!Number.isFinite(p95Limit) || p95Limit < 0) {
  throw new Error("REPORT_P95_MS must be a nonnegative number.");
}

const users = new SharedArray("report test accounts", () => {
  const accounts = JSON.parse(open(__ENV.REPORT_TEST_DATA || "./report-users.local.json"));
  if (!Array.isArray(accounts) || accounts.length < (sharedAccount ? 1 : userCount)) {
    throw new Error("Provide a test account and input data for each virtual user.");
  }

  const selected = sharedAccount
    ? Array.from({ length: userCount }, () => accounts[0])
    : accounts.slice(0, userCount);
  return selected.map((account, index) => {
    const { cookie, resumePdf, jobDescription } = account ?? {};
    if (typeof cookie !== "string" || !cookie.trim() ||
        typeof resumePdf !== "string" || !/\.pdf$/i.test(resumePdf) ||
        typeof jobDescription !== "string" || !jobDescription.trim()) {
      throw new Error(`Account ${index + 1} needs cookie, resumePdf, and jobDescription values.`);
    }
    return { cookie, resumePdf, jobDescription };
  });
});

// Binary files stay in the init context. Each unique PDF is loaded once per VU.
const resumes = new Map();
for (const { resumePdf } of users) {
  if (!resumes.has(resumePdf)) {
    resumes.set(resumePdf, open(resumePdf, "b"));
  }
}

const completed = new Counter("reports_completed");
const generationTime = new Trend("report_generation_ms", true);

export const options = {
  scenarios: {
    generate_reports: {
      executor: "per-vu-iterations",
      vus: userCount,
      iterations: 1,
      maxDuration: "3m",
    },
  },
  thresholds: {
    checks: ["rate==1"],
    reports_completed: [`count==${userCount}`],
    ...(p95Limit > 0 ? { report_generation_ms: [`p(95)<${p95Limit}`] } : {}),
  },
};

function requestOptions(account, name, timeout = "15s") {
  return {
    headers: { Cookie: account.cookie },
    redirects: 0,
    timeout,
    tags: { name },
  };
}

function json(response) {
  try {
    return response.json();
  } catch {
    return null;
  }
}

export function setup() {
  const responses = http.batch(Array.from(users, (account) => ({
    method: "GET",
    url: baseUrl + "/api/me",
    params: requestOptions(account, "GET /api/me"),
  })));

  const ids = new Set();
  responses.forEach((response, index) => {
    const id = response.status === 200 && json(response)?.user?.id;
    if (typeof id !== "string" || !id) {
      throw new Error(`Account ${index + 1} could not authenticate (HTTP ${response.status}). Refresh its test session.`);
    }
    if (ids.has(id) && !sharedAccount) {
      throw new Error(`Account ${index + 1} uses a duplicate user. Supply a different account for each VU.`);
    }
    ids.add(id);
  });
}

export default function () {
  const index = execution.vu.idInTest - 1;
  const account = users[index];
  const filename = account.resumePdf.split(/[\\/]/).pop();
  const startedAt = Date.now();
  const response = http.post(baseUrl + "/api/interview/generate", {
    resume: http.file(resumes.get(account.resumePdf), filename, "application/pdf"),
    jobDescription: account.jobDescription,
  }, requestOptions(account, "POST /api/interview/generate", "120s"));
  const elapsed = Date.now() - startedAt;

  const report = response.status === 201 ? json(response) : null;
  const created = check(response, {
    "report was generated": () => typeof report?.id === "string" &&
      /^[a-f\d]{24}$/i.test(report.id) && Number.isFinite(report.matchScore),
  });
  if (!created) {
    console.error(`Account ${index + 1} report generation failed (HTTP ${response.status}).`);
    return;
  }

  completed.add(1);
  generationTime.add(elapsed);

  const url = baseUrl + "/api/interview/reports/" + report.id;
  const ownerResponse = http.get(url, requestOptions(account, "GET own report"));
  const savedReport = ownerResponse.status === 200 ? json(ownerResponse) : null;
  check(ownerResponse, {
    "owner can reopen the generated report": () => savedReport?.id === report.id &&
      savedReport.matchScore === report.matchScore,
    "reopened report has the generated questions": () =>
      ["technicalQuestions", "behavioralQuestions"].every((field) => {
        const questions = report[field];
        const savedQuestions = savedReport?.[field];
        return Array.isArray(questions) && questions.length > 0 &&
          Array.isArray(savedQuestions) && savedQuestions.length === questions.length &&
          questions.every(({ question, intention, answer }, i) =>
            savedQuestions[i]?.question === question &&
            savedQuestions[i].intention === intention &&
            savedQuestions[i].answer === answer);
      }),
  });

  if (userCount > 1 && !sharedAccount) {
    const peer = users[(index + 1) % userCount];
    const peerResponse = http.get(url, {
      ...requestOptions(peer, "GET report as another user"),
      responseCallback: http.expectedStatuses(404),
    });
    check(peerResponse, {
      "another account cannot open the report": (result) => result.status === 404,
    });
  }
}
