import { batch, withRateLimitRecovery } from "./completion.js";
import Groq from "groq-sdk";
import { z } from "zod";
import { interviewValidationPrompt } from "../prompts/interview-validation.prompt.js";

const ai = new Groq({ apiKey: process.env.GROQ_API_KEY, timeout: 20000, maxRetries: 0 });

const fieldSchema = z.object({ valid: z.boolean(), reason: z.string() });
const assessmentSchema = z.object({
  resume: fieldSchema,
  jobDescription: fieldSchema,
  selfDescription: fieldSchema,
});

export type InterviewInput = {
  resumeText: string;
  jobDescription: string;
  selfDescription: string;
};

type ValidationRequest = {
  model: string;
  messages: Array<{ role: "system" | "user"; content: string }>;
  response_format: {
    type: "json_schema";
    json_schema: { name: string; strict: boolean; schema: Record<string, unknown> };
  };
};

export async function validateInterviewInput(
  input: InterviewInput,
  complete: (request: ValidationRequest) => Promise<{ choices: Array<{ message: { content: string | null } }> }> =
    (request) => ai.chat.completions.create(request),
): Promise<{ valid: boolean; errors: { resume?: string; jobDescription?: string; selfDescription?: string } }> {
  const run = withRateLimitRecovery(async (_name, prompt, data, shape) => {
    const request: ValidationRequest = {
      model: "openai/gpt-oss-20b",
      messages: [
        { role: "system", content: prompt },
        { role: "user", content: JSON.stringify(data) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "interview_input_validation",
          strict: true,
          schema: z.toJSONSchema(shape),
        },
      },
    };

    const response = await complete(request);
    return response.choices[0]?.message.content ?? "";
  });
  const assessment = await batch(run, "input_validation", interviewValidationPrompt, input,
    assessmentSchema, raw => assessmentSchema.parse(raw));
  const errors: { resume?: string; jobDescription?: string; selfDescription?: string } = {};

  if (!assessment.resume.valid) {
    errors.resume = assessment.resume.reason.trim().slice(0, 200) || "Add your education, skills, experience, or projects to the resume.";
  }
  if (!assessment.jobDescription.valid) {
    errors.jobDescription = assessment.jobDescription.reason.trim().slice(0, 200) || "Paste the responsibilities and requirements from the company's job posting.";
  }
  if (input.selfDescription && !assessment.selfDescription.valid) {
    errors.selfDescription = assessment.selfDescription.reason.trim().slice(0, 200) || "Tell us about yourself, your projects, or your goals.";
  }

  return { valid: Object.keys(errors).length === 0, errors };
}
