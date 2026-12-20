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
    let calls = 0;
    const gap = { skill: "Testing", level: "listed", evidence: "Skills: Testing", source: "resume", jobQuote: "Testing required", priority: "required", severity: "high", action: "Write a component test." };
    const projects = [{ name: "Planner", skillGaps: [gap] }, { name: "Weather app", skillGaps: [] }];
    const extraRequests = [];
    const signed = true;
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
        assert.match(request.postData() ?? "", /https:\/\/github\.com\/student\/planner/);
        const questions = (kind) => Array.from({ length: 10 }, (_, i) => ({
          question: kind + " question " + (i + 1), intention: "Reason", answer: "Example",
        }));
        const practice = {
          technicalQuestions: questions("Technical"),
          behavioralQuestions: questions("Behavioral"),
          skillGaps: [], preparationPlan: [],
        };
        calls++;
        if (calls === 1) return reply({ message: "Temporarily unavailable" }, 503);
        practice.technicalQuestions[0].codeSource = {
          repository: "student/planner", commit: "a".repeat(40), path: "src/controllers/tasks.ts",
          startLine: 1, endLine: 4,
        };
        return reply({ id: "combined", matchScore: 71, ...practice, skillAnalysis: "complete",
          codeAnalysis: { repositories: [{ repository: "student/planner", status: "cached" }], retrievedChunks: 1, usedChunks: 1 },
          skillGaps: [gap, { skill: "SQL", severity: "low" }], projects }, 201);
      }
      extraRequests.push(url);
      return reply({}, 404);
    });
    await page.goto(base + "/interview");
    await page.locator("textarea").waitFor();
    assert.equal(await page.getByRole("radio").count(), 0);
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "student.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 synthetic"),
      });
    await page.locator("textarea").fill("React developer");
    await page.getByPlaceholder("https://github.com/owner/project").fill("https://github.com/student/planner");
    await page.getByLabel("Generate interview report").click();
    await page.getByText("Temporarily unavailable").waitFor();
    await page.getByText("student.pdf").waitFor();
    assert.equal(await page.locator("textarea").inputValue(), "React developer");
    assert.equal(await page.getByPlaceholder("https://github.com/owner/project").inputValue(), "https://github.com/student/planner");
    assert.equal(calls, 1);
    await page.getByRole("button", { name: "Retry report" }).click();
    const filter = page.getByLabel("Skill gaps for");
    await filter.waitFor();
    await page.getByText(/Existing index reused/).waitFor();
    await page.getByText("Technical question 1", { exact: true }).click();
    const source = page.getByRole("link", {name: "student/planner/src/controllers/tasks.ts:1"});
    await source.waitFor();
    assert.equal(await source.getAttribute("href"), "https://github.com/student/planner/blob/" + "a".repeat(40) + "/src/controllers/tasks.ts#L1-L4");
    assert.equal(await page.locator(".cv-gap").count(), 2);
    await filter.selectOption("Planner");
    assert.equal(await page.locator(".cv-gap").count(), 1);
    await page.getByText("Listed without an example").waitFor();
    await page.getByText(/Testing required/).waitFor();
    await page.getByText(/Skills: Testing/).waitFor();
    await page.getByText(gap.action, { exact: false }).waitFor();
    await filter.selectOption("Weather app");
    await page.getByText(/No relevant gaps/).waitFor();
    await filter.selectOption({ label: "Full resume" });
    assert.equal(await page.locator(".cv-gap").count(), 2);
    assert.equal(await page.locator(".cv-results .cv-card > details:not(.cv-gap)").count(), 20);
    assert.deepEqual(extraRequests, []);
    assert.equal(calls, 2);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
