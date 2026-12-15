import {Router } from "express";
import {requireAuth } from "../middlewares/requireAuth.js";
import type { Auth } from "../types/auth.js";
import { upload } from "../middlewares/multer.middleware.js";
import { generateInterviewController } from "../controllers/interview.controller.js";

export function createInterviewRouter(auth: Auth): Router {
  const router = Router();

  router.post("/generate", requireAuth(auth), upload.single("resume"), generateInterviewController);

  return router;
}