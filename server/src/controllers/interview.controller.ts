import type { Request, Response } from "express";
import { PDFParse } from "pdf-parse";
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
    const resumeFile = req.file;
    const jobDescription = typeof req.body?.jobDescription === "string" ? req.body.jobDescription.trim() : "";
    const selfDescription = typeof req.body?.selfDescription === "string" ? req.body.selfDescription.trim() : "";

    if (!resumeFile || !jobDescription) {
        const missing: InputErrors = {};
        if (!resumeFile) missing.resume = "Upload your resume as a PDF.";
        if (!jobDescription) missing.jobDescription = "Add the job description for the role you're preparing for.";
        rejectInput(res, missing);
        return;
    }

    if (jobDescription.split(/\s+/).length < 2) {
        rejectInput(res, { jobDescription: "Describe the role you're preparing for, including its responsibilities or required skills." });
        return;
    }

    if (!resumeFile.size || !resumeFile.originalname.toLowerCase().endsWith(".pdf") ||
        !resumeFile.buffer.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
        rejectInput(res, { resume: "This file isn't a valid PDF. Upload a resume PDF." });
        return;
    }

    let resumeText: string;
    let parser: PDFParse | undefined;
    try {
        parser = new PDFParse({ data: new Uint8Array(resumeFile.buffer) });
        const result = await parser.getText();
        resumeText = result.pages.map((page) => page.text).join("\n").trim();
    } catch {
        rejectInput(res, { resume: "We couldn't read this PDF. Try exporting your resume as a new PDF." });
        return;
    } finally {
        await parser?.destroy();
    }

    if (!resumeText) {
        rejectInput(res, { resume: "This PDF has no extractable text. Upload a text-based resume PDF." });
        return;
    }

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

    const report: Report = await services.generate({
        resume: resumeText,
        selfDescription,
        jobDescription,
    });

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
