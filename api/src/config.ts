function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}. Copy .env.example to .env.`);
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://docchat:docchat@localhost:5434/docchat",
  jwtSecret: need("JWT_SECRET"),
  // Any OpenAI-compatible API. Default: OpenRouter free models. Set LLM_BASE_URL=https://api.openai.com/v1 to use OpenAI.
  llmBaseUrl: process.env.LLM_BASE_URL ?? "https://openrouter.ai/api/v1",
  llmKey: process.env.LLM_API_KEY ?? need("OPENROUTER_API_KEY"),
  chatModels: (process.env.CHAT_MODELS ??
    "nvidia/nemotron-3-ultra-550b-a55b:free,nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free").split(",").map(s => s.trim()),
  embedModel: process.env.EMBED_MODEL ?? "nvidia/nemotron-3.5-embed-1b:free",
  embedDims: 2048,
  maxUploadBytes: 20 * 1024 * 1024,
  maxPages: 500,
};
