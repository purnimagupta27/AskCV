import { UserAISettings } from "../models/user-ai-settings.model.js";
import { AI_MODELS, type AIProvider, getAIModel, isAIProvider } from "./ai-models.js";
import { decryptAIKey, encryptAIKey } from "./ai-key-crypto.js";
import { createProviderClient } from "./openai-compatible.js";

export class UserAISettingsError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) {
    super(message);
  }
}

async function findSettings(userId: string) {
  return UserAISettings.findOne({ userId }).select("+encryptedKeys");
}

export async function getUserAISettings(userId: string) {
  const settings = await findSettings(userId);
  const configured = {
    groq: !!settings?.encryptedKeys?.groq,
  };
  return {
    providers: configured,
    models: AI_MODELS,
    defaultSelection: isAIProvider(settings?.defaultProvider) && settings?.defaultModel && getAIModel("groq", settings.defaultModel) && configured.groq
      ? { provider: settings.defaultProvider, model: settings.defaultModel }
      : null,
  };
}

export async function saveUserAIKey(userId: string, providerValue: unknown, rawKey: unknown) {
  if (!isAIProvider(providerValue)) {
    throw new UserAISettingsError("invalid_provider", 400, "Choose Groq.");
  }
  if (typeof rawKey !== "string" || rawKey.trim().length < 8 || rawKey.length > 2048) {
    throw new UserAISettingsError("invalid_key", 400, "Paste a valid API key to continue.");
  }
  const apiKey = rawKey.trim();
  try {
    const client = createProviderClient(providerValue, apiKey);
    await client.models.list({ timeout: 10_000 });
  } catch {
    throw new UserAISettingsError("key_check_failed", 400,
      "We couldn't verify this key. Check that you copied it correctly and that it belongs to the selected provider.");
  }

  let settings = await findSettings(userId);
  if (!settings) settings = await UserAISettings.create({ userId, encryptedKeys: {} });
  // Nested Mongoose documents cannot safely be merged with object spread.
  const keys = {
    ...(settings.encryptedKeys?.groq ? { groq: settings.encryptedKeys.groq } : {}),
  };
  settings.encryptedKeys = { ...keys, [providerValue]: encryptAIKey(apiKey) };
  if (!isAIProvider(settings.defaultProvider) || !settings.defaultModel || !getAIModel("groq", settings.defaultModel)) {
    settings.defaultProvider = providerValue;
    settings.defaultModel = AI_MODELS[providerValue][0]!.id;
  }
  settings.markModified("encryptedKeys");
  await settings.save();
  return getUserAISettings(userId);
}

export async function deleteUserAIKey(userId: string, providerValue: unknown) {
  if (!isAIProvider(providerValue)) {
    throw new UserAISettingsError("invalid_provider", 400, "Choose Groq.");
  }
  const settings = await findSettings(userId);
  if (!settings?.encryptedKeys?.[providerValue]) {
    throw new UserAISettingsError("key_not_found", 404, "There is no saved key for this provider.");
  }
  const keys = {
    ...(settings.encryptedKeys?.groq ? { groq: settings.encryptedKeys.groq } : {}),
  };
  delete keys[providerValue];
  settings.encryptedKeys = keys;
  if (settings.defaultProvider === providerValue) {
    const nextProvider: AIProvider | undefined = keys.groq ? "groq" : undefined;
    if (nextProvider) {
      settings.defaultProvider = nextProvider;
      settings.defaultModel = AI_MODELS[nextProvider][0]!.id;
    } else {
      settings.set("defaultProvider", undefined);
      settings.set("defaultModel", undefined);
    }
  }
  settings.markModified("encryptedKeys");
  await settings.save();
  return getUserAISettings(userId);
}

export async function saveUserAISelection(userId: string, providerValue: unknown, modelValue: unknown) {
  if (!isAIProvider(providerValue) || typeof modelValue !== "string" || !getAIModel(providerValue, modelValue)) {
    throw new UserAISettingsError("invalid_model", 400, "Choose a supported provider and model.");
  }
  const settings = await findSettings(userId);
  if (!settings?.encryptedKeys?.[providerValue]) {
    throw new UserAISettingsError("key_required", 428, `Add your Groq key first.`);
  }
  settings.defaultProvider = providerValue;
  settings.defaultModel = modelValue;
  await settings.save();
  return getUserAISettings(userId);
}

export type ResolvedUserAI = { provider: AIProvider; model: string; apiKey: string };

export async function resolveUserAI(
  userId: string,
  providerOverride?: unknown,
  modelOverride?: unknown,
): Promise<ResolvedUserAI> {
  const settings = await findSettings(userId);
  const requestedProvider = providerOverride === undefined || providerOverride === "" ? settings?.defaultProvider : providerOverride;
  if (!isAIProvider(requestedProvider)) {
    throw new UserAISettingsError("key_required", 428, "Add an API key in AI settings before generating a report.");
  }
  const key = settings?.encryptedKeys?.[requestedProvider];
  if (!key) {
    throw new UserAISettingsError("key_required", 428,
      `Add your Groq key in AI settings to use this provider.`);
  }
  const requestedModel = modelOverride === undefined || modelOverride === ""
    ? settings?.defaultProvider === requestedProvider ? settings.defaultModel : undefined
    : modelOverride;
  if (typeof requestedModel !== "string" || !getAIModel(requestedProvider, requestedModel)) {
    throw new UserAISettingsError("invalid_model", 400, "Choose and save a supported model in AI settings.");
  }
  const model = requestedModel;
  return { provider: requestedProvider, model, apiKey: decryptAIKey(key) };
}
