import type { AIConfig } from "../../config/ai.config.js";
import type { Complete } from "../completion.js";

export type Provider = keyof AIConfig;
export type Providers = Partial<Record<Provider, Complete>>;
export type Stage = "input_validation" | "interview_report";
export type Operation<T> = (run: Complete) => Promise<T>;
export interface ProviderSession {
  execute<T>(stage: Stage, operation: Operation<T>): Promise<T>;
}
