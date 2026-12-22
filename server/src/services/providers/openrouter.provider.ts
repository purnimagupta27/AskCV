import { z } from "zod";
import type { AIConfig } from "../../config/ai.config.js";
import type { Complete } from "../completion.js";
import { checkFinish, messages, postJSON, responseFormat } from "./shared.js";

const resultSchema = z.object({
  choices: z.array(z.object({
    finish_reason: z.string().nullish(),
    message: z.object({ content: z.string().nullish(), refusal: z.string().nullish() }),
  })),
});

export function openrouterProvider({ key, model }: AIConfig["openrouter"]): Complete {
  return async (name, instruction, data, shape) => {
    const raw = await postJSON(name, "https://openrouter.ai/api/v1/chat/completions", key, {
      model, messages: messages(instruction, data),
      response_format: responseFormat(name, shape),
      provider: { require_parameters: true, data_collection: "deny" },
    });
    const choice = resultSchema.parse(raw).choices[0];
    checkFinish(name, choice?.finish_reason, !!choice?.message.refusal);
    return choice?.message.content ?? "";
  };
}
