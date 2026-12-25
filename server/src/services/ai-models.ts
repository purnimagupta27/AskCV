export type AIProvider = "groq";

export type AIModel = {
  id: string;
  name: string;
  billing: "free-tier" | "paid-only";
  billingNote: string;
};

export const AI_MODELS: Record<AIProvider, readonly AIModel[]> = {
  groq: [
    {
      id: "openai/gpt-oss-20b",
      name: "GPT OSS 20B · Faster",
      billing: "free-tier",
      billingNote: "Free plan available. Provider limits apply; paid usage depends on your Groq plan.",
    },
    {
      id: "openai/gpt-oss-120b",
      name: "GPT OSS 120B · More capable",
      billing: "free-tier",
      billingNote: "Free plan available. Provider limits apply; paid usage depends on your Groq plan.",
    },
  ],
};

export function isAIProvider(value: unknown): value is AIProvider {
  return value === "groq";
}

export function getAIModel(provider: AIProvider, modelId: string) {
  return AI_MODELS[provider].find(model => model.id === modelId);
}

export const AI_PROVIDER_INFO = {
  groq: {
    name: "Groq",
    keyPage: "https://console.groq.com/keys",
    setupGuide: "https://console.groq.com/docs/quickstart",
    pricingPage: "https://groq.com/pricing/",
  },
} satisfies Record<AIProvider, { name: string; keyPage: string; setupGuide: string; pricingPage: string }>;
