import type { Request, Response } from "express";
import { readResumeInput, InputError } from "../services/resume-input.js";
import { generateInterviewReport } from "../services/ai.service.js";
import { validateInterviewInput, type InputErrors } from "../services/interview-validation.service.js";
import { InterviewReport } from "../models/interview.model.js";
import type { AuthLocals } from "../types/auth.js";
import { generationError } from "../services/completion.js";
import { createGroqCompletion } from "../services/groq.js";
import { enqueueReportGeneration } from "../services/report-queue.js";

function reportFailure(res: Response<unknown, AuthLocals>, error: unknown, stage: string) {
    const failure = generationError(stage, error);
    const { reason, status, retryAfter } = failure;
    console.error("Interview request failed", { stage: failure.stage, reason, detail: failure.detail, limit: failure.limit, status, retryAfter });
    const step = failure.stage === "input_validation" ? "input validation and skill analysis" : "report generation";
    const messages = {
        rate_limit: `The AI service reached its ${failure.tokensPerMinute ? "per-minute token limit" : "limit"} during ${step}. ${retryAfter ? "Try again in " + retryAfter + " seconds." : "Please try again later."}`,
        too_large: failure.limit === "output"
            ? `The AI service stopped before completing the ${step}. Please retry with the same inputs.`
            : `The AI service exceeded its request size limit during ${step}. Please try again with a smaller resume or job posting.`,
        timeout: `The AI service timed out during ${step}. Please try again.`,
        connection: "Couldn't reach the AI service. Please try again.",
        provider: `The AI service rejected the request during ${step}. Please try again later.`,
        invalid_output: failure.detail?.endsWith("_mismatch") && failure.detail !== "schema_mismatch"
            ? "We couldn't verify the AI's skill comparison against your documents. Please retry with the same inputs."
            : "We couldn't finish your report this time. Please retry with the same resume and job description.",
    };
    if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
    const httpStatus = reason === "rate_limit" ? 429 : reason === "timeout" ? 504 :
        reason === "too_large" ? (failure.limit === "output" ? 502 : 413) : reason === "connection" || (status && status >= 500) ? 503 : 502;
    res.status(httpStatus).json({ message: messages[reason], stage: failure.stage, code: reason, detail: failure.detail, limit: failure.limit });
}

type Report = Awaited<ReturnType<typeof generateInterviewReport>>;

function rejectInput(res: Response<unknown, AuthLocals>, errors: InputErrors) {
    res.status(422).json({
        message: "We couldn't process your request. Please correct the following and try again.",
        errors,
    });
}

export function createGenerateInterviewController(services: {
    validate: typeof validateInterviewInput;
    generate: typeof generateInterviewReport;
    save: (document: Record<string, unknown>) => Promise<{ id: string }>;
    enqueue?: <T>(task: () => Promise<T>) => Promise<T>;
}) {
  return async (req: Request, res: Response<unknown, AuthLocals>) => {
    let input;
    try {
        input = await readResumeInput(req);
    } catch (error) {
        if (!(error instanceof InputError)) throw error;
        return rejectInput(res, error.errors);
    }
    const { resumeText, jobDescription } = input;
    let result: { invalid: InputErrors } | { report: Report };
    try {
        result = await (services.enqueue ?? (task => task()))(async () => {
            const run = createGroqCompletion();
            const validation = await services.validate({ resumeText, jobDescription }, run);
            if (!validation.valid) return { invalid: validation.errors };
            return {
                report: await services.generate({ resume: resumeText, jobDescription }, validation.analysis, run),
            };
        });
    } catch (error) {
        const stage = error && typeof error === "object" && "stage" in error &&
          (error as { stage?: string }).stage === "input_validation"
            ? "input_validation"
            : "interview_report";
        return reportFailure(res, error, stage);
    }
    if ("invalid" in result) {
        rejectInput(res, result.invalid);
        return;
    }
    const report = result.report;

    const { preparationPlan, ...reportFields } = report;
    const savedReport = await services.save({
        ...reportFields,
        preparationPlans: preparationPlan,
        resume: resumeText,
        jobDescription,
        userId: res.locals.auth.user.id,
    });

    res.status(201).json({ ...report, id: savedReport.id });
  };
}

export const generateInterviewController = createGenerateInterviewController({
    validate: validateInterviewInput,
    generate: generateInterviewReport,
    save: (document) => InterviewReport.create(document),
    enqueue: enqueueReportGeneration,
});

