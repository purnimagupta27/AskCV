import type { Request, Response } from "express";
import { readResumeInput, InputError } from "../services/resume-input.js";
import { generateInterviewReport } from "../services/ai.service.js";
import { validateInterviewInput } from "../services/interview-validation.service.js";
import { InterviewReport } from "../models/interview.model.js";
import type { AuthLocals } from "../types/auth.js";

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
        const failure = error as { status?: number; error?: { error?: { code?: string } } };
        console.error("Interview input validation failed", {
            status: failure.status,
            code: failure.error?.error?.code,
        });
        res.status(502).json({ message: "We couldn't check your inputs. Please try again." });
        return;
    }

    if (!validation.valid) {
        rejectInput(res, validation.errors);
        return;
    }

    let report: Report;
    try {
        report = await services.generate({ resume: resumeText, selfDescription, jobDescription });
    } catch {
        res.status(502).json({ message: "We couldn't generate all 20 interview questions. Please try again." });
        return;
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
    generate: generateInterviewReport,
    save: (document) => InterviewReport.create(document),
});
