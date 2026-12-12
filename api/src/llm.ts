import { DailyLimitError } from "./http.js";
import { config } from "./config.js";

const headers = () => ({
  Authorization: `Bearer ${config.llmKey}`,
  "Content-Type": "application/json",
  "X-Title": "docchat",
});

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function post(path: string, body: unknown, tries = 4): Promise<any> {
  let last = "";
  for (let i = 0; i < tries; i++) {
    const r = await fetch(config.llmBaseUrl + path, { method: "POST", headers: headers(), body: JSON.stringify(body) });
    const text = await r.text();
    if (r.ok) {
      const j = JSON.parse(text);
      if (!j.error) return j;
      last = JSON.stringify(j.error).slice(0, 300);
    } else {
      last = `${r.status} ${text.slice(0, 300)}`;
      // Daily free-model cap: retrying cannot help until the reset (00:00 UTC).
      if (/per-day|per day/i.test(text)) throw new DailyLimitError();
      if (r.status < 500 && r.status !== 429) break;
    }
    await sleep(800 * 2 ** i);
  }
  throw new Error(`OpenRouter ${path} failed: ${last}`);
}

/** Embed texts in batches of 32. Returns one 2048-dim vector per text. */
export async function embed(texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 32) {
    const batch = texts.slice(i, i + 32);
    const j = await post("/embeddings", { model: config.embedModel, input: batch, ...(config.llmBaseUrl.includes("openai.com") ? { dimensions: config.embedDims } : {}) });
    const rows = [...j.data].sort((a: any, b: any) => a.index - b.index);
    for (const d of rows) out.push(d.embedding);
  }
  if (out.length !== texts.length) throw new Error("Embedding count mismatch");
  return out;
}

export type ChatMsg = { role: "system" | "user" | "assistant"; content: string };

/** Chat completion with model fallback across the free models in config.chatModels. */
export async function chat(messages: ChatMsg[], opts: { maxTokens?: number; temperature?: number } = {}): Promise<{ text: string; model: string }> {
  let lastErr: unknown;
  for (const model of config.chatModels) {
    try {
      const j = await post("/chat/completions", {
        model, messages, max_tokens: opts.maxTokens ?? 1200, temperature: opts.temperature ?? 0,
      }, 2);
      const text: string = j.choices?.[0]?.message?.content ?? "";
      if (text.trim()) return { text, model };
      lastErr = new Error(`${model} returned empty text`);
    } catch (e) { if (e instanceof DailyLimitError) throw e; lastErr = e; }
  }
  throw lastErr instanceof Error ? lastErr : new Error("All chat models failed");
}
