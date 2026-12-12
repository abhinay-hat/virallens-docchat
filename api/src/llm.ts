import { DailyLimitError } from "./http.js";
import { config, type Provider } from "./config.js";

/**
 * Every free tier is rate-limited, and a limit is low enough to hit inside one demo. So each
 * configured (provider, model) pair is a candidate in a pool. A 429 is not an error for the user:
 * the candidate cools down and the call moves to the next one. Only when every candidate is out
 * for the day does the user see the quota message.
 */
type Candidate = { provider: Provider; model: string; name: string };
type Health = { coolUntil: number; daily: boolean; failures: number };

const health = new Map<string, Health>();
const state = (c: Candidate) => health.get(c.name) ?? { coolUntil: 0, daily: false, failures: 0 };

const nextUtcMidnight = () => { const d = new Date(); d.setUTCHours(24, 0, 0, 0); return d.getTime(); };

function cool(c: Candidate, ms: number, daily = false) {
  const h = state(c);
  health.set(c.name, { coolUntil: Date.now() + ms, daily, failures: h.failures + 1 });
}

/** Healthy candidates first, in configured order; cooling ones last rather than dropped. */
function order(list: Candidate[]): Candidate[] {
  const now = Date.now();
  return list.map((c, i) => ({ c, i, h: state(c) }))
    .sort((a, b) => Number(a.h.coolUntil > now) - Number(b.h.coolUntil > now) || a.h.failures - b.h.failures || a.i - b.i)
    .map(x => x.c);
}

const chatPool = (): Candidate[] => config.providers.flatMap(p => p.chatModels.map(model => ({ provider: p, model, name: `${p.id}/${model}` })));
const embedPool = (): Candidate[] => config.providers.filter(p => p.embedModel).map(p => ({ provider: p, model: p.embedModel!, name: `${p.id}/${p.embedModel}` }));

class Skip extends Error {}

async function call(c: Candidate, path: string, body: Record<string, unknown>): Promise<any> {
  let r: Response;
  try {
    r = await fetch(c.provider.baseUrl + path, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.provider.key}`, "Content-Type": "application/json", "X-Title": "docchat" },
      body: JSON.stringify({ ...body, model: c.model }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    cool(c, 15_000);
    throw new Skip(`${c.name}: network error or timeout`);
  }
  const text = await r.text();
  if (r.ok) {
    const j = JSON.parse(text);
    if (!j.error) { health.set(c.name, { coolUntil: 0, daily: false, failures: 0 }); return j; }
    cool(c, 15_000);
    throw new Skip(`${c.name}: ${JSON.stringify(j.error).slice(0, 200)}`);
  }
  if (/per-day|per day|daily/i.test(text)) cool(c, nextUtcMidnight() - Date.now(), true);
  else if (r.status === 429) cool(c, 1000 * (Number(r.headers.get("retry-after")) || 60));
  else if (r.status === 401 || r.status === 402 || r.status === 403) cool(c, 3600_000);
  else cool(c, r.status >= 500 ? 15_000 : 60_000);
  throw new Skip(`${c.name}: ${r.status} ${text.slice(0, 200)}`);
}

/** Try each candidate once, best first. All out for the day -> DailyLimitError (the UI explains it). */
async function route<T>(pool: Candidate[], attempt: (c: Candidate) => Promise<T>): Promise<T> {
  const errors: string[] = [];
  for (const c of order(pool)) {
    try { return await attempt(c); } catch (e) {
      if (!(e instanceof Skip)) throw e;
      errors.push(e.message);
    }
  }
  if (pool.length && pool.every(c => state(c).daily)) throw new DailyLimitError();
  throw new Error(`All AI providers failed: ${errors.join(" | ").slice(0, 600)}`);
}

/** Embed texts in batches of 32. Returns one 2048-dim vector per text, always from EMBED_MODEL. */
export async function embed(texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 32) {
    const batch = texts.slice(i, i + 32);
    const j = await route(embedPool(), c => call(c, "/embeddings", {
      input: batch, ...(c.provider.baseUrl.includes("openai.com") ? { dimensions: config.embedDims } : {}),
    }));
    const rows = [...j.data].sort((a: any, b: any) => a.index - b.index);
    for (const d of rows) out.push(d.embedding);
  }
  if (out.length !== texts.length) throw new Error("Embedding count mismatch");
  return out;
}

export type ChatMsg = { role: "system" | "user" | "assistant"; content: string };

/** Chat completion from the first healthy candidate. Returns which model answered. */
export async function chat(messages: ChatMsg[], opts: { maxTokens?: number; temperature?: number } = {}): Promise<{ text: string; model: string }> {
  return route(chatPool(), async c => {
    const j = await call(c, "/chat/completions", {
      messages, max_tokens: opts.maxTokens ?? 1200, temperature: opts.temperature ?? 0,
      // gpt-oss models think before answering; low effort keeps short calls from spending the budget on thinking.
      ...(c.model.includes("gpt-oss") ? { reasoning_effort: "low" } : {}),
    });
    const text: string = j.choices?.[0]?.message?.content ?? "";
    if (!text.trim()) { cool(c, 15_000); throw new Skip(`${c.name}: empty reply`); }
    return { text, model: c.name };
  });
}

/** For tests. */
export function resetHealth() { health.clear(); }
