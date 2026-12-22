import { ApiError, GoogleGenAI } from "@google/genai";
import { aiTimeoutMs, type AIConfig } from "../../config/ai.config.js";
import { GenerationError, type Complete } from "../completion.js";
import { checkFinish, jsonSchema, systemInstruction } from "./shared.js";

export function geminiProvider({ key, model }: AIConfig["gemini"]): Complete {
  const client = new GoogleGenAI({
    apiKey: key, vertexai: false, httpOptions: { timeout: aiTimeoutMs, retryOptions: { attempts: 1 } },
  });
  return async (name, instruction, data, shape) => {
    try {
      const result = await client.models.generateContent({
        model, contents: JSON.stringify(data),
        config: {
          systemInstruction: systemInstruction(instruction),
          responseMimeType: "application/json",
          responseJsonSchema: jsonSchema(shape),
        },
      });
      const reason = result.candidates?.[0]?.finishReason;
      checkFinish(name, reason, !!result.promptFeedback?.blockReason ||
        (!!reason && !["STOP", "MAX_TOKENS", "OTHER", "FINISH_REASON_UNSPECIFIED"].includes(reason)));
      return result.text ?? "";
    } catch (error) {
      if (error instanceof ApiError && error.status === 400 &&
          /input token count .*exceeds|maximum context length/i.test(error.message)) {
        throw new GenerationError(name, "too_large", 400, undefined, false, undefined, "input");
      }
      throw error;
    }
  };
}
