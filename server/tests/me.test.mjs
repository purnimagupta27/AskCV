import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.ts";

test("GET /api/me requires a session and returns only profile fields", async (t) => {
  const user = {
    id: "test-user",
    name: "Test User",
    email: "test@example.com",
    emailVerified: true,
    image: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    internalField: "must-not-be-returned",
  };
  // Stub Better Auth's validation result; no real database or credentials needed.
  const auth = {
    handler: async () => new Response(null, { status: 404 }),
    api: {
      getSession: async ({ headers }) =>
        headers.get("cookie") === "test-session=valid"
          ? { user, session: { token: "must-not-be-returned" } }
          : null,
    },
  };
  const app = createApp(auth, "http://localhost:5173");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api/me`;

  try {
    await t.test("rejects a missing or invalid session", async () => {
      for (const headers of [{}, { cookie: "test-session=invalid" }]) {
        const response = await fetch(url, { headers });
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { message: "Please sign in first" });
      }
    });

    await t.test("returns the signed-in user's profile without session secrets", async () => {
      const response = await fetch(url, { headers: { cookie: "test-session=valid" } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.deepEqual(await response.json(), {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          image: null,
        },
      });
    });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
