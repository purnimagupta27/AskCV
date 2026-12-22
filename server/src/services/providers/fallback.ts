import { aiConfig, type AIConfig } from "../../config/ai.config.js";
import { generationError, GenerationError, withRateLimitRecovery, type Complete } from "../completion.js";
import { cloudflareProvider } from "./cloudflare.provider.js";
import { geminiProvider } from "./gemini.provider.js";
import { groqProvider } from "./groq.provider.js";
import { openrouterProvider } from "./openrouter.provider.js";
import type { Operation, Provider, Providers, ProviderSession, Stage } from "./provider.types.js";

const routes = {
  input_validation: ["gemini", "cloudflare"],
  interview_report: ["groq", "openrouter"],
} as const satisfies Record<Stage, readonly [Provider, Provider]>;

export function configuredProviders(config: AIConfig): Providers {
  const providers: Providers = {};
  if (config.gemini.key) providers.gemini = geminiProvider(config.gemini);
  if (config.cloudflare.key && config.cloudflare.account) providers.cloudflare = cloudflareProvider(config.cloudflare);
  if (config.groq.key) providers.groq = groqProvider(config.groq);
  if (config.openrouter.key) providers.openrouter = openrouterProvider(config.openrouter);
  return providers;
}

function eligible(failure: GenerationError) {
  return failure.reason === "rate_limit" || failure.reason === "timeout" ||
    failure.reason === "connection" || failure.reason === "too_large" ||
    (failure.reason === "provider" && [500, 502, 503, 504].includes(failure.status ?? 0));
}

type Event = {
  stage: Stage;
  provider: Provider;
  reason: GenerationError["reason"] | "unconfigured" | "legacy_validation";
  status?: number | undefined;
  fallback?: Provider;
};

const reportedConfig = new Set<string>();
function logProviderEvent(event: Event) {
  if (event.reason === "unconfigured" || event.reason === "legacy_validation") {
    const key = event.provider + ":" + event.reason;
    if (reportedConfig.has(key)) return;
    reportedConfig.add(key);
  }
  console.warn("AI provider", event);
}

// The session belongs to one report. A failed provider stays out of its
// remaining calls, including partial repairs, without affecting other users.
export function createProviderSession(
  providers = configuredProviders(aiConfig()),
  log: (event: Event) => void = logProviderEvent,
): ProviderSession {
  const active = new Map<Stage, Provider>();
  const runners = new Map<string, Complete>();
  for (const stage of Object.keys(routes) as Stage[]) {
    const [primary, secondary] = routes[stage];
    for (const name of routes[stage]) {
      if (!providers[name]) log({ stage, provider: name, reason: "unconfigured" });
    }
    if (providers[primary]) active.set(stage, primary);
    else if (providers[secondary]) active.set(stage, secondary);
  }
  // Preserve Groq validation during gradual setup. Never send
  // validation to a report provider after a configured validator fails.
  if (!active.has("input_validation") && providers.groq) {
    active.set("input_validation", "groq");
    log({ stage: "input_validation", provider: "groq", reason: "legacy_validation" });
  }

  function runnerFor(stage: Stage, name: Provider) {
    // A single configured provider keeps its bounded transient retries.
    // For a pair, do not wait for a rate-limit reset or double-retry errors.
    const paired = routes[stage].every(id => providers[id]);
    const key = name + (paired ? ":paired" : ":single");
    const cached = runners.get(key);
    if (cached) return cached;
    const provider = providers[name];
    if (!provider) throw new GenerationError(stage, "provider", 503);
    const runner = withRateLimitRecovery(provider, undefined, !paired);
    runners.set(key, runner);
    return runner;
  }

  return {
    async execute<T>(stage: Stage, operation: Operation<T>) {
      const [primary, secondary] = routes[stage];
      const canSwitch = () => active.get(stage) === primary && !!providers[secondary];
      function switchProvider(failure: GenerationError) {
        log({ stage, provider: primary, reason: failure.reason, status: failure.status, fallback: secondary });
        active.set(stage, secondary);
      }
      const run: Complete = async (...args) => {
        if (args[0] !== stage) throw new GenerationError(stage, "provider");
        const name = active.get(stage);
        if (!name) throw new GenerationError(stage, "provider", 503);
        try {
          return await runnerFor(stage, name)(...args);
        } catch (error) {
          const failure = generationError(stage, error);
          if (!canSwitch() || !eligible(failure)) throw failure;
          switchProvider(failure);
          return runnerFor(stage, secondary)(...args);
        }
      };
      for (;;) {
        try {
          return await operation(run);
        } catch (error) {
          // Give normal correction prompts and partial repairs the first
          // chance to recover. A valid negative assessment returns normally.
          const failure = generationError(stage, error);
          if (failure.reason === "invalid_output" && canSwitch()) {
            switchProvider(failure);
            continue;
          }
          const provider = active.get(stage);
          if (provider) log({ stage, provider, reason: failure.reason, status: failure.status });
          throw failure;
        }
      }
    },
  };
}

export function runStage<T>(runner: Complete | ProviderSession, stage: Stage, operation: Operation<T>) {
  return typeof runner === "function" ? operation(runner) : runner.execute(stage, operation);
}
