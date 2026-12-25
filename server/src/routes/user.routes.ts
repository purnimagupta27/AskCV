import { Router } from "express";
import { getMe } from "../controllers/user.controller.js";
import { getAISettings, removeAIKey, saveAIKey, saveAISelection } from "../controllers/ai-settings.controller.js";
import { requireAuth } from "../middlewares/requireAuth.js";
import type { Auth } from "../types/auth.js";

export function createUserRouter(auth: Auth): Router {
  const router = Router();

  router.get("/me", requireAuth(auth), getMe);
  router.get("/me/ai-settings", requireAuth(auth), getAISettings);
  router.post("/me/ai-settings/keys", requireAuth(auth), saveAIKey);
  router.delete("/me/ai-settings/keys/:provider", requireAuth(auth), removeAIKey);
  router.put("/me/ai-settings/default", requireAuth(auth), saveAISelection);

  return router;
}
