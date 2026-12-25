import OpenAI from "openai";
import { z } from "zod";

// These codes may be logged or sent to the client. Never include model output.
const corrections = {
  compatibility_evidence: "Provide exact supporting excerpts from both documents and a non-empty compatibility.reason explaining the professional link. Classify as unrelated if there is no professional link.",
  invalid_json: "Return a complete JSON object without markdown.",
  schema_mismatch: "Supply all required fields with the exact types and enum values.",
  provider_schema_rejection: "Use the supplied JSON schema exactly.",
  job_quote_mismatch: "Copy jobQuote verbatim from jobDescription, without adding punctuation or rewriting.",
  skill_name_mismatch: "Copy the skill name exactly as written inside jobQuote. Do not rename it.",
  resume_quote_mismatch: "Copy evidence quotes verbatim from the resume. Use [] if unsupported.",
  invalid_score: "Score the resume between 0 and 100.",
  question_count: "Use exactly the requested question counts.",
  incomplete_question: "Supply a question, intention and answer for each entry.",
  unsupported_technology: "Use only technologies supported by the resume.",
  duplicate_question: "Return distinct questions across both sections.",
  invalid_plan: "Use days 1 through 7, each with a focus and at least one task.",
  missing_gap: "Use each verified skill name verbatim in a focus or task.",
  gap_order: "Cover required skills before preferred ones.",
  empty_skill_extraction: "Include all explicit hard skills, even those already present in the resume.",
};
type OutputDetail = keyof typeof corrections;
export class InvalidOutput extends Error {
  constructor(readonly detail: OutputDetail) {
    super(detail);
  }
}

export class GenerationError extends Error {
  constructor(
    readonly stage: string,
    readonly reason: "rate_limit" | "too_large" | "timeout" | "connection" | "provider" | "invalid_output",
    readonly status?: number,
    readonly retryAfter?: number,
    readonly tokensPerMinute = false,
    readonly detail?: OutputDetail,
    readonly limit?: "input" | "output",
  ) {
    super(`Invalid ${stage} response (${reason})`);
  }
}

// Never expose provider messages: they can include resume content or a failed generation.
export function generationError(stage: string, error: unknown) {
  if (error instanceof GenerationError) return error;
  const upstream = error as {
    status?: number; headers?: Headers;
    error?: { code?: string; message?: string; error?: { code?: string; message?: string } };
  } | null;
  const status = upstream?.status;
  const providerBody = upstream?.error?.error ?? upstream?.error;
  const code = providerBody?.code;
  if (status === 408 || error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name)) {
    return new GenerationError(stage, "timeout", status);
  }
  if (error instanceof TypeError && /fetch failed|network error|failed to fetch/i.test(error.message)) {
    return new GenerationError(stage, "connection");
  }
  if (status === 429) {
    const header = Number(upstream?.headers?.get?.("retry-after"));
    const message = providerBody?.message ?? "";
    const tpm = /tokens per minute\b|\bTPM\b/i.test(message);
    // Groq can return a fractional delay in the body even when Retry-After is absent or rounded.
    const hint = /try again in\s+(\d+(?:\.\d+)?)s\b/i.exec(message);
    const seconds = Math.max(Number.isFinite(header) ? header : 0, Number(hint?.[1] ?? 0));
    return new GenerationError(stage, "rate_limit", status,
      Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : undefined, tpm);
  }
  if (status === 413 || (status === 400 && code === "context_length_exceeded")) {
    return new GenerationError(stage, "too_large", status, undefined, false, undefined, "input");
  }
  if (error instanceof OpenAI.APIConnectionTimeoutError || status === 504) return new GenerationError(stage, "timeout", status);
  if (error instanceof OpenAI.APIConnectionError) return new GenerationError(stage, "connection");
  if (status && !(status === 400 && code === "json_validate_failed")) return new GenerationError(stage, "provider", status);
  const detail = error instanceof InvalidOutput ? error.detail
    : error instanceof SyntaxError ? "invalid_json"
    : error instanceof z.ZodError ? "schema_mismatch"
    : code === "json_validate_failed" ? "provider_schema_rejection" : undefined;
  return new GenerationError(stage, detail ? "invalid_output" : "provider", status, undefined, false, detail);
}

