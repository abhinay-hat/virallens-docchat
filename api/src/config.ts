function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}. Copy .env.example to .env.`);
  return v;
}

const list = (v: string | undefined, fallback: string) => (v ?? fallback).split(",").map(s => s.trim()).filter(Boolean);

/** One OpenAI-compatible endpoint with one key. The router in llm.ts pools these. */
export type Provider = { id: string; baseUrl: string; key: string; chatModels: string[]; embedModel: string | null };

const embedModel = process.env.EMBED_MODEL ?? "nvidia/nemotron-3.5-embed-1b:free";

/**
 * Every provider whose key is set. Chat goes to the first healthy one in this order, so the
 * fast free tiers (Groq, Cerebras, Google) answer questions and OpenRouter's daily free quota
 * is kept for embeddings. Embeddings only use providers that serve EMBED_MODEL: vectors from
 * two different models cannot be compared, so embeddings never switch model, only key.
 */
function providers(): Provider[] {
  const out: Provider[] = [];
  if (process.env.GROQ_API_KEY) out.push({ id: "groq", baseUrl: "https://api.groq.com/openai/v1", key: process.env.GROQ_API_KEY,
    chatModels: list(process.env.GROQ_CHAT_MODELS, "openai/gpt-oss-120b,qwen/qwen3.8-27b"), embedModel: null });
  if (process.env.CEREBRAS_API_KEY) out.push({ id: "cerebras", baseUrl: "https://api.cerebras.ai/v1", key: process.env.CEREBRAS_API_KEY,
    chatModels: list(process.env.CEREBRAS_CHAT_MODELS, "gpt-oss-120b"), embedModel: null });
  if (process.env.GOOGLE_API_KEY) out.push({ id: "google", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", key: process.env.GOOGLE_API_KEY,
    chatModels: list(process.env.GOOGLE_CHAT_MODELS, "gemini-2.5-flash"), embedModel: null });
  // Several OpenRouter keys (OPENROUTER_API_KEYS, comma-separated) each become a candidate. The free
  // daily cap is per account, so extra keys only add quota when they come from different accounts.
  const orKeys = list(process.env.OPENROUTER_API_KEYS || process.env.OPENROUTER_API_KEY, "");
  orKeys.forEach((key, i) => out.push({ id: orKeys.length > 1 ? `openrouter-${i + 1}` : "openrouter", baseUrl: "https://openrouter.ai/api/v1", key,
    chatModels: list(process.env.CHAT_MODELS, "nvidia/nemotron-3-ultra-550b-a55b:free,nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free"), embedModel }));
  // Any other OpenAI-compatible API (for example OpenAI itself) for both chat and embeddings.
  if (process.env.LLM_BASE_URL && process.env.LLM_API_KEY) out.push({ id: "custom", baseUrl: process.env.LLM_BASE_URL.replace(/\/$/, ""), key: process.env.LLM_API_KEY,
    chatModels: list(process.env.CHAT_MODELS, ""), embedModel });
  if (!out.some(p => p.embedModel)) throw new Error("Missing env OPENROUTER_API_KEY (or LLM_BASE_URL + LLM_API_KEY). Copy .env.example to .env.");
  return out;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://docchat:docchat@localhost:5434/docchat",
  jwtSecret: need("JWT_SECRET"),
  providers: providers(),
  embedModel,
  embedDims: 2048,
  maxUploadBytes: 20 * 1024 * 1024,
  maxPages: 500,
};
