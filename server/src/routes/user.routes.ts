import { Router } from "express";
import { getMe } from "../controllers/user.controller.js";
import { requireAuth } from "../middlewares/requireAuth.js";
import type { Auth } from "../types/auth.js";

export function createUserRouter(auth: Auth): Router {
  const router = Router();

  router.get("/me", requireAuth(auth), getMe);

  return router;
}
