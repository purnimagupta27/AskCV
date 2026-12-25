import test from "node:test";
import assert from "node:assert/strict";
import { UserAISettings } from "../src/models/user-ai-settings.model.ts";
import { AI_MODELS, AI_PROVIDER_INFO, isAIProvider } from "../src/services/ai-models.ts";
import { getUserAISettings, resolveUserAI, saveUserAIKey, deleteUserAIKey } from "../src/services/user-ai-settings.ts";
import { decryptAIKey } from "../src/services/ai-key-crypto.ts";

test("only Groq is offered and removed providers cannot be saved", async () => {
  assert.deepEqual(Object.keys(AI_MODELS), ["groq"]);
  assert.deepEqual(Object.keys(AI_PROVIDER_INFO), ["groq"]);
  for (const provider of ["openrouter", "gemini"]) {
    assert.equal(isAIProvider(provider), false);
    await assert.rejects(saveUserAIKey("test", provider, "dummy-key"), { code: "invalid_provider" });
  }
});

test("legacy defaults require an explicit Groq selection", async t => {
  const doc = UserAISettings.hydrate({ userId: "test", defaultProvider: "openrouter",
    defaultModel: "openai/gpt-oss-20b", encryptedKeys: { groq: { iv: "dummy", tag: "dummy", ciphertext: "dummy" } } });
  t.mock.method(UserAISettings, "findOne", () => ({ select: async () => doc }));
  const result = await getUserAISettings("test");
  assert.deepEqual(result.providers, { groq: true });
  assert.equal(result.defaultSelection, null);
  await assert.rejects(resolveUserAI("test"), { code: "key_required" });
  await assert.rejects(resolveUserAI("test", "openrouter", "openai/gpt-oss-20b"), { code: "key_required" });
});

test("saving and deleting a Groq key updates the account without returning secrets", async t => {
  const previous = process.env.AI_API_KEY_ENCRYPTION_SECRET;
  process.env.AI_API_KEY_ENCRYPTION_SECRET = "ab".repeat(32);
  t.after(() => { if (previous === undefined) delete process.env.AI_API_KEY_ENCRYPTION_SECRET;
    else process.env.AI_API_KEY_ENCRYPTION_SECRET = previous; });
  const doc = new UserAISettings({ userId: "test", encryptedKeys: {} });
  t.mock.method(UserAISettings, "findOne", () => ({ select: async () => doc }));
  t.mock.method(doc, "save", async () => doc);
  const urls = [];
  t.mock.method(globalThis, "fetch", async url => {
    urls.push(String(url));
    return Response.json({ object: "list", data: [] });
  });
  const result = await saveUserAIKey("test", "groq", "dummy-groq-key");
  assert.deepEqual(urls, ["https://api.groq.com/openai/v1/models"]);
  assert.equal(decryptAIKey(doc.encryptedKeys.groq), "dummy-groq-key");
  assert.equal(result.defaultSelection.provider, "groq");
  assert.doesNotMatch(JSON.stringify(result), /dummy-groq-key|ciphertext/);
  const removed = await deleteUserAIKey("test", "groq");
  assert.deepEqual(removed.providers, { groq: false });
  assert.equal(removed.defaultSelection, null);
});
