import test from "node:test";
import assert from "node:assert/strict";
import { discover } from "../src/services/project-extraction.ts";
test("read all pages, group links and retain distinct projects", async () => {
  const pages = [
    "Weather app React",
    "https://github.com/me/web https://github.com/me/api",
    "Todo app https://github.com/me/web",
  ];
  const input = {
    pages,
    resumeText: pages.join(" "),
    jobDescription: "React developer",
    selfDescription: "",
  };
  const fake = async () =>
    JSON.stringify({
      matchScore: 70,
      requirements: [
        { quote: "React", required: true },
        { quote: "Rust", required: true },
      ],
      projects: [
        {
          name: "Weather",
          quotes: [pages[0], pages[1]],
          contribution: "",
          repos: ["me/web", "me/api", "me/fake"],
        },
        { name: "Todo", quotes: [pages[2]], contribution: "", repos: ["me/web"] },
      ],
    });
  const r = await discover(input, fake);
  assert.equal(r.projects.length, 2);
  assert.deepEqual(r.projects[0].resumeRefs, ["p1", "p2"]);
  assert.equal(r.projects[0].sources.length, 2);
  assert.equal(r.requirements.length, 1);
  const empty = await discover(input, async () =>
    JSON.stringify({ matchScore: 0, requirements: [], projects: [] }),
  );
  assert.equal(empty.projects.length, 0);
});

test("keep candidate context and job target, separate overlapping claims", async () => {
  const jobDescription = "Frontend intern with React";
  const selfDescription = "I built the filter UI";
  const data = {
    pages: ["Planner built with React", "Second app built with React"],
    resumeText: "Planner built with React",
    jobDescription,
    selfDescription,
  };
  const out = await discover(data, async () =>
    JSON.stringify({
      matchScore: 70,
      requirements: [],
      projects: [
        {
          name: "Planner",
          quotes: ["Planner built with React"],
          repos: [],
          contribution: selfDescription,
        },
        {
          name: "Second app",
          quotes: ["Second app built with React"],
          repos: [],
          contribution: "Made up",
        },
      ],
    }),
  );
  assert.equal(out.projects[0].contribution, selfDescription);
  assert.equal(out.projects[1].contribution, "");
  assert.equal(out.target, jobDescription);
});
test("preserve folder scope in a shared GitHub repository", async () => {
  const pages = [
    "One https://github.com/org/repo/tree/main/apps/a",
    "Two https://github.com/org/repo/tree/main/apps/b",
  ];
  const r = await discover(
    {
      pages,
      resumeText: pages.join(" "),
      selfDescription: "",
      jobDescription: "Frontend developer",
    },
    async () =>
      JSON.stringify({
        matchScore: 80,
        requirements: [],
        projects: pages.map((p, i) => ({
          name: String(i),
          contribution: "",
          repos: ["org/repo"],
          quotes: [p],
        })),
      }),
  );
  assert.deepEqual(
    r.projects.map((p) => p.sources[0].folder),
    ["apps/a", "apps/b"],
  );
});
