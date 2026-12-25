import { GenerationError, type Complete } from "./completion.js";
import { createOpenAICompatibleCompletion } from "./openai-compatible.js";

export function createGroqCompletion(env: NodeJS.ProcessEnv = process.env): Complete {
  const apiKey = env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    return async stage => { throw new GenerationError(stage, "provider", 503); };
  }

  const models = {
    input_validation: env.GROQ_VALIDATION_MODEL?.trim() || "openai/gpt-oss-20b",
    interview_report: env.GROQ_REPORT_MODEL?.trim() || env.GROQ_MODEL?.trim() || "openai/gpt-oss-20b",
  };
  return createOpenAICompatibleCompletion("groq", apiKey, models);
}
