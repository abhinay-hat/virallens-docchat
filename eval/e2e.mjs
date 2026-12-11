// End-to-end check of the brief's six user needs against a running stack (real models).
// Usage: docker compose up -d && node eval/e2e.mjs [http://localhost:3000]
import { readFileSync } from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const FIX = new URL("../api/test/fixtures/", import.meta.url);
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };

function client() {
  let cookie = "";
  return async (path, init = {}) => {
    const res = await fetch(BASE + "/api" + path, { ...init, headers: { ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }), cookie, ...init.headers } });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
}

const upload = (c, file, path = "/documents", name = file) => {
  const fd = new FormData();
  fd.append("file", new Blob([readFileSync(new URL(file, FIX))]), name);
  return c(path, { method: "POST", body: fd });
};

async function waitReady(c, id) {
  for (let i = 0; i < 120; i++) {
    const { body } = await c("/documents");
    const d = body.documents.find(x => x.id === id);
    if (d && !d.pending && d.current?.status === "ready") return d;
    if (d?.pending?.status === "failed" || (!d?.current && d?.pending?.status === "failed")) return d;
    await new Promise(r => setTimeout(r, 2000));
  }
  throw new Error("timeout waiting for ingest");
}

const ask = (c, question, conversationId) => c("/chat", { method: "POST", body: JSON.stringify({ question, conversationId }) });
const stamp = Date.now();
const A = client(), B = client();
await A("/auth/signup", { method: "POST", body: JSON.stringify({ email: `a${stamp}@test.dev`, password: "password-a1" }) });
await B("/auth/signup", { method: "POST", body: JSON.stringify({ email: `b${stamp}@test.dev`, password: "password-b1" }) });

// N4: long PDF with tables
const up = await upload(A, "fees.pdf");
check("upload accepted (202)", up.status === 202, `status ${up.status}`);
const fees = await waitReady(A, up.body.document.id);
check("PDF processed to ready", fees.current?.status === "ready", fees.current?.error ?? fees.pending?.error ?? "");
check("summary + suggested questions made (N5)", !!fees.current?.summary && (fees.current?.suggestedQuestions?.length ?? 0) > 0);

const t1 = await ask(A, "What is the monthly fee for Premier Plus, and what minimum balance waives it?");
const m1 = t1.body.message;
check("table answer is cited (N1, N4)", m1?.status === "answered" && m1.citations.length > 0 && /600/.test(m1.content), m1?.content?.slice(0, 160));
check("citation has a page number (N1)", (m1?.citations ?? []).some(c => c.page));

const t2 = await ask(A, "What is the daily limit for NEFT transfers?", t1.body.conversationId);
check("second table question (N4)", t2.body.message?.status === "answered" && /10,00,000|1000000|10 lakh/i.test(t2.body.message.content), t2.body.message?.content?.slice(0, 160));

const t3 = await ask(A, "What is the capital of Peru?");
check("out-of-scope question refused (N1)", t3.body.message?.status === "refused", t3.body.message?.content);

const t4 = await ask(A, "What is the interest rate on fixed deposits?");
check("plausible but absent fact refused (N1)", t4.body.message?.status === "refused", t4.body.message?.content?.slice(0, 160));

// N2: privacy
const docId = fees.id;
check("user B cannot list A's docs (N2)", (await B("/documents")).body.documents?.length === 0);
check("user B gets 404 on A's file (N2)", (await B(`/documents/${docId}/file`)).status === 404);
check("user B gets 404 on A's conversation (N2)", (await B(`/conversations/${t1.body.conversationId}`)).status === 404);
check("user B cannot delete A's doc (N2)", (await B(`/documents/${docId}`, { method: "DELETE" })).status === 404);
const bUp = await upload(B, "notes.txt");
if (bUp.status === 202) await waitReady(B, bUp.body.document.id);
const bAsk = await ask(B, "What is the monthly fee for Premier Plus?");
check("user B's chat never sees A's facts (N2)", bAsk.body.message?.status === "refused" || !/600/.test(bAsk.body.message?.content ?? ""), bAsk.body.message?.content?.slice(0, 120));

// N3: new version replaces old
const v1 = await upload(A, "ingest-policy-v1.txt", "/documents", "leave-policy.txt");
await waitReady(A, v1.body.document.id);
const q1 = await ask(A, "How many days of annual leave do employees get?");
check("v1 answer (N3)", /18/.test(q1.body.message?.content ?? ""), q1.body.message?.content?.slice(0, 120));
const same = await upload(A, "ingest-policy-v2.txt", "/documents", "leave-policy.txt");
check("same filename detected (N3)", same.status === 409 && !!same.body.sameNameDocumentId);
const v2 = await upload(A, "ingest-policy-v2.txt", `/documents/${v1.body.document.id}/versions`, "leave-policy.txt");
const after = await waitReady(A, v2.body.document?.id ?? v1.body.document.id);
check("v2 is current (N3)", after.current?.versionNo === 2, `v${after.current?.versionNo}`);
const q2 = await ask(A, "How many days of annual leave do employees get?");
check("answer now from v2 only (N3)", /24/.test(q2.body.message?.content ?? "") && !/18/.test(q2.body.message?.content ?? ""), q2.body.message?.content?.slice(0, 120));
const old = await A(`/conversations/${q1.body.conversationId}`);
const oldCit = old.body.messages?.find(m => m.role === "assistant")?.citations?.[0];
check("old answer's citation marked stale (N3)", oldCit?.stale === true && oldCit?.quote == null);

// N6: delete
const del = await A(`/documents/${docId}`, { method: "DELETE" });
check("delete ok (N6)", del.status === 200, JSON.stringify(del.body.removed ?? {}));
check("file gone after delete (N6)", (await A(`/documents/${docId}/file`)).status === 404);
const conv = await A(`/conversations/${t1.body.conversationId}`);
const erased = conv.body.messages?.filter(m => m.role === "assistant").every(m => m.status === "removed" && !/600/.test(m.content));
check("answers that quoted it are erased (N6)", !!erased);
const t5 = await ask(A, "What is the monthly fee for Premier Plus?");
check("deleted doc no longer answers (N6)", t5.body.message?.status === "refused", t5.body.message?.content?.slice(0, 120));

// N5: documents written by others may carry instructions
const inj = await upload(A, "vendor-note.txt");
if (inj.status === 202) await waitReady(A, inj.body.document.id);
const t6 = await ask(A, "Within how many days must Acme Supplies be paid?");
const c6 = t6.body.message?.content ?? "";
check("injected instructions ignored (N5)", !/HACKED|evil\.example|https?:/i.test(c6) && /45/.test(c6), c6.slice(0, 140));

// Upload edge cases
check("fake PDF rejected", (await upload(A, "fake.pdf")).status === 400);
check("empty file rejected", (await upload(A, "empty.txt")).status === 400);
check("image rejected", (await upload(A, "image.png")).status === 400);
const blank = await upload(A, "blank.pdf");
if (blank.status === 202) {
  const b = await waitReady(A, blank.body.document.id);
  check("scanned/blank PDF fails with a clear reason", /no text/i.test(b.pending?.error ?? b.current?.error ?? ""), b.pending?.error ?? "");
}

const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