type Stage = "input_validation" | "interview_report";
export type Complete = (
  name: Stage,
  instruction: string,
  data: unknown,
  shape: z.ZodType,
  format?: "json_object",
) => Promise<string>;

// Keep provider error payloads private. Callers must validate any recovered JSON.
export function rejectedGeneration(error: unknown) {
  const envelope = (error as {
    error?: { failed_generation?: unknown; error?: { failed_generation?: unknown } };
  } | null)?.error;
  const body = envelope?.error ?? envelope;
  const raw = body?.failed_generation;
  if (typeof raw === "string") return raw;
  if (raw && typeof raw === "object") return JSON.stringify(raw);
}

// Share a bounded retry budget across both stages of one report.
// Retry only the throttled call, without spending an output-validation attempt.
export function withRateLimitRecovery(
  run: Complete,
  sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
): Complete {
  let waitedMs = 0;
  let retriedTransient = false;
  let blocked: GenerationError | undefined;
  return async (name, prompt, data, shape, format) => {
    if (blocked) throw blocked;
    for (let retries = 0; ; retries++) {
      try {
        return await run(name, prompt, data, shape, format);
      } catch (error) {
        const failure = generationError(name, error);
        // A rejected generation may only have extra fields. Strip them locally,
        // then let batch run its normal content checks before using the result.
        if (name === "interview_report" && failure.detail === "provider_schema_rejection") {
          const rejected = rejectedGeneration(error);
          if (rejected != null) {
            try {
              const parsed = shape.safeParse(JSON.parse(rejected));
              if (parsed.success) return JSON.stringify(parsed.data);
            } catch {
              // Malformed JSON follows the normal retry path.
            }
          }
        }
        const transient = failure.reason === "timeout" || failure.reason === "connection" ||
          [500, 502, 503, 504].includes(failure.status ?? 0);
        if (transient && !retriedTransient) {
          retriedTransient = true;
          await sleep(750 + Math.floor(Math.random() * 500));
          continue;
        }
        if (failure.reason !== "rate_limit") throw error;
        // Keep retries short so a report does not sit behind a long provider reset.
        const delay = (failure.retryAfter ?? 0) * 1000 + 500;
        const budgetMs = 5_000;
        if (!failure.retryAfter || retries >= 1 || waitedMs + delay > budgetMs) {
          blocked = failure;
          throw failure;
        }
        waitedMs += delay;
        await sleep(delay);
      }
    }
  };
}

export async function batch<T>(
  run: Complete,
  name: Stage,
  prompt: string,
  data: unknown,
  shape: z.ZodType,
  check: (raw: unknown) => T,
  attempts = 2,
): Promise<T> {
  let correction = "";
  let format: "json_object" | undefined;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const raw = await run(name, prompt + correction, data, shape, format);
      return check(JSON.parse(raw));
    } catch (e) {
      const failure = generationError(name, e);
      if (attempt + 1 >= attempts) throw failure;
      if (failure.reason !== "invalid_output") throw failure;
      if (name === "input_validation" && (failure.detail === "provider_schema_rejection" ||
          failure.detail === "schema_mismatch" || failure.detail === "invalid_json")) {
        format = "json_object";
      }
      correction = name === "input_validation"
        ? " Retry both field assessments and skill extraction. Use exact job and resume quotes; include each explicit hard skill, even when missing."
        : " Retry only the requested fields using the supplied data and schema.";
      if (failure.detail) correction += " " + corrections[failure.detail];
    }
  }
  throw Error("Invalid " + name + " response");
}
