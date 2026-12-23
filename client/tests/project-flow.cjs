// Run after building the client, with playwright installed and Chrome available.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const base = "http://localhost:5173";

async function checkSamplePlayback(page) {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(base);
  const story = page.locator("#sample-pages");
  const play = story.getByRole("button", { name: "Play sample report" });
  const pause = story.getByRole("button", { name: "Pause sample report" });
  const timer = story.locator('[aria-hidden="true"] > span > span');
  const state = (value) => page.locator(`#sample-pages[data-playing="${value}"]`).waitFor();
  await state(false);
  await story.evaluate(el => el.scrollIntoView({ behavior: "instant" }));
  await state(true);
  const preview = story.getByRole("article");
  const bounds = await preview.boundingBox();
  await page.touchscreen.tap(bounds.x + bounds.width - 24, bounds.y + 12);
  await story.getByRole("button", { name: "Behavioral", pressed: true }).waitFor();
  await state(true);
  await page.touchscreen.tap(bounds.x + 24, bounds.y + 12);
  await story.getByRole("button", { name: "Technical", pressed: true }).waitFor();
  await state(true);
  assert.equal(await pause.innerText(), "");
  assert.equal(await pause.locator("svg").count(), 1);
  assert.equal(await timer.evaluate(el => el.getAnimations()[0].effect.getTiming().duration), 6000);
  await pause.click();
  await state(false);
  assert.equal(await play.innerText(), "");
  const elapsed = await timer.evaluate(el => el.getAnimations()[0].currentTime);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await story.evaluate(el => el.scrollIntoView({ behavior: "instant" }));
  await play.click();
  await state(true);
  assert.ok(await timer.evaluate(el => el.getAnimations()[0].currentTime) >= elapsed);
  const height = (await story.boundingBox()).height;
  for (const label of ["Behavioral", "Skill gaps", "Prep plan", "Technical"]) {
    // Finish the real CSS animation without waiting for each chapter.
    await timer.evaluate(el => el.getAnimations()[0].finish());
    await story.getByRole("button", { name: label, pressed: true }).waitFor();
    assert.doesNotMatch(await story.innerText(), /page \d+ of \d+/i);
    assert.equal((await story.boundingBox()).height, height);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await state(false);
  await story.evaluate(el => el.scrollIntoView({ behavior: "instant" }));
  await state(true);
  await story.getByRole("button", { name: "Technical", exact: true }).first().click();
  await play.waitFor();
  await play.click();
  await story.locator("summary").nth(1).click();
  await play.waitFor();
  await story.getByRole("button", { name: "View sample full screen" }).click();
  const viewer = page.getByRole("dialog");
  const fill = viewer.locator("header [aria-hidden=true] > span > span");
  const rows = viewer.locator("article details");
  const tabs = viewer.getByRole("group", { name: "Report chapters" });
  const active = label => tabs.getByRole("button", { name: label, pressed: true }).waitFor();
  await active("Technical");
  assert.equal(await rows.count(), 10);
  assert.equal(await viewer.locator("header [data-complete]").count(), 4);
  assert.equal(await fill.evaluate(el => el.getAnimations()[0].effect.getTiming().duration), 6000);
  await fill.evaluate(el => el.getAnimations()[0].finish());
  await active("Behavioral");
  assert.equal(await rows.count(), 10);
  await page.touchscreen.tap(385, 340);
  await active("Skill gaps");
  assert.equal(await viewer.getAttribute("data-playing"), "true");
  await viewer.getByRole("button", { name: "Pause report" }).click();
  await page.touchscreen.tap(5, 340);
  await active("Behavioral");
  assert.equal(await viewer.getAttribute("data-playing"), "false");
  assert.equal(await viewer.locator("article").getAttribute("data-backward"), "true");
  await page.setViewportSize({ width: 1360, height: 844 });
  await page.mouse.click(1310, 430);
  await page.mouse.click(1310, 430);
  await active("Prep plan");
  assert.equal(await rows.count(), 7);
  await page.mouse.click(40, 430);
  await active("Skill gaps");
  await tabs.getByRole("button", { name: "Technical" }).click();
  await viewer.getByRole("button", { name: "Play report" }).click();
  await rows.nth(1).locator("summary").click();
  await viewer.getByRole("button", { name: "Play report" }).waitFor();
  await rows.nth(1).getByText("Sample answer").click();
  assert.equal(await viewer.locator("details[open]").count(), 1);
  await active("Technical");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");
  await viewer.waitFor({ state: "detached" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await play.waitFor({ state: "detached" });
  assert.equal(await timer.count(), 0);
}

async function checkSampleReport(page) {
  const sample = page.locator("#sample");
  const report = sample.getByRole("article");
  const chapters = sample.getByRole("group", { name: "Report chapters" });
  const labels = ["Technical", "Behavioral", "Skill gaps", "Prep plan"];
  const palette = buttons => buttons.evaluateAll(els => els.map(el => getComputedStyle(el).backgroundColor));
  for (const width of [1360, 375]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(base);
    await page.getByRole("button", { name: "View sample report" }).click();
    const viewer = page.getByRole("dialog");
    await viewer.getByRole("heading", { name: "10 technical questions" }).waitFor();
    const colors = await palette(page.locator("#features a"));
    assert.deepEqual(await palette(viewer.getByRole("group", { name: "Report chapters" }).getByRole("button")), colors);
    assert.equal(await viewer.getByText(/Question \d+ of \d+/).count(), 0);
    assert.equal(await viewer.locator("details").count(), 10);
    assert.equal(await viewer.getByRole("button", { name: "Pause report" }).count(), 0);
    await viewer.locator("summary").last().click();
    await viewer.locator("details").last().getByText("Sample answer").waitFor();
    assert.equal(await viewer.locator("details[open]").count(), 1);
    assert.ok(await viewer.evaluate(el => el.scrollWidth === el.clientWidth));
    await viewer.getByRole("button", { name: "Use dark theme" }).click();
    await viewer.getByRole("button", { name: "Use light theme" }).waitFor();
    await viewer.getByRole("button", { name: "Close report viewer" }).click();
    await page.locator("#features a").first().click();
    assert.doesNotMatch(await sample.innerText(), /2 projects|both projects|Weather app/i);
    assert.equal(await sample.getByRole("meter").getAttribute("value"), "82");
    assert.ok(await sample.getByRole("button", { name: "Back" }).isDisabled());
    for (const [index, label] of labels.entries()) {
      const selected = chapters.getByRole("button", { name: label, pressed: true });
      await selected.waitFor();
      assert.deepEqual(await palette(chapters.getByRole("button")), colors);
      assert.notEqual(await selected.evaluate(el => getComputedStyle(el).boxShadow), "none");
      assert.ok(await sample.evaluate(el => el.scrollWidth <= el.clientWidth));
      const rows = report.locator("details");
      if (index === 2) {
        assert.equal(await report.locator("strong").count(), 3);
      } else if (index === 3) {
        assert.equal(await rows.count(), 7);
        await rows.nth(1).locator("summary").click();
        assert.ok(await rows.nth(1).locator("ul").isVisible());
      } else {
        assert.equal(await rows.count(), 10);
        assert.match(await rows.first().innerText(), /^01/);
        await rows.last().locator("summary").click();
        assert.ok(await rows.last().getByText("Sample answer").isVisible());
      }
      await sample.getByRole("button", { name: labels[index + 1] ?? "Start over" }).last().click();
    }
    await chapters.getByRole("button", { name: "Technical", pressed: true }).waitFor();
    await page.locator("#features a").last().click();
    await report.getByRole("heading", { name: "7-day preparation plan" }).waitFor();
    await sample.getByRole("button", { name: "Back" }).click();
    await report.getByRole("heading", { name: "3 skills missing from the resume" }).waitFor();
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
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
    const projects = [{ name: "Planner", skillGaps: [] }, { name: "Weather app", skillGaps: [] }];
    const extraRequests = [];
    const records = new Map();
    let failSave = true;
    let signed = false;
    let photo = null;
    await page.route("https://example.com/photo", r => r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="20"/></svg>',
    }));
    await page.route("https://example.com/broken", r => r.abort());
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
            "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
            "access-control-allow-headers": "content-type",
          },
        });
      if (request.method() === "OPTIONS") return reply({});
      if (url.endsWith("/sign-out")) {
        signed = false;
        return reply({ success: true });
      }
      if (url.includes("/auth/"))
        return reply(
          signed
            ? {
                user: { id: "1", email: "test@example.com", name: "Test", image: photo },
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
          skillGaps: [], preparationPlan: Array.from({length:7}, (_,i)=>({day:i+1, focus:"Practice "+(i+1), tasks:["Review"]})),
        };
        assert.deepEqual([...request.postData().matchAll(/\bname="([^"]+)"/g)].map(match=>match[1]).sort(), ["jobDescription","resume"]);
        calls++;
        if (calls === 1) return reply({ errors: { resume: "Check the PDF contents." } }, 400);
        if (calls === 2) return reply({ message: "Temporarily unavailable" }, 502);
        const report = { id: String(calls), matchScore: calls === 3 ? 71 : 83, ...practice, skillAnalysis: "complete",
          skillGaps: [gap, { skill: "WordPress", reason: "The job asks for WordPress experience, but your resume doesn't mention it." }], projects };
        records.set(report.id,{ ...report, isSaved:false, createdAt:new Date().toISOString() });
        return reply(report, 201);
      }
      if (url.startsWith("/api/interview/reports")) {
        const id = url.split("/")[4];
        if (!id) {
          const q = new URL(request.url()).searchParams.get("q") || "";
          const items = Array.from(records.values()).reverse().filter(row => row.isSaved &&
            (row.title + row.targetRole).toLowerCase().includes(q.toLowerCase()));
          return reply({items, next:null});
        }
        const row = records.get(id);
        if (!row) return reply({message:"Report not found."},404);
        if (request.method() === "PUT" && failSave) {
          failSave = false;
          return reply({message:"Saving failed. Try again."},500);
        }
        if (["PUT","PATCH"].includes(request.method())) Object.assign(row,request.postDataJSON(),{isSaved:true});
        if (request.method() === "DELETE") row.isSaved=false;
        return reply(row);
      }
      extraRequests.push(url);
      return reply({}, 404);
    });
    await checkSamplePlayback(page);
    await checkSampleReport(page);
    assert.equal(calls, 0);
    const popup = page.getByRole("alertdialog");
    const close = popup.getByRole("button", { name: "Close" });
    await page.goto(base + "/?error=access_denied&error_description=cancelled");
    await popup.getByText("Google sign-in didn't finish").waitFor();
    await close.click();
    await page.waitForURL(base + "/");
    const logo = page.locator("header").getByRole("link", {name:"AskCV.",exact:true});
    await logo.click();
    assert.equal(new URL(page.url()).pathname, "/");
    signed = true;
    const account = page.getByRole("button", { name: "Account menu" });
    const signOut = page.getByRole("button", { name: "Sign out", exact: true });
    await page.goto(base + "/");
    await account.getByText("T", {exact:true}).or(account.filter({hasText:"T"})).first().waitFor();
    assert.equal(await signOut.count(), 0);
    assert.equal(Math.round((await account.boundingBox()).width), 36);
    await account.click();
    await page.getByText("test@example.com", {exact:true}).waitFor();
    await page.getByText("Test", {exact:true}).waitFor();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    assert.equal(await account.getAttribute("aria-expanded"), "false");
    assert.ok(await account.evaluate(el => el === document.activeElement));
    await logo.click();
    await page.waitForURL(base + "/interview");
    await page.getByRole("link",{name:"My Reports",exact:true}).click();
    await page.waitForURL(base + "/interview/reports");
    await logo.click();
    await page.waitForURL(base + "/interview");
    photo = "https://example.com/photo";
    await page.goto(base + "/interview");
    await page.locator("textarea").waitFor();
    await account.locator("img").evaluate(img => img.decode());
    await account.click();
    await signOut.waitFor();
    await page.locator("textarea").click();
    await signOut.waitFor({state:"hidden"});
    const featureIcons = page.getByRole("list", { name: "Included in your report" }).locator("svg");
    assert.deepEqual(await featureIcons.evaluateAll(icons => icons.map(icon => {
      const style = getComputedStyle(icon);
      return [style.backgroundColor, style.color];
    })), [
      ["rgb(196, 154, 245)", "rgb(17, 17, 17)"],
      ["rgb(242, 250, 145)", "rgb(17, 17, 17)"],
      ["rgb(101, 203, 165)", "rgb(17, 17, 17)"],
      ["rgb(17, 17, 17)", "rgb(255, 255, 255)"],
    ]);
    assert.equal(await page.getByRole("radio").count(), 0);
    const upload = page.getByRole("button", { name: "Upload resume" });
    await page.getByLabel("Generate interview report").click();
    await popup.getByText("Upload your resume as a PDF.").waitFor();
    await popup.getByText("Paste the job requirements and responsibilities.").waitFor();
    assert.equal(await popup.count(), 1);
    assert.equal(await page.locator("form").getByText("Upload your resume as a PDF.").count(), 0);
    await page.keyboard.press("Escape");
    await popup.waitFor({ state: "detached" });
    assert.ok(await page.locator("textarea").evaluate(el => el === document.activeElement));
    assert.equal(calls, 0);
    const choosing = page.waitForEvent("filechooser");
    await upload.click();
    await (await choosing).setFiles({
      name: "empty.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.alloc(0),
    });
    await popup.getByText("Choose a non-empty PDF up to 5 MB.").waitFor();
    await close.click();
    assert.ok(await upload.evaluate(el => el === document.activeElement));
    await page.locator("textarea").evaluate(field => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(["%PDF-1.4 synthetic"], "resume-" + "long".repeat(30) + ".pdf", { type: "application/pdf" }));
      field.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true }));
    });
    await page.getByRole("button", { name: /Replace resume/ }).waitFor();
    assert.equal(await popup.count(), 0);
    const originalSize = page.viewportSize();
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflow at ${width}px`);
    }
    await page.setViewportSize(originalSize);
    await page.getByRole("button", { name: "Remove resume" }).click();
    await upload.waitFor();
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
    await popup.getByText("Check the PDF contents.").waitFor();
    assert.equal(await popup.getByRole("button", { name: "Retry report" }).count(), 0);
    await page.mouse.click(5, 5);
    await popup.waitFor({ state: "detached" });
    await page.getByText("student.pdf").waitFor();
    assert.equal(await page.locator("textarea").inputValue(), posting);
    assert.equal(calls, 1);
    await page.getByLabel("Generate interview report").click();
    await popup.getByText("Temporarily unavailable").waitFor();
    await popup.getByRole("button", { name: "Retry report" }).click();
    const viewer = page.getByRole("dialog", { name: "Your interview report" });
    const tabs = viewer.getByRole("group", { name: "Report chapters" });
    const rows = viewer.locator("details");
    await viewer.getByRole("heading", { name: "10 technical questions" }).waitFor();
    assert.equal(await rows.count(), 10);
    await rows.first().getByText("Example", { exact: false }).waitFor();
    await rows.last().locator("summary").click();
    await rows.last().getByText("Sample answer").waitFor();
    await page.keyboard.press("ArrowRight");
    await viewer.getByRole("heading", { name: "10 behavioral questions" }).waitFor();
    assert.equal(await rows.count(), 10);
    assert.match(await rows.last().innerText(), /Behavioral question 10/);
    await viewer.locator("footer").getByRole("button", { name: "Skill gaps" }).click();
    await viewer.getByText(gap.reason, { exact: false }).waitFor();
    await viewer.getByText("WordPress", { exact: true }).waitFor();
    await page.keyboard.press("ArrowLeft");
    await viewer.getByRole("heading", { name: "10 behavioral questions" }).waitFor();
    await tabs.getByRole("button", { name: "Prep plan" }).click();
    await viewer.getByRole("heading", { name: "7-day preparation plan" }).waitFor();
    assert.equal(await rows.count(), 7);
    await rows.last().locator("summary").click();
    await rows.last().getByText("Review").waitFor();
    assert.equal(await page.locator(".cv-results").count(),0);
    assert.equal(await page.getByText(/Tailor my resume|View full screen/).count(),0);
    assert.equal(calls, 3);
    for (const width of [320,390,1440]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await viewer.evaluate(el => el.scrollWidth <= el.clientWidth));
      const save = viewer.getByRole("button",{name:"Save Report"});
      assert.equal(await save.innerText(),width > 600 ? "Save Report" : "Save");
    }
    await page.setViewportSize(originalSize);
    const button = name => page.getByRole("button",{name,exact:true});
    const link = name => page.getByRole("link",{name,exact:true});
    const saveDialog = page.getByRole("dialog",{name:"Save to My Reports"});
    await button("Save Report").click();
    await saveDialog.getByLabel("Target role").fill("Frontend Developer");
    await saveDialog.getByLabel("Report title").fill("First application");
    await saveDialog.getByRole("button",{name:"Save Report"}).click();
    await saveDialog.getByRole("alert").waitFor();
    await saveDialog.getByRole("button",{name:"Save Report"}).click();
    await saveDialog.waitFor({state:"detached"});
    await viewer.getByRole("button",{name:"Saved"}).waitFor();
    await viewer.getByRole("button",{name:"Done"}).click();
    await page.waitForURL(base+"/interview");
    await page.locator("input[type=file]").setInputFiles({
      name:"candidate.pdf", mimeType:"application/pdf", buffer:Buffer.from("%PDF-1.4 synthetic"),
    });
    await page.locator("textarea").fill("Role: Legal Assistant\nReview contracts.");
    await page.getByLabel("Generate interview report").click();
    await viewer.getByRole("button",{name:"Save Report"}).click();
    assert.equal(await saveDialog.getByLabel("Target role").inputValue(),"Legal Assistant");
    await saveDialog.getByRole("button",{name:"Save Report"}).click();
    await viewer.getByRole("button",{name:"Saved"}).waitFor();
    await page.reload();
    await viewer.getByText("83/100").waitFor();
    await page.keyboard.press("Escape");
    await page.waitForURL(base+"/interview/reports");
    const cards = page.locator("main article");
    await cards.nth(1).waitFor();
    assert.deepEqual(await cards.locator("h2").allTextContents(),["Legal Assistant","First application"]);
    for (const width of [320,390,1440]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    }
    await cards.nth(1).getByRole("link").click();
    await viewer.getByText("71/100").waitFor();
    assert.ok(await viewer.getByRole("button",{name:"Saved"}).isDisabled());
    await page.reload();
    await viewer.getByRole("heading",{name:"10 technical questions"}).waitFor();
    assert.equal(await page.locator(".cv-results").count(),0);
    await viewer.getByRole("button",{name:"Close report viewer"}).click();
    await cards.nth(1).waitFor();
    signed = false;
    await page.goto(base+"/interview/reports");
    await page.waitForURL(base+"/");
    signed = true;
    await page.goto(base+"/interview");
    await link("My Reports").click();
    await cards.nth(1).waitFor();
    await button("Actions for First application").click();
    await button("Rename").click();
    await page.getByLabel("Report title").fill("React internship");
    await button("Save changes").click();
    await page.getByText("React internship").waitFor();
    const search = page.getByRole("searchbox");
    await search.fill("frontend");
    await cards.nth(1).waitFor({state:"detached"});
    await button("Actions for React internship").click();
    await button("Remove from Saved").click();
    await page.getByText("No matching reports").waitFor();
    await button("Undo").click();
    await page.getByText("React internship").waitFor();
    await search.fill("");
    await cards.nth(1).waitFor();
    assert.equal(calls,4);
    assert.deepEqual(extraRequests, []);
    assert.equal(await popup.count(), 0);
    photo = "https://example.com/broken";
    await page.setViewportSize({width:320,height:844});
    await page.reload();
    await account.filter({hasText:"T"}).waitFor();
    await account.click();
    const bounds = await signOut.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320);
    await signOut.click();
    await page.waitForURL(base + "/");
    await page.getByRole("button", {name:"Log in",exact:true}).first().waitFor();
    assert.equal(signed, false);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
