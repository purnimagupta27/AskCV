import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { readResumeInput, InputError } from "../services/resume-input.js";
import { generateInterviewReport, generateProjectPractice } from "../services/ai.service.js";
import { validateInterviewInput } from "../services/interview-validation.service.js";
import { InterviewReport } from "../models/interview.model.js";
import type { AuthLocals } from "../types/auth.js";
import { generationError } from "../services/completion.js";

function reportFailure(res: Response<unknown, AuthLocals>, error: unknown, stage: string) {
    const failure = generationError(stage, error);
    const { reason, status, retryAfter } = failure;
    console.error("Interview request failed", { stage: failure.stage, reason, status, retryAfter });
    const step = failure.stage === "project_practice" ? "project questions"
        : failure.stage === "skill_evidence" ? "skill analysis"
        : failure.stage === "input_validation" ? "input validation" : "report overview";
    const messages = {
        rate_limit: `The AI service reached its ${failure.tokensPerMinute ? "per-minute token limit" : "limit"} during ${step}. ${retryAfter ? "Try again in " + retryAfter + " seconds." : "Please try again later."}`,
        too_large: `The AI service couldn't fit the ${step} in one request. Try a shorter job description.`,
        timeout: `The AI service timed out during ${step}. Please try again.`,
        connection: "Couldn't reach the AI service. Please try again.",
        provider: `The AI service rejected the request during ${step}. Please try again later.`,
        invalid_output: `The AI service returned an incomplete or invalid response during ${step}. Please try again.`,
    };
    if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
    const httpStatus = reason === "rate_limit" ? 429 : reason === "timeout" ? 504 :
        reason === "too_large" ? 413 : reason === "connection" || (status && status >= 500) ? 503 : 502;
    res.status(httpStatus).json({ message: messages[reason], stage: failure.stage, code: reason });
}

type Report = Awaited<ReturnType<typeof generateInterviewReport>>;
type InputErrors = { resume?: string; jobDescription?: string; selfDescription?: string };

function rejectInput(res: Response<unknown, AuthLocals>, errors: InputErrors) {
    res.status(422).json({
        message: "We couldn't process your request. Please correct the following and try again.",
        errors,
    });
}

export function createGenerateInterviewController(services: {
    validate: (input: { resumeText: string; jobDescription: string; selfDescription: string }) =>
        Promise<{ valid: boolean; errors: { resume?: string; jobDescription?: string; selfDescription?: string } }>;
    generate: typeof generateInterviewReport;
    save: (document: Record<string, unknown>) => Promise<{ id: string }>;
}) {
  return async (req: Request, res: Response<unknown, AuthLocals>) => {
    let input;
    try {
        input = await readResumeInput(req);
    } catch (error) {
        if (!(error instanceof InputError)) throw error;
        return rejectInput(res, error.errors);
    }
    const { resumeText, selfDescription, jobDescription } = input;
    let validation: Awaited<ReturnType<typeof services.validate>>;
    try {
        validation = await services.validate({ resumeText, selfDescription, jobDescription });
    } catch (error) {
        return reportFailure(res, error, "input_validation");
    }

    if (!validation.valid) {
        rejectInput(res, validation.errors);
        return;
    }

    let report: Report;
    try {
        report = await services.generate({ resume: resumeText, selfDescription, jobDescription });
    } catch (error) {
        return reportFailure(res, error, "interview_report");
    }

    const { preparationPlan, ...reportFields } = report;
    const savedReport = await services.save({
        ...reportFields,
        preparationPlans: preparationPlan,
        resume: resumeText,
        selfDescription,
        jobDescription,
        userId: res.locals.auth.user.id,
    });

    const projects = report.projects.map(({ projectId, name }) => ({ projectId, name }));
    res.status(201).json({ ...report, projects, id: savedReport.id });
  };
}

export const generateInterviewController = createGenerateInterviewController({
    validate: validateInterviewInput,
    generate: generateInterviewReport,
    save: (document) => InterviewReport.create(document),
});

const projectParams = z.object({
  reportId: z.string().regex(/^[a-f\d]{24}$/i),
  projectId: z.uuid(),
});

export function createProjectPracticeController(generate = generateProjectPractice) {
  return async (req: Request, res: Response<unknown, AuthLocals>) => {
    const params = projectParams.safeParse(req.params);
    const missing = () => res.status(404).json({ message: "Project not found in this report." });
    if (!params.success) return missing();
    const { reportId, projectId } = params.data;
    const owner = { _id: reportId, userId: res.locals.auth.user.id };
    const token = randomUUID();
    // Claim only this section. A crashed worker's claim expires after five minutes.
    const report = await InterviewReport.findOneAndUpdate({
      ...owner,
      projects: { $elemMatch: {
        projectId, ready: false,
        $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: new Date() } }],
      } },
    }, {
      $set: { "projects.$.generationToken": token, "projects.$.leaseUntil": new Date(Date.now() + 300_000) },
    }, { returnDocument: "after", projection: { jobDescription: 1, selfDescription: 1, projects: { $elemMatch: { projectId } } } }).lean();

    if (!report) {
      const existing = await InterviewReport.findOne({ ...owner, "projects.projectId": projectId },
        { projects: { $elemMatch: { projectId } } }).lean();
      const saved = existing?.projects[0];
      if (!saved) return missing();
      if (!saved.ready) return res.status(202).json({ message: "Project practice is being generated." });
      const { technicalQuestions, behavioralQuestions, preparationPlan, skillGaps } = saved;
      return res.json({ technicalQuestions, behavioralQuestions, preparationPlan, skillGaps });
    }

    const project = report.projects[0]!;
    const claim = { ...owner, projects: { $elemMatch: { projectId, generationToken: token } } };
    const release = { "projects.$.generationToken": 1, "projects.$.leaseUntil": 1 };
    let practice;
    try {
      practice = await generate({
        name: project.name, excerpts: project.excerpts, skillGaps: project.skillGaps,
        jobDescription: report.jobDescription, selfDescription: report.selfDescription ?? "",
      });
    } catch (error) {
      await InterviewReport.updateOne(claim, { $unset: release });
      return reportFailure(res, error, "project_practice");
    }
    try {
      const saved = await InterviewReport.updateOne(claim, {
        $set: {
          "projects.$.technicalQuestions": practice.technicalQuestions,
          "projects.$.behavioralQuestions": practice.behavioralQuestions,
          "projects.$.preparationPlan": practice.preparationPlan,
          "projects.$.ready": true,
        },
        $unset: release,
      }, { runValidators: true });
      if (!saved.matchedCount) return res.status(409).json({ message: "Project changed. Please try again." });
      return res.json({ ...practice, skillGaps: project.skillGaps });
    } catch (error) {
      await InterviewReport.updateOne(claim, { $unset: release });
      throw error;
    }
  };
}
