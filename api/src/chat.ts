import { DailyLimitError } from "./http.js";
import { Router, type Request } from "express";
import { z } from "zod";
import { answerQuestion, REFUSAL, type Turn } from "./answer.js";
import { pool, tx } from "./db.js";
import { HttpError } from "./http.js";

const chatBody = z.object({
  question: z.string(),
  conversationId: z.string().uuid().optional(),
  documentIds: z.array(z.string().uuid()).optional(),
});

type Citation = {
  n: number;
  documentId: string | null;
  docTitle: string;
  versionNo: number;
  page: number | null;
  quote: string | null;
  stale: boolean;
};

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "answered" | "refused" | "removed";
  citations: Citation[];
  createdAt: string;
};

function mapCitation(row: {
  n: number;
  document_id: string | null;
  doc_title: string;
  version_no: number;
  page: number | null;
  quote: string | null;
  chunk_id: string | null;
}): Citation {
  return {
    n: row.n,
    documentId: row.document_id,
    docTitle: row.doc_title,
    versionNo: row.version_no,
    page: row.page,
    quote: row.quote,
    stale: row.chunk_id == null,
  };
}

async function citationsForMessages(userId: string, messageIds: string[]): Promise<Map<string, Citation[]>> {
  const out = new Map<string, Citation[]>();
  if (!messageIds.length) return out;
  const r = await pool.query(
    `SELECT message_id, n, document_id, doc_title, version_no, page, quote, chunk_id
     FROM citations WHERE user_id = $1 AND message_id = ANY($2)
     ORDER BY n`,
    [userId, messageIds],
  );
  for (const row of r.rows) {
    const list = out.get(row.message_id) ?? [];
    list.push(mapCitation(row));
    out.set(row.message_id, list);
  }
  return out;
}

function processingNotice(n: number): string {
  if (n === 1) return "1 document is still processing and was not searched.";
  return `${n} documents are still processing and were not searched.`;
}

async function readyDocCount(userId: string, documentIds?: string[]): Promise<number> {
  const r = await pool.query(
    `SELECT COUNT(*)::int AS n FROM documents d
     JOIN document_versions v ON v.id = d.current_version_id AND v.status = 'ready'
     WHERE d.user_id = $1 AND ($2::uuid[] IS NULL OR d.id = ANY($2))`,
    [userId, documentIds?.length ? documentIds : null],
  );
  return r.rows[0].n as number;
}

async function processingDocCount(userId: string): Promise<number> {
  const r = await pool.query(
    `SELECT COUNT(*)::int AS n FROM documents d
     WHERE d.user_id = $1
       AND EXISTS (
         SELECT 1 FROM document_versions v
         WHERE v.document_id = d.id AND v.user_id = $1 AND v.status = 'processing'
       )`,
    [userId],
  );
  return r.rows[0].n as number;
}

async function loadHistory(userId: string, conversationId: string): Promise<Turn[]> {
  const r = await pool.query(
    `SELECT role, content FROM messages
     WHERE conversation_id = $1 AND user_id = $2 AND status <> 'removed'
     ORDER BY created_at DESC LIMIT 6`,
    [conversationId, userId],
  );
  return r.rows.reverse().map(row => ({ role: row.role as Turn["role"], content: row.content }));
}

export const chatRouter = Router();

chatRouter.get("/conversations", async (req: Request, res) => {
  const r = await pool.query(
    `SELECT id, title, created_at FROM conversations WHERE user_id = $1 ORDER BY created_at DESC`,
    [req.userId],
  );
  res.json({
    conversations: r.rows.map(row => ({
      id: row.id,
      title: row.title,
      createdAt: new Date(row.created_at).toISOString(),
    })),
  });
});

chatRouter.get("/conversations/:id", async (req: Request, res) => {
  const conv = await pool.query(
    `SELECT id, title, created_at FROM conversations WHERE id = $1 AND user_id = $2`,
    [req.params.id, req.userId],
  );
  if (!conv.rowCount) throw new HttpError(404, "Not found.");
  const msgs = await pool.query(
    `SELECT id, role, content, status, created_at FROM messages
     WHERE conversation_id = $1 AND user_id = $2 ORDER BY created_at`,
    [req.params.id, req.userId],
  );
  const assistantIds = msgs.rows.filter(m => m.role === "assistant").map(m => m.id);
  const cites = await citationsForMessages(req.userId!, assistantIds);
  const messages: Message[] = msgs.rows.map(row => ({
    id: row.id,
    role: row.role,
    content: row.content,
    status: row.status,
    citations: row.role === "assistant" ? (cites.get(row.id) ?? []) : [],
    createdAt: new Date(row.created_at).toISOString(),
  }));
  res.json({
    conversation: {
      id: conv.rows[0].id,
      title: conv.rows[0].title,
      createdAt: new Date(conv.rows[0].created_at).toISOString(),
    },
    messages,
  });
});

