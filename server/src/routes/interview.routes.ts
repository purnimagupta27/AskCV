import { projectRuns } from "../controllers/project-run.controller.js";
import { Router, type ErrorRequestHandler } from "express";
import multer from "multer";
import {requireAuth } from "../middlewares/requireAuth.js";
import type { Auth } from "../types/auth.js";
import { upload } from "../middlewares/multer.middleware.js";
import { generateInterviewController } from "../controllers/interview.controller.js";

export function createInterviewRouter(auth: Auth): Router {
  const router = Router();

  const uploadError: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof multer.MulterError) {
      const message = error.code === "LIMIT_FILE_SIZE"
        ? "Resume PDF must be 5 MB or smaller."
        : "Could not upload the resume PDF.";
      res.status(422).json({
        message: "We couldn't process your request. Please correct the following and try again.",
        errors: { resume: message },
      });
      return;
    }
    next(error);
  };

  router.post("/generate", requireAuth(auth), upload.single("resume"), generateInterviewController);
  router.post("/runs", requireAuth(auth), upload.single("resume"), projectRuns.discoverRun);
  router.get("/runs/:runId", requireAuth(auth), projectRuns.getRun);
  router.put("/runs/:runId/projects", requireAuth(auth), projectRuns.confirmProjects);
  router.post("/runs/:runId/projects/:projectId/report", requireAuth(auth), projectRuns.generateProject);
  router.use(uploadError);

  return router;
}
