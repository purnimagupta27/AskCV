import type { Request, Response } from "express";
import { readResumeInput, InputError } from "../services/resume-input.js";
import { generateInterviewReport } from "../services/ai.service.js";
import { validateInterviewInput } from "../services/interview-validation.service.js";
import { InterviewReport } from "../models/interview.model.js";
import type { AuthLocals } from "../types/auth.js";
import { generationError } from "../services/completion.js";
import { retrieveCodeContext } from "../services/rag.service.js";
import { extractRepositories } from "../services/github.service.js";

function reportFailure(res: Response<unknown, AuthLocals>, error: unknown, stage: string) {
    const failure = generationError(stage, error);
    const { reason, status, retryAfter } = failure;
    console.error("Interview request failed", { stage: failure.stage, reason, status, retryAfter });
    const step = failure.stage === "skill_evidence" ? "skill analysis"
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
    retrieve?: typeof retrieveCodeContext;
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
        const manualLinks = typeof req.body?.repositoryLinks === "string" ? req.body.repositoryLinks.slice(0, 2000) : "";
        const repositoryLinks = [manualLinks, input.repositoryLinks].filter(Boolean).join("\n");
        const codeContext = await services.retrieve?.({ resume: resumeText, jobDescription, repositoryLinks }).catch(() => ({
          repositories: extractRepositories(repositoryLinks + "\n" + resumeText).map(repository => ({ repository, status: "unavailable" as const })),
          chunks: [],
        }));
        report = await services.generate({ resume: resumeText, selfDescription, jobDescription }, undefined, codeContext);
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

    res.status(201).json({ ...report, id: savedReport.id });
  };
}

export const generateInterviewController = createGenerateInterviewController({
    validate: validateInterviewInput,
    retrieve: retrieveCodeContext,
    generate: generateInterviewReport,
    save: (document) => InterviewReport.create(document),
});
