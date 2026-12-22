import Groq from "groq-sdk";
import { aiTimeoutMs, type AIConfig } from "../../config/ai.config.js";
import type { Complete } from "../completion.js";
import { checkFinish, messages, responseFormat } from "./shared.js";

export function groqProvider({ key, model }: AIConfig["groq"]): Complete {
  const client = new Groq({ apiKey: key, timeout: aiTimeoutMs, maxRetries: 0 });
  return async (name, instruction, data, shape) => {
    const response = await client.chat.completions.create({
      model,
      reasoning_effort: "low",
      messages: messages(instruction, data),
      response_format: responseFormat(name, shape),
    });
    const choice = response.choices[0];
    const message = choice?.message;
    checkFinish(name, choice?.finish_reason, !!message && "refusal" in message && !!message.refusal);
    return choice?.message?.content ?? "";
  };
}
