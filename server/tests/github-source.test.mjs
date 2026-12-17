import test from "node:test";
import assert from "node:assert/strict";
import { readSources } from "../src/services/github-source.ts";
test("source review checks approval, folder scope, immutable blobs and sensitive content", async () => {
  const p = {
    mode: "code",
    consent: true,
    sources: ["me/a", "me/b"].map((repo) => ({ repo, folder: "client" })),
  };
  const calls = [];
  const fake = async (url, options) => {
    calls.push(url);
    assert.equal(options.redirect, "error");
    assert(url.startsWith("https://api.github.com/repos/me/"));
    return Response.json(
      url.includes("commits?")
        ? [{ sha: "a".repeat(40) }]
        : url.includes("/trees/")
          ? {
              tree: [
                "client/src/App.tsx",
                "client/.env",
                "server/index.ts",
                "client/node_modules/x.ts",
                "client/README.md",
              ].map((path) => ({
                type: "blob",
                mode: "100644",
                path,
                sha: "b".repeat(40),
                size: 80,
              })),
            }
          : { content: Buffer.from('const token = "private"\nreturn 2').toString("base64") },
    );
  };
  await assert.rejects(readSources({ ...p, consent: false }, fake));
  await assert.rejects(readSources({ ...p, sources: [{ repo: "../bad", folder: "" }] }, fake));
  assert.deepEqual(await readSources({ ...p, mode: "resume-only" }, fake), []);
  assert.equal(calls.length, 0);
  const results = await readSources(p, fake);
  assert.equal(results.length, 2);
  assert.deepEqual(
    results[0].files.map((f) => f.path),
    ["client/src/App.tsx"],
  );
  assert(!JSON.stringify(results).includes("private"));
  await assert.rejects(readSources(p, async () => new Response("", { status: 404 })));
  await assert.rejects(
    readSources(p, async () => new Response("", { status: 429 })),
    { status: 429 },
  );
});

test("truncated source is disclosed", async () => {
  const [s] = await readSources(
    { mode: "code", consent: true, sources: [{ repo: "a/b", folder: "" }] },
    async (url) =>
      Response.json(
        url.includes("commits?")
          ? [{ sha: "a".repeat(40) }]
          : url.includes("trees")
            ? {
                tree: [
                  { type: "blob", path: "x.ts", sha: "a".repeat(40), size: 600, mode: "100644" },
                ],
              }
            : { content: Buffer.from("x ".repeat(250) + "guard()").toString("base64") },
      ),
  );
  assert(s.limitations.some((l) => l.includes("truncated")));
});
