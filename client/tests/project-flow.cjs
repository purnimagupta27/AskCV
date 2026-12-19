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
    const opened = [];
    const projects = [{ name: "Planner", projectId: "planner" }, { name: "Weather app", projectId: "weather" }];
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
      if (url.endsWith("/generate") || url.endsWith("/practice")) {
        const questions = (kind) => Array.from({ length: 10 }, (_, i) => ({
          question: kind + " question " + (i + 1), intention: "Reason", answer: "Example",
        }));
        const practice = {
          technicalQuestions: questions("Technical"),
          behavioralQuestions: questions("Behavioral"),
          skillGaps: [], preparationPlan: [],
        };
        if (url.endsWith("/generate")) {
          calls++;
          return reply({ id: "combined", matchScore: 71, ...practice, projects }, 201);
        }
        const selected = projects.find(p => url === "/api/interview/combined/projects/" + p.projectId + "/practice");
        assert.ok(selected);
        assert.equal(request.method(), "POST");
        opened.push(selected.name);
        if (selected.projectId === "weather" && opened.length === 2) {
          return reply({ message: "Try again shortly." }, 429);
        }
        return reply({ ...practice, technicalQuestions: questions(selected.name) });
      }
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
    await page.getByLabel("Generate interview report").click();
    await page.getByText("2 projects found").waitFor();
    await page.getByText("Technical question 1", { exact: true }).waitFor();
    assert.deepEqual(opened, []);
    for (const name of ["Planner", "Weather app"]) {
      const summary = page.getByText(name, { exact: true });
      await summary.click();
      if (name === "Weather app") {
        await page.getByText("Try again shortly.").waitFor();
        await page.getByRole("button", { name: "Retry Weather app" }).click();
      }
      await page.getByText(name + " question 1", { exact: true }).click();
      await summary.click();
      await summary.click();
      await page.getByText(name + " question 1", { exact: true }).waitFor();
    }
    assert.deepEqual(opened, ["Planner", "Weather app", "Weather app"]);
    assert.equal(calls, 1);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
