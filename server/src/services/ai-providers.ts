import type { Complete } from "./completion.js";
import type { AIProvider } from "./ai-models.js";
import { createOpenAICompatibleCompletion } from "./openai-compatible.js";
import { resolveUserAI } from "./user-ai-settings.js";
import { enqueueReportGeneration } from "./report-queue.js";

export async function runWithUserAI<T>(
  userId: string,
  provider: unknown,
  model: unknown,
  task: (run: Complete, selection: { provider: AIProvider; model: string }) => Promise<T>,
): Promise<T> {
  const selection = await resolveUserAI(userId, provider, model);
  const run = createOpenAICompatibleCompletion(selection.provider, selection.apiKey, selection.model);
  return enqueueReportGeneration(() => task(run, selection));
}
