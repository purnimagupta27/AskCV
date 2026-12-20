import type { Request } from "express";
import { PDFParse } from "pdf-parse";
import { extractRepositories } from "./github.service.js";

export class InputError extends Error {
  constructor(public errors: Record<string, string>) {
    super("Invalid input");
  }
}

export async function readResumeInput(req: Request) {
  const resumeFile = req.file;
  const jobDescription =
    typeof req.body?.jobDescription === "string" ? req.body.jobDescription.trim() : "";
  const selfDescription =
    typeof req.body?.selfDescription === "string" ? req.body.selfDescription.trim() : "";

  if (!resumeFile || !jobDescription) {
    const missing: Record<string, string> = {};
    if (!resumeFile) missing.resume = "Upload your resume as a PDF.";
    if (!jobDescription)
      missing.jobDescription = "Add the job description for the role you're preparing for.";
    throw new InputError(missing);
  }

  if (jobDescription.split(/\s+/).length < 2) {
    throw new InputError({
      jobDescription:
        "Describe the role you're preparing for, including its responsibilities or required skills.",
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
  let repositoryLinks = "";
  let parser: PDFParse | undefined;
  try {
    parser = new PDFParse({ data: new Uint8Array(resumeFile.buffer) });
    const result = await parser.getText();
    pages = result.pages.map((page) => page.text);
    // A PDF may display only "GitHub" while its link lives in an annotation.
    // Metadata extraction is optional; never invalidate readable resume text.
    const info = await parser.getInfo({ parsePageInfo: true }).catch(() => undefined);
    repositoryLinks = extractRepositories(info?.pages.flatMap(page => page.links.map(link => link.url)).join("\n") ?? "")
      .map(repository => "https://github.com/" + repository).join("\n");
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
      resume: "This PDF has no extractable text. Upload a text-based resume PDF.",
    });
  }

  return { pages, resumeText, selfDescription, jobDescription, repositoryLinks };
}
