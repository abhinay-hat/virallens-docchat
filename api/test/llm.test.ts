import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Offline: fetch is replaced, so no provider is called.
process.env.GROQ_API_KEY = "test-groq";
process.env.CEREBRAS_API_KEY = "test-cerebras";
process.env.OPENROUTER_API_KEYS = "test-or-1,test-or-2";
process.env.JWT_SECRET ??= "test";

type Reply = { status: number; body: unknown };
const calls: { url: string; model: string; key: string }[] = [];
let replyFor: (url: string, model: string, key: string) => Reply;

beforeAll(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const model = JSON.parse(String(init.body)).model;
    const key = String((init.headers as Record<string, string>).Authorization).replace("Bearer ", "");
    calls.push({ url, model, key });
    const r = replyFor(url, model, key);
    return new Response(JSON.stringify(r.body), { status: r.status });
  }));
});

const ok = (text: string): Reply => ({ status: 200, body: { choices: [{ message: { content: text } }] } });
const vectors = (n: number): Reply => ({ status: 200, body: { data: Array.from({ length: n }, (_, index) => ({ index, embedding: [index] })) } });

describe("provider router", async () => {
  const llm = await import("../src/llm.js");
  const { DailyLimitError } = await import("../src/http.js");
  afterEach(() => { calls.length = 0; llm.resetHealth(); });

  it("moves to the next provider on a 429 and skips the cooling one next time", async () => {
    replyFor = url => url.includes("groq") ? { status: 429, body: { error: "rate limited" } } : ok("from cerebras");
    const first = await llm.chat([{ role: "user", content: "hi" }]);
    expect(first.model).toBe("cerebras/gpt-oss-120b");
    expect(calls.filter(c => c.url.includes("groq")).length).toBe(2); // both Groq models tried once

    calls.length = 0;
    const second = await llm.chat([{ role: "user", content: "hi" }]);
    expect(second.model).toBe("cerebras/gpt-oss-120b");
    expect(calls[0].url).toContain("cerebras"); // cooling Groq models now go last
  });

  it("keeps embeddings on the embedding model and rotates keys, never chat-only providers", async () => {
    replyFor = (_url, _model, key) => key === "test-or-1" ? { status: 429, body: { error: { message: "free-models-per-day" } } } : vectors(2);
    const out = await llm.embed(["a", "b"]);
    expect(out).toHaveLength(2);
    expect(calls.every(c => c.url.includes("openrouter") && c.model.includes("embed"))).toBe(true);
    expect(calls.map(c => c.key)).toEqual(["test-or-1", "test-or-2"]);
  });

  it("reports the daily quota only when every embedding key is out for the day", async () => {
    replyFor = () => ({ status: 429, body: { error: { message: "Rate limit exceeded: free-models-per-day" } } });
    await expect(llm.embed(["a"])).rejects.toBeInstanceOf(DailyLimitError);
  });
});
