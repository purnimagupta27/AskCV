export const aiTimeoutMs = 60_000;

export function aiConfig(env: NodeJS.ProcessEnv = process.env) {
  const key = (name: string) => env[name]?.trim() || "";
  return {
    gemini: {
      key: key("GEMINI_API_KEY"),
      model: key("GEMINI_MODEL") || "gemini-3.1-flash-lite",
    },
    cloudflare: {
      key: key("CLOUDFLARE_API_TOKEN"),
      account: key("CLOUDFLARE_ACCOUNT_ID"),
      model: key("CLOUDFLARE_MODEL") || "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    },
    groq: {
      key: key("GROQ_API_KEY"),
      model: key("GROQ_MODEL") || "openai/gpt-oss-20b",
    },
    openrouter: {
      key: key("OPENROUTER_API_KEY"),
      model: key("OPENROUTER_MODEL") || "openrouter/free",
    },
  };
}

export type AIConfig = ReturnType<typeof aiConfig>;
