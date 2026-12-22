import { batch, InvalidOutput, type Complete } from "./completion.js";
import { createProviderSession, runStage } from "./providers/fallback.js";
import type { ProviderSession } from "./providers/provider.types.js";
import { z } from "zod";
import { interviewValidationPrompt } from "../prompts/interview-validation.prompt.js";
import { skillEvidencePrompt } from "../prompts/skill-evidence.prompt.js";
import { compareSkills, skillEvidenceSchema } from "./skill-gaps.js";

const fieldSchema = z.object({ valid: z.boolean(), reason: z.string() });
export const preparationSchema = z.object({
  matchScore: z.number().describe("Percentage from 0 to 100."),
  preparationPlan: z.array(z.object({
    day: z.number(),
    focus: z.string(),
    tasks: z.array(z.string()),
  })).describe("Seven consecutive days for valid inputs, otherwise an empty list."),
});
const assessmentSchema = z.object({
  resume: fieldSchema,
  jobDescription: fieldSchema,
  skillEvidence: skillEvidenceSchema,
  ...preparationSchema.shape,
});

export type InterviewInput = { resumeText: string; jobDescription: string };
export type InputErrors = { resume?: string; jobDescription?: string };
export type SkillAnalysis = z.infer<typeof preparationSchema> & {
  skillGaps: ReturnType<typeof compareSkills>["overview"];
  skillAnalysis: "complete" | "unspecified";
};
export type InputAssessment =
  | { valid: false; errors: InputErrors }
  | { valid: true; errors: InputErrors; analysis: SkillAnalysis };

export async function validateInterviewInput(
  input: InterviewInput,
  runner: Complete | ProviderSession = createProviderSession(),
): Promise<InputAssessment> {
  return runStage(runner, "input_validation", run => assessInput(input, run));
}

function assessInput(input: InterviewInput, run: Complete): Promise<InputAssessment> {
  const data = { resume: input.resumeText, jobDescription: input.jobDescription };
  return batch(run, "input_validation", interviewValidationPrompt + "\n" + skillEvidencePrompt,
    data, assessmentSchema, raw => {
      const assessment = assessmentSchema.parse(raw);
      const errors: InputErrors = {};
      if (!assessment.resume.valid) {
        errors.resume = assessment.resume.reason.trim().slice(0, 200) ||
          "Add your education, skills, experience, or projects to the resume.";
      }
      if (!assessment.jobDescription.valid) {
        errors.jobDescription = assessment.jobDescription.reason.trim().slice(0, 200) ||
          "Paste a relevant company's job posting with responsibilities and requirements.";
      }
      if (Object.keys(errors).length) return { valid: false, errors };
      const skills = compareSkills(assessment.skillEvidence, data);
      // Retry invalid or incomplete evidence before generating the report.
      if (skills.partial) throw new InvalidOutput("empty_skill_extraction");
      return {
        valid: true,
        errors: {},
        analysis: {
          skillGaps: skills.overview, skillAnalysis: skills.count ? "complete" : "unspecified",
          matchScore: assessment.matchScore, preparationPlan: assessment.preparationPlan,
        },
      };
    });
}
