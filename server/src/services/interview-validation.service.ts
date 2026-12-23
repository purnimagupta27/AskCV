import { batch, generationError, InvalidOutput, rejectedGeneration, type Complete } from "./completion.js";
import { createGroqCompletion } from "./groq.js";
import { z } from "zod";
import { compatibilityPrompt, interviewValidationPrompt } from "../prompts/interview-validation.prompt.js";
import { skillEvidencePrompt } from "../prompts/skill-evidence.prompt.js";
import { compareSkills, skillEvidenceSchema } from "./skill-gaps.js";
import { cleanPosting } from "./professional-skills.js";
import { compatibilityError, compatibilitySchema } from "./profession-match.js";

const fieldSchema = z.object({ valid: z.boolean(), reason: z.string() });
const matchScore = z.number().describe("Percentage from 0 to 100.");
const assessmentSchema = z.object({
  resume: fieldSchema,
  jobDescription: fieldSchema,
  compatibility: compatibilitySchema,
  skillEvidence: skillEvidenceSchema,
  matchScore,
});
const decisions = assessmentSchema.pick({ resume: true, jobDescription: true, compatibility: true, matchScore: true });
const readableField = fieldSchema.extend({ reason: z.string().nullish() });
const readableAssessment = z.object({
  resume: readableField, jobDescription: readableField,
  compatibility: z.unknown().optional(),
  skillEvidence: z.unknown().optional(), matchScore: z.unknown().optional(),
});

export type InterviewInput = { resumeText: string; jobDescription: string };
export type InputErrors = { resume?: string; jobDescription?: string };
export type SkillAnalysis = {
  matchScore: number | null;
  skillGaps: ReturnType<typeof compareSkills>["overview"];
  skillAnalysis: "complete" | "unspecified" | "partial" | "unavailable";
};
export type InputAssessment =
  | { valid: false; errors: InputErrors }
  | { valid: true; errors: InputErrors; analysis: SkillAnalysis };

export async function validateInterviewInput(
  input: InterviewInput,
  run: Complete = createGroqCompletion(),
): Promise<InputAssessment> {
  const data = { resume: input.resumeText, jobDescription: cleanPosting(input.jobDescription) };
  let compatible: z.infer<typeof readableAssessment> | undefined;
  function assess(raw: unknown, recovery?: "local" | "quotes"): InputAssessment {
    // Never coerce "false" or infer compatibility from matching keywords.
    const assessment = readableAssessment.parse(raw);
    const errors: InputErrors = {};
    if (!assessment.resume.valid) {
      errors.resume = assessment.resume.reason?.trim().slice(0, 200) ||
        "This file doesn't appear to be a resume. Please upload a resume or CV as a PDF.";
    }
    if (!assessment.jobDescription.valid) {
      errors.jobDescription = assessment.jobDescription.reason?.trim().slice(0, 200) ||
        "Paste a relevant company's job posting with responsibilities and requirements.";
    }
    if (Object.keys(errors).length) return { valid: false, errors };
    const mismatch = compatibilityError(assessment.compatibility, data.resume, data.jobDescription);
    if (mismatch) return { valid: false, errors: { jobDescription: mismatch } };
    compatible = assessment;

    // compareSkills validates every row and quote, including recovered provider output.
    const skills = compareSkills(recovery === "local" ? { requirements: [] } : assessment.skillEvidence,
      data, recovery === "quotes");
    if (skills.partial && !recovery && !skills.professionalCount) throw new InvalidOutput("empty_skill_extraction");
    const score = matchScore.safeParse(assessment.matchScore);
    return {
      valid: true, errors: {},
      analysis: {
        skillGaps: skills.overview,
        skillAnalysis: recovery || skills.partial ? (skills.count ? "partial" : "unavailable")
          : skills.count ? "complete" : "unspecified",
        matchScore: score.success ? score.data : null,
      },
    };
  }

  let rejected = false;
  const readAssessment: Complete = async (...args) => {
    try {
      return await run(...args);
    } catch (error) {
      if (generationError("input_validation", error).detail !== "provider_schema_rejection") throw error;
      rejected = true;
      // Keep the usable sections of a rejected response. assess still checks
      // both decisions and verifies the skill evidence against the documents.
      const candidate = rejectedGeneration(error);
      if (candidate !== undefined) return candidate;
      throw error;
    }
  };
  try {
    return await batch(readAssessment, "input_validation", interviewValidationPrompt + "\n" + skillEvidencePrompt,
      data, assessmentSchema, assess);
  } catch (error) {
    const failure = generationError("input_validation", error);
    if (compatible && (failure.detail === "job_quote_mismatch" ||
        failure.detail === "skill_name_mismatch" || failure.detail === "resume_quote_mismatch")) {
      return assess(compatible, "quotes");
    }
    const truncated = failure.reason === "too_large" && failure.limit === "output";
    if (!truncated && !(rejected && failure.reason === "invalid_output")) throw failure;
    if (compatible) return assess(compatible, "local");
    // A small response avoids another long evidence list on truncation.
    return batch(readAssessment, "input_validation", compatibilityPrompt +
      " Return both assessments, compatibility and matchScore as JSON. Score resume fit from 0 to 100, prioritizing required skills. Use 0 for invalid inputs.",
      data, decisions, raw => assess(raw, "local"), 1);
  }
}
