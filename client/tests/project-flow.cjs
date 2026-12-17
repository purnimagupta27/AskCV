// Run after building the client, with playwright installed and Chrome available.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const base = "http://localhost:5173";
async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(4000);
    await page.route(base + "/**", (r) => {
      const file = new URL(r.request().url()).pathname;
      return r.fulfill({
        path: path.resolve("dist", file.includes(".") ? file.slice(1) : "index.html"),
      });
    });
    await page.route("https://fonts.googleapis.com/**", (r) => r.abort());
    const projects = ["Planner", "Weather app"].map((name, i) => ({
      name,
      id: String(i),
      status: "pending",
      mode: "code",
      sources: [{ repo: "sample/app", folder: "" }],
      consent: false,
      contribution: "",
      resumeRefs: ["p1"],
    }));
    const run = {
      runId: "demo",
      confirmed: false,
      projects,
      requirements: [],
      matchScore: 72,
      warnings: [],
    };
    const calls = [0, 0];
    let signed = true;
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/api/**", (r) => {
      const request = r.request(),
        url = new URL(request.url()).pathname;
      const reply = (json, status = 200) =>
        r.fulfill({
          json,
          status,
          headers: {
            "access-control-allow-origin": base,
            "access-control-allow-credentials": "true",
            "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
            "access-control-allow-headers": "content-type",
          },
        });
      if (request.method() === "OPTIONS") return reply({});
      if (url.includes("/auth/"))
        return reply(
          signed
            ? {
                user: { id: "1", email: "test@example.com", name: "Test" },
                session: { id: "1", userId: "1", expiresAt: "2099-01-01T00:00:00Z" },
              }
            : null,
        );
      if (url.endsWith("/generate")) {
        const questions = (kind) => Array.from({ length: 10 }, (_, i) => ({
          question: kind + " question " + (i + 1), intention: "Reason", answer: "Example",
        }));
        return reply(
          {
            id: "old",
            matchScore: 71,
            technicalQuestions: questions('Technical'),
            behavioralQuestions: questions('Behavioral'),
            skillGaps: [],
            preparationPlan: [],
          },
          201,
        );
      }
      if (url.endsWith("/projects")) {
        assert(request.postDataJSON().projects.every((p) => p.consent));
        run.confirmed = true;
      }
      if (url.endsWith("/report")) {
        const i = Number(url.split("/").at(-2));
        calls[i]++;
        if (i === 1 && calls[i] === 1) {
          projects[i].status = "failed";
          return reply({ message: "Retry" }, 502);
        }
        projects[i].status = "complete";
        const qs = (prefix) =>
          Array.from({ length: 10 }, (_, n) => ({
            id: prefix + (n + 1),
            question: projects[i].name + " " + prefix + (n + 1),
            intention: "Reason",
            answer: "Example",
            evidenceIds: ["R1"],
          }));
        projects[i].report = {
          projectId: String(i),
          technicalQuestions: qs("T"),
          behavioralQuestions: qs("B"),
          review: {
            coverage: "resume-only",
            limitations: ["No source"],
            evidence: [{ id: "R1", locator: "page 1", observation: "filters" }],
            gaps: [],
          },
          preparationPlan: Array.from({ length: 7 }, (_, n) => ({
            day: n + 1,
            focus: "Practice",
            tasks: ["Test"],
            questionIds: ["T2", "B2"],
            gapIds: [],
            successCheck: "Works",
          })),
        };
        return reply(projects[i].report, 201);
      }
      return reply(run);
    });
    await page.goto(base + "/interview");
    await page.getByLabel("Project reports").check();
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "student.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 synthetic"),
      });
    await page.locator("textarea").fill("React developer");
    await page.getByLabel("Generate interview report").click();
    await page.getByText("Review your projects", { exact: true }).waitFor();
    const submit = page.getByRole("button", { name: "Generate reports" });
    assert(await submit.isDisabled());
    await page.getByLabel("Allow public code review").check();
    await submit.click();
    await page.getByText("1 of 2 reports ready", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Retry Weather app" }).click();
    await page.getByText("2 of 2 reports ready", { exact: true }).waitFor();
    assert.deepEqual(calls, [1, 2]);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      await page.reload();
      await page.getByText("2 of 2 reports ready", { exact: true }).waitFor();
      for (const p of projects) {
        await page.getByRole("button", { name: p.name, exact: true }).click();
        assert.equal(await page.locator("details[name=technical]").count(), 10);
        await page
          .getByText(p.name + " T1", { exact: false })
          .first()
          .click();
        await page.getByRole("button", { name: "Behavioral", exact: true }).first().click();
        assert.equal(await page.locator("details[name=behavioral]").count(), 10);
        await page.getByRole("button", { name: "Skill gaps", exact: true }).first().click();
        await page.getByText(/No supported gaps/).waitFor();
        await page.getByRole("button", { name: "Prep plan", exact: true }).first().click();
        assert.equal(await page.locator("[data-practice-day]").count(), 7);
        await page.getByRole("button", { name: "B2", exact: true }).first().click();
        await page
          .locator("details[open] summary")
          .getByText(p.name + " B2", { exact: false })
          .first()
          .waitFor();
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
    }
    await page.goto(base + "/");
    for (const name of ["Weather app", "Task planner"]) {
      await page.getByRole("button", { name, exact: true }).click();
      assert.equal(await page.locator("#sample article details").count(), 10);
      await page.locator("#sample").getByText("Behavioral", { exact: true }).first().click();
      assert.equal(await page.locator("#sample article details").count(), 10);
      await page.locator("#sample").getByText("Prep plan", { exact: true }).first().click();
      assert.equal(await page.locator("#sample article details").count(), 7);
    }
    await page.goto(base + "/interview");
    await page.getByLabel("Combined report").check();
    assert(!(await page.locator("main").evaluate((el) => /[\uFFFD\x18]/.test(el.textContent))));
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "student.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 synthetic"),
      });
    await page.locator("textarea").fill("React developer");
    await page.getByLabel("Generate interview report").click();
    await page.waitForURL(base + "/interview/result");
    await page.getByText("71", { exact: true }).waitFor();
    for (const kind of ["Technical", "Behavioral"]) {
      const items = page.locator("summary").filter({ hasText: kind + " question " });
      assert.equal(await items.count(), 10);
      await items.last().click();
      assert.equal(await items.last().innerText(), kind + " question 10");
    }
    signed = false;
    await page.goto(base + "/interview/result/demo");
    await page.waitForURL(base + "/");
    assert.deepEqual(errors, []);
    console.log("Project flow passed");
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
