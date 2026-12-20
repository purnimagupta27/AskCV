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
    const gap = { skill: "Testing", reason: "The job calls for Testing, but your resume gives no example of checking how the API responds to invalid input." };
    const projectGap = { skill: "Testing", reason: "The job calls for Testing, but this project description gives no example of checking how the API responds to invalid input." };
    const projects = [{ name: "Planner", skillGaps: [projectGap] }, { name: "Weather app", skillGaps: [] }];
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
        return reply({ id: "combined", matchScore: 71, ...practice, skillAnalysis: "complete",
          skillGaps: [gap, { skill: "WordPress", reason: "The job asks for WordPress experience, but your resume doesn't mention it." }], projects }, 201);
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
    const posting = "Frontend developer. Build React forms. Testing and WordPress required.";
    await page.getByPlaceholder("Paste the company's job description here").fill(posting);
    await page.getByLabel("Generate interview report").click();
    await page.getByText("Temporarily unavailable").waitFor();
    await page.getByText("student.pdf").waitFor();
    assert.equal(await page.locator("textarea").inputValue(), posting);
    assert.equal(calls, 1);
    await page.getByRole("button", { name: "Retry report" }).click();
    const filter = page.getByLabel("Skill gaps for");
    await filter.waitFor();
    await page.getByRole("heading", { name: "Missing technical skills" }).waitFor();
    assert.equal(await page.locator(".cv-gap").count(), 2);
    assert.equal(await page.locator(".cv-gap").first().innerText(), gap.reason);
    assert.equal(await page.locator(".cv-gap").first().evaluate(el => getComputedStyle(el).listStyleType), "disc");
    assert.equal(await page.locator(".cv-gap strong").last().innerText(), "WordPress");
    assert.equal(await page.locator(".cv-gap").last().innerText(), "The job asks for WordPress experience, but your resume doesn't mention it.");
    assert.equal(await page.locator(".cv-gap details, .cv-gap summary").count(), 0);
    assert.equal(await page.getByText(/What to practice|What is missing|Resume evidence|High priority/).count(), 0);
    const tailor = page.getByRole("button", { name: "Tailor my resume" });
    await tailor.click();
    await page.getByText(/Resume tailoring is coming soon/).waitFor();
    assert.equal(await tailor.getAttribute("aria-expanded"), "true");
    await tailor.click();
    assert.equal(await tailor.getAttribute("aria-expanded"), "false");
    assert.equal(calls, 2);
    await filter.selectOption("Planner");
    assert.equal(await page.locator(".cv-gap").count(), 1);
    assert.equal(await page.locator(".cv-gap").innerText(), projectGap.reason);
    await filter.selectOption("Weather app");
    await page.getByText("No missing technical skills found.").waitFor();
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
