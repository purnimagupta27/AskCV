import type { Request, Response } from "express";
import { PDFParse } from "pdf-parse";
import { generateInterviewReport } from "../services/ai.service.js";
import { validateInterviewInput } from "../services/interview-validation.service.js";
import { InterviewReport } from "../models/interview.model.js";
import type { AuthLocals } from "../types/auth.js";

type Report = Awaited<ReturnType<typeof generateInterviewReport>>;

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

    if (!resumeFile) {
        res.status(422).json({ message: "Check your inputs.", errors: { resume: "Resume PDF is required." } });
        return;
    }

    if (!jobDescription) {
        res.status(422).json({ message: "Check your inputs.", errors: { jobDescription: "Job description is required." } });
        return;
    }

    if (!resumeFile.size || !resumeFile.originalname.toLowerCase().endsWith(".pdf") ||
        !resumeFile.buffer.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
        res.status(422).json({ message: "Check your inputs.", errors: { resume: "Choose a valid PDF resume." } });
        return;
    }

    let resumeText: string;
    let parser: PDFParse | undefined;
    try {
        parser = new PDFParse({ data: new Uint8Array(resumeFile.buffer) });
        const result = await parser.getText();
        resumeText = result.pages.map((page) => page.text).join("\n").trim();
    } catch {
        res.status(422).json({ message: "Check your inputs.", errors: { resume: "Could not read the resume PDF." } });
        return;
    } finally {
        await parser?.destroy();
    }

    if (!resumeText) {
        res.status(422).json({ message: "Check your inputs.", errors: { resume: "No extractable text found in the resume PDF. Use a text-based PDF." } });
        return;
    }

    let validation: Awaited<ReturnType<typeof services.validate>>;
    try {
        validation = await services.validate({ resumeText, selfDescription, jobDescription });
    } catch {
        res.status(502).json({ message: "We couldn't check your inputs. Please try again." });
        return;
    }

    if (!validation.valid) {
        res.status(422).json({ message: "Check your inputs.", errors: validation.errors });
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
