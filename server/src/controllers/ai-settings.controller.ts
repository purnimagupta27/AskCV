import type { Request, Response } from "express";
import type { AuthLocals } from "../types/auth.js";
import { AI_PROVIDER_INFO, isAIProvider } from "../services/ai-models.js";
import {
  deleteUserAIKey,
  getUserAISettings,
  saveUserAIKey,
  saveUserAISelection,
  UserAISettingsError,
} from "../services/user-ai-settings.js";

function fail(res: Response, error: unknown) {
  if (error instanceof UserAISettingsError) {
    res.status(error.status).json({ code: error.code, message: error.message });
    return;
  }
  console.error("AI settings request failed", error instanceof Error ? error.name : "unknown error");
  res.status(500).json({ code: "settings_error", message: "We couldn't update AI settings. Please try again." });
}

export async function getAISettings(_req: Request, res: Response<unknown, AuthLocals>) {
  try {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...(await getUserAISettings(res.locals.auth.user.id)), providerInfo: AI_PROVIDER_INFO });
  } catch (error) {
    fail(res, error);
  }
}

export async function saveAIKey(req: Request, res: Response<unknown, AuthLocals>) {
  try {
    const data = await saveUserAIKey(res.locals.auth.user.id, req.body?.provider, req.body?.apiKey);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...data, providerInfo: AI_PROVIDER_INFO });
  } catch (error) {
    fail(res, error);
  }
}

export async function removeAIKey(req: Request, res: Response<unknown, AuthLocals>) {
  try {
    const data = await deleteUserAIKey(res.locals.auth.user.id, req.params.provider);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...data, providerInfo: AI_PROVIDER_INFO });
  } catch (error) {
    fail(res, error);
  }
}

export async function saveAISelection(req: Request, res: Response<unknown, AuthLocals>) {
  try {
    const provider = req.body?.provider;
    if (!isAIProvider(provider)) {
      res.status(400).json({ code: "invalid_provider", message: "Choose Groq." });
      return;
    }
    const data = await saveUserAISelection(res.locals.auth.user.id, provider, req.body?.model);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...data, providerInfo: AI_PROVIDER_INFO });
  } catch (error) {
    fail(res, error);
  }
}
