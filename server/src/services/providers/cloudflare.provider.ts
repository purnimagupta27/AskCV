import { z } from "zod";
import type { AIConfig } from "../../config/ai.config.js";
import type { Complete } from "../completion.js";
import { checkFinish, jsonSchema, messages, postJSON } from "./shared.js";

const resultSchema = z.object({
  result: z.object({
    response: z.union([z.string(), z.record(z.string(), z.unknown())]),
    finish_reason: z.string().optional(),
  }),
});

export function cloudflareProvider({ account, key, model }: AIConfig["cloudflare"]): Complete {
  const url = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account) + "/ai/run/" + model;
  return async (name, instruction, data, shape) => {
    const raw = await postJSON(name, url, key, {
      messages: messages(instruction, data),
      response_format: { type: "json_schema", json_schema: jsonSchema(shape) },
      max_tokens: 4096,
    });
    const { result } = resultSchema.parse(raw);
    checkFinish(name, result.finish_reason);
    return typeof result.response === "string" ? result.response : JSON.stringify(result.response);
  };
}
