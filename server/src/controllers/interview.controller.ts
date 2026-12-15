import type { Request, Response } from "express";
import { PDFParse } from "pdf-parse";
import { generateInterviewReport } from "../services/ai.service.js";
import { InterviewReport } from "../models/interview.model.js";
import type { AuthLocals } from "../types/auth.js";

export async function generateInterviewController(req: Request, res: Response<unknown, AuthLocals>) {
    const resumeFile = req.file;

    if (!resumeFile) {
        res.status(400).json({ message: "Resume file is required" });
        return;
    }

    const { selfDescription, jobDescription } = req.body;
    const parser = new PDFParse({ data: new Uint8Array(resumeFile.buffer) });
    let resumeText: string;
    try {
        const { text } = await parser.getText();
        resumeText = text.trim();
    } catch {
        res.status(422).json({ message: "Could not read the resume PDF" });
        return;
    } finally {
        await parser.destroy();
    }

    if (!resumeText) {
        res.status(422).json({ message: "No extractable text found in the resume PDF" });
        return;
    }

    const report = await generateInterviewReport({
        resume: resumeText,
        selfDescription,
        jobDescription,
    });

    const { preparationPlan, ...reportFields } = report;
    const savedReport = await InterviewReport.create({
        ...reportFields,
        preparationPlans: preparationPlan,
        resume: resumeText,
        selfDescription,
        jobDescription,
        userId: res.locals.auth.user.id,
    });

    res.status(201).json({ ...report, id: savedReport.id });
}
