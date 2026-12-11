import { pool, toSql } from "./db.js";
import { embed } from "./llm.js";

export type Hit = {
  chunkId: string;
  documentId: string;
  versionId: string;
  docTitle: string;
  versionNo: number;
  pageStart: number | null;
  pageEnd: number | null;
  heading: string | null;
  kind: string;
  content: string;
  similarity: number | null; // cosine similarity, null if the chunk came only from full-text
  ftsRank: number | null;    // ts_rank_cd, null if the chunk came only from vector search
  score: number;             // RRF score
};

export type SearchResult = { hits: Hit[]; bestSimilarity: number; anyTextHit: boolean };

const RRF_K = 60;
const POOL = 30;

/**
 * Hybrid search over the user's current versions only: vector (exact cosine scan) + full-text,
 * merged with reciprocal rank fusion. Every branch filters by user_id and current_version_id.
 */
export async function search(userId: string, query: string, opts: { documentIds?: string[]; k?: number } = {}): Promise<SearchResult> {
  const k = opts.k ?? 8;
  const [vec] = await embed([query]);
  const docIds = opts.documentIds?.length ? opts.documentIds : null;
  const r = await pool.query(
    `WITH vec AS (
       SELECT c.id, 1 - (c.embedding <=> $2) AS sim,
              row_number() OVER (ORDER BY c.embedding <=> $2) AS rnk
       FROM chunks c JOIN documents d ON d.id = c.document_id AND d.current_version_id = c.version_id
       WHERE c.user_id = $1 AND d.user_id = $1 AND ($4::uuid[] IS NULL OR c.document_id = ANY($4))
       ORDER BY c.embedding <=> $2 LIMIT ${POOL}
     ),
     fts AS (
       SELECT c.id, ts_rank_cd(c.tsv, q) AS rank,
              row_number() OVER (ORDER BY ts_rank_cd(c.tsv, q) DESC) AS rnk
       FROM chunks c JOIN documents d ON d.id = c.document_id AND d.current_version_id = c.version_id,
            websearch_to_tsquery('english', $3) q
       WHERE c.user_id = $1 AND d.user_id = $1 AND ($4::uuid[] IS NULL OR c.document_id = ANY($4))
         AND c.tsv @@ q
       ORDER BY rank DESC LIMIT ${POOL}
     ),
     merged AS (
       SELECT coalesce(vec.id, fts.id) AS id, vec.sim, fts.rank AS fts_rank,
              coalesce(1.0 / (${RRF_K} + vec.rnk), 0) + coalesce(1.0 / (${RRF_K} + fts.rnk), 0) AS score
       FROM vec FULL OUTER JOIN fts ON vec.id = fts.id
     )
     SELECT c.id AS chunk_id, c.document_id, c.version_id, d.title AS doc_title, v.version_no,
            c.page_start, c.page_end, c.heading, c.kind, c.content, m.sim, m.fts_rank, m.score
     FROM merged m
     JOIN chunks c ON c.id = m.id
     JOIN documents d ON d.id = c.document_id
     JOIN document_versions v ON v.id = c.version_id
     WHERE c.user_id = $1
     ORDER BY m.score DESC, c.ord
     LIMIT $5`,
    [userId, toSql(vec), query, docIds, k]);
  const hits: Hit[] = r.rows.map(x => ({
    chunkId: x.chunk_id, documentId: x.document_id, versionId: x.version_id, docTitle: x.doc_title,
    versionNo: x.version_no, pageStart: x.page_start, pageEnd: x.page_end, heading: x.heading, kind: x.kind,
    content: x.content, similarity: x.sim == null ? null : Number(x.sim),
    ftsRank: x.fts_rank == null ? null : Number(x.fts_rank), score: Number(x.score),
  }));
  return {
    hits,
    bestSimilarity: Math.max(0, ...hits.map(h => h.similarity ?? 0)),
    anyTextHit: hits.some(h => h.ftsRank != null),
  };
}