chatRouter.delete("/conversations/:id", async (req: Request, res) => {
  const r = await pool.query(`DELETE FROM conversations WHERE id = $1 AND user_id = $2`, [req.params.id, req.userId]);
  if (!r.rowCount) throw new HttpError(404, "Not found.");
  res.json({ ok: true });
});

chatRouter.post("/chat", async (req: Request, res) => {
  const parsed = chatBody.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Type a question first.");

  let question = parsed.data.question.trim();
  if (!question) throw new HttpError(400, "Type a question first.");

  const notices: string[] = [];
  if (question.length > 2000) {
    question = question.slice(0, 2000);
    notices.push("Your question was shortened to 2000 characters.");
  }

  const userId = req.userId!;
  const { conversationId: existingConvId, documentIds } = parsed.data;

  if (existingConvId) {
    const c = await pool.query(`SELECT id FROM conversations WHERE id = $1 AND user_id = $2`, [existingConvId, userId]);
    if (!c.rowCount) throw new HttpError(404, "Not found.");
  }

  if (!(await readyDocCount(userId, documentIds))) {
    throw new HttpError(409, "Upload a document first, or wait for processing to finish.");
  }

  const processing = await processingDocCount(userId);
  if (processing) notices.push(processingNotice(processing));

  const history = existingConvId ? await loadHistory(userId, existingConvId) : [];

  let answer;
  try {
    answer = await answerQuestion(userId, question, history, documentIds);
  } catch (e) {
    if (e instanceof DailyLimitError) throw new HttpError(503, e.message);
    throw new HttpError(503, "The AI service is busy. Please try again in a minute.");
  }

  const title = question.slice(0, 60);
  const result = await tx(async c => {
    let conversationId = existingConvId;
    if (!conversationId) {
      const ins = await c.query(
        `INSERT INTO conversations(user_id, title) VALUES ($1, $2) RETURNING id`,
        [userId, title],
      );
      conversationId = ins.rows[0].id;
    }

    await c.query(
      `INSERT INTO messages(conversation_id, user_id, role, content, status) VALUES ($1,$2,'user',$3,'answered')`,
      [conversationId, userId, question],
    );

    const status = answer.status;
    const content = answer.status === "refused" ? REFUSAL : answer.content;
    const msg = await c.query(
      `INSERT INTO messages(conversation_id, user_id, role, content, status)
       VALUES ($1,$2,'assistant',$3,$4) RETURNING id, role, content, status, created_at`,
      [conversationId, userId, content, status],
    );
    const assistant = msg.rows[0];

    const citations: Citation[] = [];
    if (answer.status === "answered") {
      for (const cit of answer.citations) {
        await c.query(
          `INSERT INTO citations(message_id, user_id, document_id, version_id, chunk_id, n, doc_title, version_no, page, quote)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            assistant.id,
            userId,
            cit.hit.documentId,
            cit.hit.versionId,
            cit.hit.chunkId,
            cit.n,
            cit.hit.docTitle,
            cit.hit.versionNo,
            cit.hit.pageStart,
            cit.quote,
          ],
        );
        citations.push({
          n: cit.n,
          documentId: cit.hit.documentId,
          docTitle: cit.hit.docTitle,
          versionNo: cit.hit.versionNo,
          page: cit.hit.pageStart,
          quote: cit.quote,
          stale: false,
        });
      }
    }

    return { conversationId: conversationId!, assistant, citations };
  });

  const message: Message = {
    id: result.assistant.id,
    role: "assistant",
    content: result.assistant.content,
    status: result.assistant.status,
    citations: result.citations,
    createdAt: new Date(result.assistant.created_at).toISOString(),
  };

  const body: { conversationId: string; message: Message; notice?: string } = {
    conversationId: result.conversationId,
    message,
  };
  if (notices.length) body.notice = notices.join(" ");
  res.json(body);
});