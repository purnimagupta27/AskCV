import type { Request } from "express";
import { PDFParse } from "pdf-parse";

export class InputError extends Error {
  constructor(public errors: Record<string, string>) {
    super("Invalid input");
  }
}

export async function readResumeInput(req: Request) {
  const resumeFile = req.file;
  const jobDescription =
    typeof req.body?.jobDescription === "string" ? req.body.jobDescription.trim() : "";

  if (!resumeFile || !jobDescription) {
    const missing: Record<string, string> = {};
    if (!resumeFile) missing.resume = "Upload your resume as a PDF.";
    if (!jobDescription)
      missing.jobDescription = "Paste the company's job description, including responsibilities and required skills.";
    throw new InputError(missing);
  }

  if (jobDescription.split(/\s+/).length < 2) {
    throw new InputError({
      jobDescription:
        "Paste the responsibilities and requirements from the job posting.",
    });
  }

  if (jobDescription.split(/\s+/).length > 400) {
    throw new InputError({
      jobDescription: "This job description is over 400 words. Please shorten it to the responsibilities and requirements that matter for this role.",
    });
  }

  if (
    !resumeFile.size ||
    !resumeFile.originalname.toLowerCase().endsWith(".pdf") ||
    !resumeFile.buffer.subarray(0, 1024).toString("latin1").includes("%PDF-")
  ) {
    throw new InputError({ resume: "This file isn't a valid PDF. Upload a resume PDF." });
  }

  let pages: string[];
  let parser: PDFParse | undefined;
  try {
    parser = new PDFParse({ data: new Uint8Array(resumeFile.buffer) });
    const result = await parser.getText();
    pages = result.pages.map((page) => page.text);
  } catch {
    throw new InputError({
      resume: "We couldn't read this PDF. Try exporting your resume as a new PDF.",
    });
  } finally {
    await parser?.destroy();
  }

  const resumeText = pages.join("\n").trim();
  if (!resumeText) {
    throw new InputError({
      resume: "This doesn't look like a readable resume. This PDF has no extractable text — please upload a text-based resume PDF.",
    });
  }

  return { pages, resumeText, jobDescription };
}

